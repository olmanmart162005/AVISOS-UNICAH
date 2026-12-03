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
