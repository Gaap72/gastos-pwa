// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  escaparCampoCsv,
  exportarMovimientosCsv,
  importarMovimientosCsv,
  parsearCsvCrudo,
  sanitizarCeldaFormula
} from '../docs/js/csv.js';

const CATEGORIAS = [
  { id: 'cat-comida', nombre: 'Alimentación', icono: '🍽️', color: '#0f766e', tipo: 'gasto', presupuestoCentavos: 0 },
  { id: 'cat-salario', nombre: 'Salario', icono: '💼', color: '#15803d', tipo: 'ingreso', presupuestoCentavos: 0 }
];
const MAPA_CAT = new Map(CATEGORIAS.map((c) => [c.id, c]));

describe('csv.js — exportación, importación e ida y vuelta', () => {
  it('mantiene intactos comas, comillas, saltos de línea y acentos en ida y vuelta', () => {
    const originales = [
      {
        id: 'm1',
        fecha: '2026-03-14',
        tipo: 'gasto',
        categoriaId: 'cat-comida',
        montoCentavos: 18995,
        nota: 'Café "Arábica", pan artesanal\ny jugo de piña (niño)'
      },
      {
        id: 'm2',
        fecha: '2026-03-15',
        tipo: 'ingreso',
        categoriaId: 'cat-salario',
        montoCentavos: 1500000,
        nota: 'Nómina, quincena #1'
      }
    ];

    const csv = exportarMovimientosCsv(originales, MAPA_CAT);
    const resultado = importarMovimientosCsv(csv, { categoriasExistentes: CATEGORIAS });

    assert.equal(resultado.errores.length, 0);
    assert.equal(resultado.categoriasNuevas.length, 0);
    assert.equal(resultado.movimientos.length, 2);

    assert.equal(resultado.movimientos[0].fecha, '2026-03-14');
    assert.equal(resultado.movimientos[0].tipo, 'gasto');
    assert.equal(resultado.movimientos[0].categoriaId, 'cat-comida');
    assert.equal(resultado.movimientos[0].montoCentavos, 18995);
    assert.equal(resultado.movimientos[0].nota, originales[0].nota);

    assert.equal(resultado.movimientos[1].montoCentavos, 1500000);
    assert.equal(resultado.movimientos[1].nota, originales[1].nota);
  });

  it('soporta BOM UTF-8, tipos en inglés y crea categorías nuevas cuando no existen', () => {
    const csv = '\uFEFFfecha,tipo,categoria,monto,nota\r\n2026-03-01,expense,Mascotas,450.25,Alimento\r\n2026-03-02,income,Dividendos,1200.00,Trimestral';
    const res = importarMovimientosCsv(csv, { categoriasExistentes: CATEGORIAS });

    assert.equal(res.errores.length, 0);
    assert.equal(res.movimientos.length, 2);
    assert.equal(res.categoriasNuevas.length, 2);
    assert.equal(res.movimientos[0].tipo, 'gasto');
    assert.equal(res.movimientos[0].montoCentavos, 45025);
    assert.equal(res.movimientos[1].tipo, 'ingreso');
    assert.equal(res.movimientos[1].montoCentavos, 120000);
  });

  it('reconoce encabezado "Categoría" con acento y encabezados en inglés', () => {
    const csvAcento = 'Fecha,Tipo,Categoría,Monto,Nota\n2026-03-10,gasto,Alimentación,120.00,Mercado';
    const resAcento = importarMovimientosCsv(csvAcento, { categoriasExistentes: CATEGORIAS });
    assert.equal(resAcento.errores.length, 0);
    assert.equal(resAcento.movimientos.length, 1);
    assert.equal(resAcento.movimientos[0].categoriaId, 'cat-comida');
    assert.equal(resAcento.categoriasNuevas.length, 0);

    const csvEn = 'Date,Type,Category,Amount,Note\n2026-03-11,income,Salary,5000.00,Payroll';
    const resEn = importarMovimientosCsv(csvEn, { categoriasExistentes: CATEGORIAS, idioma: 'en' });
    assert.equal(resEn.errores.length, 0);
    assert.equal(resEn.movimientos.length, 1);
    assert.equal(resEn.movimientos[0].tipo, 'ingreso');
  });

  it('conserva intactas notas y categorías con caracteres de fórmula (-2+3, =SUM, +2, @cmd) en ida y vuelta', () => {
    const cats = [
      { id: 'cat-f', nombre: '=Prueba', icono: '🏷️', color: '#64748b', tipo: 'gasto', presupuestoCentavos: 0 }
    ];
    const mapa = new Map(cats.map((c) => [c.id, c]));
    const originales = [
      { id: 'f1', fecha: '2026-03-01', tipo: 'gasto', categoriaId: 'cat-f', montoCentavos: 1000, nota: '-2+3' },
      { id: 'f2', fecha: '2026-03-02', tipo: 'gasto', categoriaId: 'cat-f', montoCentavos: 2000, nota: '=SUM(A1:A10)' },
      { id: 'f3', fecha: '2026-03-03', tipo: 'gasto', categoriaId: 'cat-f', montoCentavos: 3000, nota: '+10-5' },
      { id: 'f4', fecha: '2026-03-04', tipo: 'gasto', categoriaId: 'cat-f', montoCentavos: 4000, nota: '@cmd' },
      { id: 'f5', fecha: '2026-03-05', tipo: 'gasto', categoriaId: 'cat-f', montoCentavos: 5000, nota: "'nota normal con apóstrofo" }
    ];

    const csv = exportarMovimientosCsv(originales, mapa);
    const filasCrudas = parsearCsvCrudo(csv);
    // El archivo exportado sí lleva el apóstrofo protector para Excel
    assert.equal(filasCrudas[1][4], "'-2+3");
    assert.equal(filasCrudas[1][2], "'=Prueba");

    // Al reimportar se recupera exactamente el texto original
    const reimportado = importarMovimientosCsv(csv, { categoriasExistentes: cats });
    assert.equal(reimportado.errores.length, 0);
    assert.equal(reimportado.categoriasNuevas.length, 0);
    assert.deepEqual(
      reimportado.movimientos.map((m) => m.nota),
      originales.map((m) => m.nota)
    );
    assert.equal(reimportado.movimientos[0].categoriaId, 'cat-f');
  });
});

describe('csv.js — protección contra inyección de fórmulas en Excel', () => {
  it('antepone apóstrofo a celdas que inician con =, +, -, @ o control/espacios previos', () => {
    assert.equal(sanitizarCeldaFormula('=SUM(A1:A10)'), "'=SUM(A1:A10)");
    assert.equal(sanitizarCeldaFormula('+2+3'), "'+2+3");
    assert.equal(sanitizarCeldaFormula('-100'), "'-100");
    assert.equal(sanitizarCeldaFormula('@cmd'), "'@cmd");
    assert.equal(sanitizarCeldaFormula('  =HYPERLINK("http://ejemplo")'), "'  =HYPERLINK(\"http://ejemplo\")");
    assert.equal(sanitizarCeldaFormula('\t=1+1'), "'\t=1+1");
    assert.equal(sanitizarCeldaFormula('Texto seguro'), 'Texto seguro');
  });

  it('neutraliza fórmulas tanto en notas como en nombres de categoría al exportar CSV', () => {
    const categoriasMaliciosas = new Map([
      ['cat-x', { id: 'cat-x', nombre: '=IMPORTXML("http://x","//a")' }]
    ]);
    const movs = [
      { id: '1', fecha: '2026-03-01', tipo: 'gasto', categoriaId: 'cat-x', montoCentavos: 1000, nota: '+cmd|\' /C calc\'!A0' },
      { id: '2', fecha: '2026-03-02', tipo: 'gasto', categoriaId: 'cat-x', montoCentavos: 2000, nota: '-2+3' },
      { id: '3', fecha: '2026-03-03', tipo: 'gasto', categoriaId: 'cat-x', montoCentavos: 3000, nota: '@SUM(1,2)' }
    ];

    const csv = exportarMovimientosCsv(movs, categoriasMaliciosas);
    const filas = parsearCsvCrudo(csv);

    assert.ok(filas[1][2].startsWith("'=IMPORTXML"));
    assert.ok(filas[1][4].startsWith("'+cmd"));
    assert.equal(filas[2][4], "'-2+3");
    assert.equal(filas[3][4], "'@SUM(1,2)");
    assert.equal(escaparCampoCsv('=1+1,2'), "\"'=1+1,2\"");
  });
});

describe('csv.js — CSV mal formado y límites de seguridad', () => {
  it('rechaza comillas sin cerrar o mal ubicadas', () => {
    assert.throws(() => parsearCsvCrudo('a,b\n"sin cerrar,123'), /mal formado/i);
    assert.throws(() => parsearCsvCrudo('a,b\n"cerrada"basura,123'), /mal formado/i);
    assert.throws(() => parsearCsvCrudo('a,b\nval"or,123'), /mal formado/i);
  });

  it('reporta encabezados faltantes, filas inválidas y límites excedidos sin romper la importación', () => {
    const sinColumnas = importarMovimientosCsv('col1,col2\n1,2');
    assert.equal(sinColumnas.movimientos.length, 0);
    assert.match(sinColumnas.errores[0], /columnas obligatorias/i);

    const mixto = [
      'fecha,tipo,categoria,monto,nota',
      '2026-02-29,gasto,Comida,100.00,Fecha inexistente',
      '2026-03-05,desconocido,Comida,100.00,Tipo inválido',
      '2026-03-05,gasto,Comida,-50.00,Monto negativo',
      '2026-03-05,gasto,Comida,50.00,Fila correcta'
    ].join('\n');

    const resMixto = importarMovimientosCsv(mixto);
    assert.equal(resMixto.movimientos.length, 1);
    assert.equal(resMixto.movimientos[0].nota, 'Fila correcta');
    assert.equal(resMixto.errores.length, 3);

    const limiteFilas = importarMovimientosCsv(
      'fecha,tipo,monto\n2026-03-01,gasto,10\n2026-03-02,gasto,20',
      { maxFilas: 1 }
    );
    assert.equal(limiteFilas.movimientos.length, 0);
    assert.match(limiteFilas.errores[0], /límite/i);

    const limiteBytes = importarMovimientosCsv('fecha,tipo,monto\n2026-03-01,gasto,10', { maxBytes: 10 });
    assert.equal(limiteBytes.movimientos.length, 0);
    assert.match(limiteBytes.errores[0], /tamaño máximo/i);
  });

  it('respeta los límites globales de categorías y movimientos y traduce errores al inglés', () => {
    const csvMuchos = [
      'fecha,tipo,categoria,monto,nota',
      '2026-03-01,gasto,CatA,10,uno',
      '2026-03-02,gasto,CatB,20,dos',
      '2026-03-03,gasto,CatC,30,tres'
    ].join('\n');

    const limCat = importarMovimientosCsv(csvMuchos, {
      categoriasExistentes: CATEGORIAS,
      maxCategorias: 3 // ya hay 2 existentes -> solo cabe 1 nueva
    });
    assert.equal(limCat.categoriasNuevas.length, 1);
    assert.equal(limCat.movimientos.length, 1);
    assert.equal(limCat.errores.length, 2);
    assert.match(limCat.errores[0], /límite máximo de 3 categorías/i);

    const limMov = importarMovimientosCsv(csvMuchos, {
      categoriasExistentes: CATEGORIAS,
      movimientosExistentesCount: 19_999,
      maxMovimientosTotales: 20_000,
      idioma: 'en'
    });
    assert.equal(limMov.movimientos.length, 1);
    assert.equal(limMov.errores.length, 2);
    assert.match(limMov.errores[0], /maximum limit of 20000 transactions/i);

    const sinColumnasEn = importarMovimientosCsv('col1,col2\n1,2', { idioma: 'en' });
    assert.match(sinColumnasEn.errores[0], /Missing required header columns/i);
  });
});
