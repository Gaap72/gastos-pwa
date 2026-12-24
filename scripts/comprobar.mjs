// SPDX-FileCopyrightText: 2026 Genaro Aurelio Antonio Pacheco (Gaap72)
// SPDX-License-Identifier: MIT
// https://github.com/Gaap72/gastos-pwa · gaap72-fp-84a27493cf

/**
 * Script de verificación estática de Gastos PWA (sin dependencias externas).
 * Comprueba:
 * 1. Todos los archivos listados en la caché del service worker existen en docs/.
 * 2. Todos los archivos estáticos en docs/ están incluidos en la caché del service worker.
 * 3. VERSION_CACHE en docs/sw.js coincide con el hash SHA-256 del app shell (detecta cachés obsoletas).
 * 4. El manifest.webmanifest es válido, declara id "/gastos-pwa/", usa start_url/scope relativos y sus iconos existen.
 * 5. La CSP en index.html no permite 'unsafe-inline' en scripts y no hay scripts ni eventos inline.
 * 6. Ningún módulo JS utiliza innerHTML, outerHTML, insertAdjacentHTML, eval ni new Function.
 * 7. Todos los IDs consultados con document.getElementById(...) existen en docs/index.html.
 * 8. Las claves i18n están completas en es/en y no hay claves sin uso.
 * 9. La hoja de estilos respeta el atributo [hidden].
 *
 * Uso opcional: `node scripts/comprobar.mjs --actualizar-cache` actualiza VERSION_CACHE en docs/sw.js.
 */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DICCIONARIO } from '../docs/js/i18n.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIR_DOCS = resolve(__dirname, '../docs');
const EXTENSIONES_TEXTO = new Set(['.html', '.css', '.js', '.svg', '.webmanifest', '.json']);
const actualizarCache = process.argv.includes('--actualizar-cache');
const errores = [];

function registrarError(mensaje) {
  errores.push(mensaje);
  console.error(`ERROR: ${mensaje}`);
}

function listarArchivosRecursivo(dir, base = dir) {
  const salida = [];
  for (const entrada of readdirSync(dir)) {
    const rutaAbs = resolve(dir, entrada);
    const info = statSync(rutaAbs);
    if (info.isDirectory()) {
      salida.push(...listarArchivosRecursivo(rutaAbs, base));
    } else {
      const rel = relative(base, rutaAbs).split('\\').join('/');
      salida.push(`./${rel}`);
    }
  }
  return salida;
}

/**
 * Calcula un hash SHA-256 determinista del contenido del app shell,
 * normalizando finales de línea en archivos de texto para que coincida en Windows y Linux.
 */
function calcularVersionCacheEsperada(rutasRelativas) {
  const hash = createHash('sha256');
  const ordenadas = Array.from(new Set(rutasRelativas)).sort();
  for (const rutaRel of ordenadas) {
    const rutaAbs = resolve(DIR_DOCS, rutaRel.replace(/^\.\//, ''));
    if (!existsSync(rutaAbs)) continue;
    hash.update(`${rutaRel}\0`);
    const ext = extname(rutaAbs).toLowerCase();
    if (EXTENSIONES_TEXTO.has(ext)) {
      const texto = readFileSync(rutaAbs, 'utf8').replace(/\r\n/g, '\n');
      hash.update(texto, 'utf8');
    } else {
      hash.update(readFileSync(rutaAbs));
    }
    hash.update('\0');
  }
  return `gastos-pwa-${hash.digest('hex').slice(0, 12)}`;
}

// 1, 2 y 3. Verificar lista de archivos y VERSION_CACHE en docs/sw.js
const rutaSw = resolve(DIR_DOCS, 'sw.js');
let contenidoSw = readFileSync(rutaSw, 'utf8');
const coincidenciaLista = /const\s+ARCHIVOS_APP_SHELL\s*=\s*\[([\s\S]*?)\];/.exec(contenidoSw);

if (!coincidenciaLista) {
  registrarError('No se encontró ARCHIVOS_APP_SHELL en docs/sw.js.');
} else {
  const entradas = Array.from(coincidenciaLista[1].matchAll(/['"]([^'"]+)['"]/g)).map((m) => m[1]);
  if (entradas.length === 0) {
    registrarError('ARCHIVOS_APP_SHELL está vacío en docs/sw.js.');
  }

  const conjuntoCache = new Set();
  for (const entrada of entradas) {
    const rutaRelativa = entrada === './' ? 'index.html' : entrada.replace(/^\.\//, '');
    const rutaAbs = resolve(DIR_DOCS, rutaRelativa);
    if (!existsSync(rutaAbs)) {
      registrarError(`Archivo listado en sw.js no existe: ${entrada} (${rutaRelativa})`);
    }
    conjuntoCache.add(entrada === './' ? './index.html' : `./${posix.normalize(rutaRelativa)}`);
  }

  // Comprueba que todos los archivos reales en docs/ (excepto sw.js) estén cacheados
  const archivosEnDocs = listarArchivosRecursivo(DIR_DOCS);
  for (const archivo of archivosEnDocs) {
    if (archivo === './sw.js') continue;
    if (!conjuntoCache.has(archivo)) {
      registrarError(`El archivo ${archivo} existe en docs/ pero falta en ARCHIVOS_APP_SHELL de sw.js.`);
    }
  }

  // Verifica que VERSION_CACHE coincida con el hash real del app shell
  const versionEsperada = calcularVersionCacheEsperada(conjuntoCache);
  const coincidenciaVersion = /const\s+VERSION_CACHE\s*=\s*['"]([^'"]+)['"]\s*;/.exec(contenidoSw);
  if (!coincidenciaVersion) {
    registrarError('No se encontró VERSION_CACHE en docs/sw.js.');
  } else if (coincidenciaVersion[1] !== versionEsperada) {
    if (actualizarCache) {
      contenidoSw = contenidoSw.replace(
        /const\s+VERSION_CACHE\s*=\s*['"][^'"]+['"]\s*;/,
        `const VERSION_CACHE = '${versionEsperada}';`
      );
      writeFileSync(rutaSw, contenidoSw, 'utf8');
      console.log(`VERSION_CACHE actualizado automáticamente a ${versionEsperada}.`);
    } else {
      registrarError(
        `VERSION_CACHE en docs/sw.js (${coincidenciaVersion[1]}) no coincide con el hash actual del app shell (${versionEsperada}). Ejecuta "node scripts/comprobar.mjs --actualizar-cache" para actualizarlo.`
      );
    }
  }

  if (!/cache\s*:\s*['"]reload['"]/.test(contenidoSw)) {
    registrarError("docs/sw.js debe precargar el app shell con { cache: 'reload' } para evitar servir archivos viejos de la caché HTTP.");
  }

  if (!/startsWith\(\s*PREFIJO_CACHE\s*\)/.test(contenidoSw)) {
    registrarError('docs/sw.js debe limitar la limpieza de cachés al prefijo PREFIJO_CACHE para no borrar cachés de otras PWA del mismo origen.');
  }

  console.log(`Service Worker: ${entradas.length} rutas verificadas en ARCHIVOS_APP_SHELL (${versionEsperada}).`);
}

// 4. Verificar manifest.webmanifest e iconos
const rutaManifest = resolve(DIR_DOCS, 'manifest.webmanifest');
try {
  const manifest = JSON.parse(readFileSync(rutaManifest, 'utf8'));
  if (manifest.id !== '/gastos-pwa/') {
    registrarError(`manifest.webmanifest debe declarar "id": "/gastos-pwa/" para no colisionar con otras PWA del origen (actual: ${JSON.stringify(manifest.id)}).`);
  }
  if (!manifest.start_url || !manifest.start_url.startsWith('./')) {
    registrarError('manifest.webmanifest debe usar start_url relativo (ej. "./") para funcionar bajo /gastos-pwa/.');
  }
  if (!manifest.scope || !manifest.scope.startsWith('./')) {
    registrarError('manifest.webmanifest debe usar scope relativo (ej. "./").');
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
    registrarError('manifest.webmanifest no declara iconos.');
  } else {
    const FIRMA_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    for (const icono of manifest.icons) {
      const rutaRel = String(icono.src || '').replace(/^\.\//, '');
      const rutaAbs = resolve(DIR_DOCS, rutaRel);
      if (!existsSync(rutaAbs)) {
        registrarError(`Icono declarado en manifest.webmanifest no existe: ${icono.src}`);
        continue;
      }
      if (icono.type === 'image/png') {
        const bytes = readFileSync(rutaAbs);
        if (bytes.length < 8 || !bytes.subarray(0, 8).equals(FIRMA_PNG)) {
          registrarError(`El icono PNG ${icono.src} no tiene una firma PNG válida.`);
        }
      }
    }
    console.log(`Manifest: id "${manifest.id}" y ${manifest.icons.length} iconos verificados.`);
  }
} catch (err) {
  registrarError(`Error leyendo manifest.webmanifest: ${err.message}`);
}

// 5. Verificar CSP y ausencia de scripts/eventos inline en docs/index.html
const html = readFileSync(resolve(DIR_DOCS, 'index.html'), 'utf8');
const coincidenciaCsp = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i.exec(html);
if (!coincidenciaCsp) {
  registrarError('Falta la meta etiqueta Content-Security-Policy en docs/index.html.');
} else {
  const csp = coincidenciaCsp[1];
  const scriptSrc = /script-src\s+([^;]+)/i.exec(csp);
  if (!scriptSrc || /unsafe-inline|unsafe-eval/i.test(scriptSrc[1])) {
    registrarError('La directiva script-src de la CSP no debe permitir unsafe-inline ni unsafe-eval.');
  }
}

if (/\son[a-z]+\s*=/i.test(html)) {
  registrarError('Se encontraron manejadores de eventos inline (on*=) en docs/index.html.');
}

// 6 y 7. Verificar seguridad JS y coherencia de IDs con index.html
const idsHtml = new Set(Array.from(html.matchAll(/\sid="([^"]+)"/g)).map((m) => m[1]));
const archivosJs = listarArchivosRecursivo(resolve(DIR_DOCS, 'js'), DIR_DOCS);
archivosJs.push('./sw.js');

const PATRONES_PROHIBIDOS = [
  { nombre: 'innerHTML', regex: /\.innerHTML\b/ },
  { nombre: 'outerHTML', regex: /\.outerHTML\b/ },
  { nombre: 'insertAdjacentHTML', regex: /\.insertAdjacentHTML\b/ },
  { nombre: 'document.write', regex: /document\.write\b/ },
  { nombre: 'eval', regex: /\beval\s*\(/ },
  { nombre: 'new Function', regex: /\bnew\s+Function\b/ }
];

let totalIdsComprobados = 0;
let fuenteUsoI18n = '';
for (const relJs of archivosJs) {
  const codigo = readFileSync(resolve(DIR_DOCS, relJs.replace(/^\.\//, '')), 'utf8');
  if (relJs === './js/i18n.js') {
    const idxFunc = codigo.indexOf('export function t(');
    if (idxFunc !== -1) fuenteUsoI18n += `\n${codigo.slice(idxFunc)}`;
  } else {
    fuenteUsoI18n += `\n${codigo}`;
  }
  for (const patron of PATRONES_PROHIBIDOS) {
    if (patron.regex.test(codigo)) {
      registrarError(`Uso prohibido de ${patron.nombre} detectado en ${relJs}.`);
    }
  }

  for (const match of codigo.matchAll(/document\.getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const idBuscado = match[1];
    totalIdsComprobados += 1;
    if (!idsHtml.has(idBuscado)) {
      registrarError(`ID "${idBuscado}" referenciado en ${relJs} no existe en docs/index.html.`);
    }
  }
}

console.log(`Seguridad e integridad DOM: ${archivosJs.length} archivos JS y ${totalIdsComprobados} referencias de ID verificados.`);

// 8. Verificar claves i18n completas en español e inglés y sin claves huérfanas
const clavesHtml = Array.from(html.matchAll(/data-i18n="([^"]+)"/g)).map((m) => m[1]);
const conjuntoHtml = new Set(clavesHtml);
for (const clave of clavesHtml) {
  if (!(clave in DICCIONARIO.es)) registrarError(`Falta clave i18n (es): ${clave}`);
  if (!(clave in DICCIONARIO.en)) registrarError(`Falta clave i18n (en): ${clave}`);
}
for (const clave of Object.keys(DICCIONARIO.es)) {
  if (!(clave in DICCIONARIO.en)) registrarError(`Clave i18n en español sin traducción al inglés: ${clave}`);
  const usadaEnHtml = conjuntoHtml.has(clave);
  const usadaEnJs = new RegExp(`['"]${clave}['"]`).test(fuenteUsoI18n);
  if (!usadaEnHtml && !usadaEnJs) {
    registrarError(`Clave i18n sin uso detectada en docs/js/i18n.js: ${clave}`);
  }
}
for (const clave of Object.keys(DICCIONARIO.en)) {
  if (!(clave in DICCIONARIO.es)) registrarError(`Clave i18n en inglés sin traducción al español: ${clave}`);
}
console.log(`i18n: ${Object.keys(DICCIONARIO.es).length} claves es/en y ${clavesHtml.length} referencias HTML verificadas.`);

// 9. Verificar regla CSS [hidden]
const css = readFileSync(resolve(DIR_DOCS, 'estilos.css'), 'utf8');
if (!/\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/s.test(css)) {
  registrarError('docs/estilos.css debe declarar [hidden] { display: none !important; } para evitar que display en clases anule hidden.');
}

if (errores.length > 0) {
  console.error(`\nComprobación fallida con ${errores.length} error(es).`);
  process.exit(1);
}

console.log('Todas las comprobaciones pasaron correctamente.');
