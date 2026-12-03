/* Cliente de Supabase (supabase-js v2) con Supabase Auth.
   · persistSession: la sesión (token JWT) se guarda y se renueva sola.
   · flowType 'pkce': el enlace del correo de confirmación vuelve con
     ?code=... (compatible con las rutas #/ de HashRouter).
   La base de datos toma al usuario del token (auth.uid()), así que el
   navegador ya no puede hacerse pasar por otra persona. */
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
    storageKey: 'avisos_unicah_auth'
  }
});
