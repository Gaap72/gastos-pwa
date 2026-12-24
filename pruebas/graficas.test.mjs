// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { calcularEscalaBarras, calcularSegmentosDona } from '../docs/js/graficas.js';

describe('graficas.js — cálculos geométricos SVG', () => {
  it('divide la circunferencia de la dona proporcionalmente al total de gastos', () => {
    const grupos = [
      { categoriaId: 'a', nombre: 'Comida', color: '#0f766e', totalCentavos: 6000, porcentaje: 60 },
      { categoriaId: 'b', nombre: 'Transporte', color: '#0284c7', totalCentavos: 4000, porcentaje: 40 }
    ];

    const { circunferencia, totalCentavos, segmentos } = calcularSegmentosDona(grupos, 50);
    assert.equal(totalCentavos, 10000);
    assert.equal(segmentos.length, 2);
    const sumaLargos = segmentos[0].largo + segmentos[1].largo;
    assert.ok(Math.abs(sumaLargos - circunferencia) < 0.1);
    assert.equal(segmentos[0].offset, 0);
    assert.ok(segmentos[1].offset < 0);
  });

  it('maneja conjuntos vacíos en dona y barras sin dividir entre cero', () => {
    const donaVacia = calcularSegmentosDona([]);
    assert.equal(donaVacia.segmentos.length, 0);

    const barrasVacias = calcularEscalaBarras([
      { mes: '2026-01', ingresosCentavos: 0, gastosCentavos: 0, saldoCentavos: 0 }
    ]);
    assert.equal(barrasVacias.barras[0].altoIngresos, 0);
    assert.equal(barrasVacias.barras[0].altoGastos, 0);
  });

  it('escala alturas de barras dentro del límite vertical del SVG', () => {
    const { techoCentavos, barras } = calcularEscalaBarras([
      { mes: '2026-01', ingresosCentavos: 100000, gastosCentavos: 50000, saldoCentavos: 50000 },
      { mes: '2026-02', ingresosCentavos: 185000, gastosCentavos: 92500, saldoCentavos: 92500 }
    ], 150);

    assert.ok(techoCentavos >= 185000);
    assert.ok(barras[1].altoIngresos <= 150);
    assert.ok(barras[1].altoIngresos > barras[1].altoGastos);
  });
});
