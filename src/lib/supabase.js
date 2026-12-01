/* Cliente de Supabase (supabase-js v2).
   No usamos Supabase Auth en el prototipo: la sesión propia se maneja en
   SesionContext y se guarda en localStorage (sin contraseña). */
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});
