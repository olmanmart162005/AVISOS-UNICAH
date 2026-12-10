/* =====================================================================
   config.js — Conexión a Supabase (ÚNICO lugar con la URL y la clave)
   La clave "publishable" es pública: la base está protegida con RLS y
   funciones RPC. ⚠ NUNCA colocar aquí la clave service_role.
   ===================================================================== */
export const SUPABASE_URL = 'https://cfonxsngbhjqubzqewoc.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable__CJZH5HvQU_--OE-ztShhg_khQSGMD0';

/* Clave pública VAPID de las notificaciones push (es pública; la privada
   solo vive en los secretos de la función "notificar-push" de Supabase) */
export const VAPID_PUBLIC_KEY = 'BKVqICgrONjzBT0UM7EhIgs5DCQdjlMtqY0BMsQa_5rWRZCmOnNrKBIxA5ftmzm2VHJixjvRpWiT_RGFCS4NP2E';
