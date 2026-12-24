// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Genera los iconos PNG (192x192 y 512x512, estándar y maskable) para la PWA
 * sin dependencias externas, escribiendo el formato PNG manualmente con node:zlib.
 */

import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIR_ICONOS = resolve(__dirname, '../docs/iconos');

// Tabla CRC32 estándar (polinomio 0xedb88320) para los chunks PNG.
const TABLA_CRC = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  TABLA_CRC[i] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = TABLA_CRC[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function crearChunk(tipo, datos) {
  const longitud = Buffer.alloc(4);
  longitud.writeUInt32BE(datos.length, 0);
  const tipoBuf = Buffer.from(tipo, 'ascii');
  const cuerpo = Buffer.concat([tipoBuf, datos]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(cuerpo), 0);
  return Buffer.concat([longitud, cuerpo, crcBuf]);
}

function codificarPng(ancho, alto, rgba) {
  const firma = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8; // profundidad 8 bits por canal
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compresión deflate
  ihdr[11] = 0; // filtro adaptativo estándar
  ihdr[12] = 0; // sin entrelazado

  // Cada fila lleva 1 byte de filtro (0 = None) + ancho * 4 bytes RGBA.
  const filas = Buffer.alloc(alto * (1 + ancho * 4));
  for (let y = 0; y < alto; y++) {
    const inicioFila = y * (1 + ancho * 4);
    filas[inicioFila] = 0;
    rgba.copy(filas, inicioFila + 1, y * ancho * 4, (y + 1) * ancho * 4);
  }

  const comprimido = deflateSync(filas, { level: 9 });

  return Buffer.concat([
    firma,
    crearChunk('IHDR', ihdr),
    crearChunk('IDAT', comprimido),
    crearChunk('IEND', Buffer.alloc(0))
  ]);
}

function hexARgba(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

// Distancia con signo para rectángulo con esquinas redondeadas (para antialiasing suave).
function sdRectRedondeado(px, py, x, y, w, h, r) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const hx = w / 2 - r;
  const hy = h / 2 - r;
  const dx = Math.abs(px - cx) - hx;
  const dy = Math.abs(py - cy) - hy;
  const fuera = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const dentro = Math.min(Math.max(dx, dy), 0);
  return fuera + dentro - r;
}

function sdCirculo(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}

function mezclarPixel(buf, idx, color, cobertura) {
  if (cobertura <= 0) return;
  const alphaSrc = (color[3] / 255) * Math.min(1, cobertura);
  const alphaDst = buf[idx + 3] / 255;
  const alphaOut = alphaSrc + alphaDst * (1 - alphaSrc);
  if (alphaOut <= 0) return;
  for (let c = 0; c < 3; c++) {
    const v = (color[c] * alphaSrc + buf[idx + c] * alphaDst * (1 - alphaSrc)) / alphaOut;
    buf[idx + c] = Math.round(v);
  }
  buf[idx + 3] = Math.round(alphaOut * 255);
}

function dibujarIcono(tamano, maskable) {
  const rgba = Buffer.alloc(tamano * tamano * 4);
  const escala = tamano / 512;

  const colores = {
    fondo: hexARgba('#0f766e'),
    cartera: hexARgba('#f0fdfa'),
    tapa: hexARgba('#ccfbf1'),
    broche: hexARgba('#115e59'),
    boton: hexARgba('#5eead4'),
    barra1: hexARgba('#14b8a6'),
    barra2: hexARgba('#0f766e'),
    barra3: hexARgba('#0d9488')
  };

  // Definición de figuras en coordenadas base 512x512 (mismas que icono.svg / icono-maskable.svg).
  const formas = maskable
    ? [
        { tipo: 'rect', x: 0, y: 0, w: 512, h: 512, r: 0, color: colores.fondo },
        { tipo: 'rect', x: 116, y: 160, w: 280, h: 204, r: 36, color: colores.cartera },
        { tipo: 'rect', x: 116, y: 160, w: 280, h: 60, r: 24, color: colores.tapa },
        { tipo: 'rect', x: 284, y: 234, w: 120, h: 70, r: 22, color: colores.broche },
        { tipo: 'circ', cx: 324, cy: 269, r: 15, color: colores.boton },
        { tipo: 'rect', x: 152, y: 278, w: 26, h: 50, r: 8, color: colores.barra1 },
        { tipo: 'rect', x: 192, y: 252, w: 26, h: 76, r: 8, color: colores.barra2 },
        { tipo: 'rect', x: 232, y: 230, w: 26, h: 98, r: 8, color: colores.barra3 }
      ]
    : [
        { tipo: 'rect', x: 0, y: 0, w: 512, h: 512, r: 112, color: colores.fondo },
        { tipo: 'rect', x: 88, y: 144, w: 336, h: 248, r: 44, color: colores.cartera },
        { tipo: 'rect', x: 88, y: 144, w: 336, h: 72, r: 28, color: colores.tapa },
        { tipo: 'rect', x: 292, y: 232, w: 144, h: 84, r: 26, color: colores.broche },
        { tipo: 'circ', cx: 340, cy: 274, r: 18, color: colores.boton },
        { tipo: 'rect', x: 132, y: 286, w: 32, h: 62, r: 10, color: colores.barra1 },
        { tipo: 'rect', x: 180, y: 254, w: 32, h: 94, r: 10, color: colores.barra2 },
        { tipo: 'rect', x: 228, y: 226, w: 32, h: 122, r: 10, color: colores.barra3 }
      ];

  for (let y = 0; y < tamano; y++) {
    const py = (y + 0.5) / escala;
    for (let x = 0; x < tamano; x++) {
      const px = (x + 0.5) / escala;
      const idx = (y * tamano + x) * 4;
      for (const f of formas) {
        const d = f.tipo === 'rect'
          ? sdRectRedondeado(px, py, f.x, f.y, f.w, f.h, f.r)
          : sdCirculo(px, py, f.cx, f.cy, f.r);
        // Antialiasing de ~1 píxel de salida.
        const dPx = d * escala;
        if (dPx < 0.75) {
          const cobertura = Math.max(0, Math.min(1, 0.5 - dPx));
          mezclarPixel(rgba, idx, f.color, cobertura);
        }
      }
    }
  }

  return codificarPng(tamano, tamano, rgba);
}

mkdirSync(DIR_ICONOS, { recursive: true });

const objetivos = [
  { archivo: 'icono-192.png', tamano: 192, maskable: false },
  { archivo: 'icono-512.png', tamano: 512, maskable: false },
  { archivo: 'icono-maskable-192.png', tamano: 192, maskable: true },
  { archivo: 'icono-maskable-512.png', tamano: 512, maskable: true }
];

for (const obj of objetivos) {
  const png = dibujarIcono(obj.tamano, obj.maskable);
  writeFileSync(resolve(DIR_ICONOS, obj.archivo), png);
  console.log(`Generado ${obj.archivo} (${png.length} bytes)`);
}
