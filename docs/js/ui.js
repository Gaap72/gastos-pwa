// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Capa de renderizado del DOM para Gastos PWA.
 * Seguridad: nunca usa innerHTML, outerHTML ni insertAdjacentHTML.
 * Todo dato de usuario se inserta mediante textContent y creación explícita de nodos.
 */

import {
  formatearFechaLocal,
  formatearMes,
  formatearMoneda,
  formatearPorcentaje
} from './formato.js';
import { obtenerNombreCategoria, t } from './i18n.js';
import { renderizarGraficaBarras, renderizarGraficaDona } from './graficas.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, clase = '', texto = null) {
  const nodo = document.createElement(tag);
  if (clase) nodo.className = clase;
  if (texto !== null) nodo.textContent = texto;
  return nodo;
}

function crearPuntoColorSvg(colorHex) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('class', 'punto-color-svg');
  svg.setAttribute('aria-hidden', 'true');
  const circ = document.createElementNS(SVG_NS, 'circle');
  circ.setAttribute('cx', '6');
  circ.setAttribute('cy', '6');
  circ.setAttribute('r', '5');
  circ.setAttribute('fill', colorHex);
  svg.appendChild(circ);
  return svg;
}

export function aplicarTraduccionesEstaticas(idioma) {
  document.documentElement.lang = idioma;
  document.title = t(idioma, 'appTitulo');

  for (const nodo of document.querySelectorAll('[data-i18n]')) {
    const clave = nodo.getAttribute('data-i18n');
    nodo.textContent = t(idioma, clave);
  }

  const nav = document.getElementById('nav-principal');
  if (nav) nav.setAttribute('aria-label', t(idioma, 'navAriaLabel'));

  const btnIdioma = document.getElementById('btn-idioma');
  if (btnIdioma) {
    btnIdioma.textContent = t(idioma, 'idiomaBoton');
    btnIdioma.setAttribute('aria-label', t(idioma, 'idiomaAria'));
  }

  const notaInput = document.getElementById('mov-nota');
  if (notaInput) notaInput.placeholder = t(idioma, 'notaPlaceholder');

  const buscarInput = document.getElementById('filtro-texto');
  if (buscarInput) buscarInput.placeholder = t(idioma, 'buscarPlaceholder');

  for (const id of ['btn-mes-anterior', 'btn-mes-anterior-pres']) {
    const btn = document.getElementById(id);
    if (btn) btn.setAttribute('aria-label', t(idioma, 'mesAnterior'));
  }
  for (const id of ['btn-mes-siguiente', 'btn-mes-siguiente-pres']) {
    const btn = document.getElementById(id);
    if (btn) btn.setAttribute('aria-label', t(idioma, 'mesSiguiente'));
  }
}

/**
 * Calcula los títulos y botones de los formularios según si están en modo creación o edición,
 * evitando que un re-renderizado o cambio de idioma oculte el modo edición activo.
 */
export function sincronizarTextosModoFormularios(idioma) {
  const editandoMov = Boolean(document.getElementById('mov-id')?.value.trim());
  const tituloMov = document.getElementById('titulo-form-movimiento');
  const btnMov = document.getElementById('btn-guardar-mov');
  const cancelarMov = document.getElementById('btn-cancelar-mov');
  if (tituloMov) tituloMov.textContent = t(idioma, editandoMov ? 'editarMovimiento' : 'nuevoMovimiento');
  if (btnMov) btnMov.textContent = t(idioma, editandoMov ? 'guardarCambios' : 'guardarMovimiento');
  if (cancelarMov) cancelarMov.hidden = !editandoMov;

  const editandoCat = Boolean(document.getElementById('cat-id')?.value.trim());
  const tituloCat = document.getElementById('titulo-form-categoria');
  const btnCat = document.getElementById('btn-guardar-cat');
  const cancelarCat = document.getElementById('btn-cancelar-cat');
  if (tituloCat) tituloCat.textContent = t(idioma, editandoCat ? 'editarCategoria' : 'nuevaCategoria');
  if (btnCat) btnCat.textContent = t(idioma, editandoCat ? 'guardarCambios' : 'guardarCategoria');
  if (cancelarCat) cancelarCat.hidden = !editandoCat;

  const editandoRec = Boolean(document.getElementById('rec-id')?.value.trim());
  const tituloRec = document.getElementById('titulo-form-recurrente');
  const btnRec = document.getElementById('btn-guardar-rec');
  const cancelarRec = document.getElementById('btn-cancelar-rec');
  if (tituloRec) tituloRec.textContent = t(idioma, editandoRec ? 'editarRecurrente' : 'nuevoRecurrente');
  if (btnRec) btnRec.textContent = t(idioma, editandoRec ? 'guardarCambios' : 'guardarRecurrente');
  if (cancelarRec) cancelarRec.hidden = !editandoRec;
}

export function aplicarTema(tema) {
  const raiz = document.documentElement;
  if (tema === 'claro' || tema === 'oscuro') {
    raiz.setAttribute('data-tema', tema);
  } else {
    raiz.removeAttribute('data-tema');
  }
}

export function mostrarVista(nombreVista) {
  const vistas = ['resumen', 'movimientos', 'presupuestos', 'recurrentes', 'datos'];
  for (const v of vistas) {
    const seccion = document.getElementById(`vista-${v}`);
    if (seccion) seccion.hidden = v !== nombreVista;
  }

  for (const btn of document.querySelectorAll('.nav-btn')) {
    const activa = btn.getAttribute('data-vista') === nombreVista;
    btn.classList.toggle('activo', activa);
    if (activa) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  }
}

function describirComparacion(deltaCentavos, deltaPct, mesAnteriorIso, idioma) {
  const mesTexto = formatearMes(mesAnteriorIso, idioma);
  if (deltaPct === null) {
    return t(idioma, 'sinDatosPrevios', { mes: mesTexto });
  }
  if (deltaCentavos === 0) {
    return t(idioma, 'sinCambio', { mes: mesTexto });
  }
  const signo = deltaCentavos > 0 ? '+' : '';
  return `${signo}${formatearPorcentaje(deltaPct, idioma)} (${signo}${formatearMoneda(deltaCentavos, idioma)}) ${t(idioma, 'vsMesAnterior', { mes: mesTexto })}`;
}

export function renderizarResumen({
  idioma,
  estaVacio,
  mesSeleccionado,
  resumenMensual,
  gruposDona,
  seriesBarras,
  presupuestos
}) {
  const panelBienvenida = document.getElementById('panel-bienvenida');
  const panelContenido = document.getElementById('panel-resumen-contenido');

  panelBienvenida.hidden = !estaVacio;
  panelContenido.hidden = estaVacio;
  if (estaVacio) return;

  const etiquetaMes = formatearMes(mesSeleccionado, idioma);
  document.getElementById('etiqueta-mes-actual').textContent = etiquetaMes;

  const { actual, comparacion, mesAnterior } = resumenMensual;
  document.getElementById('kpi-ingresos').textContent = formatearMoneda(actual.ingresosCentavos, idioma);
  document.getElementById('kpi-gastos').textContent = formatearMoneda(actual.gastosCentavos, idioma);
  document.getElementById('kpi-saldo').textContent = formatearMoneda(actual.saldoCentavos, idioma);

  document.getElementById('kpi-ingresos-comp').textContent = describirComparacion(
    comparacion.ingresosDeltaCentavos,
    comparacion.ingresosDeltaPorcentaje,
    mesAnterior,
    idioma
  );
  document.getElementById('kpi-gastos-comp').textContent = describirComparacion(
    comparacion.gastosDeltaCentavos,
    comparacion.gastosDeltaPorcentaje,
    mesAnterior,
    idioma
  );

  const signoSaldo = comparacion.saldoDeltaCentavos > 0 ? '+' : '';
  document.getElementById('kpi-saldo-comp').textContent =
    `${signoSaldo}${formatearMoneda(comparacion.saldoDeltaCentavos, idioma)} ${t(idioma, 'vsMesAnterior', { mes: formatearMes(mesAnterior, idioma) })}`;

  // Alertas de presupuesto visibles en el resumen cuando hay presupuestos configurados
  const bloquePres = document.getElementById('bloque-presupuestos-resumen');
  const listaPres = document.getElementById('lista-presupuestos-resumen');
  if (presupuestos.length > 0) {
    bloquePres.hidden = false;
    renderizarTarjetasPresupuesto(listaPres, presupuestos, idioma);
  } else {
    bloquePres.hidden = true;
    listaPres.replaceChildren();
  }

  renderizarGraficaDona(document.getElementById('contenedor-grafica-dona'), gruposDona, idioma);
  renderizarGraficaBarras(document.getElementById('contenedor-grafica-barras'), seriesBarras, idioma);
}

export function renderizarTarjetasPresupuesto(contenedor, presupuestos, idioma) {
  contenedor.replaceChildren();

  for (const item of presupuestos) {
    const tarjeta = el('div', `presupuesto-item estado-${item.estado}`);

    const cab = el('div', 'presupuesto-cabecera');
    const titulo = el('span', 'presupuesto-nombre');
    titulo.append(crearPuntoColorSvg(item.color), document.createTextNode(` ${item.icono} ${item.nombre}`));
    const pct = el('span', 'presupuesto-pct', formatearPorcentaje(item.porcentaje, idioma));
    cab.append(titulo, pct);

    const barra = el('progress', `barra-progreso estado-${item.estado}`);
    barra.max = 100;
    barra.value = item.porcentajeBarra;
    barra.setAttribute('aria-label', `${item.nombre}: ${formatearPorcentaje(item.porcentaje, idioma)}`);

    const pie = el('div', 'presupuesto-pie');
    pie.append(
      el('span', '', t(idioma, 'presupuestoUsado', {
        gastado: formatearMoneda(item.gastadoCentavos, idioma),
        limite: formatearMoneda(item.presupuestoCentavos, idioma)
      })),
      el(
        'span',
        '',
        item.restanteCentavos >= 0
          ? t(idioma, 'presupuestoRestante', { monto: formatearMoneda(item.restanteCentavos, idioma) })
          : t(idioma, 'presupuestoExcedidoPor', { monto: formatearMoneda(Math.abs(item.restanteCentavos), idioma) })
      )
    );

    tarjeta.append(cab, barra, pie);

    if (item.estado === 'excedido') {
      const claveAlerta = item.restanteCentavos < 0 ? 'alertaExcedido' : 'alerta100';
      const chip = el('span', 'alerta-chip excedido', t(idioma, claveAlerta));
      chip.setAttribute('role', 'status');
      tarjeta.appendChild(chip);
    } else if (item.estado === 'advertencia') {
      const chip = el('span', 'alerta-chip advertencia', t(idioma, 'alerta80'));
      chip.setAttribute('role', 'status');
      tarjeta.appendChild(chip);
    }

    contenedor.appendChild(tarjeta);
  }
}

export function poblarSelectCategorias(selectEl, categorias, tipoFiltro = null, incluirTodas = false, idioma = 'es') {
  const valorAnterior = selectEl.value;
  selectEl.replaceChildren();

  if (incluirTodas) {
    const optTodas = el('option', '', t(idioma, 'todasCategorias'));
    optTodas.value = '';
    selectEl.appendChild(optTodas);
  }

  const filtradas = tipoFiltro
    ? categorias.filter((c) => c.tipo === tipoFiltro || c.tipo === 'ambos')
    : categorias;

  const lista = filtradas.length > 0 ? filtradas : categorias;

  for (const cat of lista) {
    const opt = el('option', '', `${cat.icono} ${obtenerNombreCategoria(cat, idioma)}`);
    opt.value = cat.id;
    selectEl.appendChild(opt);
  }

  if (valorAnterior && Array.from(selectEl.options).some((o) => o.value === valorAnterior)) {
    selectEl.value = valorAnterior;
  }
}

export function poblarSelectMeses(selectEl, mesesDisponibles, mesSeleccionado, idioma) {
  selectEl.replaceChildren();

  const optTodos = el('option', '', t(idioma, 'todosLosMeses'));
  optTodos.value = 'todos';
  selectEl.appendChild(optTodos);

  for (const mes of mesesDisponibles) {
    const opt = el('option', '', formatearMes(mes, idioma));
    opt.value = mes;
    selectEl.appendChild(opt);
  }

  if (Array.from(selectEl.options).some((o) => o.value === mesSeleccionado)) {
    selectEl.value = mesSeleccionado;
  }
}

export function renderizarListaMovimientos({
  movimientos,
  mapaCategorias,
  idioma,
  alEditar,
  alEliminar
}) {
  const titulo = document.getElementById('titulo-vista-movimientos');
  titulo.textContent = t(idioma, 'listaMovimientosTitulo', { n: movimientos.length });

  const lista = document.getElementById('lista-movimientos');
  const vacio = document.getElementById('vacio-movimientos');
  lista.replaceChildren();

  if (movimientos.length === 0) {
    vacio.hidden = false;
    return;
  }
  vacio.hidden = true;

  for (const mov of movimientos) {
    const cat = mapaCategorias.get(mov.categoriaId);
    const nombreCat = obtenerNombreCategoria(cat, idioma);
    const li = el('li', 'mov-item');

    const izq = el('div', 'mov-izq');
    const iconoWrap = el('div', 'mov-icono-wrap', cat ? cat.icono : '🏷️');
    iconoWrap.setAttribute('aria-hidden', 'true');

    const info = el('div', 'mov-info');
    const tit = el('div', 'mov-titulo');
    if (cat) tit.appendChild(crearPuntoColorSvg(cat.color));
    tit.appendChild(el('span', '', mov.nota || nombreCat));

    if (mov.ejemplo) {
      tit.appendChild(el('span', 'etiqueta-badge', t(idioma, 'etiquetaEjemplo')));
    }
    if (mov.recurrenteId) {
      tit.appendChild(el('span', 'etiqueta-badge', t(idioma, 'etiquetaRecurrente')));
    }

    const subTexto = `${nombreCat} · ${formatearFechaLocal(mov.fecha, idioma)}`;
    info.append(tit, el('div', 'mov-sub', subTexto));
    izq.append(iconoWrap, info);

    const der = el('div', 'mov-der');
    const signo = mov.tipo === 'ingreso' ? '+' : '-';
    const montoEl = el('span', `mov-monto ${mov.tipo}`, `${signo}${formatearMoneda(mov.montoCentavos, idioma)}`);

    const btnEditar = el('button', 'btn btn-secundario btn-sm', t(idioma, 'editar'));
    btnEditar.type = 'button';
    btnEditar.addEventListener('click', () => alEditar(mov));

    const btnEliminar = el('button', 'btn btn-secundario btn-sm', t(idioma, 'eliminar'));
    btnEliminar.type = 'button';
    btnEliminar.addEventListener('click', () => alEliminar(mov));

    der.append(montoEl, btnEditar, btnEliminar);
    li.append(izq, der);
    lista.appendChild(li);
  }
}

export function renderizarVistaPresupuestos({
  mesSeleccionado,
  presupuestos,
  categorias,
  idioma,
  alEditarCategoria,
  alEliminarCategoria
}) {
  document.getElementById('etiqueta-mes-pres').textContent = formatearMes(mesSeleccionado, idioma);

  const listaPres = document.getElementById('lista-presupuestos');
  const vacioPres = document.getElementById('vacio-presupuestos');
  if (presupuestos.length === 0) {
    listaPres.replaceChildren();
    vacioPres.hidden = false;
  } else {
    vacioPres.hidden = true;
    renderizarTarjetasPresupuesto(listaPres, presupuestos, idioma);
  }

  const listaCat = document.getElementById('lista-categorias');
  listaCat.replaceChildren();

  for (const cat of categorias) {
    const li = el('li', 'fila-item');
    const izq = el('div', 'mov-izq');
    const info = el('div', 'mov-info');

    const tit = el('div', 'mov-titulo');
    tit.append(
      crearPuntoColorSvg(cat.color),
      document.createTextNode(` ${cat.icono} ${obtenerNombreCategoria(cat, idioma)}`)
    );

    const tipoTexto = cat.tipo === 'gasto'
      ? t(idioma, 'tipoGasto')
      : cat.tipo === 'ingreso'
        ? t(idioma, 'tipoIngreso')
        : t(idioma, 'tipoAmbos');
    const presTexto = cat.presupuestoCentavos > 0
      ? ` · ${formatearMoneda(cat.presupuestoCentavos, idioma)}${t(idioma, 'porMes')}`
      : '';
    info.append(tit, el('div', 'mov-sub', `${tipoTexto}${presTexto}`));
    izq.appendChild(info);

    const acciones = el('div', 'acciones-grupo');
    const btnEdit = el('button', 'btn btn-secundario btn-sm', t(idioma, 'editar'));
    btnEdit.type = 'button';
    btnEdit.addEventListener('click', () => alEditarCategoria(cat));

    const btnDel = el('button', 'btn btn-secundario btn-sm', t(idioma, 'eliminar'));
    btnDel.type = 'button';
    btnDel.addEventListener('click', () => alEliminarCategoria(cat));

    acciones.append(btnEdit, btnDel);
    li.append(izq, acciones);
    listaCat.appendChild(li);
  }
}

export function renderizarVistaRecurrentes({
  recurrentes,
  mapaCategorias,
  idioma,
  alAlternarActivo,
  alEditar,
  alEliminar
}) {
  const lista = document.getElementById('lista-recurrentes');
  const vacio = document.getElementById('vacio-recurrentes');
  lista.replaceChildren();

  if (recurrentes.length === 0) {
    vacio.hidden = false;
    return;
  }
  vacio.hidden = true;

  for (const rec of recurrentes) {
    const cat = mapaCategorias.get(rec.categoriaId);
    const li = el('li', 'fila-item');

    const izq = el('div', 'mov-izq');
    const info = el('div', 'mov-info');
    const tit = el('div', 'mov-titulo');
    if (cat) tit.appendChild(crearPuntoColorSvg(cat.color));
    tit.appendChild(el('span', '', `${cat ? cat.icono : '🔁'} ${rec.nota}`));
    tit.appendChild(el('span', 'etiqueta-badge', rec.activo ? t(idioma, 'activo') : t(idioma, 'pausado')));
    if (rec.ejemplo) {
      tit.appendChild(el('span', 'etiqueta-badge', t(idioma, 'etiquetaEjemplo')));
    }

    const sub = `${t(idioma, 'cadaDia', { dia: rec.diaDelMes })} · ${t(idioma, 'desdeFecha', { fecha: formatearFechaLocal(rec.fechaInicio, idioma) })}`;
    info.append(tit, el('div', 'mov-sub', sub));
    izq.appendChild(info);

    const der = el('div', 'mov-der');
    const signo = rec.tipo === 'ingreso' ? '+' : '-';
    der.appendChild(el('span', `mov-monto ${rec.tipo}`, `${signo}${formatearMoneda(rec.montoCentavos, idioma)}`));

    const btnToggle = el('button', 'btn btn-secundario btn-sm', rec.activo ? t(idioma, 'pausar') : t(idioma, 'activar'));
    btnToggle.type = 'button';
    btnToggle.addEventListener('click', () => alAlternarActivo(rec));

    const btnEdit = el('button', 'btn btn-secundario btn-sm', t(idioma, 'editar'));
    btnEdit.type = 'button';
    btnEdit.addEventListener('click', () => alEditar(rec));

    const btnDel = el('button', 'btn btn-secundario btn-sm', t(idioma, 'eliminar'));
    btnDel.type = 'button';
    btnDel.addEventListener('click', () => alEliminar(rec));

    der.append(btnToggle, btnEdit, btnDel);
    li.append(izq, der);
    lista.appendChild(li);
  }
}
