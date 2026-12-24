// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const URL_FORMATO = pathToFileURL(resolve(__dirname, '../docs/js/formato.js')).href;

import {
  LIMITE_CENTAVOS,
  centavosADecimal,
  desplazarMes,
  diasEnMes,
  esBisiesto,
  esFechaValida,
  esMesValido,
  formatearFechaLocal,
  formatearMes,
  formatearMoneda,
  formatearPorcentaje,
  mesAnterior,
  mesSiguiente,
  obtenerFechaHoyLocal,
  parsearMontoACentavos
} from '../docs/js/formato.js';

describe('formato.js — centavos enteros sin pérdida de precisión', () => {
  it('parsea entradas válidas a centavos enteros exactos', () => {
    assert.equal(parsearMontoACentavos('19.99'), 1999);
    assert.equal(parsearMontoACentavos('0.01'), 1);
    assert.equal(parsearMontoACentavos('0.1'), 10);
    assert.equal(parsearMontoACentavos('.5'), 50);
    assert.equal(parsearMontoACentavos('1,234.56'), 123456);
    assert.equal(parsearMontoACentavos('$2,500.00 MXN'), 250000);
    assert.equal(parsearMontoACentavos(19.99), 1999);
    assert.equal(parsearMontoACentavos(0, { permitirCero: true }), 0);
    assert.equal(parsearMontoACentavos('0.00', { permitirCero: true }), 0);
  });

  it('rechaza montos inválidos, negativos, con más de 2 decimales o fuera de límite', () => {
    assert.equal(parsearMontoACentavos(''), null);
    assert.equal(parsearMontoACentavos('0'), null);
    assert.equal(parsearMontoACentavos('-10.00'), null);
    assert.equal(parsearMontoACentavos('+10.00'), null);
    assert.equal(parsearMontoACentavos('12.345'), null);
    assert.equal(parsearMontoACentavos(12.345), null);
    assert.equal(parsearMontoACentavos('12,34.56'), null);
    assert.equal(parsearMontoACentavos('abc'), null);
    assert.equal(parsearMontoACentavos(Number.NaN), null);
    assert.equal(parsearMontoACentavos(Number.POSITIVE_INFINITY), null);
    assert.equal(parsearMontoACentavos('1000000000.00'), null);
    assert.ok(parsearMontoACentavos('999999999.99') === LIMITE_CENTAVOS);
  });

  it('no pierde precisión en sumas clásicas problemáticas de punto flotante', () => {
    // En flotantes: 0.1 + 0.2 === 0.30000000000000004
    const diez = parsearMontoACentavos('0.10');
    const veinte = parsearMontoACentavos('0.20');
    assert.equal(diez + veinte, 30);
    assert.equal(centavosADecimal(diez + veinte), '0.30');

    // En flotantes: sumar 19.99 mil veces acumula deriva decimal
    let acumulado = 0;
    const item = parsearMontoACentavos('19.99');
    for (let i = 0; i < 1000; i++) {
      acumulado += item;
    }
    assert.equal(acumulado, 1999000);
    assert.equal(centavosADecimal(acumulado), '19990.00');

    // 100,000 centavos individuales = $1,000.00 exactos
    let centavos = 0;
    for (let i = 0; i < 100_000; i++) {
      centavos += parsearMontoACentavos('0.01');
    }
    assert.equal(centavos, 100_000);
    assert.equal(centavosADecimal(centavos), '1000.00');
  });

  it('convierte centavos positivos, cero y negativos a decimal exacto', () => {
    assert.equal(centavosADecimal(0), '0.00');
    assert.equal(centavosADecimal(5), '0.05');
    assert.equal(centavosADecimal(-5), '-0.05');
    assert.equal(centavosADecimal(-123456), '-1234.56');
    assert.throws(() => centavosADecimal(12.5), TypeError);
  });

  it('formatea moneda MXN y porcentajes correctamente', () => {
    const mx = formatearMoneda(123450, 'es');
    assert.match(mx, /1,234\.50/);
    assert.match(mx, /\$/);

    const cero = formatearMoneda(0, 'es');
    assert.match(cero, /0\.00/);
    assert.doesNotMatch(cero, /-/);

    assert.equal(formatearPorcentaje(80, 'es'), '80%');
    assert.equal(formatearPorcentaje(82.5, 'es'), '82.5%');
  });
});

describe('formato.js — fechas locales, años bisiestos y cambios de mes/año', () => {
  it('identifica correctamente años bisiestos y días por mes', () => {
    assert.equal(esBisiesto(2000), true);
    assert.equal(esBisiesto(1900), false);
    assert.equal(esBisiesto(2024), true);
    assert.equal(esBisiesto(2025), false);
    assert.equal(esBisiesto(2026), false);

    assert.equal(diasEnMes(2024, 2), 29);
    assert.equal(diasEnMes(2025, 2), 28);
    assert.equal(diasEnMes(2026, 4), 30);
    assert.equal(diasEnMes(2026, 12), 31);
  });

  it('valida fechas calendario estrictas', () => {
    assert.equal(esFechaValida('2024-02-29'), true);
    assert.equal(esFechaValida('2025-02-29'), false);
    assert.equal(esFechaValida('2026-04-31'), false);
    assert.equal(esFechaValida('2026-13-01'), false);
    assert.equal(esFechaValida('2026-01-01'), true);
    assert.equal(esMesValido('2026-12'), true);
    assert.equal(esMesValido('2026-13'), false);
  });

  it('desplaza meses cruzando cambio de año sin errores', () => {
    assert.equal(mesAnterior('2026-01'), '2025-12');
    assert.equal(mesSiguiente('2025-12'), '2026-01');
    assert.equal(desplazarMes('2026-02', -14), '2024-12');
    assert.equal(desplazarMes('2025-11', 3), '2026-02');
  });

  it('formatea fechas locales sin desfase de día por UTC', () => {
    const texto = formatearFechaLocal('2026-03-01', 'es');
    assert.match(texto, /1/);
    assert.match(texto, /2026/);

    const mesTexto = formatearMes('2026-03', 'es');
    assert.match(mesTexto.toLowerCase(), /marzo/);
    assert.match(mesTexto, /2026/);

    const hoy = obtenerFechaHoyLocal(new Date(2026, 0, 5, 23, 55, 0));
    assert.equal(hoy, '2026-01-05');
  });

  it('evita desfase de día tanto bajo TZ=UTC como bajo TZ=America/Merida', () => {
    const script = `
      import { formatearFechaLocal, formatearMes, obtenerFechaHoyLocal } from ${JSON.stringify(URL_FORMATO)};
      const res = {
        fecha: formatearFechaLocal('2026-03-01', 'es'),
        mes: formatearMes('2026-03', 'es'),
        hoy: obtenerFechaHoyLocal(new Date(2026, 0, 5, 23, 55, 0))
      };
      console.log(JSON.stringify(res));
    `;

    for (const tz of ['UTC', 'America/Merida']) {
      const salida = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, TZ: tz },
        encoding: 'utf8'
      });
      const datos = JSON.parse(salida.trim());
      assert.match(datos.fecha, /\b1\b/, `Falló día 1 en TZ=${tz}: ${datos.fecha}`);
      assert.doesNotMatch(datos.fecha, /\b28\b/, `Desfase UTC detectado en TZ=${tz}: ${datos.fecha}`);
      assert.match(datos.mes.toLowerCase(), /marzo/, `Falló mes marzo en TZ=${tz}: ${datos.mes}`);
      assert.equal(datos.hoy, '2026-01-05', `Falló fecha local en TZ=${tz}`);
    }
  });
});
