/* =====================================================================
   validaciones.js — Reglas de los formularios
   Cada función devuelve '' si el valor es válido, o el mensaje de error.
   Son las MISMAS reglas que valida la base de datos (db/queries.sql),
   así el usuario ve el error antes de enviar, y la base protege aunque
   alguien salte el formulario.
   ===================================================================== */

const RE_CORREO = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const RE_NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ'. -]+$/;
const RE_CUENTA = /^[0-9]{8,13}$/;
const RE_LETRA = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/;

export const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_FOTO_MB = 5;          // antes de comprimir (luego queda en ~50 KB)

export function validarNombre(v) {
  const t = String(v || '').trim().replace(/\s+/g, ' ');
  if (!t) return 'Escribe tu nombre completo';
  if (t.length < 3) return 'Mínimo 3 caracteres';
  if (t.length > 80) return 'Máximo 80 caracteres';
  if (!RE_NOMBRE.test(t)) return 'Solo letras, espacios, puntos y guiones';
  // Al menos 2 palabras con letras (". -" o "Ana -" no son nombres)
  if (t.split(' ').filter((p) => RE_LETRA.test(p)).length < 2) return 'Escribe nombre y apellido';
  return '';
}

export function validarCuenta(v) {
  const t = String(v || '').trim();
  if (!t) return 'Escribe tu número de cuenta';
  if (!/^[0-9]+$/.test(t)) return 'Solo números, sin guiones ni espacios';
  if (!RE_CUENTA.test(t)) return 'Debe tener entre 8 y 13 dígitos';
  return '';
}

export function validarCorreo(v) {
  const t = String(v || '').trim();
  if (!t) return 'Escribe tu correo electrónico';
  if (t.length > 254 || !RE_CORREO.test(t)) return 'Correo no válido (ejemplo: nombre@unicah.edu)';
  return '';
}

/* Contraseña segura: 8+ caracteres, mayúscula, minúscula, número y símbolo */
export function reglasPassword(p) {
  const s = String(p || '');
  return [
    { ok: s.length >= 8, texto: 'Mínimo 8 caracteres' },
    { ok: /[A-Z]/.test(s), texto: 'Una letra mayúscula' },
    { ok: /[a-z]/.test(s), texto: 'Una letra minúscula' },
    { ok: /[0-9]/.test(s), texto: 'Un número' },
    { ok: /[^A-Za-z0-9]/.test(s), texto: 'Un símbolo (# ! @ $ …)' }
  ];
}

export function validarPassword(p) {
  if (!p) return 'Escribe una contraseña';
  if (p.length > 72) return 'Máximo 72 caracteres';
  const falta = reglasPassword(p).find((r) => !r.ok);
  return falta ? `Falta: ${falta.texto.toLowerCase()}` : '';
}

export function validarConfirmacion(p, c) {
  if (!c) return 'Repite la contraseña';
  return p === c ? '' : 'Las contraseñas no coinciden';
}

/* Archivo de imagen elegido por el usuario */
export function validarImagen(archivo, maxMb = MAX_FOTO_MB) {
  if (!archivo) return '';
  if (!TIPOS_IMAGEN.includes(archivo.type)) return 'Formato no permitido: usa JPG, PNG o WEBP';
  if (archivo.size > maxMb * 1024 * 1024) return `La imagen pesa más de ${maxMb} MB`;
  return '';
}

/* Igual que validarImagen, pero además comprueba que el archivo REALMENTE
   se puede abrir como imagen (un archivo renombrado a .png no pasa). */
export async function revisarImagen(archivo, maxMb = MAX_FOTO_MB) {
  const err = validarImagen(archivo, maxMb);
  if (err || !archivo) return err;
  const url = URL.createObjectURL(archivo);
  try {
    const ok = await new Promise((resolver) => {
      const img = new Image();
      img.onload = () => resolver(img.naturalWidth > 0 && img.naturalHeight > 0);
      img.onerror = () => resolver(false);
      img.src = url;
    });
    return ok ? '' : 'El archivo no es una imagen válida';
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- Formulario de actividades (administrador) ---------- */
export function validarAviso(f, { esNuevo, hoyIso }) {
  const e = {};
  const titulo = f.titulo.trim();
  const descripcion = f.descripcion.trim();

  if (titulo.length < 5) e.titulo = 'El título debe tener al menos 5 caracteres';
  else if (titulo.length > 120) e.titulo = 'Máximo 120 caracteres';

  if (descripcion.length < 10) e.descripcion = 'La descripción debe tener al menos 10 caracteres';
  else if (descripcion.length > 2000) e.descripcion = 'Máximo 2000 caracteres';

  if (!f.categoria_id) e.categoria_id = 'Elige una categoría';
  if (!f.campus_id) e.campus_id = 'Elige el campus (o "Todos los campus")';

  if (!f.fecha) e.fecha = 'Elige la fecha';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) e.fecha = 'Fecha no válida';
  else if (esNuevo && f.fecha < hoyIso) e.fecha = 'La fecha no puede ser anterior a hoy';

  if (f.hora_fin && !f.hora) e.hora = 'Indica la hora de inicio';
  if (f.hora && f.hora_fin && f.hora_fin <= f.hora) e.hora_fin = 'Debe ser posterior a la hora de inicio';

  if (f.lugar.trim().length > 150) e.lugar = 'Máximo 150 caracteres';
  if (f.organizador.trim().length > 120) e.organizador = 'Máximo 120 caracteres';

  if (f.permite_inscripcion && f.cupo !== '') {
    const n = Number(f.cupo);
    if (!Number.isInteger(n) || n < 1 || n > 5000) e.cupo = 'Número entero entre 1 y 5000 (vacío = sin límite)';
  }
  return e;
}
