/* =====================================================================
   notificaciones.js — Notificaciones del sistema (las del celular / PC)
   · Se piden con permiso del usuario (botón "Activar notificaciones").
   · Se muestran con el service worker cuando existe (funciona mejor en
     Android y en la app instalada); si no, con new Notification().
   · iPhone: solo funcionan con la app instalada en la pantalla de inicio
     (iOS 16.4 o superior).
   · Cada notificación se recuerda en localStorage para no repetirla.
   ===================================================================== */
import { useEffect, useState } from 'react';

const CLAVE_ENVIADAS = 'avisos_unicah_notificadas';
const oyentes = new Set();

export const soportadas = () => typeof window !== 'undefined' && 'Notification' in window;
export const permiso = () => (soportadas() ? Notification.permission : 'unsupported'); // default | granted | denied

export async function pedirPermiso() {
  if (!soportadas()) return 'unsupported';
  const r = await Notification.requestPermission();
  oyentes.forEach((fn) => fn(r));
  return r;
}

/* Hook: estado del permiso, se actualiza al aceptarlo o negarlo */
export function usePermisoNotificaciones() {
  const [estado, setEstado] = useState(permiso);
  useEffect(() => {
    oyentes.add(setEstado);
    // Si el usuario lo cambia desde la configuración del navegador
    let status;
    navigator.permissions?.query({ name: 'notifications' })
      .then((s) => { status = s; s.onchange = () => setEstado(permiso()); })
      .catch(() => {});
    return () => { oyentes.delete(setEstado); if (status) status.onchange = null; };
  }, []);
  return estado;
}

function leerEnviadas() {
  try { return JSON.parse(localStorage.getItem(CLAVE_ENVIADAS)) || {}; } catch { return {}; }
}

/* Muestra la notificación UNA sola vez por "clave".
   Devuelve true si se mostró. */
export async function notificarSistema(clave, titulo, { cuerpo = '', ruta = '#/registro/avisos' } = {}) {
  if (permiso() !== 'granted') return false;
  const enviadas = leerEnviadas();
  if (clave && enviadas[clave]) return false;

  const opciones = {
    body: cuerpo,
    icon: './icons/icon-192.png',
    badge: './icons/favicon-64.png',
    tag: clave || undefined,
    data: { ruta },
    lang: 'es-HN'
  };

  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) {
      await reg.showNotification(titulo, opciones);
    } else {
      const n = new Notification(titulo, opciones);
      n.onclick = () => { window.focus(); window.location.hash = ruta.replace(/^#/, ''); n.close(); };
    }
  } catch {
    return false;
  }

  if (clave) {
    enviadas[clave] = Date.now();
    // Se guardan solo las de los últimos 30 días
    const limite = Date.now() - 30 * 86400000;
    Object.keys(enviadas).forEach((k) => { if (enviadas[k] < limite) delete enviadas[k]; });
    localStorage.setItem(CLAVE_ENVIADAS, JSON.stringify(enviadas));
  }
  return true;
}

/* =====================================================================
   PUSH: notificaciones que llegan aunque la app esté cerrada.
   El navegador entrega una "suscripción" (dirección única del dispositivo)
   que se guarda en Supabase; la función "notificar-push" la usa.
   iPhone: solo con la app instalada (iOS 16.4+).
   ===================================================================== */
const CLAVE_PUSH = 'avisos_unicah_push';

export const pushSoportado = () =>
  soportadas() && 'serviceWorker' in navigator && 'PushManager' in window;

/* ¿Este dispositivo recibe push del servidor? (entonces no se repiten
   localmente los recordatorios) */
export const pushActivo = () => localStorage.getItem(CLAVE_PUSH) === '1';

function base64ABytes(b64) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/* Crea (o renueva) la suscripción y la guarda para el usuario actual.
   guardar = Api.guardarSuscripcionPush. Devuelve true si quedó activa. */
export async function suscribirPush(clavePublica, guardar) {
  if (!pushSoportado() || permiso() !== 'granted' || !clavePublica) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // Si la suscripción se hizo con otra clave pública (claves renovadas), se rehace
    if (sub && sub.options?.applicationServerKey) {
      const actual = new Uint8Array(sub.options.applicationServerKey);
      const nueva = base64ABytes(clavePublica);
      if (actual.length !== nueva.length || actual.some((b, i) => b !== nueva[i])) {
        await sub.unsubscribe();
        sub = null;
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64ABytes(clavePublica)
      });
    }
    const j = sub.toJSON();
    await guardar({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
    localStorage.setItem(CLAVE_PUSH, '1');
    return true;
  } catch (e) {
    console.warn('Push:', e?.message || e);
    localStorage.removeItem(CLAVE_PUSH);
    return false;
  }
}

/* Al cerrar sesión: este dispositivo deja de recibir push de ese usuario */
export async function desuscribirPush(quitar) {
  localStorage.removeItem(CLAVE_PUSH);
  if (!pushSoportado()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (!sub) return;
    await quitar(sub.endpoint).catch(() => {});
    await sub.unsubscribe();
  } catch { /* sin conexión: el servidor la limpiará cuando falle */ }
}

/* Pide permiso, activa el push y manda una notificación de prueba.
   api = { guardarSuscripcionPush, enviarPush } (de lib/api.js).
   Devuelve el permiso resultante: granted | denied | default | unsupported */
export async function activarNotificaciones(clavePublica, api) {
  const r = await pedirPermiso();
  if (r !== 'granted') return r;
  const conPush = await suscribirPush(clavePublica, api.guardarSuscripcionPush);
  const llegadas = conPush ? await api.enviarPush('prueba') : 0;
  if (!llegadas) {
    notificarSistema(null, 'Avisos UNICAH', { cuerpo: '¡Listo! Así se verán tus avisos y recordatorios.' });
  }
  return r;
}
