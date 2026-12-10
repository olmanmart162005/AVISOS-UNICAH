/* =====================================================================
   sw.js — Service Worker de Avisos UNICAH (hace la app instalable)
   · Guarda la "cáscara" de la app para que abra rápido y sin internet.
   · Las llamadas a Supabase NUNCA se guardan: los datos siempre son en vivo.
   Al cambiar este archivo, subir la VERSION para limpiar la caché vieja.
   ===================================================================== */
const VERSION = 'avisos-unicah-v3';
const BASICOS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/logo-unicah.png',
  './assets/logo-unicah-mini.svg',
  './assets/logo-unicah-barra.png',
  './assets/banner-cancelacion-periodo.jpeg'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(BASICOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Supabase y servicios externos: siempre por internet (sin caché)
  if (url.origin !== self.location.origin && !url.hostname.endsWith('fonts.gstatic.com')
      && !url.hostname.endsWith('fonts.googleapis.com')) return;

  // Páginas: primero internet, si no hay conexión se usa la copia guardada
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { caches.open(VERSION).then((c) => c.put('./index.html', res.clone())); return res; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Archivos (JS, CSS, imágenes, fuentes): primero la caché, luego internet
  e.respondWith(
    caches.match(req).then((guardado) => guardado || fetch(req).then((res) => {
      if (res.ok || res.type === 'opaque') {
        const copia = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copia));
      }
      return res;
    }))
  );
});

/* Al tocar una notificación: abre (o enfoca) la app en la sección indicada */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const ruta = (e.notification.data && e.notification.data.ruta) || '#/registro/avisos';
  const destino = new URL(`./${ruta}`, self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => v.url.startsWith(self.registration.scope));
      if (abierta) {
        return abierta.focus().then((v) => (v && 'navigate' in v ? v.navigate(destino) : v));
      }
      return self.clients.openWindow(destino);
    })
  );
});

/* Notificación push enviada por el servidor (llega con la app cerrada) */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { titulo: 'Avisos UNICAH', cuerpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(
    self.registration.showNotification(d.titulo || 'Avisos UNICAH', {
      body: d.cuerpo || '',
      icon: './icons/icon-192.png',
      badge: './icons/favicon-64.png',
      tag: d.tag || undefined,
      data: { ruta: d.ruta || '#/registro/avisos' },
      lang: 'es-HN'
    })
  );
});
