# Gastos PWA

[![CI](https://github.com/Gaap72/gastos-pwa/actions/workflows/ci.yml/badge.svg)](https://github.com/Gaap72/gastos-pwa/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/Licencia-MIT-0f766e.svg)](./LICENSE)
[![Sin dependencias](https://img.shields.io/badge/Dependencias-0-15803d.svg)](#decisiones-de-diseño)

Aplicación web progresiva (**PWA**) instalable para llevar el control de gastos e ingresos personales **sin internet**, construida únicamente con estándares web modernos: JavaScript con módulos ES, HTML semántico, CSS responsive, IndexedDB, Service Worker y gráficas propias en SVG. Sin frameworks, sin CDN y sin dependencias de npm (ni de producción ni de desarrollo).

- **Demo en vivo:** [https://gaap72.github.io/gastos-pwa/](https://gaap72.github.io/gastos-pwa/)

![Resumen mensual con tarjetas, presupuestos y gráficas SVG (datos de ejemplo)](capturas/gastos.png)

---

## Cómo instalarla en el celular o computadora

Una vez que abres [https://gaap72.github.io/gastos-pwa/](https://gaap72.github.io/gastos-pwa/) por primera vez, el service worker guarda el *app shell* para que la aplicación funcione por completo sin conexión.

- **Android (Chrome / Edge):** toca el botón **Instalar** en la barra superior de la app (si el navegador ofrece `beforeinstallprompt`) o abre el menú del navegador (`⋮`) y selecciona **Instalar aplicación** / **Agregar a la pantalla principal**.
- **iPhone / iPad (Safari):** abre el botón **Compartir** y selecciona **Agregar a inicio**.
- **Escritorio (Chrome / Edge):** haz clic en el botón **Instalar** del encabezado o en el icono de instalación en la barra de direcciones.

![Vista móvil en modo oscuro](capturas/gastos-movil.png)

---

## Funciones principales

- **Movimientos (gastos e ingresos):** registro, edición y eliminación con diálogo de confirmación y opción de **Deshacer** temporal en pantalla.
- **Categorías personalizables:** nombre, icono (emoji), color y tipo (gasto, ingreso o ambos) editables; al eliminar una categoría, sus registros se reasignan automáticamente según su tipo (gasto o ingreso).
- **Presupuestos mensuales:** límite mensual por categoría con barra de progreso (`<progress>`) y avisos claros al alcanzar el **80 %** (advertencia) y el **100 %** (límite alcanzado / presupuesto excedido).
- **Movimientos recurrentes mensuales:** se generan automáticamente al abrir la aplicación a partir de su fecha de inicio sin duplicarse, manejando cambios de mes y año, años bisiestos y el día 31 en meses cortos (por ejemplo, febrero o abril). Al pausar y reactivar una regla, se omiten los meses transcurridos durante la pausa.
- **Resumen y gráficas SVG:** totales del mes (ingresos, gastos, saldo), comparación contra el mes anterior, gráfica de dona por categoría y gráfica de barras mensuales (6 meses), ambas con `<title>`, `<desc>` y tabla HTML equivalente para lectores de pantalla.
- **Filtros rápidos:** por mes, por categoría y por búsqueda de texto sin distinción de acentos (sobre nota, categoría y monto).
- **Portabilidad y respaldos:**
  - Exportación e importación **CSV** (RFC 4180) con escape correcto de comas, comillas y saltos de línea, y protección contra inyección de fórmulas en Excel/Calc (antepone `'` a celdas que empiezan con `=`, `+`, `-`, `@` y lo revierte limpiamente al reimportar).
  - Copia de seguridad y restauración completa en **JSON** validado con diálogo de confirmación previo.
- **Primera visita amable:** estado vacío con botón **Cargar datos de ejemplo** (3 meses de registros ficticios marcados como ejemplo y borrables en un clic sin alterar tus registros ni presupuestos propios).
- **Borrado total con doble confirmación:** exige dos pasos y escribir la palabra de confirmación (`BORRAR` / `DELETE`) antes de limpiar la base local.
- **Accesibilidad, tema e idioma:** modo claro y oscuro automático (`prefers-color-scheme`) con selector manual, contraste **WCAG AA** comprobado en ambos temas, soporte para `prefers-reduced-motion`, foco visible, `aria-live` para avisos e interruptor **ES / EN**.

---

## Privacidad y seguridad

- **Tus datos no salen de este dispositivo:** todos los registros, categorías, presupuestos y preferencias viven únicamente en **IndexedDB** dentro de tu navegador. No hay cuentas, telemetría ni servidores externos.
- **Sin `innerHTML` con datos de usuario:** toda la interfaz y las gráficas SVG se construyen con `document.createElement`, `document.createElementNS` y `textContent`.
- **Content Security Policy (CSP):** definida en `docs/index.html` con `default-src 'self'`, `script-src 'self'` y `style-src 'self'`, sin `unsafe-inline` ni `unsafe-eval`.
- **Validación estricta:** toda entrada y archivo importado (CSV y JSON) se valida en tipo, formato, rango y límites coherentes de tamaño y registros (hasta 200 categorías, 20 000 movimientos y 500 reglas recurrentes).

---

## Arquitectura

Toda la aplicación estática vive en `docs/` para publicarse directamente en GitHub Pages:

```text
gastos-pwa/
├── docs/
│   ├── index.html               # HTML semántico + CSP estricta
│   ├── estilos.css              # Diseño responsive mobile-first, claro/oscuro, AA
│   ├── manifest.webmanifest     # Metadatos PWA con id "/gastos-pwa/" y rutas relativas (./)
│   ├── sw.js                    # Service worker cache-first con hash de caché y prefijo aislado
│   ├── iconos/                  # SVG propios + PNG 192 y 512 (estándar y maskable)
│   └── js/
│       ├── almacen.js           # IndexedDB con promesas, esquema versionado y respaldos JSON
│       ├── app.js               # Controlador, eventos, deshacer y ciclo de vida PWA
│       ├── csv.js               # Parser/exportador CSV RFC 4180 + protección de fórmulas
│       ├── formato.js           # Centavos enteros, Intl.NumberFormat('es-MX') y fechas locales
│       ├── graficas.js          # Gráficas SVG propias (dona y barras) + tablas accesibles
│       ├── i18n.js              # Diccionario español / inglés y nombres de categorías base
│       ├── logica.js            # Funciones puras (totales, filtros, presupuestos, recurrentes)
│       └── ui.js                # Renderizado seguro del DOM (solo nodos y textContent)
├── pruebas/                     # Pruebas con node --test (sin dependencias)
│   ├── almacen.test.mjs
│   ├── csv.test.mjs
│   ├── formato.test.mjs
│   ├── graficas.test.mjs
│   ├── logica.test.mjs
│   ├── sw.test.mjs
│   └── ui.test.mjs
├── scripts/
│   ├── comprobar.mjs            # Verifica caché/hash SW, manifest, PNGs, CSP, seguridad JS, CSS e i18n
│   └── generar-iconos.mjs       # Genera los iconos PNG 192/512 manualmente con node:zlib
└── .github/workflows/ci.yml     # CI en Ubuntu con Node 22 y Node 24 (UTC y America/Merida)
```

### Estrategia de caché y actualizaciones del Service Worker

1. En `install`, `docs/sw.js` precarga todos los archivos de `ARCHIVOS_APP_SHELL` con `{ cache: 'reload' }` en una caché versionada con el hash SHA-256 del *app shell* (`gastos-pwa-<hash>`), verificada automáticamente por `scripts/comprobar.mjs`.
2. En `fetch`, responde con estrategia **cache-first** para los recursos propios del mismo origen y recurre a `./index.html` en navegaciones sin conexión.
3. En `activate`, elimina únicamente las cachés obsoletas con prefijo `gastos-pwa-`, sin afectar otras PWA publicadas bajo el mismo origen.
4. Al detectar un nuevo service worker en espera (`registration.waiting`), la interfaz muestra el aviso **"Hay una versión nueva disponible — Actualizar"** y recarga la página solo cuando el usuario confirma la actualización (`SKIP_WAITING`).

---

## Decisiones de diseño

- **Sin frameworks ni dependencias:** toda la aplicación estática en `docs/` pesa alrededor de **211 KB** sin comprimir (incluyendo los iconos PNG y SVG), elimina la cadena de dependencias y demuestra dominio directo de las APIs de la plataforma web.
- **Montos en centavos enteros:** nunca se usa aritmética de punto flotante para sumar ni para evaluar umbrales de presupuesto (`gastado * 100 >= presupuesto * 80`), evitando errores clásicos como `0.1 + 0.2 !== 0.3`.
- **Fechas locales calendario (`YYYY-MM-DD`):** evita el desfase de un día provocado por `new Date('YYYY-MM-DD')` al interpretarse como medianoche UTC en husos horarios de América.
- **Gráficas SVG propias:** sin librerías externas pesadas, con semántica accesible (`role="img"`, `<title>`, `<desc>`) y tabla HTML equivalente desplegable.
- **Iconos PNG sin dependencias:** generados de forma reproducible con `scripts/generar-iconos.mjs` usando únicamente `node:zlib` para escribir los *chunks* PNG (`IHDR`, `IDAT`, `IEND` con CRC32).

---

## Desarrollo local y pruebas

Requisitos: **Node.js 22+** (para pruebas y verificación) y **Python 3** (o cualquier servidor HTTP estático para servir `docs/`).

### Ejecutar la app en local

```bash
python -m http.server -d docs 8000
```

Abre `http://localhost:8000` en tu navegador. (En `localhost`, el service worker e IndexedDB funcionan igual que en HTTPS).

### Ejecutar pruebas y comprobaciones

```bash
npm test
node scripts/comprobar.mjs
```

Si modificas archivos dentro de `docs/`, actualiza el hash de la caché del service worker con:

```bash
node scripts/comprobar.mjs --actualizar-cache
```

Si modificas el diseño de los iconos, puedes regenerar los PNG con:

```bash
npm run iconos
```

---

## Limitaciones honestas

- **Sin sincronización entre dispositivos:** al no existir servidor ni cuentas, los datos viven solo en el navegador donde se registran. Para moverlos a otro dispositivo, usa la exportación/importación JSON.
- **Persistencia controlada por el navegador:** aunque la aplicación solicita almacenamiento persistente mediante `navigator.storage.persist()` cuando el navegador lo soporta, el propio navegador puede eliminar los datos locales por falta de espacio o por políticas de inactividad (por ejemplo, en Safari/WebKit), además de cuando borras los datos del sitio o desinstalas el navegador. Conviene descargar respaldos JSON de forma periódica.
- **Moneda base MXN:** el formato de moneda está configurado en pesos mexicanos (`MXN`), aunque los montos pueden usarse como referencia en cualquier divisa decimal de dos dígitos.

---

## Licencia

Distribuido bajo la licencia [MIT](./LICENSE). Copyright (c) 2026 Genaro Aurelio Antonio Pacheco.

## Uso y atribución

Puedes usar este código bajo la licencia MIT, también en proyectos comerciales. La condición es conservar el aviso de copyright y el texto de la licencia. Si te sirve, se agradece una mención con enlace a [este repositorio](https://github.com/Gaap72/gastos-pwa).

Los archivos llevan un encabezado de autoría y un identificador de origen (`gaap72-fp-84a27493cf`) que solo sirve para reconocer copias: es texto fijo y no recopila ni envía datos. Más en [NOTICE](NOTICE) y [CITATION.cff](CITATION.cff).

---

## English

### Overview

**Gastos PWA** is an installable, **offline-first** Progressive Web App for tracking personal expenses and income, built exclusively with modern web standards: ES modules, semantic HTML, responsive CSS, IndexedDB, a versioned Service Worker, and custom SVG charts. It has **zero npm dependencies** (both runtime and dev) and loads **no external CDNs**.

- **Live demo:** [https://gaap72.github.io/gastos-pwa/](https://gaap72.github.io/gastos-pwa/)

![Monthly overview with cards, budgets and SVG charts (sample data)](capturas/gastos.png)

### Installing on mobile or desktop

After visiting the app once, the service worker caches the entire app shell so it works fully offline.

- **Android (Chrome / Edge):** tap the **Install** button in the app header (when `beforeinstallprompt` is supported) or open the browser menu (`⋮`) and choose **Install app** / **Add to Home screen**.
- **iOS (Safari):** tap **Share** and choose **Add to Home Screen**.
- **Desktop (Chrome / Edge):** click the **Install** button in the header or the install icon in the address bar.

### Features

- **Transactions:** create, edit, and delete income/expense entries with a confirmation dialog and a temporary **Undo** action.
- **Customizable categories:** editable name, emoji icon, color, type (expense, income, or both), and optional monthly budget; deleting a category automatically reassigns its entries by type (expense or income).
- **Monthly budgets:** `<progress>` bars per category with clear alerts at **80%** (warning) and **100%** (limit reached / over budget), evaluated with exact integer arithmetic.
- **Monthly recurring transactions:** automatically generated on app launch without duplicates, properly handling month/year rollovers, leap years, and day 31 in shorter months (e.g., February and April). Pausing and resuming a rule skips the months elapsed while paused.
- **Summary & custom SVG charts:** monthly income, expenses, balance, previous-month comparison, category donut chart, and 6-month income-vs-expense bar chart — each paired with `<title>`, `<desc>`, and an equivalent accessible HTML data table.
- **Filtering:** filter by month, category, and accent-insensitive free text (note, category name, or amount).
- **Data portability:**
  - RFC 4180 **CSV export/import** with proper quoting and spreadsheet formula-injection protection (prepends `'` to cells starting with `=`, `+`, `-`, `@` and cleanly restores them on re-import).
  - Full validated **JSON backup and restore** with a confirmation dialog showing record counts before replacing local data.
- **Friendly first visit:** empty state with a **Load sample data** button (3 months of fictional data tagged as sample and removable in one click without altering your own records or budgets).
- **Double-confirmed data wipe:** requires two confirmation steps and typing `DELETE` (`BORRAR` in Spanish) to erase all local records.
- **Accessibility, themes & i18n:** light/dark mode (`prefers-color-scheme` + manual selector), verified **WCAG AA** contrast in both themes, `prefers-reduced-motion` support, visible keyboard focus, `aria-live` announcements, and an instant **ES / EN** language toggle.

### Privacy & security

- **Your data never leaves this device:** all records are stored strictly locally in **IndexedDB**. There are no accounts, tracking, or backend servers.
- **No `innerHTML` with user data:** all DOM and SVG nodes are built explicitly with `document.createElement`, `document.createElementNS`, and `textContent`.
- **Strict Content Security Policy:** defined via `<meta http-equiv="Content-Security-Policy">` with `script-src 'self'` and `style-src 'self'` (no `unsafe-inline` or `unsafe-eval`).
- **Validated imports:** CSV and JSON files enforce strict schema, range, file-size, and consistent collection limits (up to 200 categories, 20,000 transactions, and 500 recurring rules).

### Architecture & key decisions

- **Static `docs/` layout:** ready for GitHub Pages (~211 KB uncompressed, including PNG and SVG icons), with `"id": "/gastos-pwa/"` and relative `start_url`/`scope` (`./`) in `manifest.webmanifest`.
- **Pure logic separation:** `logica.js`, `formato.js`, and `csv.js` have zero DOM or IndexedDB dependencies, complemented by Node tests covering IndexedDB (`almacen.js`), the Service Worker (`sw.js`), UI rendering (`ui.js`), and WCAG AA contrast.
- **Integer cents:** all monetary math uses exact integer cents to avoid floating-point drift (`0.1 + 0.2 !== 0.3`).
- **Versioned IndexedDB & Service Worker:** versioned IndexedDB schema supporting incremental migrations in `almacen.js`, and content-hashed (`gastos-pwa-<hash>`) cache-first app-shell caching with `{ cache: 'reload' }`, prefix-scoped cache cleanup, and an explicit update banner (`SKIP_WAITING`) in `sw.js`.
- **Dependency-free PNG icons:** generated deterministically by `scripts/generar-iconos.mjs` using only Node's built-in `node:zlib`.

### Running locally & testing

Serve the app locally with Python:

```bash
python -m http.server -d docs 8000
```

Run the test suite and static PWA/security verification (Node.js 22+):

```bash
npm test
node scripts/comprobar.mjs
```

### Honest limitations

- **No cross-device sync:** because there is no server, data lives only in the browser where you enter it. Use JSON export/import to transfer data between devices.
- **Browser-managed storage:** although the app requests persistent storage via `navigator.storage.persist()` when supported, browsers may still evict local data automatically under disk pressure or inactivity policies (e.g., Safari/WebKit), as well as when clearing site data or uninstalling the browser. Periodic JSON backups are recommended.
- **MXN display currency:** amounts are formatted using `Intl.NumberFormat` with MXN (`$`), though values work for any two-decimal currency.

### License

MIT License — see [LICENSE](./LICENSE).

### Use and attribution

You may use this code under the MIT License, including in commercial projects, as long as you keep the copyright notice and the license text. If you find it useful, a mention linking to [this repository](https://github.com/Gaap72/gastos-pwa) is appreciated.

Files carry an authorship header and an origin identifier (`gaap72-fp-84a27493cf`) whose only purpose is to recognize copies: it is fixed text and neither collects nor sends data. See [NOTICE](NOTICE) and [CITATION.cff](CITATION.cff).
