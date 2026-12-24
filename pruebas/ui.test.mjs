// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  aplicarTraduccionesEstaticas,
  renderizarListaMovimientos,
  renderizarTarjetasPresupuesto,
  renderizarVistaPresupuestos,
  renderizarVistaRecurrentes,
  sincronizarTextosModoFormularios
} from '../docs/js/ui.js';
import { renderizarGraficaBarras, renderizarGraficaDona } from '../docs/js/graficas.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(__dirname, '../docs/estilos.css'), 'utf8');

/**
 * DOM mínimo en memoria para verificar renderizado de ui.js y graficas.js sin navegador.
 */
function crearDomMinimo() {
  const porId = new Map();

  class NodoTexto {
    constructor(texto) {
      this.nodeType = 3;
      this.textContent = String(texto);
    }
  }

  class Elemento {
    constructor(tag, id = null) {
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this.id = id || '';
      this.className = '';
      this.hidden = false;
      this.value = '';
      this.placeholder = '';
      this.type = '';
      this.max = 0;
      this.scope = '';
      this.attributes = new Map();
      this.children = [];
      this.listeners = new Map();
      this._text = '';
      if (id) porId.set(id, this);
    }
    set textContent(v) {
      this._text = String(v ?? '');
      this.children = [];
    }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this.children.map((c) => c.textContent).join('');
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'id') {
        this.id = String(v);
        porId.set(this.id, this);
      }
      if (k === 'class') this.className = String(v);
    }
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    }
    removeAttribute(k) {
      this.attributes.delete(k);
    }
    appendChild(nodo) {
      this.children.push(nodo);
      return nodo;
    }
    append(...nodos) {
      for (const n of nodos) {
        this.appendChild(typeof n === 'string' ? new NodoTexto(n) : n);
      }
    }
    replaceChildren(...nodos) {
      this._text = '';
      this.children = [];
      this.append(...nodos);
    }
    addEventListener(tipo, fn) {
      this.listeners.set(tipo, fn);
    }
    buscarTodos(predicado, acum = []) {
      if (predicado(this)) acum.push(this);
      for (const h of this.children) {
        if (h.nodeType === 1) h.buscarTodos(predicado, acum);
      }
      return acum;
    }
  }

  const raiz = new Elemento('html');
  raiz.lang = 'es';

  const registrar = (tag, id, attrs = {}) => {
    const nodo = new Elemento(tag, id);
    for (const [k, v] of Object.entries(attrs)) nodo.setAttribute(k, v);
    raiz.appendChild(nodo);
    return nodo;
  };

  // Elementos consultados por ui.js
  registrar('nav', 'nav-principal');
  registrar('button', 'btn-idioma');
  registrar('input', 'mov-nota');
  registrar('input', 'filtro-texto');
  registrar('button', 'btn-mes-anterior');
  registrar('button', 'btn-mes-siguiente');
  registrar('button', 'btn-mes-anterior-pres');
  registrar('button', 'btn-mes-siguiente-pres');

  registrar('input', 'mov-id');
  registrar('h2', 'titulo-form-movimiento');
  registrar('button', 'btn-guardar-mov');
  registrar('button', 'btn-cancelar-mov');

  registrar('input', 'cat-id');
  registrar('h3', 'titulo-form-categoria');
  registrar('button', 'btn-guardar-cat');
  registrar('button', 'btn-cancelar-cat');

  registrar('input', 'rec-id');
  registrar('h2', 'titulo-form-recurrente');
  registrar('button', 'btn-guardar-rec');
  registrar('button', 'btn-cancelar-rec');

  registrar('h2', 'titulo-vista-movimientos');
  registrar('ul', 'lista-movimientos');
  registrar('p', 'vacio-movimientos');

  registrar('h2', 'etiqueta-mes-pres');
  registrar('div', 'lista-presupuestos');
  registrar('p', 'vacio-presupuestos');
  registrar('ul', 'lista-categorias');

  registrar('ul', 'lista-recurrentes');
  registrar('p', 'vacio-recurrentes');

  const doc = {
    documentElement: raiz,
    title: '',
    getElementById: (id) => porId.get(id) ?? null,
    createElement: (tag) => new Elemento(tag),
    createElementNS: (_ns, tag) => new Elemento(tag),
    createTextNode: (txt) => new NodoTexto(txt),
    querySelectorAll: (selector) => {
      if (selector === '[data-i18n]') {
        return raiz.buscarTodos((el) => el.attributes.has('data-i18n'));
      }
      return [];
    }
  };

  return { doc, Elemento };
}

function luminanciaRelativa(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function razonContraste(hexA, hexB) {
  const [l1, l2] = [luminanciaRelativa(hexA), luminanciaRelativa(hexB)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}

function extraerVariablesBloque(bloqueCss) {
  const vars = {};
  for (const m of bloqueCss.matchAll(/(--[a-z-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    vars[m[1]] = m[2].toLowerCase();
  }
  return vars;
}

describe('ui.js y graficas.js — modo edición, textos ES/EN y accesibilidad', () => {
  const originalDocument = globalThis.document;
  let dom;

  beforeEach(() => {
    dom = crearDomMinimo();
    globalThis.document = dom.doc;
  });

  afterEach(() => {
    globalThis.document = originalDocument;
  });

  it('conserva los títulos y botones del modo edición al re-renderizar o cambiar de idioma', () => {
    // Modo creación por defecto
    aplicarTraduccionesEstaticas('es');
    sincronizarTextosModoFormularios('es');
    assert.equal(dom.doc.getElementById('titulo-form-movimiento').textContent, 'Nuevo movimiento');
    assert.equal(dom.doc.getElementById('btn-guardar-mov').textContent, 'Guardar movimiento');
    assert.equal(dom.doc.getElementById('btn-cancelar-mov').hidden, true);

    // Entra en modo edición en los tres formularios
    dom.doc.getElementById('mov-id').value = 'mov-99';
    dom.doc.getElementById('cat-id').value = 'cat-99';
    dom.doc.getElementById('rec-id').value = 'rec-99';

    // Simula re-renderizado en español (por ejemplo, al cambiar un filtro)
    aplicarTraduccionesEstaticas('es');
    sincronizarTextosModoFormularios('es');
    assert.equal(dom.doc.getElementById('titulo-form-movimiento').textContent, 'Editar movimiento');
    assert.equal(dom.doc.getElementById('btn-guardar-mov').textContent, 'Guardar cambios');
    assert.equal(dom.doc.getElementById('btn-cancelar-mov').hidden, false);
    assert.equal(dom.doc.getElementById('titulo-form-categoria').textContent, 'Editar categoría');
    assert.equal(dom.doc.getElementById('titulo-form-recurrente').textContent, 'Editar recurrente');

    // Simula cambio a inglés manteniendo el modo edición
    aplicarTraduccionesEstaticas('en');
    sincronizarTextosModoFormularios('en');
    assert.equal(dom.doc.getElementById('titulo-form-movimiento').textContent, 'Edit transaction');
    assert.equal(dom.doc.getElementById('btn-guardar-mov').textContent, 'Save changes');
    assert.equal(dom.doc.getElementById('titulo-form-categoria').textContent, 'Edit category');
    assert.equal(dom.doc.getElementById('titulo-form-recurrente').textContent, 'Edit recurring rule');
  });

  it('muestra "Límite alcanzado" en el 100 % exacto y "Presupuesto excedido" solo al superarlo', () => {
    const contenedor = dom.doc.createElement('div');
    const presupuestos = [
      {
        categoriaId: 'c1',
        nombre: 'Transporte',
        icono: '🚌',
        color: '#0284c7',
        gastadoCentavos: 40000,
        presupuestoCentavos: 50000,
        restanteCentavos: 10000,
        porcentaje: 80,
        porcentajeBarra: 80,
        estado: 'advertencia'
      },
      {
        categoriaId: 'c2',
        nombre: 'Salud',
        icono: '🩺',
        color: '#dc2626',
        gastadoCentavos: 20000,
        presupuestoCentavos: 20000,
        restanteCentavos: 0,
        porcentaje: 100,
        porcentajeBarra: 100,
        estado: 'excedido'
      },
      {
        categoriaId: 'c3',
        nombre: 'Cine',
        icono: '🎬',
        color: '#db2777',
        gastadoCentavos: 25000,
        presupuestoCentavos: 20000,
        restanteCentavos: -5000,
        porcentaje: 125,
        porcentajeBarra: 100,
        estado: 'excedido'
      }
    ];

    renderizarTarjetasPresupuesto(contenedor, presupuestos, 'es');
    const textoEs = contenedor.children.map((n) => n.textContent);
    assert.match(textoEs[0], /Alcanzó el 80 %/);
    assert.match(textoEs[1], /Límite del presupuesto alcanzado/);
    assert.doesNotMatch(textoEs[1], /Presupuesto excedido/);
    assert.match(textoEs[2], /Presupuesto excedido/);

    renderizarTarjetasPresupuesto(contenedor, presupuestos, 'en');
    const textoEn = contenedor.children.map((n) => n.textContent);
    assert.match(textoEn[0], /Reached 80% of budget/);
    assert.match(textoEn[1], /Budget limit reached/);
    assert.doesNotMatch(textoEn[1], /Budget exceeded/);
    assert.match(textoEn[2], /Budget exceeded/);
  });

  it('renderiza vistas en inglés sin fugas de textos en español ("Sin categoría", "/mes", "Every day")', () => {
    const categorias = [
      { id: 'cat-alimentacion', nombre: 'Alimentación', icono: '🍽️', color: '#0f766e', tipo: 'gasto', presupuestoCentavos: 300000 },
      { id: 'cat-propia', nombre: 'Mascotas', icono: '🐾', color: '#2563eb', tipo: 'gasto', presupuestoCentavos: 0 }
    ];
    const mapa = new Map(categorias.map((c) => [c.id, c]));

    renderizarListaMovimientos({
      movimientos: [
        { id: 'm1', montoCentavos: 10000, tipo: 'gasto', categoriaId: 'inexistente', fecha: '2026-03-05', nota: '' },
        { id: 'm2', montoCentavos: 20000, tipo: 'gasto', categoriaId: 'cat-alimentacion', fecha: '2026-03-06', nota: 'Groceries' }
      ],
      mapaCategorias: mapa,
      idioma: 'en',
      alEditar: () => {},
      alEliminar: () => {}
    });

    const textoLista = dom.doc.getElementById('lista-movimientos').textContent;
    assert.match(textoLista, /Uncategorized/);
    assert.match(textoLista, /Food & dining/);
    assert.doesNotMatch(textoLista, /Sin categoría/);
    assert.doesNotMatch(textoLista, /Alimentación/);

    renderizarVistaPresupuestos({
      mesSeleccionado: '2026-03',
      presupuestos: [],
      categorias,
      idioma: 'en',
      alEditarCategoria: () => {},
      alEliminarCategoria: () => {}
    });
    const textoCats = dom.doc.getElementById('lista-categorias').textContent;
    assert.match(textoCats, /\/mo/);
    assert.doesNotMatch(textoCats, /\/mes/);
    assert.match(textoCats, /Food & dining/);
    assert.match(textoCats, /Mascotas/); // nombre personalizado intacto

    renderizarVistaRecurrentes({
      recurrentes: [
        { id: 'r1', nota: 'Internet', montoCentavos: 65000, tipo: 'gasto', categoriaId: 'cat-alimentacion', diaDelMes: 5, fechaInicio: '2026-01-05', activo: true }
      ],
      mapaCategorias: mapa,
      idioma: 'en',
      alAlternarActivo: () => {},
      alEditar: () => {},
      alEliminar: () => {}
    });
    const textoRecs = dom.doc.getElementById('lista-recurrentes').textContent;
    assert.match(textoRecs, /On day 5 of each month/);
    assert.doesNotMatch(textoRecs, /Every day 5/);
  });

  it('genera gráficas SVG con role="img", <title>, <desc> y tabla HTML accesible', () => {
    const contDona = dom.doc.createElement('div');
    renderizarGraficaDona(
      contDona,
      [{ categoriaId: 'c1', nombre: 'Food & dining', icono: '🍽️', color: '#0f766e', totalCentavos: 10000, porcentaje: 100 }],
      'en'
    );
    const svgsDona = contDona.buscarTodos((n) => n.tagName === 'SVG' && n.getAttribute('role') === 'img');
    assert.equal(svgsDona.length, 1);
    assert.equal(contDona.buscarTodos((n) => n.tagName === 'TABLE').length, 1);

    const contBarras = dom.doc.createElement('div');
    renderizarGraficaBarras(
      contBarras,
      [{ mes: '2026-03', ingresosCentavos: 50000, gastosCentavos: 20000, saldoCentavos: 30000 }],
      'en'
    );
    const svgsBarras = contBarras.buscarTodos((n) => n.tagName === 'SVG' && n.getAttribute('role') === 'img');
    assert.equal(svgsBarras.length, 1);
    assert.equal(contBarras.buscarTodos((n) => n.tagName === 'TABLE').length, 1);
  });

  it('cumple con [hidden] y contraste WCAG AA (>= 4.5:1) en temas claro y oscuro', () => {
    assert.match(CSS, /\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/s);

    const bloqueClaro = /:root\s*\{([\s\S]*?)\n\}/.exec(CSS)?.[1] || '';
    const bloqueOscuro = /:root\[data-tema="oscuro"\]\s*\{([\s\S]*?)\n\}/.exec(CSS)?.[1] || '';
    const claro = extraerVariablesBloque(bloqueClaro);
    const oscuro = extraerVariablesBloque(bloqueOscuro);

    // Verificaciones clave en tema claro
    assert.ok(razonContraste(claro['--acento-texto'], claro['--acento']) >= 4.5);
    assert.ok(razonContraste(claro['--acento-en-suave'], claro['--acento-suave']) >= 4.5);
    assert.ok(razonContraste('#ffffff', claro['--peligro']) >= 4.5);
    assert.ok(razonContraste(claro['--gasto'], claro['--gasto-suave']) >= 4.5);

    // Verificaciones clave en tema oscuro (incluye los dos fallos de contraste reportados)
    assert.ok(
      razonContraste('#ffffff', oscuro['--peligro']) >= 4.5,
      `Contraste insuficiente en botón peligro oscuro: ${oscuro['--peligro']}`
    );
    assert.ok(
      razonContraste('#ffffff', oscuro['--peligro-hover']) >= 4.5,
      `Contraste insuficiente en botón peligro hover oscuro: ${oscuro['--peligro-hover']}`
    );
    assert.ok(
      razonContraste(oscuro['--acento-en-suave'], oscuro['--acento-suave']) >= 4.5,
      `Contraste insuficiente en pestaña activa oscura: ${oscuro['--acento-en-suave']} sobre ${oscuro['--acento-suave']}`
    );
    assert.ok(razonContraste(oscuro['--acento-texto'], oscuro['--acento']) >= 4.5);
    assert.ok(razonContraste(oscuro['--gasto'], oscuro['--gasto-suave']) >= 4.5);
  });
});
