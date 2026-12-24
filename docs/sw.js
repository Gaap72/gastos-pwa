// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Service Worker de Gastos PWA.
 * Estrategia cache-first para el app shell versionado con hash de contenido,
 * precarga con cache: 'reload' y limpieza segura limitada al prefijo gastos-pwa-.
 */

const PREFIJO_CACHE = 'gastos-pwa-';
const VERSION_CACHE = 'gastos-pwa-e5d86dc0a093';

const ARCHIVOS_APP_SHELL = [
  './',
  './index.html',
  './estilos.css',
  './manifest.webmanifest',
  './iconos/icono.svg',
  './iconos/icono-maskable.svg',
  './iconos/icono-192.png',
  './iconos/icono-512.png',
  './iconos/icono-maskable-192.png',
  './iconos/icono-maskable-512.png',
  './js/almacen.js',
  './js/app.js',
  './js/csv.js',
  './js/formato.js',
  './js/graficas.js',
  './js/i18n.js',
  './js/logica.js',
  './js/ui.js'
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(VERSION_CACHE).then((cache) =>
      cache.addAll(
        ARCHIVOS_APP_SHELL.map((ruta) => new Request(ruta, { cache: 'reload' }))
      )
    )
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((claves) =>
        Promise.all(
          claves
            .filter((clave) => clave.startsWith(PREFIJO_CACHE) && clave !== VERSION_CACHE)
            .map((clave) => caches.delete(clave))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (evento) => {
  if (evento.data && evento.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  evento.respondWith(
    caches.match(request).then((respuestaCache) => {
      if (respuestaCache) {
        return respuestaCache;
      }

      return fetch(request)
        .then((respuestaRed) => {
          if (respuestaRed && respuestaRed.status === 200 && respuestaRed.type === 'basic') {
            const copia = respuestaRed.clone();
            caches.open(VERSION_CACHE).then((cache) => cache.put(request, copia));
          }
          return respuestaRed;
        })
        .catch(() => {
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('', { status: 503, statusText: 'Sin conexión' });
        });
    })
  );
});
