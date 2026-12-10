/* Cliente de Supabase (supabase-js v2) con Supabase Auth.
   · persistSession: la sesión (token JWT) se guarda y se renueva sola.
   · flowType 'pkce': el enlace del correo de confirmación vuelve con
     ?code=... (compatible con las rutas #/ de HashRouter).
   La base de datos toma al usuario del token (auth.uid()), así que el
   navegador ya no puede hacerse pasar por otra persona.

   SESIÓN POR PESTAÑA (en el navegador):
   · Cada pestaña guarda su propia sesión (sessionStorage) con una clave
     única, así se puede tener al Administrador en una pestaña y al
     Moderador en otra, y ver los cambios en tiempo real.
   · La sesión sobrevive a recargar la página, pero se cierra al cerrar
     la pestaña.
   · La app INSTALADA (pantalla de inicio) mantiene la sesión guardada
     entre aperturas, como antes (localStorage). */
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../config.js';

const CLAVE_BASE = 'avisos_unicah_auth';

const esAppInstalada = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

/* Identificador de esta pestaña (se conserva al recargar) */
function idPestana() {
  try {
    let id = sessionStorage.getItem('avisos_unicah_pestana');
    if (!id) {
      id = (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`).slice(0, 8);
      sessionStorage.setItem('avisos_unicah_pestana', id);
    }
    return id;
  } catch {
    return null;   // sin sessionStorage (modo muy restringido): sesión compartida
  }
}

const porPestana = !esAppInstalada() && idPestana();

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
    // Clave distinta por pestaña: Supabase también usa esta clave para
    // avisar a otras pestañas, así que cada una queda independiente
    storageKey: porPestana ? `${CLAVE_BASE}_${porPestana}` : CLAVE_BASE,
    ...(porPestana ? { storage: window.sessionStorage } : {})
  }
});
