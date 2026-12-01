/* =====================================================================
   pwa.js — Hace la app instalable ("Agregar a pantalla de inicio")
   · Registra el service worker (solo en la versión compilada).
   · Guarda el evento "beforeinstallprompt" de Android/Chrome/Edge para
     mostrar nuestro propio botón "Instalar app".
   · En iPhone (Safari) no existe ese evento: se muestran instrucciones.
   ===================================================================== */
import { useEffect, useState } from 'react';

let eventoInstalar = null;          // evento guardado del navegador
const oyentes = new Set();          // componentes que esperan cambios
const avisar = () => oyentes.forEach((fn) => fn());

/* ¿Ya se está usando como app instalada? */
export const esStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

/* iPhone / iPad (incluye iPad con iPadOS que se identifica como Mac) */
export const esIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function iniciarPWA() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();             // evita la mini-barra automática; usamos nuestro botón
    eventoInstalar = e;
    avisar();
  });
  window.addEventListener('appinstalled', () => {
    eventoInstalar = null;
    avisar();
  });

  if ('serviceWorker' in navigator) {
    if (import.meta.env.PROD) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker:', err));
      });
    } else {
      // En desarrollo no se usa caché para no ver versiones viejas del código
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
    }
  }
}

/* Abre el diálogo nativo de instalación. Devuelve true si el usuario aceptó. */
export async function instalarApp() {
  if (!eventoInstalar) return false;
  eventoInstalar.prompt();
  const { outcome } = await eventoInstalar.userChoice;
  eventoInstalar = null;
  avisar();
  return outcome === 'accepted';
}

/* Hook para los componentes */
export function usePwa() {
  const [, forzar] = useState(0);
  useEffect(() => {
    const fn = () => forzar((n) => n + 1);
    oyentes.add(fn);
    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener?.('change', fn);
    return () => { oyentes.delete(fn); mq.removeEventListener?.('change', fn); };
  }, []);

  const instalada = esStandalone();
  return {
    instalada,
    // Android/PC: hay botón nativo · iPhone: se muestran instrucciones
    puedeInstalar: !instalada && (Boolean(eventoInstalar) || esIOS()),
    nativo: Boolean(eventoInstalar),
    ios: esIOS()
  };
}
