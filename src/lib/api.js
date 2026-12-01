/* =====================================================================
   api.js — Todas las llamadas a Supabase
   Cada función devuelve datos o lanza un Error con un mensaje claro en
   español, listo para mostrarse al usuario.
   ===================================================================== */
import { supabase } from './supabase.js';

/* Traduce errores técnicos a mensajes entendibles */
function traducirError(error) {
  const msg = (error && (error.message || String(error))) || 'Error desconocido';
  if (/Failed to fetch|NetworkError|Load failed|ERR_INTERNET/i.test(msg)) {
    return 'No se pudo conectar con el servidor. Revisa tu conexión a internet e intenta de nuevo.';
  }
  if (/Could not find the function|schema cache|does not exist/i.test(msg)) {
    return 'La base de datos no está configurada. Ejecuta db/queries.sql en el SQL Editor de Supabase.';
  }
  if (/Invalid API key|No API key|apikey|JWT/i.test(msg)) {
    return 'La clave de Supabase no es válida. Revisa src/config.js.';
  }
  if (/permission denied/i.test(msg)) {
    return 'Permiso denegado por la base de datos. Vuelve a ejecutar db/queries.sql.';
  }
  return msg; // Mensajes propios de las funciones: "Cupo lleno", "Credenciales incorrectas"…
}

/* Llamada genérica a una función RPC */
async function rpc(nombre, parametros) {
  let respuesta;
  try {
    respuesta = await supabase.rpc(nombre, parametros);
  } catch (e) {
    throw new Error(traducirError(e));
  }
  if (respuesta.error) throw new Error(traducirError(respuesta.error));
  return respuesta.data;
}

/* Login: devuelve { id, cuenta, nombre, rol } */
export async function iniciarSesion(cuenta, password) {
  const filas = await rpc('iniciar_sesion', { p_cuenta: cuenta, p_password: password });
  if (!Array.isArray(filas) || filas.length === 0) throw new Error('Credenciales incorrectas');
  return filas[0];
}

/* Avisos con el estado del usuario (inscrito, leído, recordatorio) */
export async function listarAvisos(usuarioId) {
  return (await rpc('listar_avisos', { p_usuario_id: usuarioId })) || [];
}

/* Categorías: lectura directa de la tabla (permitida por RLS) */
export async function listarCategorias() {
  let respuesta;
  try {
    respuesta = await supabase.from('categorias').select('id, nombre, color').order('nombre');
  } catch (e) {
    throw new Error(traducirError(e));
  }
  if (respuesta.error) throw new Error(traducirError(respuesta.error));
  return respuesta.data || [];
}

/* Inscripción con control de cupo (puede lanzar "Cupo lleno") */
export const inscribirse = (usuarioId, avisoId) =>
  rpc('inscribirse', { p_usuario_id: usuarioId, p_aviso_id: avisoId });

export const cancelarInscripcion = (usuarioId, avisoId) =>
  rpc('cancelar_inscripcion', { p_usuario_id: usuarioId, p_aviso_id: avisoId });

export const marcarLeido = (usuarioId, avisoId) =>
  rpc('marcar_leido', { p_usuario_id: usuarioId, p_aviso_id: avisoId });

/* true = recordatorio activado, false = recordatorio quitado */
export const alternarRecordatorio = (usuarioId, avisoId) =>
  rpc('alternar_recordatorio', { p_usuario_id: usuarioId, p_aviso_id: avisoId });

/* Avisos de HOY y MAÑANA (inscrito o con recordatorio) */
export async function misRecordatorios(usuarioId) {
  return (await rpc('mis_recordatorios', { p_usuario_id: usuarioId })) || [];
}
