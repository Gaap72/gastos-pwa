// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CATEGORIAS_PREDETERMINADAS,
  agruparPorCategoria,
  agruparPorMes,
  calcularFechaEnMes,
  calcularResumenMensual,
  calcularTotales,
  evaluarPresupuestos,
  filtrarMovimientos,
  generarDatosEjemplo,
  generarMovimientosRecurrentes,
  reactivarRecurrenteSinRetroactivos,
  resolverDestinosEliminacionCategoria,
  validarCategoria,
  validarMovimiento,
  validarRecurrente
} from '../docs/js/logica.js';
import { obtenerNombreCategoria } from '../docs/js/i18n.js';
import { crearObjetoRespaldo, validarRespaldoJson } from '../docs/js/almacen.js';

const CATEGORIAS = [
  { id: 'cat-comida', nombre: 'Alimentación', icono: '🍽️', color: '#0f766e', tipo: 'gasto', presupuestoCentavos: 100000 },
  { id: 'cat-transporte', nombre: 'Transporte', icono: '🚌', color: '#0284c7', tipo: 'gasto', presupuestoCentavos: 50000 },
  { id: 'cat-salud', nombre: 'Salud', icono: '🩺', color: '#dc2626', tipo: 'gasto', presupuestoCentavos: 20000 },
  { id: 'cat-salario', nombre: 'Salario', icono: '💼', color: '#15803d', tipo: 'ingreso', presupuestoCentavos: 0 }
];

describe('logica.js — totales, filtros y agrupaciones', () => {
  it('calcula ingresos, gastos y saldo en centavos enteros exactos', () => {
    const movs = [
      { id: '1', tipo: 'ingreso', montoCentavos: 150000, categoriaId: 'cat-salario', fecha: '2026-03-01', nota: 'Nómina' },
      { id: '2', tipo: 'gasto', montoCentavos: 1999, categoriaId: 'cat-comida', fecha: '2026-03-02', nota: 'Café' },
      { id: '3', tipo: 'gasto', montoCentavos: 10, categoriaId: 'cat-comida', fecha: '2026-03-02', nota: 'Ajuste 1' },
      { id: '4', tipo: 'gasto', montoCentavos: 20, categoriaId: 'cat-comida', fecha: '2026-03-02', nota: 'Ajuste 2' }
    ];

    const totales = calcularTotales(movs);
    assert.deepEqual(totales, {
      ingresosCentavos: 150000,
      gastosCentavos: 2029,
      saldoCentavos: 147971,
      cantidad: 4
    });
  });

  it('filtra por mes, categoría, tipo y texto sin distinción de acentos ni mayúsculas', () => {
    const mapa = new Map(CATEGORIAS.map((c) => [c.id, c]));
    const movs = [
      { id: '1', tipo: 'gasto', montoCentavos: 12550, categoriaId: 'cat-comida', fecha: '2026-03-10', nota: 'Café orgánico' },
      { id: '2', tipo: 'gasto', montoCentavos: 4500, categoriaId: 'cat-transporte', fecha: '2026-03-15', nota: 'Camión urbano' },
      { id: '3', tipo: 'ingreso', montoCentavos: 90000, categoriaId: 'cat-salario', fecha: '2026-02-28', nota: 'Pago febrero' }
    ];

    const porTexto = filtrarMovimientos(movs, { texto: 'cafe' }, mapa);
    assert.equal(porTexto.length, 1);
    assert.equal(porTexto[0].id, '1');

    const porCategoriaNombre = filtrarMovimientos(movs, { texto: 'alimentacion' }, mapa);
    assert.equal(porCategoriaNombre.length, 1);
    assert.equal(porCategoriaNombre[0].id, '1');

    const porMes = filtrarMovimientos(movs, { mes: '2026-03' }, mapa);
    assert.deepEqual(porMes.map((m) => m.id), ['2', '1']); // orden descendente por fecha

    const porMonto = filtrarMovimientos(movs, { texto: '125.50' }, mapa);
    assert.equal(porMonto.length, 1);
    assert.equal(porMonto[0].id, '1');
  });

  it('agrupa gastos por categoría ordenados de mayor a menor con porcentajes exactos', () => {
    const movs = [
      { id: '1', tipo: 'gasto', montoCentavos: 7500, categoriaId: 'cat-comida', fecha: '2026-03-01', nota: '' },
      { id: '2', tipo: 'gasto', montoCentavos: 2500, categoriaId: 'cat-transporte', fecha: '2026-03-02', nota: '' },
      { id: '3', tipo: 'ingreso', montoCentavos: 50000, categoriaId: 'cat-salario', fecha: '2026-03-01', nota: '' }
    ];

    const grupos = agruparPorCategoria(movs, CATEGORIAS, 'gasto');
    assert.equal(grupos.length, 2);
    assert.equal(grupos[0].categoriaId, 'cat-comida');
    assert.equal(grupos[0].porcentaje, 75);
    assert.equal(grupos[1].categoriaId, 'cat-transporte');
    assert.equal(grupos[1].porcentaje, 25);
  });

  it('agrupa por mes rellenando meses vacíos y cruzando cambio de año', () => {
    const movs = [
      { id: '1', tipo: 'ingreso', montoCentavos: 100000, categoriaId: 'cat-salario', fecha: '2025-12-15', nota: '' },
      { id: '2', tipo: 'gasto', montoCentavos: 40000, categoriaId: 'cat-comida', fecha: '2026-02-05', nota: '' }
    ];

    const serie = agruparPorMes(movs, 4, '2026-02');
    assert.deepEqual(serie.map((s) => s.mes), ['2025-11', '2025-12', '2026-01', '2026-02']);
    assert.equal(serie[0].ingresosCentavos, 0);
    assert.equal(serie[1].ingresosCentavos, 100000);
    assert.equal(serie[2].gastosCentavos, 0);
    assert.equal(serie[3].gastosCentavos, 40000);
    assert.equal(serie[3].saldoCentavos, -40000);
  });

  it('calcula resumen mensual comparando enero contra diciembre del año anterior', () => {
    const movs = [
      { id: '1', tipo: 'ingreso', montoCentavos: 100000, categoriaId: 'cat-salario', fecha: '2025-12-01', nota: '' },
      { id: '2', tipo: 'gasto', montoCentavos: 50000, categoriaId: 'cat-comida', fecha: '2025-12-10', nota: '' },
      { id: '3', tipo: 'ingreso', montoCentavos: 120000, categoriaId: 'cat-salario', fecha: '2026-01-01', nota: '' },
      { id: '4', tipo: 'gasto', montoCentavos: 60000, categoriaId: 'cat-comida', fecha: '2026-01-10', nota: '' }
    ];

    const resumen = calcularResumenMensual(movs, '2026-01');
    assert.equal(resumen.mesAnterior, '2025-12');
    assert.equal(resumen.actual.saldoCentavos, 60000);
    assert.equal(resumen.comparacion.ingresosDeltaPorcentaje, 20);
    assert.equal(resumen.comparacion.gastosDeltaPorcentaje, 20);
    assert.equal(resumen.comparacion.saldoDeltaCentavos, 10000);

    // Mes sin datos previos no produce Infinity ni NaN
    const sinPrevio = calcularResumenMensual([movs[2]], '2026-01');
    assert.equal(sinPrevio.comparacion.ingresosDeltaPorcentaje, null);
  });
});

describe('logica.js — presupuestos y umbrales exactos (80% y 100%)', () => {
  it('clasifica correctamente normal (<80%), advertencia (80%..99.99%) y excedido (>=100%)', () => {
    const movs = [
      // Comida: límite 100000 -> gasto 79999 = 79.999% (normal)
      { id: '1', tipo: 'gasto', montoCentavos: 79999, categoriaId: 'cat-comida', fecha: '2026-03-05', nota: '' },
      // Transporte: límite 50000 -> gasto 40000 = exactamente 80% (advertencia)
      { id: '2', tipo: 'gasto', montoCentavos: 40000, categoriaId: 'cat-transporte', fecha: '2026-03-06', nota: '' },
      // Salud: límite 20000 -> gasto 20000 = exactamente 100% (excedido)
      { id: '3', tipo: 'gasto', montoCentavos: 20000, categoriaId: 'cat-salud', fecha: '2026-03-07', nota: '' }
    ];

    const resultados = evaluarPresupuestos(movs, CATEGORIAS, '2026-03');
    const porId = new Map(resultados.map((r) => [r.categoriaId, r]));

    assert.equal(porId.get('cat-comida').estado, 'normal');
    assert.equal(porId.get('cat-transporte').estado, 'advertencia');
    assert.equal(porId.get('cat-salud').estado, 'excedido');

    // Superando 100%
    const conExceso = [
      ...movs,
      { id: '4', tipo: 'gasto', montoCentavos: 5000, categoriaId: 'cat-salud', fecha: '2026-03-08', nota: '' }
    ];
    const resExceso = evaluarPresupuestos(conExceso, CATEGORIAS, '2026-03');
    const salud = resExceso.find((r) => r.categoriaId === 'cat-salud');
    assert.equal(salud.estado, 'excedido');
    assert.equal(salud.porcentaje, 125);
    assert.equal(salud.porcentajeBarra, 100);
    assert.equal(salud.restanteCentavos, -5000);
  });
});

describe('logica.js — movimientos recurrentes, meses cortos, bisiestos y sin duplicados', () => {
  it('no duplica movimientos al abrir la aplicación múltiples veces', () => {
    const recurrentes = [
      {
        id: 'rec-1',
        nota: 'Renta',
        montoCentavos: 600000,
        tipo: 'gasto',
        categoriaId: 'cat-comida',
        diaDelMes: 5,
        fechaInicio: '2026-01-01',
        activo: true,
        periodosGenerados: []
      }
    ];

    // Primera apertura en marzo 10 -> genera enero, febrero y marzo
    let seq = 1;
    const paso1 = generarMovimientosRecurrentes(recurrentes, [], '2026-03-10', () => `gen-${seq++}`);
    assert.equal(paso1.nuevosMovimientos.length, 3);
    assert.deepEqual(
      paso1.nuevosMovimientos.map((m) => m.fecha),
      ['2026-01-05', '2026-02-05', '2026-03-05']
    );

    // Segunda apertura el mismo día -> 0 nuevos
    const paso2 = generarMovimientosRecurrentes(
      paso1.recurrentesActualizados,
      paso1.nuevosMovimientos,
      '2026-03-10',
      () => `gen-${seq++}`
    );
    assert.equal(paso2.nuevosMovimientos.length, 0);

    // Incluso si el usuario borra manualmente el movimiento de febrero, periodosGenerados impide regenerarlo
    const sinFebrero = paso1.nuevosMovimientos.filter((m) => m.periodoRecurrente !== '2026-02');
    const paso3 = generarMovimientosRecurrentes(
      paso1.recurrentesActualizados,
      sinFebrero,
      '2026-03-20',
      () => `gen-${seq++}`
    );
    assert.equal(paso3.nuevosMovimientos.length, 0);
  });

  it('maneja cambio de año, años bisiestos y día 31 en meses cortos', () => {
    assert.equal(calcularFechaEnMes(2024, 2, 31), '2024-02-29'); // bisiesto
    assert.equal(calcularFechaEnMes(2025, 2, 31), '2025-02-28'); // no bisiesto
    assert.equal(calcularFechaEnMes(2025, 4, 31), '2025-04-30'); // mes de 30 días

    const reglaDia31 = [
      {
        id: 'rec-fin-mes',
        nota: 'Suscripción fin de mes',
        montoCentavos: 29900,
        tipo: 'gasto',
        categoriaId: 'cat-comida',
        diaDelMes: 31,
        fechaInicio: '2024-01-01',
        activo: true,
        periodosGenerados: []
      }
    ];

    // Cubre enero 2024 hasta abril 2025 (incluye feb 2024 bisiesto, dic->ene cambio de año y feb 2025 normal)
    const { nuevosMovimientos } = generarMovimientosRecurrentes(reglaDia31, [], '2025-04-30');
    const fechas = nuevosMovimientos.map((m) => m.fecha);

    assert.equal(fechas.length, 16);
    assert.equal(fechas[0], '2024-01-31');
    assert.equal(fechas[1], '2024-02-29'); // año bisiesto
    assert.equal(fechas[3], '2024-04-30'); // mes corto de 30 días
    assert.equal(fechas[11], '2024-12-31'); // fin de 2024
    assert.equal(fechas[12], '2025-01-31'); // cambio de año
    assert.equal(fechas[13], '2025-02-28'); // año no bisiesto
    assert.equal(fechas[15], '2025-04-30'); // abril 2025
  });

  it('no genera movimientos antes de fechaInicio ni en reglas pausadas', () => {
    const reglas = [
      {
        id: 'rec-tarde',
        nota: 'Pago día 5',
        montoCentavos: 10000,
        tipo: 'gasto',
        categoriaId: 'cat-comida',
        diaDelMes: 5,
        fechaInicio: '2026-03-20', // ya pasó el 5 de marzo
        activo: true,
        periodosGenerados: []
      },
      {
        id: 'rec-pausada',
        nota: 'Pausada',
        montoCentavos: 10000,
        tipo: 'gasto',
        categoriaId: 'cat-comida',
        diaDelMes: 1,
        fechaInicio: '2026-01-01',
        activo: false,
        periodosGenerados: []
      }
    ];

    const enMarzo = generarMovimientosRecurrentes(reglas, [], '2026-03-31');
    assert.equal(enMarzo.nuevosMovimientos.length, 0);

    const enAbril = generarMovimientosRecurrentes(reglas, [], '2026-04-05');
    assert.equal(enAbril.nuevosMovimientos.length, 1);
    assert.equal(enAbril.nuevosMovimientos[0].fecha, '2026-04-05');
  });

  it('al reactivar una regla pausada omite los meses de la pausa sin generarlos de golpe', () => {
    const pausada = {
      id: 'rec-pausa',
      nota: 'Gimnasio',
      montoCentavos: 60000,
      tipo: 'gasto',
      categoriaId: 'cat-salud',
      diaDelMes: 5,
      fechaInicio: '2026-01-01',
      activo: false,
      periodosGenerados: ['2026-01']
    };

    // Reactivada el 10 de mayo: feb, mar, abr y may ya pasaron (< 2026-05-10)
    const reactivada = reactivarRecurrenteSinRetroactivos(pausada, '2026-05-10');
    assert.equal(reactivada.activo, true);
    assert.deepEqual(reactivada.periodosGenerados, ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05']);

    const mismoDia = generarMovimientosRecurrentes([reactivada], [], '2026-05-10');
    assert.equal(mismoDia.nuevosMovimientos.length, 0);

    // En junio sí genera normalmente el periodo siguiente
    const enJunio = generarMovimientosRecurrentes(mismoDia.recurrentesActualizados, [], '2026-06-05');
    assert.equal(enJunio.nuevosMovimientos.length, 1);
    assert.equal(enJunio.nuevosMovimientos[0].fecha, '2026-06-05');

    // Si se reactiva justo el día programado (5 de mayo), sí genera el periodo de hoy
    const reactivadaEnDia = reactivarRecurrenteSinRetroactivos(pausada, '2026-05-05');
    const hoyMismo = generarMovimientosRecurrentes([reactivadaEnDia], [], '2026-05-05');
    assert.equal(hoyMismo.nuevosMovimientos.length, 1);
    assert.equal(hoyMismo.nuevosMovimientos[0].fecha, '2026-05-05');
  });
});

describe('logica.js — validaciones, datos de ejemplo y respaldo JSON', () => {
  it('genera 3 meses de datos de ejemplo válidos marcados como ejemplo', () => {
    const ejemplo = generarDatosEjemplo('2026-03-20');
    assert.ok(ejemplo.movimientos.length >= 20);
    assert.ok(ejemplo.recurrentes.length >= 2);
    assert.ok(ejemplo.movimientos.every((m) => m.ejemplo === true));
    assert.ok(ejemplo.recurrentes.every((r) => r.ejemplo === true));

    const mesesDistintos = new Set(ejemplo.movimientos.map((m) => m.fecha.slice(0, 7)));
    assert.equal(mesesDistintos.size, 3);

    for (const mov of ejemplo.movimientos) {
      assert.equal(validarMovimiento(mov).valido, true);
    }
    for (const rec of ejemplo.recurrentes) {
      assert.equal(validarRecurrente(rec).valido, true);
    }
  });

  it('valida categorías y respaldos JSON rechazando estructuras maliciosas o inválidas', () => {
    assert.equal(validarCategoria({ nombre: 'Hogar', color: 'javascript:alert(1)' }).datos.color, '#64748b');
    assert.equal(validarCategoria({ nombre: '' }).valido, false);

    const respaldoValido = crearObjetoRespaldo({
      categorias: CATEGORIAS_PREDETERMINADAS.map((c) => ({ ...c })),
      movimientos: [
        { id: 'm1', montoCentavos: 5000, tipo: 'gasto', categoriaId: 'cat-alimentacion', fecha: '2026-03-01', nota: 'Pan' }
      ],
      recurrentes: []
    });

    assert.equal(validarRespaldoJson(respaldoValido).valido, true);
    assert.equal(validarRespaldoJson({ aplicacion: 'otra-app', version: 1 }).valido, false);
    assert.equal(validarRespaldoJson(null).valido, false);
  });

  it('elige destinos por tipo al eliminar una categoría "ambos" para no mezclar ingresos y gastos', () => {
    const categorias = [
      { id: 'cat-ambos', nombre: 'Mixta', icono: '🔄', color: '#0f766e', tipo: 'ambos', presupuestoCentavos: 0 },
      { id: 'cat-gasto', nombre: 'Gastos varios', icono: '📦', color: '#64748b', tipo: 'gasto', presupuestoCentavos: 0 },
      { id: 'cat-ingreso', nombre: 'Ingresos varios', icono: '✨', color: '#15803d', tipo: 'ingreso', presupuestoCentavos: 0 }
    ];

    const destinos = resolverDestinosEliminacionCategoria('cat-ambos', categorias);
    assert.deepEqual(destinos, { gasto: 'cat-gasto', ingreso: 'cat-ingreso' });
  });

  it('traduce categorías predeterminadas y mensajes de validación al inglés sin pisar nombres personalizados', () => {
    const pred = CATEGORIAS_PREDETERMINADAS.find((c) => c.id === 'cat-alimentacion');
    assert.equal(obtenerNombreCategoria(pred, 'es'), 'Alimentación');
    assert.equal(obtenerNombreCategoria(pred, 'en'), 'Food & dining');

    const renombrada = { ...pred, nombre: 'Despensa personal' };
    assert.equal(obtenerNombreCategoria(renombrada, 'en'), 'Despensa personal');
    assert.equal(obtenerNombreCategoria(null, 'en'), 'Uncategorized');

    const gruposEn = agruparPorCategoria(
      [{ id: '1', tipo: 'gasto', montoCentavos: 5000, categoriaId: 'inexistente', fecha: '2026-03-01', nota: '' }],
      [],
      'gasto',
      'en'
    );
    assert.equal(gruposEn[0].nombre, 'Uncategorized');

    assert.match(validarMovimiento({ montoCentavos: 0, tipo: 'gasto', fecha: '2026-03-01', categoriaId: 'a' }, 'en').errores[0], /valid amount/i);
    assert.match(validarCategoria({ nombre: '' }, 'en').errores[0], /Category name is required/i);
    assert.match(validarRecurrente({ montoCentavos: 100, tipo: 'gasto', categoriaId: 'a', diaDelMes: 5, fechaInicio: '2026-03-01', nota: '' }, 'en').errores[0], /Add a description/i);
    assert.match(validarRespaldoJson({ aplicacion: 'otra', version: 1 }, 'en').error, /not a Gastos PWA backup/i);
  });
});
