// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  abrirBaseDatos,
  borrarDatosEjemplo,
  borrarTodosLosDatos,
  cerrarBaseDatos,
  eliminarCategoriaYReasignar,
  eliminarMovimiento,
  guardarCategoria,
  guardarDatosEjemplo,
  guardarMovimiento,
  guardarRecurrente,
  obtenerTodo,
  restaurarRespaldoJson
} from '../docs/js/almacen.js';
import { generarDatosEjemplo, resolverDestinosEliminacionCategoria } from '../docs/js/logica.js';

/**
 * Simulación ligera en memoria de IndexedDB para comprobar las operaciones reales de almacen.js
 * (transacciones, índices, migraciones, presupuestos de ejemplo y restauraciones JSON).
 */
function crearIndexedDbEnMemoria({ fallarApertura = false } = {}) {
  const bases = new Map();
  const consultasIndice = [];

  function crearStore(keyPath) {
    return {
      keyPath,
      datos: new Map(),
      indices: new Map()
    };
  }

  function envolverResultado(valor) {
    const req = { result: undefined, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => {
      req.result = valor;
      if (req.onsuccess) req.onsuccess({ target: req });
    });
    return req;
  }

  function crearObjectStoreApi(storeDef) {
    const indexNames = {
      contains: (nombre) => storeDef.indices.has(nombre)
    };

    return {
      indexNames,
      createIndex(nombre, keyPath, opciones = {}) {
        storeDef.indices.set(nombre, { keyPath, opciones });
      },
      put(valor) {
        const copia = structuredClone(valor);
        storeDef.datos.set(copia[storeDef.keyPath], copia);
        return envolverResultado(copia[storeDef.keyPath]);
      },
      get(clave) {
        const encontrado = storeDef.datos.get(clave);
        return envolverResultado(encontrado ? structuredClone(encontrado) : undefined);
      },
      getAll() {
        return envolverResultado(Array.from(storeDef.datos.values()).map((v) => structuredClone(v)));
      },
      delete(clave) {
        storeDef.datos.delete(clave);
        return envolverResultado(undefined);
      },
      clear() {
        storeDef.datos.clear();
        return envolverResultado(undefined);
      },
      index(nombre) {
        const def = storeDef.indices.get(nombre);
        if (!def) throw new Error(`Índice inexistente: ${nombre}`);
        return {
          getAll(claveBuscada) {
            consultasIndice.push({ indice: nombre, clave: claveBuscada });
            const coincidencias = [];
            for (const item of storeDef.datos.values()) {
              if (item[def.keyPath] === claveBuscada) {
                coincidencias.push(structuredClone(item));
              }
            }
            return envolverResultado(coincidencias);
          }
        };
      }
    };
  }

  const indexedDBMock = {
    open(nombre, version) {
      const solicitud = {
        result: null,
        error: null,
        transaction: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null
      };

      queueMicrotask(() => {
        if (fallarApertura) {
          solicitud.error = new Error('Permiso de almacenamiento denegado.');
          if (solicitud.onerror) solicitud.onerror({ target: solicitud });
          return;
        }

        let bdInterna = bases.get(nombre);
        const versionAnterior = bdInterna ? bdInterna.version : 0;
        if (!bdInterna) {
          bdInterna = { version: 0, stores: new Map() };
          bases.set(nombre, bdInterna);
        }

        const bdApi = {
          objectStoreNames: {
            contains: (n) => bdInterna.stores.has(n)
          },
          createObjectStore(n, { keyPath }) {
            const def = crearStore(keyPath);
            bdInterna.stores.set(n, def);
            return crearObjectStoreApi(def);
          },
          transaction(nombres) {
            const lista = Array.isArray(nombres) ? nombres : [nombres];
            const tx = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              error: null,
              objectStore(n) {
                if (!lista.includes(n) || !bdInterna.stores.has(n)) {
                  throw new Error(`Almacén no incluido en la transacción: ${n}`);
                }
                return crearObjectStoreApi(bdInterna.stores.get(n));
              }
            };
            // Completa la transacción después de que corran las microtareas pendientes.
            setTimeout(() => {
              if (tx.oncomplete) tx.oncomplete({ target: tx });
            }, 0);
            return tx;
          },
          close() {}
        };

        solicitud.result = bdApi;
        if (versionAnterior < version) {
          bdInterna.version = version;
          solicitud.transaction = bdApi.transaction(Array.from(bdInterna.stores.keys()));
          if (solicitud.onupgradeneeded) {
            solicitud.onupgradeneeded({ oldVersion: versionAnterior, newVersion: version });
          }
        }
        if (solicitud.onsuccess) {
          solicitud.onsuccess({ target: solicitud });
        }
      });

      return solicitud;
    }
  };

  return { indexedDBMock, consultasIndice, bases };
}

describe('almacen.js — operaciones de IndexedDB', () => {
  const originalIndexedDB = globalThis.indexedDB;
  let entorno;

  beforeEach(async () => {
    await cerrarBaseDatos();
    entorno = crearIndexedDbEnMemoria();
    globalThis.indexedDB = entorno.indexedDBMock;
  });

  afterEach(async () => {
    await cerrarBaseDatos();
    globalThis.indexedDB = originalIndexedDB;
  });

  it('inicializa el esquema, siembra categorías predeterminadas y realiza CRUD de movimientos', async () => {
    const inicial = await obtenerTodo();
    assert.ok(inicial.categorias.length >= 11);
    assert.equal(inicial.movimientos.length, 0);

    const mov = {
      id: 'mov-1',
      montoCentavos: 25000,
      tipo: 'gasto',
      categoriaId: 'cat-alimentacion',
      fecha: '2026-03-10',
      nota: 'Supermercado',
      ejemplo: false
    };
    await guardarMovimiento(mov);

    const trasGuardar = await obtenerTodo();
    assert.equal(trasGuardar.movimientos.length, 1);
    assert.equal(trasGuardar.movimientos[0].nota, 'Supermercado');

    await eliminarMovimiento('mov-1');
    const trasEliminar = await obtenerTodo();
    assert.equal(trasEliminar.movimientos.length, 0);
  });

  it('al eliminar una categoría "ambos" consulta el índice por_categoria y separa gastos e ingresos', async () => {
    await obtenerTodo();
    await guardarCategoria({
      id: 'cat-mixta',
      nombre: 'Mixta',
      icono: '🔄',
      color: '#0f766e',
      tipo: 'ambos',
      presupuestoCentavos: 0
    });
    await guardarMovimiento({
      id: 'm-gasto',
      montoCentavos: 5000,
      tipo: 'gasto',
      categoriaId: 'cat-mixta',
      fecha: '2026-03-01',
      nota: 'Gasto mixto',
      ejemplo: false
    });
    await guardarMovimiento({
      id: 'm-ingreso',
      montoCentavos: 15000,
      tipo: 'ingreso',
      categoriaId: 'cat-mixta',
      fecha: '2026-03-02',
      nota: 'Ingreso mixto',
      ejemplo: false
    });
    await guardarRecurrente({
      id: 'r-ingreso',
      nota: 'Bono mixto',
      montoCentavos: 10000,
      tipo: 'ingreso',
      categoriaId: 'cat-mixta',
      diaDelMes: 15,
      fechaInicio: '2026-03-01',
      activo: true,
      periodosGenerados: []
    });

    const antes = await obtenerTodo();
    const destinos = resolverDestinosEliminacionCategoria('cat-mixta', antes.categorias);
    await eliminarCategoriaYReasignar('cat-mixta', destinos);

    // Verifica que se consultó el índice por_categoria
    assert.ok(
      entorno.consultasIndice.some((c) => c.indice === 'por_categoria' && c.clave === 'cat-mixta'),
      'Debe usar el índice por_categoria al reasignar movimientos'
    );

    const despues = await obtenerTodo();
    const mapaCat = new Map(despues.categorias.map((c) => [c.id, c]));
    assert.equal(mapaCat.has('cat-mixta'), false);

    const movGasto = despues.movimientos.find((m) => m.id === 'm-gasto');
    const movIngreso = despues.movimientos.find((m) => m.id === 'm-ingreso');
    const recIngreso = despues.recurrentes.find((r) => r.id === 'r-ingreso');

    assert.equal(mapaCat.get(movGasto.categoriaId).tipo, 'gasto');
    assert.equal(mapaCat.get(movIngreso.categoriaId).tipo, 'ingreso');
    assert.equal(mapaCat.get(recIngreso.categoriaId).tipo, 'ingreso');
  });

  it('al borrar datos de ejemplo conserva presupuestos modificados por el usuario y revierte los intactos', async () => {
    await obtenerTodo();
    const ejemplo = generarDatosEjemplo('2026-03-20');
    await guardarDatosEjemplo(ejemplo);

    // El usuario modifica el presupuesto de cat-alimentacion (que el ejemplo puso en 450000)
    const cargado = await obtenerTodo();
    const catAlim = cargado.categorias.find((c) => c.id === 'cat-alimentacion');
    assert.equal(catAlim.presupuestoCentavos, 450000);
    await guardarCategoria({ ...catAlim, presupuestoCentavos: 600000 });

    // El usuario añade un movimiento propio
    await guardarMovimiento({
      id: 'mov-propio',
      montoCentavos: 12000,
      tipo: 'gasto',
      categoriaId: 'cat-alimentacion',
      fecha: '2026-03-20',
      nota: 'Registro propio',
      ejemplo: false
    });

    await borrarDatosEjemplo();
    const trasBorrar = await obtenerTodo();

    // Solo queda el movimiento propio
    assert.equal(trasBorrar.movimientos.length, 1);
    assert.equal(trasBorrar.movimientos[0].id, 'mov-propio');

    // El presupuesto modificado por el usuario se conserva en 600000
    assert.equal(
      trasBorrar.categorias.find((c) => c.id === 'cat-alimentacion').presupuestoCentavos,
      600000
    );
    // Un presupuesto de ejemplo no tocado (cat-transporte) sí vuelve a 0
    assert.equal(
      trasBorrar.categorias.find((c) => c.id === 'cat-transporte').presupuestoCentavos,
      0
    );
  });

  it('restaurar un respaldo JSON limpia la marca de presupuestos de ejemplo', async () => {
    await obtenerTodo();
    const ejemplo = generarDatosEjemplo('2026-03-20');
    await guardarDatosEjemplo(ejemplo);

    // Se restaura un respaldo propio que casualmente tiene el mismo monto 150000 en cat-transporte
    const respaldo = {
      categorias: [
        { id: 'cat-transporte', nombre: 'Transporte', icono: '🚌', color: '#0284c7', tipo: 'gasto', presupuestoCentavos: 150000 }
      ],
      movimientos: [
        { id: 'm-ej', montoCentavos: 1000, tipo: 'gasto', categoriaId: 'cat-transporte', fecha: '2026-03-01', nota: 'x', ejemplo: true }
      ],
      recurrentes: []
    };
    await restaurarRespaldoJson(respaldo);

    // Aunque después se borren registros marcados como ejemplo, el presupuesto restaurado no se toca
    await borrarDatosEjemplo();
    const final = await obtenerTodo();
    assert.equal(final.categorias[0].presupuestoCentavos, 150000);

    await borrarTodosLosDatos();
    const limpio = await obtenerTodo();
    assert.equal(limpio.movimientos.length, 0);
    assert.ok(limpio.categorias.length >= 11);
  });

  it('propaga errores de apertura de IndexedDB para que la app los muestre al usuario', async () => {
    await cerrarBaseDatos();
    const fallo = crearIndexedDbEnMemoria({ fallarApertura: true });
    globalThis.indexedDB = fallo.indexedDBMock;

    await assert.rejects(() => abrirBaseDatos(), /Permiso de almacenamiento denegado/);
  });
});
