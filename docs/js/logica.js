// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Lógica de negocio pura para Gastos PWA.
 * Todas las cantidades monetarias se operan exclusivamente en centavos enteros.
 * Este módulo no depende del DOM ni de IndexedDB para ser 100% comprobable en Node.
 */

import {
  LIMITE_CENTAVOS,
  centavosADecimal,
  construirFechaIso,
  construirMesIso,
  desplazarMes,
  diasEnMes,
  esFechaValida,
  esMesValido,
  mesAnterior
} from './formato.js';
import { obtenerNombreCategoria, t } from './i18n.js';

export const TIPOS_MOVIMIENTO = Object.freeze(['gasto', 'ingreso']);
export const TIPOS_CATEGORIA = Object.freeze(['gasto', 'ingreso', 'ambos']);
export const MAX_LONGITUD_NOTA = 200;
export const MAX_LONGITUD_NOMBRE_CATEGORIA = 40;
export const MAX_LONGITUD_ICONO = 8;
export const MAX_CATEGORIAS = 200;
export const MAX_MOVIMIENTOS = 20_000;
export const MAX_RECURRENTES = 500;

const REGEX_COLOR_HEX = /^#[0-9a-fA-F]{6}$/;

export const CATEGORIAS_PREDETERMINADAS = Object.freeze([
  Object.freeze({ id: 'cat-alimentacion', nombre: 'Alimentación', icono: '🍽️', color: '#0f766e', tipo: 'gasto', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-transporte', nombre: 'Transporte', icono: '🚌', color: '#0284c7', tipo: 'gasto', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-vivienda', nombre: 'Vivienda', icono: '🏠', color: '#7c3aed', tipo: 'gasto', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-servicios', nombre: 'Servicios', icono: '💡', color: '#d97706', tipo: 'gasto', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-salud', nombre: 'Salud', icono: '🩺', color: '#dc2626', tipo: 'gasto', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-entretenimiento', nombre: 'Entretenimiento', icono: '🎬', color: '#db2777', tipo: 'gasto', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-educacion', nombre: 'Educación', icono: '📚', color: '#2563eb', tipo: 'gasto', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-otros-gasto', nombre: 'Otros gastos', icono: '📦', color: '#64748b', tipo: 'gasto', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-salario', nombre: 'Salario', icono: '💼', color: '#15803d', tipo: 'ingreso', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-freelance', nombre: 'Proyectos', icono: '💻', color: '#059669', tipo: 'ingreso', presupuestoCentavos: 0 }),
  Object.freeze({ id: 'cat-otros-ingreso', nombre: 'Otros ingresos', icono: '✨', color: '#0d9488', tipo: 'ingreso', presupuestoCentavos: 0 })
]);

export function clonarCategoriasPredeterminadas() {
  return CATEGORIAS_PREDETERMINADAS.map((c) => ({ ...c }));
}

export function normalizarTextoBusqueda(texto) {
  if (typeof texto !== 'string') return '';
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Valida y normaliza un movimiento antes de guardarlo.
 * Devuelve { valido, datos, errores }.
 */
export function validarMovimiento(mov, idioma = 'es') {
  const errores = [];
  if (!mov || typeof mov !== 'object') {
    return { valido: false, datos: null, errores: [t(idioma, 'errorMovimientoInvalido')] };
  }

  if (!Number.isSafeInteger(mov.montoCentavos) || mov.montoCentavos <= 0 || mov.montoCentavos > LIMITE_CENTAVOS) {
    errores.push(t(idioma, 'errorMonto'));
  }

  if (!TIPOS_MOVIMIENTO.includes(mov.tipo)) {
    errores.push(t(idioma, 'errorTipoMovimiento'));
  }

  if (!esFechaValida(mov.fecha)) {
    errores.push(t(idioma, 'errorFecha'));
  }

  const categoriaId = typeof mov.categoriaId === 'string' ? mov.categoriaId.trim() : '';
  if (!categoriaId) {
    errores.push(t(idioma, 'errorCategoriaRequerida'));
  }

  const nota = typeof mov.nota === 'string' ? mov.nota.trim().slice(0, MAX_LONGITUD_NOTA) : '';

  if (errores.length > 0) {
    return { valido: false, datos: null, errores };
  }

  const datos = {
    id: typeof mov.id === 'string' && mov.id.trim() ? mov.id.trim() : generarId('mov'),
    montoCentavos: mov.montoCentavos,
    tipo: mov.tipo,
    categoriaId,
    fecha: mov.fecha,
    nota,
    ejemplo: Boolean(mov.ejemplo),
    creadoEn: typeof mov.creadoEn === 'string' && mov.creadoEn ? mov.creadoEn : new Date().toISOString()
  };

  if (typeof mov.recurrenteId === 'string' && mov.recurrenteId.trim()) {
    datos.recurrenteId = mov.recurrenteId.trim();
  }
  if (typeof mov.periodoRecurrente === 'string' && esMesValido(mov.periodoRecurrente)) {
    datos.periodoRecurrente = mov.periodoRecurrente;
  }

  return { valido: true, datos, errores: [] };
}

/**
 * Valida y normaliza una categoría.
 */
export function validarCategoria(cat, idioma = 'es') {
  const errores = [];
  if (!cat || typeof cat !== 'object') {
    return { valido: false, datos: null, errores: [t(idioma, 'errorCategoriaInvalida')] };
  }

  const nombre = typeof cat.nombre === 'string' ? cat.nombre.trim().slice(0, MAX_LONGITUD_NOMBRE_CATEGORIA) : '';
  if (!nombre) {
    errores.push(t(idioma, 'errorNombreCategoriaRequerido'));
  }

  const icono = typeof cat.icono === 'string' && cat.icono.trim()
    ? Array.from(cat.icono.trim()).slice(0, MAX_LONGITUD_ICONO).join('')
    : '🏷️';

  const color = typeof cat.color === 'string' && REGEX_COLOR_HEX.test(cat.color.trim())
    ? cat.color.trim().toLowerCase()
    : '#64748b';

  const tipo = TIPOS_CATEGORIA.includes(cat.tipo) ? cat.tipo : 'gasto';

  const presupuestoCentavos = cat.presupuestoCentavos ?? 0;
  if (!Number.isSafeInteger(presupuestoCentavos) || presupuestoCentavos < 0 || presupuestoCentavos > LIMITE_CENTAVOS) {
    errores.push(t(idioma, 'errorPresupuestoInvalido'));
  }

  if (errores.length > 0) {
    return { valido: false, datos: null, errores };
  }

  return {
    valido: true,
    datos: {
      id: typeof cat.id === 'string' && cat.id.trim() ? cat.id.trim() : generarId('cat'),
      nombre,
      icono,
      color,
      tipo,
      presupuestoCentavos
    },
    errores: []
  };
}

/**
 * Valida y normaliza una regla de movimiento recurrente mensual.
 */
export function validarRecurrente(rec, idioma = 'es') {
  const errores = [];
  if (!rec || typeof rec !== 'object') {
    return { valido: false, datos: null, errores: [t(idioma, 'errorRecurrenteInvalido')] };
  }

  if (!Number.isSafeInteger(rec.montoCentavos) || rec.montoCentavos <= 0 || rec.montoCentavos > LIMITE_CENTAVOS) {
    errores.push(t(idioma, 'errorMonto'));
  }

  if (!TIPOS_MOVIMIENTO.includes(rec.tipo)) {
    errores.push(t(idioma, 'errorTipoMovimiento'));
  }

  const categoriaId = typeof rec.categoriaId === 'string' ? rec.categoriaId.trim() : '';
  if (!categoriaId) {
    errores.push(t(idioma, 'errorCategoriaRequerida'));
  }

  if (!Number.isInteger(rec.diaDelMes) || rec.diaDelMes < 1 || rec.diaDelMes > 31) {
    errores.push(t(idioma, 'errorDiaDelMes'));
  }

  if (!esFechaValida(rec.fechaInicio)) {
    errores.push(t(idioma, 'errorFecha'));
  }

  const nota = typeof rec.nota === 'string' ? rec.nota.trim().slice(0, MAX_LONGITUD_NOTA) : '';
  if (!nota) {
    errores.push(t(idioma, 'errorDescripcionRecurrente'));
  }

  if (errores.length > 0) {
    return { valido: false, datos: null, errores };
  }

  const periodosGenerados = Array.isArray(rec.periodosGenerados)
    ? Array.from(new Set(rec.periodosGenerados.filter(esMesValido)))
    : [];

  return {
    valido: true,
    datos: {
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : generarId('rec'),
      nota,
      montoCentavos: rec.montoCentavos,
      tipo: rec.tipo,
      categoriaId,
      diaDelMes: rec.diaDelMes,
      fechaInicio: rec.fechaInicio,
      activo: rec.activo !== false,
      ejemplo: Boolean(rec.ejemplo),
      periodosGenerados
    },
    errores: []
  };
}

export function generarId(prefijo = 'id') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefijo}-${globalThis.crypto.randomUUID()}`;
  }
  const tiempo = Date.now().toString(36);
  const azar = Math.random().toString(36).slice(2, 10);
  return `${prefijo}-${tiempo}-${azar}`;
}

/**
 * Calcula ingresos, gastos, saldo y conteo en centavos enteros exactos.
 */
export function calcularTotales(movimientos) {
  let ingresosCentavos = 0;
  let gastosCentavos = 0;

  for (const mov of movimientos) {
    if (!Number.isSafeInteger(mov.montoCentavos)) {
      throw new TypeError(`Monto inválido en movimiento ${mov.id ?? ''}: debe ser entero en centavos.`);
    }
    if (mov.tipo === 'ingreso') {
      ingresosCentavos += mov.montoCentavos;
    } else if (mov.tipo === 'gasto') {
      gastosCentavos += mov.montoCentavos;
    }
  }

  return {
    ingresosCentavos,
    gastosCentavos,
    saldoCentavos: ingresosCentavos - gastosCentavos,
    cantidad: movimientos.length
  };
}

/**
 * Filtra y ordena movimientos (más recientes primero) por mes, categoría, tipo y texto libre.
 */
export function filtrarMovimientos(movimientos, filtros = {}, mapaCategorias = new Map(), idioma = 'es') {
  const mes = filtros.mes && filtros.mes !== 'todos' ? filtros.mes : '';
  const categoriaId = filtros.categoriaId || '';
  const tipo = filtros.tipo || '';
  const textoNormalizado = normalizarTextoBusqueda(filtros.texto || '');

  const filtrados = movimientos.filter((mov) => {
    if (mes && !mov.fecha.startsWith(mes)) return false;
    if (categoriaId && mov.categoriaId !== categoriaId) return false;
    if (tipo && mov.tipo !== tipo) return false;

    if (textoNormalizado) {
      const cat = mapaCategorias.get(mov.categoriaId);
      const nombreCat = cat ? normalizarTextoBusqueda(cat.nombre) : '';
      const nombreCatIdioma = cat ? normalizarTextoBusqueda(obtenerNombreCategoria(cat, idioma)) : '';
      const notaNorm = normalizarTextoBusqueda(mov.nota || '');
      const montoTexto = centavosADecimal(mov.montoCentavos);
      const coincide =
        notaNorm.includes(textoNormalizado) ||
        nombreCat.includes(textoNormalizado) ||
        nombreCatIdioma.includes(textoNormalizado) ||
        montoTexto.includes(textoNormalizado);
      if (!coincide) return false;
    }

    return true;
  });

  return filtrados.sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? 1 : -1;
    const ca = a.creadoEn || '';
    const cb = b.creadoEn || '';
    if (ca !== cb) return ca < cb ? 1 : -1;
    return (a.id || '') < (b.id || '') ? 1 : -1;
  });
}

/**
 * Agrupa movimientos por categoría para un tipo dado ('gasto' o 'ingreso').
 */
export function agruparPorCategoria(movimientos, categorias = [], tipo = 'gasto', idioma = 'es') {
  const mapaCategorias = new Map(categorias.map((c) => [c.id, c]));
  const acumulador = new Map();
  let granTotalCentavos = 0;

  for (const mov of movimientos) {
    if (tipo && mov.tipo !== tipo) continue;
    granTotalCentavos += mov.montoCentavos;
    const actual = acumulador.get(mov.categoriaId) || { totalCentavos: 0, cantidad: 0 };
    actual.totalCentavos += mov.montoCentavos;
    actual.cantidad += 1;
    acumulador.set(mov.categoriaId, actual);
  }

  const resultado = [];
  for (const [categoriaId, datos] of acumulador.entries()) {
    const cat = mapaCategorias.get(categoriaId);
    const porcentaje = granTotalCentavos > 0
      ? Math.round((datos.totalCentavos * 1000) / granTotalCentavos) / 10
      : 0;

    resultado.push({
      categoriaId,
      nombre: obtenerNombreCategoria(cat, idioma),
      icono: cat ? cat.icono : '🏷️',
      color: cat ? cat.color : '#64748b',
      totalCentavos: datos.totalCentavos,
      cantidad: datos.cantidad,
      porcentaje
    });
  }

  return resultado.sort((a, b) => b.totalCentavos - a.totalCentavos);
}

/**
 * Agrupa movimientos en una serie continua de meses terminando en mesReferencia.
 */
export function agruparPorMes(movimientos, cantidadMeses = 6, mesReferencia = null) {
  const cantidad = Math.max(1, Math.min(24, cantidadMeses));
  let mesFinal = mesReferencia;

  if (!mesFinal || !esMesValido(mesFinal)) {
    const mesesPresentes = movimientos
      .map((m) => m.fecha.slice(0, 7))
      .filter(esMesValido)
      .sort();
    mesFinal = mesesPresentes[mesesPresentes.length - 1] || '2026-01';
  }

  const listaMeses = [];
  for (let i = cantidad - 1; i >= 0; i--) {
    listaMeses.push(desplazarMes(mesFinal, -i));
  }

  const mapa = new Map(
    listaMeses.map((mes) => [
      mes,
      { mes, ingresosCentavos: 0, gastosCentavos: 0, saldoCentavos: 0, cantidad: 0 }
    ])
  );

  for (const mov of movimientos) {
    const mesMov = mov.fecha.slice(0, 7);
    const cubo = mapa.get(mesMov);
    if (!cubo) continue;
    if (mov.tipo === 'ingreso') {
      cubo.ingresosCentavos += mov.montoCentavos;
    } else if (mov.tipo === 'gasto') {
      cubo.gastosCentavos += mov.montoCentavos;
    }
    cubo.saldoCentavos = cubo.ingresosCentavos - cubo.gastosCentavos;
    cubo.cantidad += 1;
  }

  return listaMeses.map((mes) => mapa.get(mes));
}

function calcularVariacionPorcentual(actualCentavos, anteriorCentavos) {
  if (anteriorCentavos === 0) {
    return actualCentavos === 0 ? 0 : null;
  }
  return Math.round(((actualCentavos - anteriorCentavos) * 1000) / anteriorCentavos) / 10;
}

/**
 * Calcula el resumen del mes solicitado y su comparación contra el mes anterior.
 */
export function calcularResumenMensual(movimientos, mesIso) {
  const mesPrev = mesAnterior(mesIso);
  const delMes = movimientos.filter((m) => m.fecha.startsWith(mesIso));
  const delMesAnterior = movimientos.filter((m) => m.fecha.startsWith(mesPrev));

  const actual = calcularTotales(delMes);
  const anterior = calcularTotales(delMesAnterior);

  return {
    mes: mesIso,
    mesAnterior: mesPrev,
    actual,
    anterior,
    comparacion: {
      ingresosDeltaCentavos: actual.ingresosCentavos - anterior.ingresosCentavos,
      ingresosDeltaPorcentaje: calcularVariacionPorcentual(actual.ingresosCentavos, anterior.ingresosCentavos),
      gastosDeltaCentavos: actual.gastosCentavos - anterior.gastosCentavos,
      gastosDeltaPorcentaje: calcularVariacionPorcentual(actual.gastosCentavos, anterior.gastosCentavos),
      saldoDeltaCentavos: actual.saldoCentavos - anterior.saldoCentavos
    }
  };
}

/**
 * Evalúa el avance del presupuesto mensual por categoría de gasto.
 * Umbrales exactos mediante comparación entera: >= 80% ('advertencia'), >= 100% ('excedido').
 */
export function evaluarPresupuestos(movimientos, categorias, mesIso, idioma = 'es') {
  const gastosPorCategoria = new Map();
  for (const mov of movimientos) {
    if (mov.tipo !== 'gasto') continue;
    if (mesIso && !mov.fecha.startsWith(mesIso)) continue;
    gastosPorCategoria.set(
      mov.categoriaId,
      (gastosPorCategoria.get(mov.categoriaId) || 0) + mov.montoCentavos
    );
  }

  const resultados = [];
  for (const cat of categorias) {
    if (!Number.isSafeInteger(cat.presupuestoCentavos) || cat.presupuestoCentavos <= 0) continue;

    const gastadoCentavos = gastosPorCategoria.get(cat.id) || 0;
    const presupuestoCentavos = cat.presupuestoCentavos;
    const restanteCentavos = presupuestoCentavos - gastadoCentavos;
    const porcentaje = Math.round((gastadoCentavos * 1000) / presupuestoCentavos) / 10;

    // Comparaciones enteras puras para evitar imprecisiones en el borde exacto de 80% y 100%.
    let estado = 'normal';
    if (gastadoCentavos >= presupuestoCentavos) {
      estado = 'excedido';
    } else if (gastadoCentavos * 100 >= presupuestoCentavos * 80) {
      estado = 'advertencia';
    }

    resultados.push({
      categoriaId: cat.id,
      nombre: obtenerNombreCategoria(cat, idioma),
      icono: cat.icono,
      color: cat.color,
      gastadoCentavos,
      presupuestoCentavos,
      restanteCentavos,
      porcentaje,
      porcentajeBarra: Math.min(100, porcentaje),
      estado
    });
  }

  return resultados.sort((a, b) => b.porcentaje - a.porcentaje);
}

/**
 * Elige las categorías destino adecuadas por tipo ('gasto' e 'ingreso') al eliminar una categoría,
 * evitando mezclar ingresos en una categoría de gasto (o viceversa) cuando hay alternativas compatibles.
 */
export function resolverDestinosEliminacionCategoria(idEliminar, categorias) {
  const restantes = categorias.filter((c) => c.id !== idEliminar);
  if (restantes.length === 0) return null;

  const elegirParaTipo = (tipo) =>
    restantes.find((c) => c.tipo === tipo)
    || restantes.find((c) => c.tipo === 'ambos')
    || restantes[0];

  return {
    gasto: elegirParaTipo('gasto').id,
    ingreso: elegirParaTipo('ingreso').id
  };
}

/**
 * Reactiva una regla recurrente pausada omitiendo los periodos cuya fecha programada
 * ya pasó antes de hoy, para no generar de golpe todos los meses de la pausa.
 */
export function reactivarRecurrenteSinRetroactivos(rec, fechaHoyIso) {
  if (!esFechaValida(fechaHoyIso)) {
    throw new RangeError('La fecha actual proporcionada no es válida.');
  }

  const periodos = new Set(Array.isArray(rec.periodosGenerados) ? rec.periodosGenerados : []);

  if (esFechaValida(rec.fechaInicio) && rec.fechaInicio <= fechaHoyIso) {
    const [anioHoy, mesHoy] = fechaHoyIso.split('-').map((n) => Number.parseInt(n, 10));
    const [anioInicio, mesInicio] = rec.fechaInicio.split('-').map((n) => Number.parseInt(n, 10));
    let anio = anioInicio;
    let mes = mesInicio;

    while (anio < anioHoy || (anio === anioHoy && mes <= mesHoy)) {
      const fechaProgramada = calcularFechaEnMes(anio, mes, rec.diaDelMes);
      if (fechaProgramada >= rec.fechaInicio && fechaProgramada < fechaHoyIso) {
        periodos.add(construirMesIso(anio, mes));
      }
      mes += 1;
      if (mes > 12) {
        mes = 1;
        anio += 1;
      }
    }
  }

  return {
    ...rec,
    activo: true,
    periodosGenerados: Array.from(periodos).sort()
  };
}

/**
 * Ajusta el día objetivo (1..31) al último día real del mes indicado
 * (ej. día 31 en abril -> 30, en febrero no bisiesto -> 28, en febrero bisiesto -> 29).
 */
export function calcularFechaEnMes(anio, mes, diaObjetivo) {
  const diaAjustado = Math.min(diaObjetivo, diasEnMes(anio, mes));
  return construirFechaIso(anio, mes, diaAjustado);
}

/**
 * Genera los movimientos mensuales pendientes de las reglas recurrentes activas
 * hasta fechaHoyIso sin duplicar jamás un periodo ya generado.
 * Es una función pura: no modifica los arreglos ni los objetos recibidos.
 */
export function generarMovimientosRecurrentes(
  recurrentes,
  movimientosExistentes,
  fechaHoyIso,
  generarNuevoId = () => generarId('mov')
) {
  if (!esFechaValida(fechaHoyIso)) {
    throw new RangeError('La fecha actual proporcionada no es válida.');
  }

  const existentesPorClave = new Set();
  for (const mov of movimientosExistentes) {
    if (mov.recurrenteId && mov.periodoRecurrente) {
      existentesPorClave.add(`${mov.recurrenteId}::${mov.periodoRecurrente}`);
    }
  }

  const [anioHoy, mesHoy] = fechaHoyIso.split('-').map((n) => Number.parseInt(n, 10));
  const nuevosMovimientos = [];
  const recurrentesActualizados = [];

  for (const rec of recurrentes) {
    const periodosPrevios = new Set(Array.isArray(rec.periodosGenerados) ? rec.periodosGenerados : []);

    if (!rec.activo || !esFechaValida(rec.fechaInicio) || rec.fechaInicio > fechaHoyIso) {
      recurrentesActualizados.push({ ...rec, periodosGenerados: Array.from(periodosPrevios) });
      continue;
    }

    const [anioInicio, mesInicio] = rec.fechaInicio.split('-').map((n) => Number.parseInt(n, 10));
    let anio = anioInicio;
    let mes = mesInicio;

    while (anio < anioHoy || (anio === anioHoy && mes <= mesHoy)) {
      const periodo = construirMesIso(anio, mes);
      const fechaProgramada = calcularFechaEnMes(anio, mes, rec.diaDelMes);
      const clave = `${rec.id}::${periodo}`;

      const dentroDeRango = fechaProgramada >= rec.fechaInicio && fechaProgramada <= fechaHoyIso;
      const yaExiste = existentesPorClave.has(clave) || periodosPrevios.has(periodo);

      if (dentroDeRango && !yaExiste) {
        existentesPorClave.add(clave);
        periodosPrevios.add(periodo);

        nuevosMovimientos.push({
          id: generarNuevoId(),
          montoCentavos: rec.montoCentavos,
          tipo: rec.tipo,
          categoriaId: rec.categoriaId,
          fecha: fechaProgramada,
          nota: rec.nota,
          recurrenteId: rec.id,
          periodoRecurrente: periodo,
          ejemplo: Boolean(rec.ejemplo),
          creadoEn: `${fechaProgramada}T12:00:00.000Z`
        });
      }

      mes += 1;
      if (mes > 12) {
        mes = 1;
        anio += 1;
      }
    }

    recurrentesActualizados.push({
      ...rec,
      periodosGenerados: Array.from(periodosPrevios).sort()
    });
  }

  return { nuevosMovimientos, recurrentesActualizados };
}

/**
 * Construye 3 meses de datos ficticios neutros marcados con `ejemplo: true`
 * para que quien visita la app por primera vez pueda probarla de inmediato.
 */
export function generarDatosEjemplo(fechaHoyIso) {
  const mesActual = fechaHoyIso.slice(0, 7);
  const diaHoy = Number.parseInt(fechaHoyIso.slice(8, 10), 10);
  const mes1 = desplazarMes(mesActual, -2);
  const mes2 = desplazarMes(mesActual, -1);
  const mes3 = mesActual;

  const fechaSegura = (mesIso, diaDeseado) => {
    const [a, m] = mesIso.split('-').map((n) => Number.parseInt(n, 10));
    const limiteDia = mesIso === mesActual ? Math.min(diaDeseado, diaHoy) : diaDeseado;
    return calcularFechaEnMes(a, m, Math.max(1, limiteDia));
  };

  // Presupuestos sugeridos para mostrar estados normal, advertencia (>=80%) y excedido (>=100%).
  const presupuestosEjemplo = {
    'cat-alimentacion': 450000, // $4,500.00
    'cat-transporte': 150000,   // $1,500.00
    'cat-servicios': 180000,    // $1,800.00
    'cat-entretenimiento': 120000 // $1,200.00
  };

  const recurrentes = [
    {
      id: 'rec-ej-renta',
      nota: 'Renta mensual del departamento',
      montoCentavos: 650000,
      tipo: 'gasto',
      categoriaId: 'cat-vivienda',
      diaDelMes: 1,
      fechaInicio: fechaSegura(mes1, 1),
      activo: true,
      ejemplo: true,
      periodosGenerados: [mes1, mes2, mes3]
    },
    {
      id: 'rec-ej-internet',
      nota: 'Servicio de internet en casa',
      montoCentavos: 65000,
      tipo: 'gasto',
      categoriaId: 'cat-servicios',
      diaDelMes: 5,
      fechaInicio: fechaSegura(mes1, 5),
      activo: true,
      ejemplo: true,
      periodosGenerados: [mes1, mes2, ...(diaHoy >= 5 ? [mes3] : [])]
    }
  ];

  const base = [
    // Mes -2
    { mes: mes1, dia: 1, tipo: 'ingreso', cat: 'cat-salario', monto: 1850000, nota: 'Nómina quincenal y bono mensual' },
    { mes: mes1, dia: 1, tipo: 'gasto', cat: 'cat-vivienda', monto: 650000, nota: 'Renta mensual del departamento', rec: 'rec-ej-renta' },
    { mes: mes1, dia: 5, tipo: 'gasto', cat: 'cat-servicios', monto: 65000, nota: 'Servicio de internet en casa', rec: 'rec-ej-internet' },
    { mes: mes1, dia: 8, tipo: 'gasto', cat: 'cat-alimentacion', monto: 185050, nota: 'Despensa semanal en supermercado' },
    { mes: mes1, dia: 12, tipo: 'gasto', cat: 'cat-transporte', monto: 78000, nota: 'Recarga de tarjeta de transporte y gasolina' },
    { mes: mes1, dia: 16, tipo: 'gasto', cat: 'cat-servicios', monto: 84000, nota: 'Recibo de electricidad y agua' },
    { mes: mes1, dia: 19, tipo: 'gasto', cat: 'cat-alimentacion', monto: 162000, nota: 'Mercado local de frutas y verduras' },
    { mes: mes1, dia: 23, tipo: 'gasto', cat: 'cat-entretenimiento', monto: 89000, nota: 'Boletos de cine y cena' },
    { mes: mes1, dia: 26, tipo: 'gasto', cat: 'cat-salud', monto: 62000, nota: 'Farmacia y consulta preventiva' },

    // Mes -1
    { mes: mes2, dia: 1, tipo: 'ingreso', cat: 'cat-salario', monto: 1850000, nota: 'Nómina mensual' },
    { mes: mes2, dia: 1, tipo: 'gasto', cat: 'cat-vivienda', monto: 650000, nota: 'Renta mensual del departamento', rec: 'rec-ej-renta' },
    { mes: mes2, dia: 5, tipo: 'gasto', cat: 'cat-servicios', monto: 65000, nota: 'Servicio de internet en casa', rec: 'rec-ej-internet' },
    { mes: mes2, dia: 7, tipo: 'gasto', cat: 'cat-alimentacion', monto: 210000, nota: 'Compra de despensa quincenal' },
    { mes: mes2, dia: 11, tipo: 'gasto', cat: 'cat-transporte', monto: 96000, nota: 'Gasolina y traslados locales' },
    { mes: mes2, dia: 14, tipo: 'ingreso', cat: 'cat-freelance', monto: 420000, nota: 'Diseño de página web para cliente' },
    { mes: mes2, dia: 18, tipo: 'gasto', cat: 'cat-educacion', monto: 149000, nota: 'Libros técnicos y curso en línea' },
    { mes: mes2, dia: 21, tipo: 'gasto', cat: 'cat-alimentacion', monto: 195000, nota: 'Supermercado y panadería' },
    { mes: mes2, dia: 25, tipo: 'gasto', cat: 'cat-entretenimiento', monto: 112000, nota: 'Salida cultural de fin de semana' },
    { mes: mes2, dia: 27, tipo: 'gasto', cat: 'cat-servicios', monto: 79000, nota: 'Recibo bimestral de luz' },

    // Mes actual (diseñado para mostrar presupuestos <80%, >=80% y >=100%)
    { mes: mes3, dia: 1, tipo: 'ingreso', cat: 'cat-salario', monto: 1850000, nota: 'Nómina mensual' },
    { mes: mes3, dia: 1, tipo: 'gasto', cat: 'cat-vivienda', monto: 650000, nota: 'Renta mensual del departamento', rec: 'rec-ej-renta' },
    { mes: mes3, dia: 3, tipo: 'gasto', cat: 'cat-alimentacion', monto: 215000, nota: 'Despensa de inicio de mes' },
    { mes: mes3, dia: 5, tipo: 'gasto', cat: 'cat-servicios', monto: 65000, nota: 'Servicio de internet en casa', rec: 'rec-ej-internet' },
    { mes: mes3, dia: 8, tipo: 'gasto', cat: 'cat-transporte', monto: 129000, nota: 'Gasolina y mantenimiento menor' }, // 86% del presupuesto
    { mes: mes3, dia: 10, tipo: 'gasto', cat: 'cat-alimentacion', monto: 174500, nota: 'Frutas, verduras y café' }, // 86.6% del presupuesto
    { mes: mes3, dia: 12, tipo: 'ingreso', cat: 'cat-freelance', monto: 350000, nota: 'Asesoría de desarrollo' },
    { mes: mes3, dia: 14, tipo: 'gasto', cat: 'cat-entretenimiento', monto: 132000, nota: 'Entradas a museo y restaurante' }, // 110% del presupuesto
    { mes: mes3, dia: 16, tipo: 'gasto', cat: 'cat-servicios', monto: 82000, nota: 'Agua y telefonía móvil' }, // 81.7% del presupuesto
    { mes: mes3, dia: 18, tipo: 'gasto', cat: 'cat-educacion', monto: 68000, nota: 'Cuadernos y material de estudio' }
  ];

  const movimientos = base.map((item, idx) => {
    const fecha = fechaSegura(item.mes, item.dia);
    const mov = {
      id: `mov-ej-${idx + 1}`,
      montoCentavos: item.monto,
      tipo: item.tipo,
      categoriaId: item.cat,
      fecha,
      nota: item.nota,
      ejemplo: true,
      creadoEn: `${fecha}T12:${String(idx % 60).padStart(2, '0')}:00.000Z`
    };
    if (item.rec) {
      mov.recurrenteId = item.rec;
      mov.periodoRecurrente = item.mes;
    }
    return mov;
  });

  return { movimientos, recurrentes, presupuestosEjemplo };
}
