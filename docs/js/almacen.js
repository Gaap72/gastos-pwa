// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Capa de persistencia local sobre IndexedDB con promesas y esquema versionado.
 * Todos los datos permanecen únicamente en el navegador del usuario.
 */

import { t } from './i18n.js';
import {
  MAX_CATEGORIAS,
  MAX_MOVIMIENTOS,
  MAX_RECURRENTES,
  clonarCategoriasPredeterminadas,
  validarCategoria,
  validarMovimiento,
  validarRecurrente
} from './logica.js';

export const NOMBRE_BD = 'gastos-pwa-bd';
export const VERSION_BD = 1;
export const VERSION_RESPALDO = 1;

const CLAVE_PRESUPUESTOS_EJEMPLO = 'presupuestosEjemploValores';

let promesaBd = null;

function envolverSolicitud(solicitud) {
  return new Promise((resolve, reject) => {
    solicitud.onsuccess = () => resolve(solicitud.result);
    solicitud.onerror = () => reject(solicitud.error || new Error('Error en operación de IndexedDB.'));
  });
}

function esperarTransaccion(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Error en transacción de IndexedDB.'));
    tx.onabort = () => reject(tx.error || new Error('Transacción abortada en IndexedDB.'));
  });
}

/**
 * Aplica migraciones incrementales de esquema según la versión anterior.
 */
function ejecutarMigraciones(bd, _tx, versionAnterior) {
  if (versionAnterior < 1) {
    if (!bd.objectStoreNames.contains('categorias')) {
      bd.createObjectStore('categorias', { keyPath: 'id' });
    }
    if (!bd.objectStoreNames.contains('movimientos')) {
      const almacenMov = bd.createObjectStore('movimientos', { keyPath: 'id' });
      almacenMov.createIndex('por_categoria', 'categoriaId', { unique: false });
    }
    if (!bd.objectStoreNames.contains('recurrentes')) {
      bd.createObjectStore('recurrentes', { keyPath: 'id' });
    }
    if (!bd.objectStoreNames.contains('metadatos')) {
      bd.createObjectStore('metadatos', { keyPath: 'clave' });
    }
  }
}

export function abrirBaseDatos() {
  if (promesaBd) return promesaBd;

  promesaBd = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      promesaBd = null;
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }

    const solicitud = indexedDB.open(NOMBRE_BD, VERSION_BD);

    solicitud.onupgradeneeded = (evento) => {
      const bd = solicitud.result;
      ejecutarMigraciones(bd, solicitud.transaction, evento.oldVersion);
    };

    solicitud.onsuccess = () => {
      const bd = solicitud.result;
      bd.onversionchange = () => {
        bd.close();
        promesaBd = null;
      };
      resolve(bd);
    };

    solicitud.onerror = () => {
      promesaBd = null;
      reject(solicitud.error || new Error('No se pudo abrir IndexedDB.'));
    };
  });

  return promesaBd;
}

export async function cerrarBaseDatos() {
  if (!promesaBd) return;
  try {
    const bd = await promesaBd;
    if (bd && typeof bd.close === 'function') bd.close();
  } catch {
    // Ignora errores al cerrar si la apertura falló.
  } finally {
    promesaBd = null;
  }
}

export async function obtenerTodo() {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['categorias', 'movimientos', 'recurrentes', 'metadatos'], 'readonly');

  const [categorias, movimientos, recurrentes, metadatosLista] = await Promise.all([
    envolverSolicitud(tx.objectStore('categorias').getAll()),
    envolverSolicitud(tx.objectStore('movimientos').getAll()),
    envolverSolicitud(tx.objectStore('recurrentes').getAll()),
    envolverSolicitud(tx.objectStore('metadatos').getAll())
  ]);

  const preferencias = {};
  for (const item of metadatosLista) {
    preferencias[item.clave] = item.valor;
  }

  if (categorias.length === 0) {
    const iniciales = clonarCategoriasPredeterminadas();
    const txSeed = bd.transaction(['categorias'], 'readwrite');
    const store = txSeed.objectStore('categorias');
    for (const cat of iniciales) {
      store.put(cat);
    }
    await esperarTransaccion(txSeed);
    return { categorias: iniciales, movimientos, recurrentes, preferencias };
  }

  return { categorias, movimientos, recurrentes, preferencias };
}

export async function guardarMovimiento(mov) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['movimientos'], 'readwrite');
  tx.objectStore('movimientos').put(mov);
  await esperarTransaccion(tx);
}

export async function guardarVariosMovimientos(lista, categoriasNuevas = []) {
  const bd = await abrirBaseDatos();
  const tiendas = categoriasNuevas.length > 0 ? ['movimientos', 'categorias'] : ['movimientos'];
  const tx = bd.transaction(tiendas, 'readwrite');

  if (categoriasNuevas.length > 0) {
    const storeCat = tx.objectStore('categorias');
    for (const cat of categoriasNuevas) {
      storeCat.put(cat);
    }
  }

  const storeMov = tx.objectStore('movimientos');
  for (const mov of lista) {
    storeMov.put(mov);
  }
  await esperarTransaccion(tx);
}

export async function eliminarMovimiento(id) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['movimientos'], 'readwrite');
  tx.objectStore('movimientos').delete(id);
  await esperarTransaccion(tx);
}

export async function guardarCategoria(cat) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['categorias'], 'readwrite');
  tx.objectStore('categorias').put(cat);
  await esperarTransaccion(tx);
}

/**
 * Elimina una categoría y reasigna sus movimientos y reglas recurrentes según su tipo
 * ('gasto' o 'ingreso'), consultando únicamente los movimientos afectados mediante el índice por_categoria.
 */
export async function eliminarCategoriaYReasignar(idEliminar, destinos) {
  const destinoGasto = typeof destinos === 'string' ? destinos : destinos.gasto;
  const destinoIngreso = typeof destinos === 'string' ? destinos : destinos.ingreso;

  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['categorias', 'movimientos', 'recurrentes'], 'readwrite');
  const storeCat = tx.objectStore('categorias');
  const storeMov = tx.objectStore('movimientos');
  const storeRec = tx.objectStore('recurrentes');

  const consultaMovs = storeMov.indexNames.contains('por_categoria')
    ? storeMov.index('por_categoria').getAll(idEliminar)
    : storeMov.getAll();

  const [movimientos, recurrentes] = await Promise.all([
    envolverSolicitud(consultaMovs),
    envolverSolicitud(storeRec.getAll())
  ]);

  for (const mov of movimientos) {
    if (mov.categoriaId === idEliminar) {
      const idDestino = mov.tipo === 'ingreso' ? destinoIngreso : destinoGasto;
      storeMov.put({ ...mov, categoriaId: idDestino });
    }
  }

  for (const rec of recurrentes) {
    if (rec.categoriaId === idEliminar) {
      const idDestino = rec.tipo === 'ingreso' ? destinoIngreso : destinoGasto;
      storeRec.put({ ...rec, categoriaId: idDestino });
    }
  }

  storeCat.delete(idEliminar);
  await esperarTransaccion(tx);
}

export async function guardarRecurrente(rec) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['recurrentes'], 'readwrite');
  tx.objectStore('recurrentes').put(rec);
  await esperarTransaccion(tx);
}

export async function guardarRecurrentesYMovimientos(recurrentes, nuevosMovimientos) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['recurrentes', 'movimientos'], 'readwrite');
  const storeRec = tx.objectStore('recurrentes');
  const storeMov = tx.objectStore('movimientos');

  for (const rec of recurrentes) {
    storeRec.put(rec);
  }
  for (const mov of nuevosMovimientos) {
    storeMov.put(mov);
  }
  await esperarTransaccion(tx);
}

export async function eliminarRecurrente(id) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['recurrentes'], 'readwrite');
  tx.objectStore('recurrentes').delete(id);
  await esperarTransaccion(tx);
}

export async function guardarPreferencia(clave, valor) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['metadatos'], 'readwrite');
  tx.objectStore('metadatos').put({ clave, valor });
  await esperarTransaccion(tx);
}

export async function guardarDatosEjemplo({ movimientos, recurrentes, presupuestosEjemplo }) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['categorias', 'movimientos', 'recurrentes', 'metadatos'], 'readwrite');
  const storeCat = tx.objectStore('categorias');
  const storeMov = tx.objectStore('movimientos');
  const storeRec = tx.objectStore('recurrentes');
  const storeMeta = tx.objectStore('metadatos');

  const categoriasActuales = await envolverSolicitud(storeCat.getAll());
  const mapaCat = new Map(categoriasActuales.map((c) => [c.id, c]));

  // Garantiza que existan las categorías base referenciadas por el ejemplo.
  for (const base of clonarCategoriasPredeterminadas()) {
    if (!mapaCat.has(base.id)) {
      mapaCat.set(base.id, base);
      storeCat.put(base);
    }
  }

  // Aplica presupuestos de ejemplo solo en categorías sin presupuesto previo y guarda el monto exacto aplicado.
  const presupuestosAplicados = {};
  for (const [catId, limite] of Object.entries(presupuestosEjemplo || {})) {
    const cat = mapaCat.get(catId);
    if (cat && (!cat.presupuestoCentavos || cat.presupuestoCentavos === 0)) {
      storeCat.put({ ...cat, presupuestoCentavos: limite });
      presupuestosAplicados[catId] = limite;
    }
  }

  for (const rec of recurrentes) {
    storeRec.put(rec);
  }
  for (const mov of movimientos) {
    storeMov.put(mov);
  }
  storeMeta.put({ clave: CLAVE_PRESUPUESTOS_EJEMPLO, valor: presupuestosAplicados });

  await esperarTransaccion(tx);
}

export async function borrarDatosEjemplo() {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['categorias', 'movimientos', 'recurrentes', 'metadatos'], 'readwrite');
  const storeCat = tx.objectStore('categorias');
  const storeMov = tx.objectStore('movimientos');
  const storeRec = tx.objectStore('recurrentes');
  const storeMeta = tx.objectStore('metadatos');

  const [movimientos, recurrentes, metaPresupuestos] = await Promise.all([
    envolverSolicitud(storeMov.getAll()),
    envolverSolicitud(storeRec.getAll()),
    envolverSolicitud(storeMeta.get(CLAVE_PRESUPUESTOS_EJEMPLO))
  ]);

  for (const mov of movimientos) {
    if (mov.ejemplo) storeMov.delete(mov.id);
  }
  for (const rec of recurrentes) {
    if (rec.ejemplo) storeRec.delete(rec.id);
  }

  // Revierte un presupuesto de ejemplo únicamente si aún conserva el monto exacto del ejemplo.
  const mapaValores = metaPresupuestos?.valor;
  if (mapaValores && typeof mapaValores === 'object' && !Array.isArray(mapaValores)) {
    for (const [catId, montoEjemplo] of Object.entries(mapaValores)) {
      const cat = await envolverSolicitud(storeCat.get(catId));
      if (cat && cat.presupuestoCentavos === montoEjemplo) {
        storeCat.put({ ...cat, presupuestoCentavos: 0 });
      }
    }
  }
  storeMeta.delete(CLAVE_PRESUPUESTOS_EJEMPLO);
  storeMeta.delete('presupuestosEjemploIds');

  await esperarTransaccion(tx);
}

export async function borrarTodosLosDatos() {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['categorias', 'movimientos', 'recurrentes', 'metadatos'], 'readwrite');
  tx.objectStore('categorias').clear();
  tx.objectStore('movimientos').clear();
  tx.objectStore('recurrentes').clear();
  tx.objectStore('metadatos').clear();

  const storeCat = tx.objectStore('categorias');
  for (const cat of clonarCategoriasPredeterminadas()) {
    storeCat.put(cat);
  }

  await esperarTransaccion(tx);
}

/**
 * Valida una copia de seguridad JSON completa antes de escribirla en IndexedDB.
 */
export function validarRespaldoJson(objeto, idioma = 'es') {
  if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) {
    return { valido: false, error: t(idioma, 'errorRespaldoEstructura') };
  }
  if (objeto.aplicacion !== 'gastos-pwa' || typeof objeto.version !== 'number') {
    return { valido: false, error: t(idioma, 'errorRespaldoAplicacion') };
  }
  if (!Array.isArray(objeto.categorias) || !Array.isArray(objeto.movimientos)) {
    return { valido: false, error: t(idioma, 'errorRespaldoColecciones') };
  }

  const recurrentesRaw = Array.isArray(objeto.recurrentes) ? objeto.recurrentes : [];
  if (
    objeto.categorias.length > MAX_CATEGORIAS ||
    objeto.movimientos.length > MAX_MOVIMIENTOS ||
    recurrentesRaw.length > MAX_RECURRENTES
  ) {
    return { valido: false, error: t(idioma, 'errorRespaldoLimites') };
  }

  const categorias = [];
  const idsCat = new Set();
  for (const c of objeto.categorias) {
    const res = validarCategoria(c, idioma);
    if (!res.valido) return { valido: false, error: t(idioma, 'errorRespaldoCategoria', { detalle: res.errores[0] }) };
    if (!idsCat.has(res.datos.id)) {
      idsCat.add(res.datos.id);
      categorias.push(res.datos);
    }
  }

  if (categorias.length === 0) {
    for (const base of clonarCategoriasPredeterminadas()) {
      idsCat.add(base.id);
      categorias.push(base);
    }
  }

  const fallbackCatId = categorias[0].id;

  const movimientos = [];
  for (const m of objeto.movimientos) {
    const res = validarMovimiento(m, idioma);
    if (!res.valido) return { valido: false, error: t(idioma, 'errorRespaldoMovimiento', { detalle: res.errores[0] }) };
    if (!idsCat.has(res.datos.categoriaId)) {
      res.datos.categoriaId = fallbackCatId;
    }
    movimientos.push(res.datos);
  }

  const recurrentes = [];
  for (const r of recurrentesRaw) {
    const res = validarRecurrente(r, idioma);
    if (!res.valido) return { valido: false, error: t(idioma, 'errorRespaldoRecurrente', { detalle: res.errores[0] }) };
    if (!idsCat.has(res.datos.categoriaId)) {
      res.datos.categoriaId = fallbackCatId;
    }
    recurrentes.push(res.datos);
  }

  return {
    valido: true,
    datos: { categorias, movimientos, recurrentes }
  };
}

export async function restaurarRespaldoJson(datosValidados) {
  const bd = await abrirBaseDatos();
  const tx = bd.transaction(['categorias', 'movimientos', 'recurrentes', 'metadatos'], 'readwrite');
  const storeCat = tx.objectStore('categorias');
  const storeMov = tx.objectStore('movimientos');
  const storeRec = tx.objectStore('recurrentes');
  const storeMeta = tx.objectStore('metadatos');

  storeCat.clear();
  storeMov.clear();
  storeRec.clear();
  // Limpia la marca de presupuestos de ejemplo para no alterar los del respaldo restaurado.
  storeMeta.delete(CLAVE_PRESUPUESTOS_EJEMPLO);
  storeMeta.delete('presupuestosEjemploIds');

  for (const cat of datosValidados.categorias) storeCat.put(cat);
  for (const mov of datosValidados.movimientos) storeMov.put(mov);
  for (const rec of datosValidados.recurrentes) storeRec.put(rec);

  await esperarTransaccion(tx);
}

export function crearObjetoRespaldo({ categorias, movimientos, recurrentes }) {
  return {
    aplicacion: 'gastos-pwa',
    version: VERSION_RESPALDO,
    exportadoEn: new Date().toISOString(),
    categorias,
    movimientos,
    recurrentes
  };
}
