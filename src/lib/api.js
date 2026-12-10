/* =====================================================================
   api.js — Todas las llamadas a Supabase (Auth, base de datos y Storage)
   Cada función devuelve datos o lanza un Error con un mensaje claro en
   español, listo para mostrarse al usuario.
   Ninguna función envía el id del usuario: la base lo toma del token.
   ===================================================================== */
import { supabase } from './supabase.js';
import { comprimirImagen } from './imagenes.js';

/* Traduce errores técnicos a mensajes entendibles */
function traducirError(error) {
  const msg = (error && (error.message || String(error))) || 'Error desconocido';
  const reglas = [
    [/Failed to fetch|NetworkError|Load failed|ERR_INTERNET/i,
      'No se pudo conectar con el servidor. Revisa tu conexión a internet e intenta de nuevo.'],
    [/Invalid login credentials/i, 'Correo o contraseña incorrectos.'],
    [/Email not confirmed/i, 'Debes confirmar tu correo antes de ingresar. Revisa tu bandeja de entrada (y la carpeta de spam).'],
    [/User already registered|already been registered/i, 'Ya existe una cuenta con ese correo.'],
    [/Database error saving new user/i, 'No se pudo crear la cuenta: el número de cuenta ya está registrado o los datos no son válidos.'],
    [/rate limit|over_email_send_rate_limit|For security purposes/i,
      'Se hicieron demasiados intentos. Espera unos minutos e intenta de nuevo.'],
    [/Password should be|weak password|password is known/i, 'La contraseña no cumple los requisitos de seguridad.'],
    [/Unable to validate email|invalid format|Email address .* is invalid/i, 'El correo no es válido.'],
    [/Signups not allowed/i, 'El registro de cuentas está desactivado en Supabase.'],
    [/Could not find the function|schema cache|does not exist/i,
      'La base de datos no está configurada. Ejecuta db/queries.sql en el SQL Editor de Supabase.'],
    [/Invalid API key|No API key|apikey/i, 'La clave de Supabase no es válida. Revisa src/config.js.'],
    [/JWT expired|invalid JWT|Auth session missing/i, 'Usuario no válido'],
    [/Bucket not found/i, 'Falta configurar el almacenamiento. Vuelve a ejecutar db/queries.sql.'],
    [/mime type|invalid_mime_type/i, 'Formato de imagen no permitido.'],
    [/exceeded the maximum allowed size|Payload too large/i, 'La imagen es demasiado grande.'],
    [/row-level security|permission denied/i, 'No tienes permiso para hacer esta acción.']
  ];
  const regla = reglas.find(([re]) => re.test(msg));
  return regla ? regla[1] : msg; // Mensajes propios de la base: "Cupo lleno", "La actividad ya finalizó"…
}

const fallar = (e) => { throw new Error(traducirError(e)); };

/* Llamada genérica a una función RPC */
async function rpc(nombre, parametros) {
  let respuesta;
  try {
    respuesta = await supabase.rpc(nombre, parametros);
  } catch (e) {
    fallar(e);
  }
  if (respuesta.error) fallar(respuesta.error);
  return respuesta.data;
}

/* ===================== AUTENTICACIÓN ===================== */

export async function iniciarSesion(correo, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: correo.trim().toLowerCase(), password });
  if (error) fallar(error);
  return data.session;
}

/* Crea la cuenta. Supabase envía el correo de confirmación con el
   servidor SMTP configurado (Authentication → SMTP Settings).
   Devuelve { requiereConfirmacion: true } si hay que confirmar el correo. */
export async function registrarse({ correo, password, cuenta, nombre, campus_id }) {
  const { data, error } = await supabase.auth.signUp({
    email: correo.trim().toLowerCase(),
    password,
    options: {
      data: { cuenta: cuenta.trim(), nombre: nombre.trim().replace(/\s+/g, ' '), campus_id: campus_id ? String(campus_id) : null },
      emailRedirectTo: `${window.location.origin}${window.location.pathname}`
    }
  });
  if (error) fallar(error);
  // Si el correo ya existe, Supabase responde "ok" pero sin identidades (para no revelar cuentas)
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('Ya existe una cuenta con ese correo.');
  }
  return { requiereConfirmacion: !data.session };
}

export async function reenviarConfirmacion(correo) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: correo.trim().toLowerCase(),
    options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` }
  });
  if (error) fallar(error);
}

export async function cerrarSesion() {
  // scope local: cierra solo esta pestaña/dispositivo, no las otras sesiones
  await supabase.auth.signOut({ scope: 'local' });
}

export const cuentaDisponible = (cuenta) => rpc('cuenta_disponible', { p_cuenta: cuenta.trim() });

export async function miPerfil() {
  const filas = await rpc('mi_perfil');
  return Array.isArray(filas) && filas.length ? filas[0] : null;
}

/* El estudiante elige su campus (solo si no tiene) o confirma el que tiene; después ya no se cambia */
export const cambiarMiCampus = (campusId) => rpc('cambiar_mi_campus', { p_campus_id: Number(campusId) });
export const confirmarMiCampus = () => rpc('confirmar_mi_campus');

export const actualizarPerfil = (nombre, fotoUrl, notifCorreo = null) =>
  rpc('actualizar_perfil', {
    p_nombre: nombre,
    p_foto_url: fotoUrl || null,
    p_notif_correo: notifCorreo
  });

/* Sube una imagen a un bucket y devuelve su URL pública */
async function subirImagen(bucket, ruta, blob) {
  const { error } = await supabase.storage.from(bucket).upload(ruta, blob, {
    contentType: 'image/jpeg', upsert: true, cacheControl: '3600'
  });
  if (error) fallar(error);
  return supabase.storage.from(bucket).getPublicUrl(ruta).data.publicUrl;
}

/* Foto de perfil: se recorta cuadrada (256 px) y se guarda en avatars/<id-usuario>/ */
export async function subirFotoPerfil(usuarioId, archivoOBlob) {
  const blob = await comprimirImagen(archivoOBlob, { maxLado: 256, recorteCuadrado: true });
  // Nombre nuevo cada vez para que el navegador no muestre la foto vieja de la caché
  return subirImagen('avatars', `${usuarioId}/foto-${Date.now()}.jpg`, blob);
}

/* Borra las fotos viejas del usuario (deja solo la actual) */
export async function limpiarFotosViejas(usuarioId, urlActual) {
  const { data } = await supabase.storage.from('avatars').list(usuarioId);
  const viejas = (data || []).map((f) => `${usuarioId}/${f.name}`).filter((r) => !urlActual || !urlActual.endsWith(r));
  if (viejas.length) await supabase.storage.from('avatars').remove(viejas);
}

/* ===================== AVISOS ===================== */

export async function listarAvisos() {
  return (await rpc('listar_avisos')) || [];
}

export async function listarCategorias() {
  let respuesta;
  try {
    respuesta = await supabase.from('categorias').select('id, nombre, color').order('nombre');
  } catch (e) {
    fallar(e);
  }
  if (respuesta.error) fallar(respuesta.error);
  return respuesta.data || [];
}

/* Campus de la UNICAH (si la tabla aún no existe, lista vacía para no bloquear la app) */
export async function listarCampus() {
  try {
    const { data, error } = await supabase.from('campus')
      .select('id, nombre, ciudad, direccion, telefono').eq('activo', true).order('orden');
    if (error) { console.warn('Campus:', error.message); return []; }
    return data || [];
  } catch {
    return [];
  }
}

export const inscribirse = (avisoId) => rpc('inscribirse', { p_aviso_id: avisoId });
export const cancelarInscripcion = (avisoId) => rpc('cancelar_inscripcion', { p_aviso_id: avisoId });
export const marcarLeido = (avisoId) => rpc('marcar_leido', { p_aviso_id: avisoId });
/* true = recordatorio activado, false = recordatorio quitado */
export const alternarRecordatorio = (avisoId) => rpc('alternar_recordatorio', { p_aviso_id: avisoId });

export async function misRecordatorios() {
  return (await rpc('mis_recordatorios')) || [];
}

/* Escucha en tiempo real los cambios de la tabla avisos */
export function escucharAvisos(alCambiar) {
  const canal = supabase
    .channel('avisos-cambios')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'avisos' }, alCambiar)
    .subscribe();
  return () => { supabase.removeChannel(canal); };
}

/* ===================== ADMINISTRADOR ===================== */

/* Crea (id null) o edita una actividad. Devuelve el id. */
export const guardarAviso = (id, f) => rpc('guardar_aviso', {
  p_id: id ?? null,
  p_titulo: f.titulo.trim(),
  p_descripcion: f.descripcion.trim(),
  p_categoria_id: f.categoria_id ? Number(f.categoria_id) : null,
  // 'todos' = la actividad es para todos los campus (null en la base)
  p_campus_id: f.campus_id && f.campus_id !== 'todos' ? Number(f.campus_id) : null,
  p_fecha: f.fecha,
  p_hora: f.hora || null,
  p_hora_fin: f.hora_fin || null,
  p_lugar: f.lugar.trim() || null,
  p_organizador: f.organizador.trim() || null,
  p_imagen_url: f.imagen_url || null,
  p_cupo: f.permite_inscripcion && f.cupo !== '' ? Number(f.cupo) : null,
  p_permite_inscripcion: Boolean(f.permite_inscripcion)
});

export const cambiarEstadoAviso = (id, activo) => rpc('cambiar_estado_aviso', { p_id: id, p_activo: activo });
export const eliminarAviso = (id) => rpc('eliminar_aviso', { p_id: id });
export async function inscritosAviso(id) {
  return (await rpc('inscritos_aviso', { p_id: id })) || [];
}

/* Imagen de una actividad: máx. 1200 px, en avisos/<año>/<aleatorio>.jpg */
export async function subirImagenAviso(archivo) {
  const blob = await comprimirImagen(archivo, { maxLado: 1200, calidad: 0.82 });
  const ruta = `${new Date().getFullYear()}/${crypto.randomUUID()}.jpg`;
  return subirImagen('avisos', ruta, blob);
}

/* ===================== NOTIFICACIONES POR CORREO ===================== */

/* Dispara la Edge Function notificar-correo sin bloquear el flujo principal si falla */
export async function enviarCorreoAviso(tipo, avisoId) {
  try {
    const { error } = await supabase.functions.invoke('notificar-correo', {
      body: { tipo, avisoId }
    });
    if (error) console.warn('Notificación por correo:', error.message);
  } catch (e) {
    console.warn('Notificación por correo:', e?.message || e);
  }
}

/* ===================== NOTIFICACIONES PUSH ===================== */

export async function guardarSuscripcionPush({ endpoint, p256dh, auth }) {
  await rpc('guardar_suscripcion_push', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth });
}

export async function quitarSuscripcionPush(endpoint) {
  await rpc('quitar_suscripcion_push', { p_endpoint: endpoint });
}

/* Pide al servidor enviar una notificación push (no bloquea si falla) */
export async function enviarPush(tipo, avisoId) {
  try {
    const { data, error } = await supabase.functions.invoke('notificar-push', { body: { tipo, avisoId } });
    if (error) { console.warn('Notificación push:', error.message); return 0; }
    return data?.enviados || 0;
  } catch (e) {
    console.warn('Notificación push:', e?.message || e);
    return 0;
  }
}

/* ===================== MODERADOR ===================== */

/* accion: 'aprobar' | 'retirar' (retirar exige motivo). Devuelve el mensaje. */
export const moderarAviso = (id, accion, nota) =>
  rpc('moderar_aviso', { p_id: id, p_accion: accion, p_nota: nota?.trim() || null });

/* ===================== USUARIOS Y ROLES (Administrador) ===================== */

export async function listarUsuarios() {
  return (await rpc('listar_usuarios')) || [];
}

/* rol: 'Estudiante' | 'Moderador' */
export const cambiarRol = (usuarioId, rol) => rpc('cambiar_rol', { p_usuario: usuarioId, p_rol: rol });
