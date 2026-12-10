// Service worker de Encuentra Aquí: permite instalar la app y abrirla con poca o ninguna señal.
// - Página (HTML): primero la red (siempre la versión nueva); sin señal, la última guardada.
// - Imágenes, íconos y librerías (Leaflet, Firebase): se usan guardadas y se actualizan por detrás.
// - Fondo del mapa (OpenStreetMap): se guardan los últimos 400 cuadros vistos.
// - Firebase Realtime Database (datos en vivo) NO pasa por aquí.
// Al cambiar algo importante de este archivo, subir VERSION para que se renueve en los teléfonos.
const VERSION = 'ea-v1';
const CACHE_APP = VERSION + '-app';
const CACHE_MAPA = VERSION + '-mapa';
const MAX_CUADROS_MAPA = 400;
const ESENCIALES = ['./', './index.html', './manifest.webmanifest',
  './iconos/icono-192.png', './iconos/icono-512.png', './iconos/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_APP).then(c => c.addAll(ESENCIALES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(
    ks.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

async function recortar(nombre, max) {
  const c = await caches.open(nombre);
  const ks = await c.keys();
  for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.includes('firebaseio.com') || url.hostname.includes('googleapis.com')) return;

  // Página: red primero
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => {
      const copia = r.clone();
      caches.open(CACHE_APP).then(c => c.put('./index.html', copia));
      return r;
    }).catch(() => caches.match('./index.html')));
    return;
  }

  // Cuadros del mapa: guardados primero, con límite
  if (url.hostname.endsWith('tile.openstreetmap.org') || url.hostname.endsWith('tile.openstreetmap.fr')) {
    e.respondWith(caches.open(CACHE_MAPA).then(async c => {
      const g = await c.match(req);
      if (g) return g;
      const r = await fetch(req);
      if (r.ok) { c.put(req, r.clone()); recortar(CACHE_MAPA, MAX_CUADROS_MAPA); }
      return r;
    }));
    return;
  }

  // Archivos propios y librerías: guardado + actualización por detrás
  const propio = url.origin === self.location.origin;
  const libreria = url.hostname === 'unpkg.com' || url.hostname === 'www.gstatic.com';
  if (propio || libreria) {
    e.respondWith(caches.open(CACHE_APP).then(async c => {
      const g = await c.match(req);
      const red = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => g);
      return g || red;
    }));
  }
});
