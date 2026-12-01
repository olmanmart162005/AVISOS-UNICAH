/* Utilidades de fechas, textos y categorías */

/* "2026-12-01" → Date local (sin desfase de zona horaria) */
export function parseFecha(f) {
  const [y, m, d] = String(f).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function hoy() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function diasDesdeHoy(f) {
  return Math.round((parseFecha(f) - hoy()) / 86400000);
}

const capitalizar = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/* "Hoy · mar, 1 dic 2026" / "Mañana · …" / "Vie, 4 dic 2026" */
export function fmtFecha(f) {
  const texto = parseFecha(f).toLocaleDateString('es-HN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  });
  const dif = diasDesdeHoy(f);
  if (dif === 0) return `Hoy · ${texto}`;
  if (dif === 1) return `Mañana · ${texto}`;
  return capitalizar(texto);
}

/* "Miércoles 2 de diciembre de 2026" */
export function fmtFechaLarga(f) {
  return capitalizar(parseFecha(f).toLocaleDateString('es-HN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  }));
}

/* "18:00:00" → "18:00" */
export function fmtHora(h) {
  if (!h) return 'Todo el día';
  const [hh, mm] = String(h).split(':');
  return `${hh}:${mm}`;
}

export function mesCorto(f) {
  return parseFecha(f).toLocaleDateString('es-HN', { month: 'short' }).replace('.', '').toUpperCase();
}

export function iniciales(nombre) {
  return String(nombre || '')
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map((p) => p[0].toUpperCase()).join('') || '?';
}

/* Quita tildes y pasa a minúsculas (búsqueda flexible) */
export function normalizar(texto) {
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/* Solo se aceptan colores hexadecimales que vengan de la base de datos */
export function colorSeguro(color) {
  return /^#[0-9a-f]{3,8}$/i.test(color || '') ? color : '#004CBE';
}

/* Ícono (Material Icons) por categoría */
const ICONOS = {
  'Académico': 'school',
  'Deportivo': 'sports_soccer',
  'Estudiantil': 'groups',
  'Pastoral': 'church',
  'Institucional': 'account_balance'
};
export const iconoCategoria = (nombre) => ICONOS[nombre] || 'campaign';

/* Estado del cupo de un aviso */
export function estadoCupo(a, cupoLlenoForzado = false) {
  if (!a.permite_inscripcion) return { tipo: 'informativo' };
  if (a.cupo == null) return { tipo: 'libre' };
  const lleno = a.inscritos >= a.cupo || cupoLlenoForzado;
  const pct = Math.min(100, Math.round((a.inscritos / a.cupo) * 100));
  const disponibles = Math.max(0, a.cupo - a.inscritos);
  return { tipo: lleno ? 'lleno' : pct >= 75 ? 'casi' : 'normal', pct, disponibles };
}
