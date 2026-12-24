// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Controlador principal de Gastos PWA.
 * Coordina IndexedDB, lógica pura, renderizado seguro, exportación/importación,
 * deshacer borrados, instalación PWA y actualizaciones del service worker.
 */

import {
  borrarDatosEjemplo,
  borrarTodosLosDatos,
  crearObjetoRespaldo,
  eliminarCategoriaYReasignar,
  eliminarMovimiento,
  eliminarRecurrente,
  guardarCategoria,
  guardarDatosEjemplo,
  guardarMovimiento,
  guardarPreferencia,
  guardarRecurrente,
  guardarRecurrentesYMovimientos,
  guardarVariosMovimientos,
  obtenerTodo,
  restaurarRespaldoJson,
  validarRespaldoJson
} from './almacen.js';
import {
  exportarMovimientosCsv,
  importarMovimientosCsv
} from './csv.js';
import {
  centavosADecimal,
  formatearMoneda,
  mesAnterior,
  mesSiguiente,
  obtenerFechaHoyLocal,
  obtenerMesActualLocal,
  parsearMontoACentavos
} from './formato.js';
import { obtenerNombreCategoria, t } from './i18n.js';
import {
  MAX_CATEGORIAS,
  MAX_MOVIMIENTOS,
  MAX_RECURRENTES,
  CATEGORIAS_PREDETERMINADAS,
  agruparPorCategoria,
  agruparPorMes,
  calcularResumenMensual,
  evaluarPresupuestos,
  filtrarMovimientos,
  generarDatosEjemplo,
  generarMovimientosRecurrentes,
  reactivarRecurrenteSinRetroactivos,
  resolverDestinosEliminacionCategoria,
  validarCategoria,
  validarMovimiento,
  validarRecurrente
} from './logica.js';
import {
  aplicarTema,
  aplicarTraduccionesEstaticas,
  mostrarVista,
  poblarSelectCategorias,
  poblarSelectMeses,
  renderizarListaMovimientos,
  renderizarResumen,
  renderizarVistaPresupuestos,
  renderizarVistaRecurrentes,
  sincronizarTextosModoFormularios
} from './ui.js';

const estado = {
  vista: 'resumen',
  idioma: 'es',
  tema: 'auto',
  mesSeleccionado: obtenerMesActualLocal(),
  filtroMes: obtenerMesActualLocal(),
  filtroCategoria: '',
  filtroTexto: '',
  categorias: [],
  movimientos: [],
  recurrentes: [],
  ultimoBorrado: null,
  temporizadorToast: null,
  eventoInstalacion: null,
  swEnEspera: null,
  actualizacionSolicitada: false
};

function mapaCategorias() {
  return new Map(estado.categorias.map((c) => [c.id, c]));
}

function mostrarBannerError(mensaje) {
  const banner = document.getElementById('banner-error');
  const texto = document.getElementById('banner-error-texto');
  if (texto) texto.textContent = mensaje;
  if (banner) banner.hidden = false;
}

function ocultarBannerError() {
  const banner = document.getElementById('banner-error');
  if (banner) banner.hidden = true;
}

function reportarErrorAlmacenamiento(err, elementoErrorFormulario = null) {
  console.error('Error de almacenamiento local:', err);
  const mensaje = t(estado.idioma, 'errorAlmacenamientoGuardar');
  if (elementoErrorFormulario) {
    elementoErrorFormulario.textContent = mensaje;
    elementoErrorFormulario.hidden = false;
  } else {
    mostrarToast(mensaje);
  }
}

function mostrarToast(mensaje, { conDeshacer = false } = {}) {
  const zona = document.getElementById('zona-toast');
  const texto = document.getElementById('toast-mensaje');
  const btnDeshacer = document.getElementById('btn-toast-deshacer');

  if (estado.temporizadorToast) {
    clearTimeout(estado.temporizadorToast);
    estado.temporizadorToast = null;
  }

  texto.textContent = mensaje;
  btnDeshacer.hidden = !conDeshacer;
  zona.hidden = false;

  estado.temporizadorToast = setTimeout(() => {
    zona.hidden = true;
    btnDeshacer.hidden = true;
    estado.ultimoBorrado = null;
  }, conDeshacer ? 8000 : 4000);
}

function confirmarAccion({ titulo, texto, textoAceptar }) {
  return new Promise((resolve) => {
    const dialogo = document.getElementById('dialogo-confirmar');
    document.getElementById('dialogo-confirmar-titulo').textContent = titulo;
    document.getElementById('dialogo-confirmar-texto').textContent = texto;
    const btnAceptar = document.getElementById('btn-dialogo-aceptar');
    const btnCancelar = document.getElementById('btn-dialogo-cancelar');
    btnAceptar.textContent = textoAceptar || t(estado.idioma, 'eliminar');

    const limpiar = (resultado) => {
      btnAceptar.removeEventListener('click', onAceptar);
      btnCancelar.removeEventListener('click', onCancelar);
      dialogo.removeEventListener('cancel', onCancelar);
      if (dialogo.open) dialogo.close();
      resolve(resultado);
    };

    const onAceptar = () => limpiar(true);
    const onCancelar = () => limpiar(false);

    btnAceptar.addEventListener('click', onAceptar);
    btnCancelar.addEventListener('click', onCancelar);
    dialogo.addEventListener('cancel', onCancelar);
    dialogo.showModal();
  });
}

function abrirDobleConfirmacionBorrado() {
  const dialogo = document.getElementById('dialogo-borrar-todo');
  const titulo = document.getElementById('dialogo-wipe-titulo');
  const texto = document.getElementById('dialogo-wipe-texto');
  const bloquePalabra = document.getElementById('bloque-wipe-palabra');
  const labelPalabra = document.getElementById('label-wipe-palabra');
  const inputPalabra = document.getElementById('input-wipe-palabra');
  const btnCancelar = document.getElementById('btn-wipe-cancelar');
  const btnSiguiente = document.getElementById('btn-wipe-siguiente');

  const palabraEsperada = t(estado.idioma, 'palabraConfirmacion');
  let paso = 1;

  const prepararPaso1 = () => {
    paso = 1;
    titulo.textContent = t(estado.idioma, 'borrarTodoPaso1Titulo');
    texto.textContent = t(estado.idioma, 'borrarTodoPaso1Texto');
    bloquePalabra.hidden = true;
    inputPalabra.value = '';
    btnSiguiente.disabled = false;
    btnSiguiente.textContent = t(estado.idioma, 'continuar');
  };

  const prepararPaso2 = () => {
    paso = 2;
    titulo.textContent = t(estado.idioma, 'borrarTodoPaso2Titulo');
    texto.textContent = '';
    bloquePalabra.hidden = false;
    labelPalabra.textContent = t(estado.idioma, 'borrarTodoPaso2Texto');
    inputPalabra.value = '';
    inputPalabra.placeholder = palabraEsperada;
    btnSiguiente.disabled = true;
    btnSiguiente.textContent = t(estado.idioma, 'borrarTodoConfirmar');
    inputPalabra.focus();
  };

  const alEscribir = () => {
    btnSiguiente.disabled = inputPalabra.value.trim().toUpperCase() !== palabraEsperada;
  };

  const cerrar = () => {
    inputPalabra.removeEventListener('input', alEscribir);
    btnSiguiente.removeEventListener('click', alAvanzar);
    btnCancelar.removeEventListener('click', cerrar);
    dialogo.removeEventListener('cancel', cerrar);
    if (dialogo.open) dialogo.close();
  };

  const alAvanzar = async () => {
    if (paso === 1) {
      prepararPaso2();
      return;
    }
    if (inputPalabra.value.trim().toUpperCase() !== palabraEsperada) return;
    cerrar();
    try {
      await borrarTodosLosDatos();
      await recargarEstado();
      estado.vista = 'resumen';
      renderizarTodo();
      mostrarToast(t(estado.idioma, 'todoBorrado'));
    } catch (err) {
      reportarErrorAlmacenamiento(err);
    }
  };

  prepararPaso1();
  inputPalabra.addEventListener('input', alEscribir);
  btnSiguiente.addEventListener('click', alAvanzar);
  btnCancelar.addEventListener('click', cerrar);
  dialogo.addEventListener('cancel', cerrar);
  dialogo.showModal();
}

function obtenerMesesDisponibles() {
  const conjunto = new Set([estado.mesSeleccionado, obtenerMesActualLocal()]);
  for (const mov of estado.movimientos) {
    conjunto.add(mov.fecha.slice(0, 7));
  }
  return Array.from(conjunto).sort().reverse();
}

function actualizarBannerEjemplo() {
  const hayEjemplo =
    estado.movimientos.some((m) => m.ejemplo) ||
    estado.recurrentes.some((r) => r.ejemplo);
  document.getElementById('banner-ejemplo').hidden = !hayEjemplo;
}

function actualizarSelectsFormularios() {
  const tipoMov = document.getElementById('mov-tipo').value;
  poblarSelectCategorias(document.getElementById('mov-categoria'), estado.categorias, tipoMov, false, estado.idioma);

  const tipoRec = document.getElementById('rec-tipo').value;
  poblarSelectCategorias(document.getElementById('rec-categoria'), estado.categorias, tipoRec, false, estado.idioma);

  poblarSelectCategorias(document.getElementById('filtro-categoria'), estado.categorias, null, true, estado.idioma);
  document.getElementById('filtro-categoria').value = estado.filtroCategoria;

  poblarSelectMeses(document.getElementById('filtro-mes'), obtenerMesesDisponibles(), estado.filtroMes, estado.idioma);
}

function renderizarTodo() {
  aplicarTraduccionesEstaticas(estado.idioma);
  sincronizarTextosModoFormularios(estado.idioma);
  mostrarVista(estado.vista);
  actualizarBannerEjemplo();
  actualizarSelectsFormularios();

  const mapaCat = mapaCategorias();
  const estaVacio = estado.movimientos.length === 0 && estado.recurrentes.length === 0;
  const presupuestosMes = evaluarPresupuestos(estado.movimientos, estado.categorias, estado.mesSeleccionado, estado.idioma);
  const resumenMensual = calcularResumenMensual(estado.movimientos, estado.mesSeleccionado);
  const movsMes = estado.movimientos.filter((m) => m.fecha.startsWith(estado.mesSeleccionado));
  const gruposDona = agruparPorCategoria(movsMes, estado.categorias, 'gasto', estado.idioma);
  const seriesBarras = agruparPorMes(estado.movimientos, 6, estado.mesSeleccionado);

  renderizarResumen({
    idioma: estado.idioma,
    estaVacio,
    mesSeleccionado: estado.mesSeleccionado,
    resumenMensual,
    gruposDona,
    seriesBarras,
    presupuestos: presupuestosMes
  });

  const filtrados = filtrarMovimientos(
    estado.movimientos,
    {
      mes: estado.filtroMes,
      categoriaId: estado.filtroCategoria,
      texto: estado.filtroTexto
    },
    mapaCat,
    estado.idioma
  );

  renderizarListaMovimientos({
    movimientos: filtrados,
    mapaCategorias: mapaCat,
    idioma: estado.idioma,
    alEditar: cargarMovimientoEnFormulario,
    alEliminar: solicitarEliminarMovimiento
  });

  renderizarVistaPresupuestos({
    mesSeleccionado: estado.mesSeleccionado,
    presupuestos: presupuestosMes,
    categorias: estado.categorias,
    idioma: estado.idioma,
    alEditarCategoria: cargarCategoriaEnFormulario,
    alEliminarCategoria: solicitarEliminarCategoria
  });

  renderizarVistaRecurrentes({
    recurrentes: estado.recurrentes,
    mapaCategorias: mapaCat,
    idioma: estado.idioma,
    alAlternarActivo: alternarEstadoRecurrente,
    alEditar: cargarRecurrenteEnFormulario,
    alEliminar: solicitarEliminarRecurrente
  });
}

async function recargarEstado() {
  const datos = await obtenerTodo();
  ocultarBannerError();
  estado.categorias = datos.categorias;
  estado.movimientos = datos.movimientos;
  estado.recurrentes = datos.recurrentes;

  if (datos.preferencias.idioma === 'es' || datos.preferencias.idioma === 'en') {
    estado.idioma = datos.preferencias.idioma;
  }
  if (['auto', 'claro', 'oscuro'].includes(datos.preferencias.tema)) {
    estado.tema = datos.preferencias.tema;
  }

  aplicarTema(estado.tema);
  const selectorTema = document.getElementById('selector-tema');
  if (selectorTema) selectorTema.value = estado.tema;
}

async function procesarRecurrentesPendientes() {
  if (estado.recurrentes.length === 0) return;
  const capacidadDisponible = MAX_MOVIMIENTOS - estado.movimientos.length;
  if (capacidadDisponible <= 0) return;

  const hoy = obtenerFechaHoyLocal();
  const { nuevosMovimientos, recurrentesActualizados } = generarMovimientosRecurrentes(
    estado.recurrentes,
    estado.movimientos,
    hoy
  );

  if (nuevosMovimientos.length === 0) return;

  const acotados = nuevosMovimientos.slice(0, capacidadDisponible);
  const descartados = nuevosMovimientos.slice(capacidadDisponible);

  // Si se alcanzó el límite máximo, no marca como generados los periodos que no cupieron.
  let reglasFinales = recurrentesActualizados;
  if (descartados.length > 0) {
    const porRecDescartados = new Map();
    for (const mov of descartados) {
      if (!porRecDescartados.has(mov.recurrenteId)) {
        porRecDescartados.set(mov.recurrenteId, new Set());
      }
      porRecDescartados.get(mov.recurrenteId).add(mov.periodoRecurrente);
    }
    reglasFinales = recurrentesActualizados.map((r) => {
      const omitidos = porRecDescartados.get(r.id);
      if (!omitidos) return r;
      return {
        ...r,
        periodosGenerados: r.periodosGenerados.filter((p) => !omitidos.has(p))
      };
    });
  }

  await guardarRecurrentesYMovimientos(reglasFinales, acotados);
  estado.recurrentes = reglasFinales;
  estado.movimientos = [...estado.movimientos, ...acotados];

  if (descartados.length > 0) {
    mostrarToast(t(estado.idioma, 'errorLimiteMovimientos', { max: MAX_MOVIMIENTOS }));
  } else {
    mostrarToast(t(estado.idioma, 'recurrentesGenerados', { n: acotados.length }));
  }
}

// --- Formularios: Movimientos ---
function limpiarFormularioMovimiento() {
  document.getElementById('mov-id').value = '';
  document.getElementById('mov-tipo').value = 'gasto';
  document.getElementById('mov-monto').value = '';
  document.getElementById('mov-fecha').value = obtenerFechaHoyLocal();
  document.getElementById('mov-nota').value = '';
  document.getElementById('error-form-movimiento').hidden = true;
  sincronizarTextosModoFormularios(estado.idioma);
  actualizarSelectsFormularios();
}

function cargarMovimientoEnFormulario(mov) {
  estado.vista = 'movimientos';
  mostrarVista('movimientos');

  document.getElementById('mov-id').value = mov.id;
  document.getElementById('mov-tipo').value = mov.tipo;
  poblarSelectCategorias(document.getElementById('mov-categoria'), estado.categorias, mov.tipo, false, estado.idioma);
  document.getElementById('mov-categoria').value = mov.categoriaId;
  document.getElementById('mov-monto').value = centavosADecimal(mov.montoCentavos);
  document.getElementById('mov-fecha').value = mov.fecha;
  document.getElementById('mov-nota').value = mov.nota || '';
  document.getElementById('error-form-movimiento').hidden = true;
  sincronizarTextosModoFormularios(estado.idioma);
  document.getElementById('mov-monto').focus();
}

async function manejarGuardarMovimiento(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('error-form-movimiento');
  errorEl.hidden = true;

  const idExistente = document.getElementById('mov-id').value.trim();
  const tipo = document.getElementById('mov-tipo').value;
  const montoCentavos = parsearMontoACentavos(document.getElementById('mov-monto').value);
  const categoriaId = document.getElementById('mov-categoria').value;
  const fecha = document.getElementById('mov-fecha').value;
  const nota = document.getElementById('mov-nota').value;

  if (!idExistente && estado.movimientos.length >= MAX_MOVIMIENTOS) {
    errorEl.textContent = t(estado.idioma, 'errorLimiteMovimientos', { max: MAX_MOVIMIENTOS });
    errorEl.hidden = false;
    return;
  }

  if (montoCentavos === null) {
    errorEl.textContent = t(estado.idioma, 'errorMonto');
    errorEl.hidden = false;
    return;
  }

  const previo = idExistente ? estado.movimientos.find((m) => m.id === idExistente) : null;
  const validacion = validarMovimiento(
    {
      ...(previo || {}),
      id: idExistente || undefined,
      montoCentavos,
      tipo,
      categoriaId,
      fecha,
      nota,
      ejemplo: previo ? previo.ejemplo : false
    },
    estado.idioma
  );

  if (!validacion.valido) {
    errorEl.textContent = validacion.errores[0];
    errorEl.hidden = false;
    return;
  }

  try {
    await guardarMovimiento(validacion.datos);
    await recargarEstado();
    estado.mesSeleccionado = validacion.datos.fecha.slice(0, 7);
    if (estado.filtroMes !== 'todos') {
      estado.filtroMes = estado.mesSeleccionado;
    }

    limpiarFormularioMovimiento();
    renderizarTodo();
    mostrarToast(t(estado.idioma, idExistente ? 'movimientoActualizado' : 'movimientoGuardado'));
  } catch (err) {
    reportarErrorAlmacenamiento(err, errorEl);
  }
}

async function solicitarEliminarMovimiento(mov) {
  const cat = mapaCategorias().get(mov.categoriaId);
  const desc = mov.nota || (cat ? obtenerNombreCategoria(cat, estado.idioma) : t(estado.idioma, 'movimientoGenerico'));
  const confirmado = await confirmarAccion({
    titulo: t(estado.idioma, 'confirmarBorrarMovTitulo'),
    texto: t(estado.idioma, 'confirmarBorrarMovTexto', {
      desc,
      monto: formatearMoneda(mov.montoCentavos, estado.idioma)
    }),
    textoAceptar: t(estado.idioma, 'eliminar')
  });

  if (!confirmado) return;

  try {
    estado.ultimoBorrado = { ...mov };
    await eliminarMovimiento(mov.id);
    await recargarEstado();
    renderizarTodo();
    mostrarToast(t(estado.idioma, 'movimientoEliminado'), { conDeshacer: true });
  } catch (err) {
    estado.ultimoBorrado = null;
    reportarErrorAlmacenamiento(err);
  }
}

async function deshacerUltimoBorrado() {
  if (!estado.ultimoBorrado) return;
  if (estado.movimientos.length >= MAX_MOVIMIENTOS) {
    mostrarToast(t(estado.idioma, 'errorLimiteMovimientos', { max: MAX_MOVIMIENTOS }));
    return;
  }
  const restaurar = estado.ultimoBorrado;
  estado.ultimoBorrado = null;
  try {
    await guardarMovimiento(restaurar);
    await recargarEstado();
    renderizarTodo();
    mostrarToast(t(estado.idioma, 'movimientoRestaurado'));
  } catch (err) {
    reportarErrorAlmacenamiento(err);
  }
}

// --- Formularios: Categorías ---
function limpiarFormularioCategoria() {
  document.getElementById('cat-id').value = '';
  document.getElementById('cat-nombre').value = '';
  document.getElementById('cat-icono').value = '🏷️';
  document.getElementById('cat-color').value = '#0f766e';
  document.getElementById('cat-tipo').value = 'gasto';
  document.getElementById('cat-presupuesto').value = '';
  document.getElementById('error-form-categoria').hidden = true;
  sincronizarTextosModoFormularios(estado.idioma);
}

function cargarCategoriaEnFormulario(cat) {
  document.getElementById('cat-id').value = cat.id;
  document.getElementById('cat-nombre').value = obtenerNombreCategoria(cat, estado.idioma);
  document.getElementById('cat-icono').value = cat.icono;
  document.getElementById('cat-color').value = cat.color;
  document.getElementById('cat-tipo').value = cat.tipo;
  document.getElementById('cat-presupuesto').value =
    cat.presupuestoCentavos > 0 ? centavosADecimal(cat.presupuestoCentavos) : '';
  document.getElementById('error-form-categoria').hidden = true;
  sincronizarTextosModoFormularios(estado.idioma);
  document.getElementById('cat-nombre').focus();
}

async function manejarGuardarCategoria(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('error-form-categoria');
  errorEl.hidden = true;

  const idExistente = document.getElementById('cat-id').value.trim();
  const nombre = document.getElementById('cat-nombre').value;
  const icono = document.getElementById('cat-icono').value;
  const color = document.getElementById('cat-color').value;
  const tipo = document.getElementById('cat-tipo').value;
  const presRaw = document.getElementById('cat-presupuesto').value.trim();

  if (!idExistente && estado.categorias.length >= MAX_CATEGORIAS) {
    errorEl.textContent = t(estado.idioma, 'errorLimiteCategorias', { max: MAX_CATEGORIAS });
    errorEl.hidden = false;
    return;
  }

  let presupuestoCentavos = 0;
  if (presRaw !== '') {
    const parseado = parsearMontoACentavos(presRaw, { permitirCero: true });
    if (parseado === null) {
      errorEl.textContent = t(estado.idioma, 'errorMonto');
      errorEl.hidden = false;
      return;
    }
    presupuestoCentavos = parseado;
  }

  const validacion = validarCategoria(
    {
      id: idExistente || undefined,
      nombre,
      icono,
      color,
      tipo,
      presupuestoCentavos
    },
    estado.idioma
  );

  if (!validacion.valido) {
    errorEl.textContent = validacion.errores[0];
    errorEl.hidden = false;
    return;
  }

  try {
    await guardarCategoria(validacion.datos);
    await recargarEstado();
    limpiarFormularioCategoria();
    renderizarTodo();
    mostrarToast(t(estado.idioma, 'categoriaGuardada'));
  } catch (err) {
    reportarErrorAlmacenamiento(err, errorEl);
  }
}

async function solicitarEliminarCategoria(cat) {
  if (estado.categorias.length <= 1) {
    mostrarToast(t(estado.idioma, 'errorUltimaCategoria'));
    return;
  }

  const confirmado = await confirmarAccion({
    titulo: t(estado.idioma, 'confirmarBorrarCatTitulo'),
    texto: t(estado.idioma, 'confirmarBorrarCatTexto', {
      nombre: obtenerNombreCategoria(cat, estado.idioma)
    }),
    textoAceptar: t(estado.idioma, 'eliminar')
  });
  if (!confirmado) return;

  const destinos = resolverDestinosEliminacionCategoria(cat.id, estado.categorias);
  if (!destinos) return;

  try {
    await eliminarCategoriaYReasignar(cat.id, destinos);
    await recargarEstado();
    renderizarTodo();
    mostrarToast(t(estado.idioma, 'categoriaEliminada'));
  } catch (err) {
    reportarErrorAlmacenamiento(err);
  }
}

// --- Formularios: Recurrentes ---
function limpiarFormularioRecurrente() {
  document.getElementById('rec-id').value = '';
  document.getElementById('rec-nota').value = '';
  document.getElementById('rec-tipo').value = 'gasto';
  document.getElementById('rec-monto').value = '';
  document.getElementById('rec-dia').value = '1';
  document.getElementById('rec-inicio').value = obtenerFechaHoyLocal();
  document.getElementById('error-form-recurrente').hidden = true;
  sincronizarTextosModoFormularios(estado.idioma);
  actualizarSelectsFormularios();
}

function cargarRecurrenteEnFormulario(rec) {
  document.getElementById('rec-id').value = rec.id;
  document.getElementById('rec-nota').value = rec.nota;
  document.getElementById('rec-tipo').value = rec.tipo;
  poblarSelectCategorias(document.getElementById('rec-categoria'), estado.categorias, rec.tipo, false, estado.idioma);
  document.getElementById('rec-categoria').value = rec.categoriaId;
  document.getElementById('rec-monto').value = centavosADecimal(rec.montoCentavos);
  document.getElementById('rec-dia').value = String(rec.diaDelMes);
  document.getElementById('rec-inicio').value = rec.fechaInicio;
  document.getElementById('error-form-recurrente').hidden = true;
  sincronizarTextosModoFormularios(estado.idioma);
  document.getElementById('rec-nota').focus();
}

async function manejarGuardarRecurrente(evento) {
  evento.preventDefault();
  const errorEl = document.getElementById('error-form-recurrente');
  errorEl.hidden = true;

  const idExistente = document.getElementById('rec-id').value.trim();
  const nota = document.getElementById('rec-nota').value;
  const tipo = document.getElementById('rec-tipo').value;
  const montoCentavos = parsearMontoACentavos(document.getElementById('rec-monto').value);
  const categoriaId = document.getElementById('rec-categoria').value;
  const diaDelMes = Number.parseInt(document.getElementById('rec-dia').value, 10);
  const fechaInicio = document.getElementById('rec-inicio').value;

  if (!idExistente && estado.recurrentes.length >= MAX_RECURRENTES) {
    errorEl.textContent = t(estado.idioma, 'errorLimiteRecurrentes', { max: MAX_RECURRENTES });
    errorEl.hidden = false;
    return;
  }

  if (montoCentavos === null) {
    errorEl.textContent = t(estado.idioma, 'errorMonto');
    errorEl.hidden = false;
    return;
  }

  const previo = idExistente ? estado.recurrentes.find((r) => r.id === idExistente) : null;
  const validacion = validarRecurrente(
    {
      ...(previo || {}),
      id: idExistente || undefined,
      nota,
      tipo,
      montoCentavos,
      categoriaId,
      diaDelMes,
      fechaInicio,
      activo: previo ? previo.activo : true
    },
    estado.idioma
  );

  if (!validacion.valido) {
    errorEl.textContent = validacion.errores[0];
    errorEl.hidden = false;
    return;
  }

  try {
    await guardarRecurrente(validacion.datos);
    await recargarEstado();
    await procesarRecurrentesPendientes();
    limpiarFormularioRecurrente();
    renderizarTodo();
    mostrarToast(t(estado.idioma, 'recurrenteGuardado'));
  } catch (err) {
    reportarErrorAlmacenamiento(err, errorEl);
  }
}

async function alternarEstadoRecurrente(rec) {
  try {
    const actualizado = rec.activo
      ? { ...rec, activo: false }
      : reactivarRecurrenteSinRetroactivos(rec, obtenerFechaHoyLocal());

    await guardarRecurrente(actualizado);
    await recargarEstado();
    if (!rec.activo) {
      await procesarRecurrentesPendientes();
    }
    renderizarTodo();
  } catch (err) {
    reportarErrorAlmacenamiento(err);
  }
}

async function solicitarEliminarRecurrente(rec) {
  const confirmado = await confirmarAccion({
    titulo: t(estado.idioma, 'confirmarBorrarRecTitulo'),
    texto: t(estado.idioma, 'confirmarBorrarRecTexto', { nota: rec.nota }),
    textoAceptar: t(estado.idioma, 'eliminar')
  });
  if (!confirmado) return;

  try {
    await eliminarRecurrente(rec.id);
    await recargarEstado();
    renderizarTodo();
    mostrarToast(t(estado.idioma, 'recurrenteEliminado'));
  } catch (err) {
    reportarErrorAlmacenamiento(err);
  }
}

// --- Exportación / Importación CSV y JSON ---
function descargarArchivo(contenido, nombreArchivo, tipoMime) {
  const blob = new Blob([contenido], { type: tipoMime });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombreArchivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function manejarExportarCsv() {
  const csv = exportarMovimientosCsv(estado.movimientos, mapaCategorias(), estado.idioma);
  const fecha = obtenerFechaHoyLocal();
  descargarArchivo(`\uFEFF${csv}`, `gastos-pwa-${fecha}.csv`, 'text/csv;charset=utf-8');
  mostrarToast(t(estado.idioma, 'csvExportado'));
}

async function manejarImportarCsv(evento) {
  const archivo = evento.target.files?.[0];
  evento.target.value = '';
  if (!archivo) return;

  try {
    const texto = await archivo.text();
    const resultado = importarMovimientosCsv(texto, {
      categoriasExistentes: estado.categorias,
      movimientosExistentesCount: estado.movimientos.length,
      maxCategorias: MAX_CATEGORIAS,
      maxMovimientosTotales: MAX_MOVIMIENTOS,
      idioma: estado.idioma
    });

    if (resultado.movimientos.length === 0) {
      mostrarToast(resultado.errores[0] || t(estado.idioma, 'errorArchivoInvalido'));
      return;
    }

    await guardarVariosMovimientos(resultado.movimientos, resultado.categoriasNuevas);
    await recargarEstado();
    renderizarTodo();

    if (resultado.errores.length > 0) {
      mostrarToast(t(estado.idioma, 'csvImportadoConErrores', {
        n: resultado.movimientos.length,
        e: resultado.errores.length
      }));
    } else {
      mostrarToast(t(estado.idioma, 'csvImportado', { n: resultado.movimientos.length }));
    }
  } catch (err) {
    if (err instanceof DOMException || /IndexedDB/i.test(String(err?.message || ''))) {
      reportarErrorAlmacenamiento(err);
    } else {
      mostrarToast(t(estado.idioma, 'errorArchivoInvalido'));
    }
  }
}

function manejarExportarJson() {
  const respaldo = crearObjetoRespaldo({
    categorias: estado.categorias,
    movimientos: estado.movimientos,
    recurrentes: estado.recurrentes
  });
  const fecha = obtenerFechaHoyLocal();
  descargarArchivo(
    JSON.stringify(respaldo, null, 2),
    `gastos-pwa-respaldo-${fecha}.json`,
    'application/json;charset=utf-8'
  );
  mostrarToast(t(estado.idioma, 'jsonExportado'));
}

async function manejarImportarJson(evento) {
  const archivo = evento.target.files?.[0];
  evento.target.value = '';
  if (!archivo) return;

  if (archivo.size > 10 * 1024 * 1024) {
    mostrarToast(t(estado.idioma, 'errorJsonInvalido'));
    return;
  }

  let validacion;
  try {
    const texto = await archivo.text();
    const objeto = JSON.parse(texto);
    validacion = validarRespaldoJson(objeto, estado.idioma);
  } catch {
    mostrarToast(t(estado.idioma, 'errorJsonInvalido'));
    return;
  }

  if (!validacion.valido) {
    mostrarToast(validacion.error || t(estado.idioma, 'errorJsonInvalido'));
    return;
  }

  const confirmado = await confirmarAccion({
    titulo: t(estado.idioma, 'confirmarRestaurarJsonTitulo'),
    texto: t(estado.idioma, 'confirmarRestaurarJsonTexto', {
      movActuales: estado.movimientos.length,
      catActuales: estado.categorias.length,
      recActuales: estado.recurrentes.length,
      movNuevos: validacion.datos.movimientos.length,
      catNuevos: validacion.datos.categorias.length,
      recNuevos: validacion.datos.recurrentes.length
    }),
    textoAceptar: t(estado.idioma, 'restaurar')
  });

  if (!confirmado) return;

  try {
    await restaurarRespaldoJson(validacion.datos);
    await recargarEstado();
    renderizarTodo();
    mostrarToast(t(estado.idioma, 'jsonRestaurado'));
  } catch (err) {
    reportarErrorAlmacenamiento(err);
  }
}

// --- PWA: Service Worker, Almacenamiento Persistente e Instalación ---
function solicitarAlmacenamientoPersistente() {
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }
}

function inicializarPwa() {
  const bannerOffline = document.getElementById('banner-offline');
  const actualizarConexion = () => {
    bannerOffline.hidden = navigator.onLine;
  };
  window.addEventListener('online', actualizarConexion);
  window.addEventListener('offline', actualizarConexion);
  actualizarConexion();

  const btnInstalar = document.getElementById('btn-instalar');
  window.addEventListener('beforeinstallprompt', (evento) => {
    evento.preventDefault();
    estado.eventoInstalacion = evento;
    btnInstalar.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    estado.eventoInstalacion = null;
    btnInstalar.hidden = true;
  });

  btnInstalar.addEventListener('click', async () => {
    if (!estado.eventoInstalacion) return;
    estado.eventoInstalacion.prompt();
    await estado.eventoInstalacion.userChoice;
    estado.eventoInstalacion = null;
    btnInstalar.hidden = true;
  });

  if (!('serviceWorker' in navigator)) return;

  const mostrarAvisoActualizacion = (worker) => {
    estado.swEnEspera = worker;
    document.getElementById('banner-actualizacion').hidden = false;
  };

  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((registro) => {
    if (registro.waiting) {
      mostrarAvisoActualizacion(registro.waiting);
    }

    registro.addEventListener('updatefound', () => {
      const nuevo = registro.installing;
      if (!nuevo) return;
      nuevo.addEventListener('statechange', () => {
        if (nuevo.state === 'installed' && navigator.serviceWorker.controller) {
          mostrarAvisoActualizacion(nuevo);
        }
      });
    });
  }).catch(() => {
    // En entornos sin HTTPS ni localhost el SW puede no registrarse; la app sigue funcionando.
  });

  let recargando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Solo recarga si el usuario confirmó explícitamente la actualización, nunca en la primera visita.
    if (!estado.actualizacionSolicitada || recargando) return;
    recargando = true;
    window.location.reload();
  });

  document.getElementById('btn-actualizar-sw').addEventListener('click', () => {
    if (estado.swEnEspera) {
      estado.actualizacionSolicitada = true;
      estado.swEnEspera.postMessage({ type: 'SKIP_WAITING' });
    }
  });
}

function enlazarEventos() {
  // Navegación
  for (const btn of document.querySelectorAll('.nav-btn')) {
    btn.addEventListener('click', () => {
      estado.vista = btn.getAttribute('data-vista');
      mostrarVista(estado.vista);
    });
  }

  // Tema e idioma
  document.getElementById('selector-tema').addEventListener('change', async (e) => {
    estado.tema = e.target.value;
    aplicarTema(estado.tema);
    try {
      await guardarPreferencia('tema', estado.tema);
    } catch (err) {
      reportarErrorAlmacenamiento(err);
    }
  });

  document.getElementById('btn-idioma').addEventListener('click', async () => {
    estado.idioma = estado.idioma === 'es' ? 'en' : 'es';
    renderizarTodo();
    try {
      await guardarPreferencia('idioma', estado.idioma);
    } catch (err) {
      reportarErrorAlmacenamiento(err);
    }
  });

  // Cambio de mes (sincronizado entre Resumen y Presupuestos)
  const irMesAnterior = () => {
    estado.mesSeleccionado = mesAnterior(estado.mesSeleccionado);
    renderizarTodo();
  };
  const irMesSiguiente = () => {
    estado.mesSeleccionado = mesSiguiente(estado.mesSeleccionado);
    renderizarTodo();
  };

  document.getElementById('btn-mes-anterior').addEventListener('click', irMesAnterior);
  document.getElementById('btn-mes-siguiente').addEventListener('click', irMesSiguiente);
  document.getElementById('btn-mes-anterior-pres').addEventListener('click', irMesAnterior);
  document.getElementById('btn-mes-siguiente-pres').addEventListener('click', irMesSiguiente);

  // Bienvenida y datos de ejemplo
  document.getElementById('btn-cargar-ejemplo').addEventListener('click', async () => {
    const ejemplo = generarDatosEjemplo(obtenerFechaHoyLocal());
    const idsActuales = new Set(estado.categorias.map((c) => c.id));
    const catsFaltantes = CATEGORIAS_PREDETERMINADAS.filter((c) => !idsActuales.has(c.id)).length;
    if (estado.categorias.length + catsFaltantes > MAX_CATEGORIAS) {
      mostrarToast(t(estado.idioma, 'errorLimiteCategorias', { max: MAX_CATEGORIAS }));
      return;
    }
    if (estado.movimientos.length + ejemplo.movimientos.length > MAX_MOVIMIENTOS) {
      mostrarToast(t(estado.idioma, 'errorLimiteMovimientos', { max: MAX_MOVIMIENTOS }));
      return;
    }
    if (estado.recurrentes.length + ejemplo.recurrentes.length > MAX_RECURRENTES) {
      mostrarToast(t(estado.idioma, 'errorLimiteRecurrentes', { max: MAX_RECURRENTES }));
      return;
    }

    try {
      await guardarDatosEjemplo(ejemplo);
      await recargarEstado();
      estado.mesSeleccionado = obtenerMesActualLocal();
      estado.filtroMes = estado.mesSeleccionado;
      renderizarTodo();
      mostrarToast(t(estado.idioma, 'ejemploCargado'));
    } catch (err) {
      reportarErrorAlmacenamiento(err);
    }
  });

  document.getElementById('btn-borrar-ejemplo').addEventListener('click', async () => {
    try {
      await borrarDatosEjemplo();
      await recargarEstado();
      renderizarTodo();
      mostrarToast(t(estado.idioma, 'ejemploBorrado'));
    } catch (err) {
      reportarErrorAlmacenamiento(err);
    }
  });

  const irANuevoMovimiento = () => {
    estado.vista = 'movimientos';
    mostrarVista('movimientos');
    limpiarFormularioMovimiento();
    document.getElementById('mov-monto').focus();
  };
  document.getElementById('btn-ir-primer-mov').addEventListener('click', irANuevoMovimiento);
  document.getElementById('btn-acceso-rapido-mov').addEventListener('click', irANuevoMovimiento);

  // Formularios
  document.getElementById('mov-tipo').addEventListener('change', actualizarSelectsFormularios);
  document.getElementById('rec-tipo').addEventListener('change', actualizarSelectsFormularios);

  document.getElementById('form-movimiento').addEventListener('submit', manejarGuardarMovimiento);
  document.getElementById('btn-cancelar-mov').addEventListener('click', limpiarFormularioMovimiento);

  document.getElementById('form-categoria').addEventListener('submit', manejarGuardarCategoria);
  document.getElementById('btn-cancelar-cat').addEventListener('click', limpiarFormularioCategoria);

  document.getElementById('form-recurrente').addEventListener('submit', manejarGuardarRecurrente);
  document.getElementById('btn-cancelar-rec').addEventListener('click', limpiarFormularioRecurrente);

  // Filtros de movimientos
  document.getElementById('filtro-mes').addEventListener('change', (e) => {
    estado.filtroMes = e.target.value;
    renderizarTodo();
  });
  document.getElementById('filtro-categoria').addEventListener('change', (e) => {
    estado.filtroCategoria = e.target.value;
    renderizarTodo();
  });
  document.getElementById('filtro-texto').addEventListener('input', (e) => {
    estado.filtroTexto = e.target.value;
    renderizarTodo();
  });
  document.getElementById('btn-limpiar-filtros').addEventListener('click', () => {
    estado.filtroMes = 'todos';
    estado.filtroCategoria = '';
    estado.filtroTexto = '';
    document.getElementById('filtro-texto').value = '';
    renderizarTodo();
  });

  // Deshacer
  document.getElementById('btn-toast-deshacer').addEventListener('click', deshacerUltimoBorrado);

  // Respaldos y borrado total
  document.getElementById('btn-exportar-csv').addEventListener('click', manejarExportarCsv);
  document.getElementById('btn-importar-csv').addEventListener('click', () => {
    document.getElementById('input-importar-csv').click();
  });
  document.getElementById('input-importar-csv').addEventListener('change', manejarImportarCsv);

  document.getElementById('btn-exportar-json').addEventListener('click', manejarExportarJson);
  document.getElementById('btn-importar-json').addEventListener('click', () => {
    document.getElementById('input-importar-json').click();
  });
  document.getElementById('input-importar-json').addEventListener('change', manejarImportarJson);

  document.getElementById('btn-borrar-todo').addEventListener('click', abrirDobleConfirmacionBorrado);
}

async function iniciar() {
  aplicarTraduccionesEstaticas(estado.idioma);
  sincronizarTextosModoFormularios(estado.idioma);
  inicializarPwa();
  solicitarAlmacenamientoPersistente();
  enlazarEventos();
  await recargarEstado();
  await procesarRecurrentesPendientes();
  limpiarFormularioMovimiento();
  limpiarFormularioRecurrente();
  renderizarTodo();
}

iniciar().catch((err) => {
  console.error('Error al iniciar Gastos PWA:', err);
  mostrarBannerError(t(estado.idioma, 'errorAlmacenamientoInicio'));
});

// Crédito de autoría en la consola.
console.info('gastos-pwa · © 2026 Gaap72 · https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf');
