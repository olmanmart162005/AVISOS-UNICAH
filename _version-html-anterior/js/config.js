/* =====================================================================
   config.js — Conexión a Supabase
   Avisos UNICAH · Prototipo académico · Proyecto KOFE

   Aquí (y SOLO aquí) van la URL del proyecto y la clave PÚBLICA
   (publishable). Esta clave puede estar en el navegador porque la base de
   datos está protegida con Row Level Security y funciones RPC.
   ⚠ NUNCA colocar la clave "service_role" en el frontend.
   ===================================================================== */

const SUPABASE_URL = 'https://cfonxsngbhjqubzqewoc.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable__CJZH5HvQU_--OE-ztShhg_khQSGMD0';

/* Cliente de Supabase (librería supabase-js v2 cargada por CDN en index.html).
   No usamos Supabase Auth en el prototipo, por eso se desactiva la sesión
   automática de la librería; la sesión propia se guarda en localStorage. */
const sb = (window.supabase && typeof window.supabase.createClient === 'function')
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    })
  : null;

if (!sb) {
  console.error('[Avisos UNICAH] No se pudo cargar supabase-js desde el CDN.');
}
