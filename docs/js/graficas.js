// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Gráficas propias en SVG (dona por categoría y barras agrupadas por mes)
 * sin dependencias externas ni uso de innerHTML.
 * Incluye texto alternativo (<title>, <desc>) y tabla HTML equivalente para lectores de pantalla.
 */

import { formatearMesCorto, formatearMoneda, formatearPorcentaje } from './formato.js';
import { t } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function crearSvg(tag, attrs = {}, texto = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  if (texto !== null) {
    el.textContent = texto;
  }
  return el;
}

function crearHtml(tag, clase = '', texto = null) {
  const el = document.createElement(tag);
  if (clase) el.className = clase;
  if (texto !== null) el.textContent = texto;
  return el;
}

/**
 * Calcula geometría pura (stroke-dasharray y stroke-dashoffset) para la gráfica de dona.
 * Exportada para pruebas unitarias en Node sin DOM.
 */
export function calcularSegmentosDona(grupos, radio = 76) {
  const circunferencia = 2 * Math.PI * radio;
  const totalCentavos = grupos.reduce((acc, g) => acc + g.totalCentavos, 0);
  if (totalCentavos <= 0) return { circunferencia, totalCentavos: 0, segmentos: [] };

  let acumulado = 0;
  const segmentos = grupos.map((g) => {
    const fraccion = g.totalCentavos / totalCentavos;
    const largo = fraccion * circunferencia;
    const offset = -acumulado;
    acumulado += largo;
    return {
      ...g,
      fraccion,
      largo: Number(largo.toFixed(2)),
      offset: Number(offset.toFixed(2))
    };
  });

  return { circunferencia: Number(circunferencia.toFixed(2)), totalCentavos, segmentos };
}

/**
 * Calcula escala superior limpia y alturas de barras en píxeles.
 * Exportada para pruebas unitarias en Node sin DOM.
 */
export function calcularEscalaBarras(series, alturaDibujo = 150) {
  let maximo = 0;
  for (const item of series) {
    if (item.ingresosCentavos > maximo) maximo = item.ingresosCentavos;
    if (item.gastosCentavos > maximo) maximo = item.gastosCentavos;
  }
  if (maximo === 0) {
    return {
      techoCentavos: 10000,
      barras: series.map((s) => ({ ...s, altoIngresos: 0, altoGastos: 0 }))
    };
  }

  // Redondea el techo a un múltiplo agradable en pesos para líneas guía legibles.
  const pesosMax = maximo / 100;
  const magnitud = 10 ** Math.floor(Math.log10(pesosMax));
  const techoPesos = Math.ceil(pesosMax / (magnitud / 2)) * (magnitud / 2);
  const techoCentavos = Math.max(maximo, Math.round(techoPesos * 100));

  const barras = series.map((s) => ({
    ...s,
    altoIngresos: Math.round((s.ingresosCentavos / techoCentavos) * alturaDibujo),
    altoGastos: Math.round((s.gastosCentavos / techoCentavos) * alturaDibujo)
  }));

  return { techoCentavos, barras };
}

/**
 * Renderiza la gráfica de dona de gastos por categoría junto con leyenda y tabla accesible.
 */
export function renderizarGraficaDona(contenedor, grupos, idioma = 'es') {
  contenedor.replaceChildren();

  if (!grupos || grupos.length === 0) {
    contenedor.appendChild(crearHtml('p', 'estado-vacio-grafica', t(idioma, 'graficaSinGastos')));
    return;
  }

  const radio = 74;
  const { circunferencia, totalCentavos, segmentos } = calcularSegmentosDona(grupos, radio);
  const idTitulo = 'titulo-grafica-dona';
  const idDesc = 'desc-grafica-dona';

  const envoltorio = crearHtml('div', 'dona-layout');

  const svg = crearSvg('svg', {
    viewBox: '0 0 220 220',
    class: 'grafica-svg grafica-dona',
    role: 'img',
    'aria-labelledby': `${idTitulo} ${idDesc}`
  });

  svg.appendChild(crearSvg('title', { id: idTitulo }, t(idioma, 'graficaDonaTitulo')));
  const resumenTexto = segmentos
    .map((s) => `${s.nombre}: ${formatearMoneda(s.totalCentavos, idioma)} (${formatearPorcentaje(s.porcentaje, idioma)})`)
    .join('; ');
  svg.appendChild(crearSvg('desc', { id: idDesc }, resumenTexto));

  // Anillo base
  svg.appendChild(crearSvg('circle', {
    cx: 110,
    cy: 110,
    r: radio,
    fill: 'none',
    class: 'dona-fondo',
    'stroke-width': 28
  }));

  const grupoArcos = crearSvg('g', { transform: 'rotate(-90 110 110)' });
  for (const seg of segmentos) {
    const arco = crearSvg('circle', {
      cx: 110,
      cy: 110,
      r: radio,
      fill: 'none',
      stroke: seg.color,
      'stroke-width': 28,
      'stroke-dasharray': `${seg.largo} ${circunferencia}`,
      'stroke-dashoffset': seg.offset
    });
    arco.appendChild(crearSvg('title', {}, `${seg.nombre}: ${formatearMoneda(seg.totalCentavos, idioma)} (${formatearPorcentaje(seg.porcentaje, idioma)})`));
    grupoArcos.appendChild(arco);
  }
  svg.appendChild(grupoArcos);

  // Texto central de total
  svg.appendChild(crearSvg('text', {
    x: 110,
    y: 104,
    'text-anchor': 'middle',
    class: 'dona-etiqueta-centro'
  }, t(idioma, 'gastos')));

  svg.appendChild(crearSvg('text', {
    x: 110,
    y: 126,
    'text-anchor': 'middle',
    class: 'dona-valor-centro'
  }, formatearMoneda(totalCentavos, idioma)));

  envoltorio.appendChild(svg);

  // Leyenda visual
  const leyenda = crearHtml('ul', 'leyenda-dona');
  for (const seg of segmentos) {
    const li = crearHtml('li', 'leyenda-item');
    const indicador = crearSvg('svg', {
      viewBox: '0 0 12 12',
      class: 'punto-color-svg',
      'aria-hidden': 'true'
    });
    indicador.appendChild(crearSvg('circle', { cx: 6, cy: 6, r: 5, fill: seg.color }));

    const nombre = crearHtml('span', 'leyenda-nombre', `${seg.icono} ${seg.nombre}`);
    const valor = crearHtml(
      'span',
      'leyenda-valor',
      `${formatearMoneda(seg.totalCentavos, idioma)} (${formatearPorcentaje(seg.porcentaje, idioma)})`
    );

    li.append(indicador, nombre, valor);
    leyenda.appendChild(li);
  }
  envoltorio.appendChild(leyenda);
  contenedor.appendChild(envoltorio);

  // Tabla equivalente accesible para lectores de pantalla y consulta detallada
  const detalles = crearHtml('details', 'tabla-accesible-bloque');
  detalles.appendChild(crearHtml('summary', 'tabla-accesible-resumen', t(idioma, 'verTablaAccesible')));

  const tabla = crearHtml('table', 'tabla-datos');
  const caption = crearHtml('caption', 'sr-only', t(idioma, 'graficaDonaTitulo'));
  const thead = crearHtml('thead');
  const trHead = crearHtml('tr');
  for (const clave of ['colCategoria', 'colMonto', 'colPorcentaje']) {
    const th = crearHtml('th', '', t(idioma, clave));
    th.scope = 'col';
    trHead.appendChild(th);
  }
  thead.appendChild(trHead);

  const tbody = crearHtml('tbody');
  for (const seg of segmentos) {
    const tr = crearHtml('tr');
    tr.append(
      crearHtml('td', '', `${seg.icono} ${seg.nombre}`),
      crearHtml('td', 'num', formatearMoneda(seg.totalCentavos, idioma)),
      crearHtml('td', 'num', formatearPorcentaje(seg.porcentaje, idioma))
    );
    tbody.appendChild(tr);
  }

  tabla.append(caption, thead, tbody);
  detalles.appendChild(tabla);
  contenedor.appendChild(detalles);
}

/**
 * Renderiza la gráfica de barras mensual (ingresos vs gastos) con tabla equivalente accesible.
 */
export function renderizarGraficaBarras(contenedor, series, idioma = 'es') {
  contenedor.replaceChildren();

  const hayActividad = series.some((s) => s.ingresosCentavos > 0 || s.gastosCentavos > 0);
  if (!hayActividad) {
    contenedor.appendChild(crearHtml('p', 'estado-vacio-grafica', t(idioma, 'graficaSinDatos')));
    return;
  }

  const ancho = 500;
  const alto = 230;
  const margenIzq = 68;
  const margenDer = 16;
  const margenSup = 20;
  const margenInf = 38;
  const anchoDibujo = ancho - margenIzq - margenDer;
  const altoDibujo = alto - margenSup - margenInf;

  const { techoCentavos, barras } = calcularEscalaBarras(series, altoDibujo);
  const idTitulo = 'titulo-grafica-barras';
  const idDesc = 'desc-grafica-barras';

  const svg = crearSvg('svg', {
    viewBox: `0 0 ${ancho} ${alto}`,
    class: 'grafica-svg grafica-barras',
    role: 'img',
    'aria-labelledby': `${idTitulo} ${idDesc}`
  });

  svg.appendChild(crearSvg('title', { id: idTitulo }, t(idioma, 'graficaBarrasTitulo')));
  const descTexto = series
    .map((s) => `${formatearMesCorto(s.mes, idioma)}: ${t(idioma, 'ingresos')} ${formatearMoneda(s.ingresosCentavos, idioma)}, ${t(idioma, 'gastos')} ${formatearMoneda(s.gastosCentavos, idioma)}`)
    .join('; ');
  svg.appendChild(crearSvg('desc', { id: idDesc }, descTexto));

  // Líneas horizontales guía (0%, 50%, 100%)
  for (const paso of [0, 0.5, 1]) {
    const y = margenSup + altoDibujo - Math.round(altoDibujo * paso);
    svg.appendChild(crearSvg('line', {
      x1: margenIzq,
      y1: y,
      x2: ancho - margenDer,
      y2: y,
      class: 'barra-guia'
    }));

    const valorPaso = Math.round(techoCentavos * paso);
    const etiqueta = valorPaso === 0 ? '$0' : formatearMoneda(valorPaso, idioma).replace(/\.00$/, '');
    svg.appendChild(crearSvg('text', {
      x: margenIzq - 8,
      y: y + 4,
      'text-anchor': 'end',
      class: 'barra-eje-texto'
    }, etiqueta));
  }

  // Grupos de barras por mes
  const pasoGrupo = anchoDibujo / barras.length;
  const anchoBarra = Math.min(22, Math.max(10, Math.floor(pasoGrupo * 0.32)));
  const separacion = 4;

  barras.forEach((b, idx) => {
    const centroX = margenIzq + pasoGrupo * idx + pasoGrupo / 2;
    const baseY = margenSup + altoDibujo;

    // Barra de ingresos
    const rectIng = crearSvg('rect', {
      x: centroX - anchoBarra - separacion / 2,
      y: baseY - b.altoIngresos,
      width: anchoBarra,
      height: Math.max(0, b.altoIngresos),
      rx: 4,
      class: 'barra-ingreso'
    });
    rectIng.appendChild(crearSvg('title', {}, `${formatearMesCorto(b.mes, idioma)} · ${t(idioma, 'ingresos')}: ${formatearMoneda(b.ingresosCentavos, idioma)}`));
    svg.appendChild(rectIng);

    // Barra de gastos
    const rectGas = crearSvg('rect', {
      x: centroX + separacion / 2,
      y: baseY - b.altoGastos,
      width: anchoBarra,
      height: Math.max(0, b.altoGastos),
      rx: 4,
      class: 'barra-gasto'
    });
    rectGas.appendChild(crearSvg('title', {}, `${formatearMesCorto(b.mes, idioma)} · ${t(idioma, 'gastos')}: ${formatearMoneda(b.gastosCentavos, idioma)}`));
    svg.appendChild(rectGas);

    // Etiqueta del mes
    svg.appendChild(crearSvg('text', {
      x: centroX,
      y: baseY + 20,
      'text-anchor': 'middle',
      class: 'barra-eje-texto'
    }, formatearMesCorto(b.mes, idioma)));
  });

  contenedor.appendChild(svg);

  // Leyenda corta de colores
  const leyenda = crearHtml('div', 'leyenda-barras');
  const itemIng = crearHtml('span', 'leyenda-barra-item');
  const dotIng = crearHtml('span', 'muestra-barra muestra-ingreso');
  dotIng.setAttribute('aria-hidden', 'true');
  itemIng.append(dotIng, document.createTextNode(t(idioma, 'ingresos')));

  const itemGas = crearHtml('span', 'leyenda-barra-item');
  const dotGas = crearHtml('span', 'muestra-barra muestra-gasto');
  dotGas.setAttribute('aria-hidden', 'true');
  itemGas.append(dotGas, document.createTextNode(t(idioma, 'gastos')));

  leyenda.append(itemIng, itemGas);
  contenedor.appendChild(leyenda);

  // Tabla accesible equivalente
  const detalles = crearHtml('details', 'tabla-accesible-bloque');
  detalles.appendChild(crearHtml('summary', 'tabla-accesible-resumen', t(idioma, 'verTablaAccesible')));

  const tabla = crearHtml('table', 'tabla-datos');
  const caption = crearHtml('caption', 'sr-only', t(idioma, 'graficaBarrasTitulo'));
  const thead = crearHtml('thead');
  const trHead = crearHtml('tr');
  for (const clave of ['colMes', 'colIngresos', 'colGastos', 'colSaldo']) {
    const th = crearHtml('th', '', t(idioma, clave));
    th.scope = 'col';
    trHead.appendChild(th);
  }
  thead.appendChild(trHead);

  const tbody = crearHtml('tbody');
  for (const s of series) {
    const tr = crearHtml('tr');
    tr.append(
      crearHtml('td', '', formatearMesCorto(s.mes, idioma)),
      crearHtml('td', 'num', formatearMoneda(s.ingresosCentavos, idioma)),
      crearHtml('td', 'num', formatearMoneda(s.gastosCentavos, idioma)),
      crearHtml('td', 'num', formatearMoneda(s.saldoCentavos, idioma))
    );
    tbody.appendChild(tr);
  }

  tabla.append(caption, thead, tbody);
  detalles.appendChild(tabla);
  contenedor.appendChild(detalles);
}
