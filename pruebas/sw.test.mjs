// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CODIGO_SW = readFileSync(resolve(__dirname, '../docs/sw.js'), 'utf8');

function cargarServiceWorker({ cachesIniciales = {}, fetchImpl } = {}) {
  const listeners = new Map();
  const almacenesCache = new Map();

  for (const [nombre, entradas] of Object.entries(cachesIniciales)) {
    almacenesCache.set(nombre, new Map(Object.entries(entradas)));
  }

  const solicitudesInstall = [];
  let skipWaitingLlamado = false;
  let claimLlamado = false;

  class MockRequest {
    constructor(input, init = {}) {
      this.url = typeof input === 'string' ? new URL(input, 'https://gaap72.github.io/gastos-pwa/').href : input.url;
      this.rutaOriginal = typeof input === 'string' ? input : input.url;
      this.method = init.method || 'GET';
      this.cache = init.cache || 'default';
      this.mode = init.mode || 'cors';
    }
  }

  class MockResponse {
    constructor(body = '', init = {}) {
      this.body = body;
      this.status = init.status ?? 200;
      this.statusText = init.statusText ?? 'OK';
      this.type = init.type ?? 'basic';
    }
    clone() {
      return new MockResponse(this.body, {
        status: this.status,
        statusText: this.statusText,
        type: this.type
      });
    }
  }

  const caches = {
    async open(nombre) {
      if (!almacenesCache.has(nombre)) {
        almacenesCache.set(nombre, new Map());
      }
      const mapa = almacenesCache.get(nombre);
      return {
        async addAll(items) {
          for (const item of items) {
            solicitudesInstall.push(item);
            const clave = typeof item === 'string' ? item : item.rutaOriginal;
            mapa.set(clave, new MockResponse(`cached:${clave}`));
          }
        },
        async put(req, res) {
          const clave = typeof req === 'string' ? req : req.url;
          mapa.set(clave, res);
        }
      };
    },
    async keys() {
      return Array.from(almacenesCache.keys());
    },
    async delete(nombre) {
      return almacenesCache.delete(nombre);
    },
    async match(req) {
      const clave = typeof req === 'string' ? req : req.url;
      for (const mapa of almacenesCache.values()) {
        if (mapa.has(clave)) return mapa.get(clave);
      }
      return undefined;
    }
  };

  const selfObj = {
    location: { origin: 'https://gaap72.github.io' },
    clients: {
      async claim() {
        claimLlamado = true;
      }
    },
    skipWaiting() {
      skipWaitingLlamado = true;
    },
    addEventListener(tipo, fn) {
      listeners.set(tipo, fn);
    }
  };

  const contexto = vm.createContext({
    self: selfObj,
    caches,
    Request: MockRequest,
    Response: MockResponse,
    URL,
    fetch: fetchImpl || (async () => new MockResponse('ok', { status: 200, type: 'basic' }))
  });

  vm.runInContext(CODIGO_SW, contexto);

  async function dispararCiclo(tipo) {
    let promesa = Promise.resolve();
    listeners.get(tipo)({
      waitUntil(p) {
        promesa = p;
      }
    });
    await promesa;
  }

  return {
    listeners,
    almacenesCache,
    solicitudesInstall,
    MockRequest,
    MockResponse,
    dispararCiclo,
    fueSkipWaiting: () => skipWaitingLlamado,
    fueClaim: () => claimLlamado
  };
}

describe('sw.js — ciclo de vida, aislamiento de caché y estrategia offline', () => {
  it('precarga todos los archivos del app shell usando Request con cache: "reload"', async () => {
    const sw = cargarServiceWorker();
    await sw.dispararCiclo('install');

    assert.ok(sw.solicitudesInstall.length >= 18);
    assert.ok(
      sw.solicitudesInstall.every((req) => req instanceof sw.MockRequest && req.cache === 'reload'),
      'Cada entrada en install debe solicitarse con cache: "reload"'
    );
  });

  it('en activate borra solo cachés viejas con prefijo gastos-pwa- y respeta cachés de otros proyectos', async () => {
    const sw = cargarServiceWorker({
      cachesIniciales: {
        'gastos-pwa-v0-antigua': { './index.html': 'viejo' },
        'otro-proyecto-v1': { './index.html': 'otra app del mismo origen' },
        'portafolio-cache-v3': { './app.js': 'otra app' }
      }
    });

    await sw.dispararCiclo('install');
    await sw.dispararCiclo('activate');

    const restantes = Array.from(sw.almacenesCache.keys());
    assert.equal(restantes.includes('gastos-pwa-v0-antigua'), false);
    assert.equal(restantes.includes('otro-proyecto-v1'), true);
    assert.equal(restantes.includes('portafolio-cache-v3'), true);
    assert.equal(restantes.filter((k) => k.startsWith('gastos-pwa-')).length, 1);
    assert.equal(sw.fueClaim(), true);
  });

  it('responde a SKIP_WAITING e ignora otros mensajes', () => {
    const sw = cargarServiceWorker();
    sw.listeners.get('message')({ data: { type: 'OTRO' } });
    assert.equal(sw.fueSkipWaiting(), false);

    sw.listeners.get('message')({ data: { type: 'SKIP_WAITING' } });
    assert.equal(sw.fueSkipWaiting(), true);
  });

  it('aplica cache-first, guarda respuestas de red y entrega index.html en navegación offline', async () => {
    let falloRed = false;
    const sw = cargarServiceWorker({
      fetchImpl: async (req) => {
        if (falloRed) throw new Error('Sin red');
        return new sw.MockResponse(`net:${req.url}`, { status: 200, type: 'basic' });
      }
    });

    await sw.dispararCiclo('install');

    // Recurso no cacheado -> va a red y se almacena
    let respuestaPromesa = null;
    sw.listeners.get('fetch')({
      request: new sw.MockRequest('https://gaap72.github.io/gastos-pwa/extra.json'),
      respondWith(p) {
        respuestaPromesa = p;
      }
    });
    const resRed = await respuestaPromesa;
    assert.equal(resRed.status, 200);
    assert.match(resRed.body, /^net:/);

    // Offline + navegación -> recurre a ./index.html cacheado
    falloRed = true;
    respuestaPromesa = null;
    sw.listeners.get('fetch')({
      request: new sw.MockRequest('https://gaap72.github.io/gastos-pwa/ruta-offline', { mode: 'navigate' }),
      respondWith(p) {
        respuestaPromesa = p;
      }
    });
    const resOfflineNav = await respuestaPromesa;
    assert.equal(resOfflineNav.status, 200);
    assert.equal(resOfflineNav.body, 'cached:./index.html');

    // Offline + recurso no navegación -> 503
    respuestaPromesa = null;
    sw.listeners.get('fetch')({
      request: new sw.MockRequest('https://gaap72.github.io/gastos-pwa/faltante.json', { mode: 'cors' }),
      respondWith(p) {
        respuestaPromesa = p;
      }
    });
    const resOffline503 = await respuestaPromesa;
    assert.equal(resOffline503.status, 503);

    // Petición cross-origin -> no interceptada
    let interceptado = false;
    sw.listeners.get('fetch')({
      request: new sw.MockRequest('https://ejemplo-externo.test/datos.json'),
      respondWith() {
        interceptado = true;
      }
    });
    assert.equal(interceptado, false);
  });
});
