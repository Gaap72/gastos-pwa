// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Exportación e importación de archivos CSV conforme a RFC 4180.
 * Incluye protección contra inyección de fórmulas en hojas de cálculo (Excel/Calc)
 * anteponiendo apóstrofo (') a celdas que comienzan con =, +, -, @ (o control/espacios previos),
 * y lo revierte limpiamente al reimportar.
 */

import { centavosADecimal, esFechaValida, parsearMontoACentavos } from './formato.js';
import { NOMBRES_CATEGORIAS_PREDETERMINADAS, obtenerNombreCategoria, t } from './i18n.js';
import {
  MAX_CATEGORIAS,
  MAX_LONGITUD_NOMBRE_CATEGORIA,
  MAX_LONGITUD_NOTA,
  MAX_MOVIMIENTOS,
  generarId,
  normalizarTextoBusqueda
} from './logica.js';

export const ENCABEZADOS_CSV = Object.freeze(['fecha', 'tipo', 'categoria', 'monto', 'nota']);
export const MAX_BYTES_CSV = 5 * 1024 * 1024; // 5 MB
export const MAX_FILAS_CSV = 10_000;

const PATRON_FORMULA_PELIGROSA = /^[\t\r ]*[=+\-@]|^[\t\r]/;

/**
 * Neutraliza valores que podrían interpretarse como fórmulas al abrir el CSV en Excel.
 */
export function sanitizarCeldaFormula(valor) {
  const texto = String(valor ?? '');
  if (!texto) return '';
  if (PATRON_FORMULA_PELIGROSA.test(texto)) {
    return `'${texto}`;
  }
  return texto;
}

/**
 * Revierte el apóstrofo protector añadido por sanitizarCeldaFormula cuando precede
 * a una secuencia que activa protección de fórmulas, preservando la ida y vuelta.
 */
export function desanitizarCeldaFormula(valor) {
  const texto = String(valor ?? '');
  if (texto.startsWith("'") && PATRON_FORMULA_PELIGROSA.test(texto.slice(1))) {
    return texto.slice(1);
  }
  return texto;
}

/**
 * Escapa un campo CSV siguiendo RFC 4180 tras aplicar protección de fórmulas.
 */
export function escaparCampoCsv(valor, { protegerFormula = true } = {}) {
  const limpio = protegerFormula ? sanitizarCeldaFormula(valor) : String(valor ?? '');
  if (/[",\r\n]/.test(limpio)) {
    return `"${limpio.replace(/"/g, '""')}"`;
  }
  return limpio;
}

/**
 * Exporta una lista de movimientos a texto CSV con saltos CRLF.
 */
export function exportarMovimientosCsv(movimientos, mapaCategorias = new Map(), idioma = 'es') {
  const lineas = [ENCABEZADOS_CSV.join(',')];

  for (const mov of movimientos) {
    const cat = mapaCategorias.get(mov.categoriaId);
    const nombreCategoria = obtenerNombreCategoria(cat, idioma);
    const montoDecimal = centavosADecimal(mov.montoCentavos);

    const fila = [
      escaparCampoCsv(mov.fecha),
      escaparCampoCsv(mov.tipo),
      escaparCampoCsv(nombreCategoria),
      escaparCampoCsv(montoDecimal, { protegerFormula: false }),
      escaparCampoCsv(mov.nota || '')
    ];

    lineas.push(fila.join(','));
  }

  return lineas.join('\r\n');
}

/**
 * Analizador CSV (RFC 4180) por máquina de estados.
 * Soporta comillas escapadas (""), comas y saltos de línea dentro de campos entrecomillados.
 * Lanza Error si el CSV está mal formado (comillas sin cerrar o caracteres inválidos tras cierre).
 */
export function parsearCsvCrudo(texto, idioma = 'es') {
  if (typeof texto !== 'string') {
    throw new TypeError(t(idioma, 'errorCsvTipo'));
  }

  // Elimina BOM UTF-8 si existe.
  const entrada = texto.startsWith('\uFEFF') ? texto.slice(1) : texto;
  if (entrada.trim() === '') return [];

  const filas = [];
  let filaActual = [];
  let campoActual = '';
  let enComillas = false;
  let recienCerrada = false;

  for (let i = 0; i < entrada.length; i++) {
    const ch = entrada[i];
    const siguiente = entrada[i + 1];

    if (enComillas) {
      if (ch === '"') {
        if (siguiente === '"') {
          campoActual += '"';
          i += 1;
        } else {
          enComillas = false;
          recienCerrada = true;
        }
      } else {
        campoActual += ch;
      }
      continue;
    }

    if (recienCerrada) {
      if (ch === ',') {
        filaActual.push(campoActual);
        campoActual = '';
        recienCerrada = false;
      } else if (ch === '\r' && siguiente === '\n') {
        filaActual.push(campoActual);
        filas.push(filaActual);
        filaActual = [];
        campoActual = '';
        recienCerrada = false;
        i += 1;
      } else if (ch === '\n' || ch === '\r') {
        filaActual.push(campoActual);
        filas.push(filaActual);
        filaActual = [];
        campoActual = '';
        recienCerrada = false;
      } else {
        throw new Error(t(idioma, 'errorCsvComillaCierre', { ch }));
      }
      continue;
    }

    if (ch === '"') {
      if (campoActual.length > 0) {
        throw new Error(t(idioma, 'errorCsvComillaInesperada'));
      }
      enComillas = true;
    } else if (ch === ',') {
      filaActual.push(campoActual);
      campoActual = '';
    } else if (ch === '\r' && siguiente === '\n') {
      filaActual.push(campoActual);
      filas.push(filaActual);
      filaActual = [];
      campoActual = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      filaActual.push(campoActual);
      filas.push(filaActual);
      filaActual = [];
      campoActual = '';
    } else {
      campoActual += ch;
    }
  }

  if (enComillas) {
    throw new Error(t(idioma, 'errorCsvComillaSinCerrar'));
  }

  // Agrega la última fila si contiene datos (ignora línea final vacía tras salto de línea).
  if (campoActual.length > 0 || filaActual.length > 0 || recienCerrada) {
    filaActual.push(campoActual);
    filas.push(filaActual);
  }

  return filas;
}

function normalizarTipoCsv(valor) {
  const limpio = String(valor ?? '').trim().toLowerCase();
  if (limpio === 'gasto' || limpio === 'expense') return 'gasto';
  if (limpio === 'ingreso' || limpio === 'income') return 'ingreso';
  return null;
}

function buscarColumna(encabezados, nombres) {
  for (const nombre of nombres) {
    const idx = encabezados.indexOf(nombre);
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Importa y valida movimientos desde texto CSV.
 * Empareja categorías por nombre (sin distinguir mayúsculas ni acentos) y crea las faltantes
 * respetando los límites globales de categorías y movimientos.
 */
export function importarMovimientosCsv(texto, opciones = {}) {
  const {
    categoriasExistentes = [],
    maxBytes = MAX_BYTES_CSV,
    maxFilas = MAX_FILAS_CSV,
    maxCategorias = MAX_CATEGORIAS,
    maxMovimientosTotales = MAX_MOVIMIENTOS,
    movimientosExistentesCount = 0,
    idioma = 'es',
    generarNuevoId = (prefijo) => generarId(prefijo)
  } = opciones;

  if (typeof texto !== 'string') {
    return { movimientos: [], categoriasNuevas: [], errores: [t(idioma, 'errorArchivoInvalido')], totalFilas: 0 };
  }

  const bytes = new TextEncoder().encode(texto).byteLength;
  if (bytes > maxBytes) {
    return {
      movimientos: [],
      categoriasNuevas: [],
      errores: [t(idioma, 'errorCsvTamano', { mb: Math.round(maxBytes / (1024 * 1024)) })],
      totalFilas: 0
    };
  }

  let filas;
  try {
    filas = parsearCsvCrudo(texto, idioma);
  } catch (err) {
    return {
      movimientos: [],
      categoriasNuevas: [],
      errores: [err.message],
      totalFilas: 0
    };
  }

  if (filas.length < 2) {
    return {
      movimientos: [],
      categoriasNuevas: [],
      errores: [t(idioma, 'errorCsvSinRegistros')],
      totalFilas: 0
    };
  }

  const filasDatos = filas.slice(1).filter((f) => f.some((c) => c.trim() !== ''));
  if (filasDatos.length > maxFilas) {
    return {
      movimientos: [],
      categoriasNuevas: [],
      errores: [t(idioma, 'errorCsvLimiteFilas', { max: maxFilas })],
      totalFilas: filasDatos.length
    };
  }

  // Normaliza encabezados ignorando acentos (ej. "Categoría" -> "categoria") y acepta alias en inglés.
  const encabezados = filas[0].map((h) => normalizarTextoBusqueda(h));
  const idxFecha = buscarColumna(encabezados, ['fecha', 'date']);
  const idxTipo = buscarColumna(encabezados, ['tipo', 'type']);
  const idxCategoria = buscarColumna(encabezados, ['categoria', 'category']);
  const idxMonto = buscarColumna(encabezados, ['monto', 'amount']);
  const idxNota = buscarColumna(encabezados, ['nota', 'note']);

  if (idxFecha === -1 || idxTipo === -1 || idxMonto === -1) {
    return {
      movimientos: [],
      categoriasNuevas: [],
      errores: [t(idioma, 'errorCsvColumnas')],
      totalFilas: filasDatos.length
    };
  }

  const mapaPorNombre = new Map();
  for (const cat of categoriasExistentes) {
    mapaPorNombre.set(normalizarTextoBusqueda(cat.nombre), cat);
    const pred = NOMBRES_CATEGORIAS_PREDETERMINADAS[cat.id];
    if (pred && (cat.nombre === pred.es || cat.nombre === pred.en)) {
      mapaPorNombre.set(normalizarTextoBusqueda(pred.es), cat);
      mapaPorNombre.set(normalizarTextoBusqueda(pred.en), cat);
    }
  }

  const categoriasNuevas = [];
  const movimientos = [];
  const errores = [];

  filasDatos.forEach((fila, indice) => {
    const numLinea = indice + 2;
    const fecha = (fila[idxFecha] ?? '').trim();
    const tipo = normalizarTipoCsv(fila[idxTipo]);
    const montoCentavos = parsearMontoACentavos(fila[idxMonto] ?? '');
    const nombreCatRaw = idxCategoria !== -1 ? desanitizarCeldaFormula((fila[idxCategoria] ?? '').trim()) : '';
    const notaRaw = idxNota !== -1 ? desanitizarCeldaFormula(fila[idxNota] ?? '') : '';

    if (!esFechaValida(fecha)) {
      errores.push(t(idioma, 'errorCsvFilaFecha', { linea: numLinea, valor: fecha }));
      return;
    }
    if (!tipo) {
      errores.push(t(idioma, 'errorCsvFilaTipo', { linea: numLinea, valor: fila[idxTipo] ?? '' }));
      return;
    }
    if (montoCentavos === null) {
      errores.push(t(idioma, 'errorCsvFilaMonto', { linea: numLinea, valor: fila[idxMonto] ?? '' }));
      return;
    }

    if (movimientosExistentesCount + movimientos.length >= maxMovimientosTotales) {
      errores.push(t(idioma, 'errorCsvFilaLimiteMovimientos', { linea: numLinea, max: maxMovimientosTotales }));
      return;
    }

    const fallbackNombre = tipo === 'ingreso'
      ? NOMBRES_CATEGORIAS_PREDETERMINADAS['cat-otros-ingreso'][idioma === 'en' ? 'en' : 'es']
      : NOMBRES_CATEGORIAS_PREDETERMINADAS['cat-otros-gasto'][idioma === 'en' ? 'en' : 'es'];
    const nombreCategoria = (nombreCatRaw || fallbackNombre).slice(0, MAX_LONGITUD_NOMBRE_CATEGORIA);
    const claveCat = normalizarTextoBusqueda(nombreCategoria);

    let categoria = mapaPorNombre.get(claveCat);
    if (!categoria) {
      if (categoriasExistentes.length + categoriasNuevas.length >= maxCategorias) {
        errores.push(t(idioma, 'errorCsvFilaLimiteCategorias', { linea: numLinea, max: maxCategorias }));
        return;
      }
      categoria = {
        id: generarNuevoId('cat'),
        nombre: nombreCategoria,
        icono: tipo === 'ingreso' ? '✨' : '🏷️',
        color: tipo === 'ingreso' ? '#059669' : '#64748b',
        tipo,
        presupuestoCentavos: 0
      };
      mapaPorNombre.set(claveCat, categoria);
      categoriasNuevas.push(categoria);
    }

    movimientos.push({
      id: generarNuevoId('mov'),
      montoCentavos,
      tipo,
      categoriaId: categoria.id,
      fecha,
      nota: notaRaw.slice(0, MAX_LONGITUD_NOTA),
      ejemplo: false,
      creadoEn: new Date().toISOString()
    });
  });

  return {
    movimientos,
    categoriasNuevas,
    errores,
    totalFilas: filasDatos.length
  };
}
