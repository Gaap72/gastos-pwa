// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Utilidades puras de formato para montos en centavos enteros (MXN) y fechas locales.
 * Evita cálculos con números flotantes para los centavos y evita desfases de zona horaria
 * al trabajar siempre con cadenas calendario YYYY-MM-DD y YYYY-MM.
 */

export const LIMITE_CENTAVOS = 99_999_999_999; // Hasta $999,999,999.99 MXN

const formateadoresMoneda = new Map();
const formateadoresFecha = new Map();
const formateadoresMes = new Map();

function obtenerLocale(idioma) {
  return idioma === 'en' ? 'en-US' : 'es-MX';
}

function obtenerFormateadorMoneda(idioma) {
  const locale = obtenerLocale(idioma);
  if (!formateadoresMoneda.has(locale)) {
    formateadoresMoneda.set(
      locale,
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'MXN',
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    );
  }
  return formateadoresMoneda.get(locale);
}

function obtenerFormateadorFecha(idioma) {
  const locale = obtenerLocale(idioma);
  if (!formateadoresFecha.has(locale)) {
    formateadoresFecha.set(
      locale,
      new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      })
    );
  }
  return formateadoresFecha.get(locale);
}

function obtenerFormateadorMes(idioma) {
  const locale = obtenerLocale(idioma);
  if (!formateadoresMes.has(locale)) {
    formateadoresMes.set(
      locale,
      new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric'
      })
    );
  }
  return formateadoresMes.get(locale);
}

/**
 * Convierte una entrada de texto o número (por ejemplo "1,234.50", "19.99", 45)
 * a centavos enteros exactos mediante aritmética entera sobre cadenas.
 * Devuelve null si la entrada es inválida, negativa o excede el límite permitido.
 */
export function parsearMontoACentavos(entrada, { permitirCero = false } = {}) {
  if (entrada === null || entrada === undefined) return null;

  let texto;
  if (typeof entrada === 'number') {
    if (!Number.isFinite(entrada) || entrada < 0) return null;
    // Verifica que no tenga más de 2 decimales significativos.
    const comoTexto = entrada.toString();
    if (/[eE]/.test(comoTexto)) {
      texto = entrada.toFixed(2);
    } else {
      const partesNum = comoTexto.split('.');
      if (partesNum[1] && partesNum[1].length > 2) return null;
      texto = comoTexto;
    }
  } else if (typeof entrada === 'string') {
    texto = entrada.trim();
  } else {
    return null;
  }

  if (!texto) return null;

  // Quita símbolo de moneda y espacios comunes, pero rechaza signos negativos o letras extrañas.
  texto = texto.replace(/^\$\s*/, '').replace(/\s*MXN$/i, '').replace(/\s+/g, '');
  if (!texto || texto.startsWith('-') || texto.startsWith('+')) return null;

  // Permite separadores de miles con coma (1,234.56) o sin comas (1234.56).
  if (texto.includes(',')) {
    if (!/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(texto)) {
      return null;
    }
    texto = texto.replace(/,/g, '');
  }

  if (!/^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(texto)) {
    return null;
  }

  const [parteEnteraRaw = '0', parteDecimalRaw = ''] = texto.split('.');
  const parteEntera = parteEnteraRaw === '' ? '0' : parteEnteraRaw;
  const decimales = parteDecimalRaw.padEnd(2, '0');

  // Evita desbordamiento antes de multiplicar.
  if (parteEntera.length > 10) return null;

  const enteros = Number.parseInt(parteEntera, 10);
  const centavosDec = Number.parseInt(decimales, 10);
  const total = enteros * 100 + centavosDec;

  if (!Number.isSafeInteger(total) || total > LIMITE_CENTAVOS) return null;
  if (!permitirCero && total <= 0) return null;
  if (total < 0) return null;

  return total;
}

/**
 * Convierte centavos enteros a una cadena decimal exacta con 2 decimales (ej. 1999 -> "19.99").
 * Funciona con valores positivos, cero y negativos sin usar aritmética de punto flotante.
 */
export function centavosADecimal(centavos) {
  if (!Number.isSafeInteger(centavos)) {
    throw new TypeError('Los centavos deben ser un entero seguro.');
  }
  const negativo = centavos < 0;
  const abs = Math.abs(centavos);
  const pesos = Math.trunc(abs / 100);
  const dec = String(abs % 100).padStart(2, '0');
  return `${negativo ? '-' : ''}${pesos}.${dec}`;
}

/**
 * Formatea centavos enteros como moneda MXN usando Intl.NumberFormat.
 */
export function formatearMoneda(centavos, idioma = 'es') {
  if (!Number.isSafeInteger(centavos)) return '$0.00';
  const normalizado = centavos === 0 ? 0 : centavos;
  const numero = Number(centavosADecimal(normalizado));
  return obtenerFormateadorMoneda(idioma).format(numero);
}

/**
 * Formatea un porcentaje con 0 o 1 decimal según corresponda.
 */
export function formatearPorcentaje(porcentaje, idioma = 'es') {
  if (!Number.isFinite(porcentaje)) return '0%';
  const locale = obtenerLocale(idioma);
  const decimales = Number.isInteger(porcentaje) ? 0 : 1;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales
  }).format(porcentaje) + '%';
}

/**
 * Indica si un año del calendario gregoriano es bisiesto.
 */
export function esBisiesto(anio) {
  return (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
}

/**
 * Devuelve la cantidad exacta de días en un mes (mes de 1 a 12).
 */
export function diasEnMes(anio, mes) {
  if (!Number.isInteger(anio) || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    throw new RangeError('Año o mes fuera de rango.');
  }
  const tabla = [31, esBisiesto(anio) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return tabla[mes - 1];
}

/**
 * Valida una fecha calendario estricta YYYY-MM-DD (incluyendo años bisiestos y meses cortos).
 */
export function esFechaValida(fechaIso) {
  if (typeof fechaIso !== 'string') return false;
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fechaIso);
  if (!coincidencia) return false;
  const anio = Number.parseInt(coincidencia[1], 10);
  const mes = Number.parseInt(coincidencia[2], 10);
  const dia = Number.parseInt(coincidencia[3], 10);
  if (anio < 1970 || anio > 2100) return false;
  if (mes < 1 || mes > 12) return false;
  return dia >= 1 && dia <= diasEnMes(anio, mes);
}

/**
 * Valida un identificador de mes YYYY-MM.
 */
export function esMesValido(mesIso) {
  if (typeof mesIso !== 'string') return false;
  const coincidencia = /^(\d{4})-(\d{2})$/.exec(mesIso);
  if (!coincidencia) return false;
  const anio = Number.parseInt(coincidencia[1], 10);
  const mes = Number.parseInt(coincidencia[2], 10);
  return anio >= 1970 && anio <= 2100 && mes >= 1 && mes <= 12;
}

/**
 * Construye una cadena YYYY-MM-DD con ceros a la izquierda.
 */
export function construirFechaIso(anio, mes, dia) {
  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/**
 * Construye una cadena YYYY-MM con ceros a la izquierda.
 */
export function construirMesIso(anio, mes) {
  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}`;
}

/**
 * Devuelve la fecha local actual como YYYY-MM-DD (sin conversión a UTC).
 */
export function obtenerFechaHoyLocal(ahora = new Date()) {
  return construirFechaIso(ahora.getFullYear(), ahora.getMonth() + 1, ahora.getDate());
}

/**
 * Devuelve el mes local actual como YYYY-MM.
 */
export function obtenerMesActualLocal(ahora = new Date()) {
  return construirMesIso(ahora.getFullYear(), ahora.getMonth() + 1);
}

/**
 * Desplaza un mes YYYY-MM en N meses (negativo hacia atrás, positivo hacia adelante).
 */
export function desplazarMes(mesIso, deltaMeses) {
  if (!esMesValido(mesIso) || !Number.isInteger(deltaMeses)) {
    throw new RangeError('Mes o desplazamiento inválido.');
  }
  const [anio, mes] = mesIso.split('-').map((n) => Number.parseInt(n, 10));
  const totalMeses = anio * 12 + (mes - 1) + deltaMeses;
  const nuevoAnio = Math.floor(totalMeses / 12);
  const nuevoMes = ((totalMeses % 12) + 12) % 12 + 1;
  return construirMesIso(nuevoAnio, nuevoMes);
}

export function mesAnterior(mesIso) {
  return desplazarMes(mesIso, -1);
}

export function mesSiguiente(mesIso) {
  return desplazarMes(mesIso, 1);
}

/**
 * Formatea YYYY-MM-DD como fecha local legible (sin desfase por zona horaria).
 */
export function formatearFechaLocal(fechaIso, idioma = 'es') {
  if (!esFechaValida(fechaIso)) return fechaIso || '';
  const [anio, mes, dia] = fechaIso.split('-').map((n) => Number.parseInt(n, 10));
  const fechaLocal = new Date(anio, mes - 1, dia);
  return obtenerFormateadorFecha(idioma).format(fechaLocal);
}

/**
 * Formatea YYYY-MM como nombre del mes y año capitalizado.
 */
export function formatearMes(mesIso, idioma = 'es') {
  if (!esMesValido(mesIso)) return mesIso || '';
  const [anio, mes] = mesIso.split('-').map((n) => Number.parseInt(n, 10));
  const fechaLocal = new Date(anio, mes - 1, 1);
  const texto = obtenerFormateadorMes(idioma).format(fechaLocal);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/**
 * Formatea YYYY-MM en versión corta para ejes de gráficas (ej. "Mar 26").
 */
export function formatearMesCorto(mesIso, idioma = 'es') {
  if (!esMesValido(mesIso)) return mesIso || '';
  const [anio, mes] = mesIso.split('-').map((n) => Number.parseInt(n, 10));
  const fechaLocal = new Date(anio, mes - 1, 1);
  const texto = new Intl.DateTimeFormat(obtenerLocale(idioma), {
    month: 'short',
    year: '2-digit'
  }).format(fechaLocal);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
