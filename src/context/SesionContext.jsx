/* =====================================================================
   SesionContext — Sesión con Supabase Auth
   · Supabase guarda y renueva el token (JWT); la contraseña nunca se guarda.
   · "usuario" es el PERFIL (id, cuenta, nombre, correo, rol, foto_url),
     leído de la base con mi_perfil() usando el token.
   · Foto elegida al registrarse: si hay que confirmar el correo, todavía no
     hay sesión para subirla; se guarda en este navegador y se sube sola en
     el primer inicio de sesión.
   ===================================================================== */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { desuscribirPush } from '../lib/notificaciones.js';
import * as Api from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { blobADataUrl, comprimirImagen, dataUrlABlob } from '../lib/imagenes.js';

const CLAVE_FOTO_PENDIENTE = 'avisos_unicah_foto_pendiente';
const SesionContext = createContext(null);

async function guardarFotoPendiente(correo, archivo) {
  const blob = await comprimirImagen(archivo, { maxLado: 256, recorteCuadrado: true });
  localStorage.setItem(CLAVE_FOTO_PENDIENTE, JSON.stringify({
    correo: correo.trim().toLowerCase(), foto: await blobADataUrl(blob)
  }));
}

function leerFotoPendiente() {
  try { return JSON.parse(localStorage.getItem(CLAVE_FOTO_PENDIENTE)); } catch { return null; }
}

export function SesionProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(true);   // mientras se revisa si hay sesión guardada
  const [evento, setEvento] = useState(null);       // 'confirmado' tras volver del enlace del correo
  const idActual = useRef(null);

  /* Lee el perfil y, si quedó una foto pendiente del registro, la sube */
  const cargarPerfil = useCallback(async () => {
    let perfil = await Api.miPerfil();
    if (!perfil) throw new Error('Usuario no válido');

    const pendiente = leerFotoPendiente();
    if (pendiente && pendiente.correo === perfil.correo.toLowerCase() && !perfil.foto_url) {
      try {
        const url = await Api.subirFotoPerfil(perfil.id, await dataUrlABlob(pendiente.foto));
        await Api.actualizarPerfil(perfil.nombre, url);
        perfil = { ...perfil, foto_url: url };
      } catch (e) {
        console.warn('No se pudo subir la foto pendiente:', e.message);
      }
      localStorage.removeItem(CLAVE_FOTO_PENDIENTE);
    }
    return perfil;
  }, []);

  useEffect(() => {
    let vigente = true;

    // Al volver del enlace de confirmación: ?code=... en la URL
    const traeCodigo = new URLSearchParams(window.location.search).has('code');
    // El error puede venir en ?error_description=… o en #error=…&error_description=…
    const hashError = /^#error=/.test(window.location.hash);
    const errorEnlace = new URLSearchParams(window.location.search).get('error_description')
      || (hashError ? new URLSearchParams(window.location.hash.slice(1)).get('error_description') || 'error' : null);

    const aplicarSesion = async (session) => {
      if (!session) {
        idActual.current = null;
        if (vigente) { setUsuario(null); setCargando(false); }
        return;
      }
      // Mismo usuario (renovación de token, o el perfil ya se está cargando): no hacer nada
      if (idActual.current === session.user.id) return;
      idActual.current = session.user.id;
      try {
        const perfil = await cargarPerfil();
        if (vigente) setUsuario(perfil);
      } catch {
        await supabase.auth.signOut();
        if (vigente) setUsuario(null);
      } finally {
        if (vigente) setCargando(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (traeCodigo || errorEnlace) {
        setEvento(errorEnlace ? 'enlace-invalido' : 'confirmado');
        // Quita ?code=... de la barra de direcciones
        const hash = hashError || !window.location.hash ? '#/login' : window.location.hash;
        window.history.replaceState(null, '', `${window.location.pathname}${hash}`);
      }
      aplicarSesion(data.session);
    });

    // setTimeout: Supabase recomienda no llamar a la API dentro del callback
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, session) => {
      setTimeout(() => aplicarSesion(session), 0);
    });

    return () => { vigente = false; sub.subscription.unsubscribe(); };
  }, [cargarPerfil]);

  const iniciar = useCallback(async (correo, password) => {
    const session = await Api.iniciarSesion(correo, password);
    // Se marca antes de cargar para que onAuthStateChange no cargue el perfil dos veces
    idActual.current = session.user.id;
    try {
      const perfil = await cargarPerfil();
      setUsuario(perfil);
      return perfil;
    } catch (e) {
      idActual.current = null;
      await supabase.auth.signOut();
      throw e;
    }
  }, [cargarPerfil]);

  /* Registro con foto opcional */
  const registrar = useCallback(async ({ foto, ...datos }) => {
    if (foto) await guardarFotoPendiente(datos.correo, foto);
    try {
      return await Api.registrarse(datos);
    } catch (e) {
      if (foto) localStorage.removeItem(CLAVE_FOTO_PENDIENTE);
      throw e;
    }
  }, []);

  const cerrar = useCallback(async () => {
    // Primero (con la sesión aún válida) se quita el push de este dispositivo
    await desuscribirPush(Api.quitarSuscripcionPush);
    idActual.current = null;
    setUsuario(null);
    await Api.cerrarSesion();
  }, []);

  /* Cambiar nombre, foto y/o preferencia de correo desde "Mi perfil" */
  const actualizarPerfil = useCallback(async ({ nombre, foto, quitarFoto, notifCorreo = null }) => {
    let fotoUrl = quitarFoto ? null : usuario.foto_url;
    if (foto) fotoUrl = await Api.subirFotoPerfil(usuario.id, foto);
    await Api.actualizarPerfil(nombre, fotoUrl, notifCorreo);
    if (foto || quitarFoto) Api.limpiarFotosViejas(usuario.id, fotoUrl).catch(() => {});
    setUsuario((u) => ({
      ...u,
      nombre: nombre.trim().replace(/\s+/g, ' '),
      foto_url: fotoUrl,
      notif_correo: notifCorreo ?? u.notif_correo
    }));
  }, [usuario]);

  /* Elegir el campus una sola vez (campus = { id, nombre, ciudad }) */
  const cambiarCampus = useCallback(async (campus) => {
    await Api.cambiarMiCampus(campus.id);
    setUsuario((u) => ({ ...u, campus_id: campus.id, campus: campus.nombre, campus_ciudad: campus.ciudad, campus_confirmado: true }));
  }, []);

  /* Confirmar el campus registrado en la base (después ya no se cambia) */
  const confirmarCampus = useCallback(async () => {
    await Api.confirmarMiCampus();
    setUsuario((u) => ({ ...u, campus_confirmado: true }));
  }, []);

  const valor = useMemo(() => ({
    usuario, cargando, evento, limpiarEvento: () => setEvento(null),
    esAdmin: usuario?.rol === 'Administrador',
    esModerador: usuario?.rol === 'Moderador',
    // Personal = Administrador o Moderador (ven lo pendiente, retirado u oculto)
    esPersonal: usuario?.rol === 'Administrador' || usuario?.rol === 'Moderador',
    // Personal de un campus: solo maneja las actividades de ese campus (sin campus = general)
    personalDeCampus: (usuario?.rol === 'Administrador' || usuario?.rol === 'Moderador') && Boolean(usuario?.campus_id),
    iniciar, registrar, cerrar, actualizarPerfil, cambiarCampus, confirmarCampus
  }), [usuario, cargando, evento, iniciar, registrar, cerrar, actualizarPerfil, cambiarCampus, confirmarCampus]);

  return <SesionContext.Provider value={valor}>{children}</SesionContext.Provider>;
}

export const useSesion = () => useContext(SesionContext);
