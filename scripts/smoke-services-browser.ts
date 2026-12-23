// Smoke con navegador del visor: levanta `vite` sin TRANSAPP_PHONE_ID y
// recorre la app con Playwright. Todo `/api/*` se intercepta con respuestas
// de ejemplo (src/realtime/*.fixtures.ts) y cualquier otra consulta a /api
// hace fallar el smoke: ninguna corrida consulta la fuente en vivo real.
//
// Los selectores siguen el contrato del refactor (roles y nombres accesibles,
// `[data-surface]`, `canvas.vehicle-canvas[data-*]`). Cada paso abre un
// contexto nuevo para partir con el historial limpio.
//
//   npm run smoke:services                  # puerto 5175
//   SMOKE_PORT=5285 SMOKE_ONLY=N1,G3 npm run smoke:services
// En partes, para correrlas a la vez (cada una con su puerto): 1/3, 2/3 y 3/3.
//   SMOKE_PORT=5286 SMOKE_SHARD=2/3 npm run smoke:services

import { register } from 'node:module';
import { devices, type Browser, type Locator, type Page } from 'playwright';
import { FUTURE_BACKING_LABEL, FUTURE_PROJECTS } from '../src/data/future-projects.ts';
import { RURAL_SERVICE_BY_CODE } from '../src/data/rural-services.ts';
import { GTFS_BUS_ROUTES } from '../src/data/gtfs-bus-routes.generated.ts';
import { FLEET_REGISTRY } from '../src/data/fleet-registry.generated.ts';
import { FERIAS } from '../src/data/ferias.generated.ts';
import { FERIA_SUNDAY } from '../src/realtime/gps-detours-feria.fixtures.ts';
import { INCENDIO_MONDAY, INCENDIO_X_NOTICE, PODA_NOTICE, PODA_SATURDAY, xChoqueNoticeFixture } from '../src/realtime/official-notices.fixtures.ts';
import { GTFS_STOPS as SOURCE_STOPS } from '../src/data/gtfs-stops.generated.ts';
import { tidyStopName } from '../src/lib/stop-name.ts';
import { routeReportMailto } from '../src/lib/contact.ts';
import { stopIdFromLink, stopLinkRef } from '../src/lib/stop-link.ts';
import { BASE_TITLE } from '../src/lib/view-state.ts';
import { gotoApp, launchBrowser, MORNING, openSession, startDevServer, wait, type OpenOptions, type Session } from './lib/smoke-harness.ts';
import { MAP_PROBE_SCRIPT } from './lib/map-probe.ts';
import { DATA, UI, UI_DIALOG } from './lib/ui-contract.ts';

const PORT = Number(process.env.SMOKE_PORT ?? 5175);
const BASE_URL = `http://127.0.0.1:${PORT}`;
/** Los paraderos con el nombre que muestra la interfaz (src/data/gtfs-stops.ts). */
const GTFS_STOPS = SOURCE_STOPS.map((stop) => (stop.name ? { ...stop, name: tidyStopName(stop.name) } : stop));
const ONLY = (process.env.SMOKE_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** «2/3»: de los pasos, uno de cada tres desde el segundo. */
const [SHARD, SHARDS] = (process.env.SMOKE_SHARD ?? '1/1').split('/').map(Number);

const NIGHT = '2026-05-18T02:30:00-04:00';

// ── Datos del GTFS para elegir casos ────────────────────────────────────────

const byRef = (ref: string) => {
  const route = GTFS_BUS_ROUTES.find((r) => r.ref === ref);
  if (!route) throw new Error(`GTFS route ${ref} not found`);
  return route;
};
// route-colors.ts importa con el alias `@/` de Vite, que Node no entiende:
// se traduce a src/ solo para esta importación.
register(
  `data:text/javascript,${encodeURIComponent(`
    export async function resolve(specifier, context, next) {
      if (!specifier.startsWith('@/')) return next(specifier, context);
      return next(${JSON.stringify(new URL('../src/', import.meta.url).href)} + specifier.slice(2) + '.ts', context);
    }`)}`,
);
const { displayRouteColor } = await import('../src/lib/route-colors.ts');
const { FUTURE_PROJECT_COLOR, SCHOOL_COLOR } = await import('../src/lib/map-theme.ts');
const { feriaDay, feriaHours, feriaStreets } = await import('../src/lib/ferias.ts');

const ROUTE_30QE = byRef('30QE');
/** El visor abre sin líneas: estas (Biotrén e interurbanos) son las con que abría antes, para los pasos que necesitan micros de «mis líneas». */
const BIOTREN_AND_INTERURBANS = 'lineas=L1,L2,201,302,304,401,401Y,411,421';
// El mapa pinta el color de pantalla (tono oficial, luminosidad del tema); el smoke corre en claro.
const COLOR_30QE = displayRouteColor(ROUTE_30QE.colour ?? '#0d7215', 'light');

// Un paradero que solo toca el regreso (sentido 1) de un recorrido debe
// listarlo igual. Se elige uno sin otros recorridos para que el código se lea.
const stopRouteCount = new Map<string, number>();
for (const r of GTFS_BUS_ROUTES) {
  for (const id of new Set((r.directions ?? []).flatMap((d) => d.stopIds))) {
    stopRouteCount.set(id, (stopRouteCount.get(id) ?? 0) + 1);
  }
}
const returnOnlyStop = GTFS_BUS_ROUTES.flatMap((r) => {
  const [first, second] = r.directions ?? [];
  if (!first || !second || r.network?.startsWith('Interurbano')) return [];
  const outbound = new Set(first.stopIds);
  return second.stopIds
    .filter((id) => !outbound.has(id) && stopRouteCount.get(id) === 1)
    .map((stopId) => ({ stopId, code: second.variant ?? r.ref }));
})[0];
if (!returnOnlyStop) throw new Error('No GTFS stop served only by a return direction');

// Paradero que solo recorren la 302/304 (Lota), que la fuente en vivo no
// sigue: el visor no debe consultarla.
const refsByStop = new Map<string, Set<string>>();
for (const r of GTFS_BUS_ROUTES) {
  for (const id of new Set((r.directions ?? []).flatMap((d) => d.stopIds))) {
    refsByStop.set(id, (refsByStop.get(id) ?? new Set()).add(r.ref));
  }
}
const lotaOnlyStop = [...refsByStop].find(([, refs]) => [...refs].every((ref) => ref === '302' || ref === '304'))?.[0];
if (!lotaOnlyStop) throw new Error('No GTFS stop served only by 302/304');

// 30 líneas urbanas de dos sentidos: 60 pares, más de los 45 que caben en una llamada.
const THIRTY_LINES = GTFS_BUS_ROUTES.filter((r) => !r.network?.startsWith('Interurbano') && (r.directions ?? []).length === 2)
  .slice(0, 30)
  .map((r) => r.ref);
const TWENTY_LINES = THIRTY_LINES.slice(0, 20);

// ── Servidor y sesiones (scripts/lib/smoke-harness.ts) ─────────────────────

const server = startDevServer(PORT);
let browser: Browser | null = null;

async function open(options: OpenOptions = {}): Promise<Session> {
  if (!browser) throw new Error('Browser not started');
  return openSession(browser, BASE_URL, options);
}

async function goto(page: Page, path: string): Promise<void> {
  await gotoApp(page, BASE_URL, path);
}

// ── Ayudas ──────────────────────────────────────────────────────────────────

function fail(message: string): never {
  throw new Error(message);
}

async function waitForBody(page: Page, pattern: RegExp, label: string, timeout = 15_000): Promise<void> {
  // innerText trae el texto ya transformado por CSS (`uppercase`): sin la `i`
  // el patrón no calzaría con lo pintado.
  const flags = pattern.flags.includes('i') ? pattern.flags : `${pattern.flags}i`;
  await page
    .waitForFunction(
      ({ source, flags: f }) => new RegExp(source, f).test(document.body.innerText),
      { source: pattern.source, flags },
      { timeout },
    )
    .catch(() => fail(`Expected body text for ${label}: ${pattern}`));
}

async function visible(locator: Locator, label: string, timeout = 10_000): Promise<void> {
  await locator.first().waitFor({ state: 'visible', timeout }).catch(() => fail(`Expected visible: ${label}`));
}

async function gone(locator: Locator, label: string, timeout = 10_000): Promise<void> {
  await locator.first().waitFor({ state: 'detached', timeout }).catch(async () => {
    if ((await locator.count()) > 0 && !(await locator.first().isVisible())) return;
    fail(`Expected gone: ${label}`);
  });
}

function surface(page: Page): Locator {
  return page.locator(DATA.surface);
}

// Con innerText (saltos de línea entre bloques, como se ve), no textContent:
// "02D" seguido de su destino no queda pegado como "02DParque".
async function surfaceWith(page: Page, pattern: RegExp, label: string): Promise<void> {
  const flags = pattern.flags.includes('i') ? pattern.flags : `${pattern.flags}i`;
  await page
    .waitForFunction(
      ({ source, flags: f }) =>
        [...document.querySelectorAll<HTMLElement>('[data-surface]')].some((el) => new RegExp(source, f).test(el.innerText)),
      { source: pattern.source, flags },
      { timeout: 15_000 },
    )
    .catch(() => fail(`Expected surface ${label} (${pattern})`));
}

async function noSurface(page: Page, label: string): Promise<void> {
  await gone(surface(page), `no surface (${label})`);
}

async function waitForUrl(page: Page, test: (url: URL) => boolean, label: string): Promise<void> {
  await page.waitForURL((url) => test(url), { timeout: 10_000 }).catch(() => fail(`${label}; URL is ${page.url()}`));
}

/** Un parámetro de la URL; `stop` vuelve como id completo (el enlace lleva solo el código). */
const param = (url: URL, key: string) => {
  const value = url.searchParams.get(key);
  return key === 'stop' && value != null ? stopIdFromLink(value) : value;
};

/** Texto tal cual dentro de una RegExp. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function vehicleCanvas(page: Page): Locator {
  return page.locator(DATA.vehicleCanvas);
}

async function canvasData(page: Page): Promise<Record<string, string>> {
  return vehicleCanvas(page).evaluate((el) => ({ ...(el as HTMLElement).dataset }) as Record<string, string>);
}

async function waitForCanvas(
  page: Page,
  test: (data: Record<string, string>) => boolean,
  label: string,
  timeout = 15_000,
): Promise<Record<string, string>> {
  const deadline = Date.now() + timeout;
  let last: Record<string, string> = {};
  while (Date.now() < deadline) {
    if ((await vehicleCanvas(page).count()) > 0) {
      last = await canvasData(page);
      if (test(last)) return last;
    }
    await wait(250);
  }
  fail(`Vehicle canvas never matched: ${label}; last ${JSON.stringify(last)}`);
}

async function openPalette(page: Page): Promise<Locator> {
  await page.getByRole('banner').getByRole('button', { name: UI.search, exact: true }).click();
  const input = page.getByPlaceholder(UI.searchPlaceholder);
  await visible(input, 'command palette input');
  return input;
}

async function pickFromPalette(page: Page, query: string, item: RegExp): Promise<void> {
  const input = await openPalette(page);
  await input.fill(query);
  const option = page.locator('[cmdk-item]').filter({ hasText: item }).first();
  await visible(option, `palette item ${item}`);
  await option.click();
}

async function capas(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: UI.layers }).click();
  const dialog = page.getByRole('dialog', { name: UI.layers });
  await visible(dialog, 'Capas popover');
  return dialog;
}

/** Zoom del mapa, del `data-zoom` que publica conce-map.tsx tras cada movimiento. */
async function mapZoom(page: Page): Promise<number> {
  return page.evaluate(() => Number(document.querySelector<HTMLElement>('.leaflet-container')?.dataset.zoom ?? NaN));
}

interface DetourMap {
  drawings: number;
  streets: number;
  stops: number;
  /** Ferias libres de hoy dibujadas junto a los desvíos (distintas). */
  ferias: number;
  /** Avisos oficiales dibujados junto a los desvíos (distintos). */
  notices: number;
}

/** Lo que dibuja la capa de desvíos (detour-layer.tsx), de los data-* de su panel; sin nada dibujado, ceros. */
async function detourMap(page: Page): Promise<DetourMap> {
  return page.evaluate((selector) => {
    const pane = document.querySelector<HTMLElement>(selector);
    const count = (value: string | undefined) => Number(value ?? 0);
    return {
      drawings: count(pane?.dataset.detourMap),
      streets: count(pane?.dataset.detourStreets),
      stops: count(pane?.dataset.detourStops),
      ferias: count(pane?.dataset.detourFerias),
      notices: count(pane?.dataset.detourNotices),
    };
  }, DATA.detourMap);
}

/**
 * Que el tramo dibujado de un desvío (DetourStrip, detour-parts.tsx) diga lo
 * esperado como lo oye un lector de pantalla: sus filas en orden, separadas
 * por « / ». Espera a que se vea.
 */
async function stripSays(strip: Locator, pattern: RegExp, label: string): Promise<void> {
  await visible(strip, `drawn detour of ${label}`);
  const spoken = await strip
    .first()
    .evaluate((ol) => [...ol.querySelectorAll(':scope > li')].map((li) => (li.querySelector(':scope > .sr-only') ?? li.querySelector('h3'))?.textContent?.trim() ?? '').join(' / '));
  if (!pattern.test(spoken)) fail(`The drawn detour of ${label} says «${spoken}», expected ${pattern}.`);
}

/** Cuántos tacos fuera de lo común dibuja el mapa (anomaly-layer.tsx). */
async function waitForTacoMap(page: Page, test: (drawn: number) => boolean, label: string): Promise<number> {
  const drawn = () =>
    page.evaluate((selector) => Number(document.querySelector<HTMLElement>(selector)?.dataset.tacoMap ?? 0), DATA.tacoMap);
  let n = await drawn();
  for (let i = 0; i < 50 && !test(n); i++) {
    await wait(200);
    n = await drawn();
  }
  if (!test(n)) fail(`${label}: the map draws ${n} tacos.`);
  return n;
}

async function waitForDetourMap(page: Page, test: (map: DetourMap) => boolean, label: string): Promise<DetourMap> {
  let map = await detourMap(page);
  for (let i = 0; i < 50 && !test(map); i++) {
    await wait(200);
    map = await detourMap(page);
  }
  if (!test(map)) fail(`${label}: the map draws ${JSON.stringify(map)}.`);
  return map;
}

/** Píxeles pintados por la capa de desvíos que se ven: dentro del mapa y fuera de la ficha (uno de cada 2 × 2). */
async function detourPixelsInView(page: Page): Promise<number> {
  return page.evaluate(
    ({ pane, sheet }) => {
      const canvas = document.querySelector<HTMLCanvasElement>(`${pane} canvas`);
      const ctx = canvas?.getContext('2d');
      const map = document.querySelector('.leaflet-container')?.getBoundingClientRect();
      if (!canvas || !ctx || !map || canvas.width === 0) return 0;
      const cover = document.querySelector(sheet)?.getBoundingClientRect();
      const rect = canvas.getBoundingClientRect();
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let pixels = 0;
      for (let y = 0; y < canvas.height; y += 2) {
        for (let x = 0; x < canvas.width; x += 2) {
          if (data[(y * canvas.width + x) * 4 + 3] < 128) continue;
          const px = rect.left + (x * rect.width) / canvas.width;
          const py = rect.top + (y * rect.height) / canvas.height;
          if (px < map.left || px > map.right || py < map.top || py > map.bottom) continue;
          if (cover && px >= cover.left && px <= cover.right && py >= cover.top && py <= cover.bottom) continue;
          pixels += 1;
        }
      }
      return pixels;
    },
    { pane: DATA.detourMap, sheet: DATA.surface },
  );
}

/**
 * El zoom del mapa ya quieto: sin cambiar durante 1,2 s, más que un vuelo
 * (0,7 s). `data-zoom` cambia al terminar cada vuelo: el del enlace de una
 * ficha puede terminar después de que la ficha ya se ve.
 */
async function settledZoom(page: Page): Promise<number> {
  let zoom = await mapZoom(page);
  let since = Date.now();
  const until = since + 8_000;
  while (Date.now() - since < 1_200 && Date.now() < until) {
    await wait(100);
    const now = await mapZoom(page);
    if (now !== zoom) {
      zoom = now;
      since = Date.now();
    }
  }
  return zoom;
}

/** Toca «Ver en el mapa» con el mapa quieto; devuelve el zoom de antes y el de después del vuelo. */
async function showDetourOnMap(page: Page, button: Locator): Promise<{ before: number; after: number }> {
  const before = await settledZoom(page);
  await button.scrollIntoViewIfNeeded();
  await button.click();
  return { before, after: await settledZoom(page) };
}

/**
 * Un punto de la pantalla sobre el trazado del color dado, leído del canvas
 * de vectores (el de micros no recibe el puntero) y no tapado por la interfaz.
 */
async function linePoint(page: Page, hex: string): Promise<{ x: number; y: number }> {
  const point = await page.evaluate((color) => {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    // El de vectores es el del panel de capas: el de micros va aparte y el mapa base (WebGL) en el de teselas.
    const canvas = document.querySelector<HTMLCanvasElement>('.leaflet-overlay-pane canvas:not(.vehicle-canvas)');
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const rect = canvas.getBoundingClientRect();
    const sx = rect.width / width;
    const sy = rect.height / height;
    const candidates: Array<{ x: number; y: number }> = [];
    // El trazado se pinta con opacidad sobre su borde blanco: el color sale
    // mezclado, así que se acepta cerca del de la ruta y se pide que los
    // vecinos también lo sean (centro de la línea, no un borde ni un paradero).
    const near = (px: number, py: number) => {
      const i = (py * width + px) * 4;
      return data[i + 3] >= 180 && Math.abs(data[i] - r) <= 30 && Math.abs(data[i + 1] - g) <= 30 && Math.abs(data[i + 2] - b) <= 30;
    };
    for (let y = 2; y < height - 2; y += 3) {
      for (let x = 2; x < width - 2; x += 3) {
        if (!near(x, y) || !near(x - 1, y) || !near(x + 1, y) || !near(x, y - 1) || !near(x, y + 1)) continue;
        const cx = rect.left + x * sx;
        const cy = rect.top + y * sy;
        const hit = document.elementFromPoint(cx, cy);
        if (hit === canvas || hit?.classList.contains('vehicle-canvas')) candidates.push({ x: cx, y: cy });
      }
    }
    return candidates.length > 0 ? candidates[Math.floor(candidates.length / 2)] : null;
  }, hex);
  if (!point) fail(`No visible pixel of route colour ${hex} on the map canvas`);
  return point;
}

/** Botón de herramienta de la columna derecha (la barra lateral también tiene "Planificador"). */
/** A la vista en la columna del mapa (la tarjeta, solo en el computador); el resto, en «Más herramientas» (PR 9 del plan). */
const PINNED_TOOLS = ['Planificador', 'Tarjeta BusApp'];

function tool(page: Page, name: string): Locator {
  if (!PINNED_TOOLS.includes(name)) throw new Error(`${name} is in «Más herramientas»: use menuTool().`);
  return page.getByRole('button', { name, exact: true }).last();
}

/** Abre «Más herramientas» si hace falta y elige una herramienta del menú. */
async function menuTool(page: Page, name: string): Promise<void> {
  const item = page.getByRole('menuitemradio', { name, exact: true });
  if (!(await item.isVisible().catch(() => false))) await page.getByRole('button', { name: 'Más herramientas' }).click();
  await item.click();
}

/** Abre "Detalle por línea" del modo GPS (abierto por defecto en escritorio, plegado en móvil). */
async function openGpsDetail(page: Page): Promise<void> {
  const toggle = page.locator(DATA.microsControl).getByRole('button', { name: /Detalle por línea/ });
  await visible(toggle, '"Detalle por línea"');
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await visible(page.locator(DATA.gpsStatus), 'GPS detail list');
}

/** Zoom 12: las paradas de las líneas de la red no se dibujan y un clic cae en el trazado. */
async function zoomOutForLines(page: Page): Promise<void> {
  await page.locator('.leaflet-control-zoom-out').click();
  await wait(800);
}

/** Un punto del mapa libre de interfaz (para elegir A/B). */
async function emptyMapPoint(page: Page, fx: number, fy: number): Promise<{ x: number; y: number }> {
  const box = await page.locator('.leaflet-container').boundingBox();
  if (!box) fail('Map container has no box');
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

// ── Pasos ───────────────────────────────────────────────────────────────────

const steps: Array<[string, () => Promise<void>]> = [];
function step(name: string, run: () => Promise<void>): void {
  steps.push([name, run]);
}

/** Deja el mapa de Leaflet en window.__map, para encuadrar un lugar sin gestos. */
async function useMapProbe(page: Page): Promise<void> {
  await page.evaluate(MAP_PROBE_SCRIPT);
  const problem = await page.evaluate<string>('window.__probe.init()');
  if (problem) fail(`Map probe: ${problem}`);
}

async function withSession(options: OpenOptions, run: (s: Session) => Promise<void>): Promise<void> {
  const session = await open(options);
  try {
    await run(session);
    if (session.unexpected.length > 0) fail(`Unexpected /api requests: ${session.unexpected.join(', ')}`);
    const errors = session.errors.filter((e) => !/Failed to load resource: the server responded with a status of (502|503)/.test(e));
    if (errors.length > 0) fail(`Console errors:\n${errors.join('\n')}`);
  } finally {
    await session.close();
  }
}

step('S1 buscador: búsqueda sin tildes y selección', () =>
  withSession({ url: '/' }, async ({ page }) => {
    const input = await openPalette(page);
    // GTFS oficial DTPR: route_id 833 = "02AD" (variantes 02A/02D). Sin tildes
    // y sin que cmdk vuelva a filtrar: "Lirquén" encuentra recorridos.
    await input.fill('Lirquén');
    await visible(page.locator('[cmdk-group-heading]', { hasText: 'Recorridos' }), 'palette routes for "Lirquén"');
    await input.fill('02AD');
    await page.locator('[cmdk-item]').filter({ hasText: /02A\/D/ }).first().click();
    await surfaceWith(page, /02A\/D/, 'route from palette shows the pill 02A/D');
    await waitForUrl(page, (u) => param(u, 'route') === '02AD', 'Expected ?route=02AD after choosing from the palette');
    // Lo que muestra la píldora también se busca: "30Q/E" encuentra la 30QE en ⌘K y en la barra lateral.
    const again = await openPalette(page);
    await again.fill('30Q/E');
    await visible(page.locator('[cmdk-item]').filter({ hasText: /30Q\/E/ }), 'palette finds the pill label 30Q/E');
    await page.keyboard.press('Escape');
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    const sidebarSearch = sidebar.getByLabel('Buscar recorrido por número, empresa o destino');
    await sidebarSearch.fill('30Q/E');
    await visible(sidebar.getByRole('button', { name: /^30Q\/E/ }), 'sidebar finds the pill label 30Q/E');
    // La línea es la empresa con su número: "vía lactea" (sin tilde) abre la 10
    // entera, y cada fila es el letrero con sus destinos en el orden de las letras.
    await sidebarSearch.fill('via lactea');
    await visible(
      sidebar.getByRole('button', { name: /^Línea 10 Vía Láctea\b.*\b6 recorridos/, expanded: true }),
      'sidebar opens "Línea 10 Vía Láctea" when searching the company',
    );
    // Bajo el encabezado de la línea la insignia va solo con el código.
    await visible(sidebar.getByRole('button', { name: /^10A\/N\s*Centinela\s↔\sLos Bloques/ }), 'row 10A/N with its destinations');
    // La 31 y la 32 se llaman igual («Ruta del Mar»): las separa el número.
    await sidebarSearch.fill('ruta del mar');
    await visible(sidebar.getByRole('button', { name: /^Línea 31 Ruta del Mar\b/ }), 'line 31 Ruta del Mar');
    await visible(sidebar.getByRole('button', { name: /^Línea 32 Ruta del Mar\b/ }), 'line 32 Ruta del Mar');
    // Interurbanos con su corredor en la insignia y, debajo, su operador solo si dice algo más:
    // «Transportes Tomé» bajo «411 Tomé – Dichato», nada bajo «401 Tomé» (no se repite).
    await sidebarSearch.fill('');
    const interurban = sidebar.locator('section[aria-label="Interurbanos"] li');
    await visible(
      interurban.filter({ hasText: /411\s*Tomé/ }).first().getByText('Transportes Tomé', { exact: false }),
      '411 shows its operator',
    );
    // De la 302 no se sabe quién la opera: la fila no lo anuncia.
    if (/sin confirmar/i.test(await interurban.filter({ hasText: /^\s*302/ }).first().innerText())) {
      fail('The 302 row announces an unconfirmed operator.');
    }
    if (/Transportes Tomé/.test(await interurban.filter({ hasText: /^\s*401\s*Tomé/ }).first().innerText())) {
      fail('«Transportes Tomé» repeats the badge «401 Tomé» in the sidebar.');
    }
  }),
);

step('S1b buscador: paraderos sin signos ni orden y lugares que llevan al planificador', () =>
  withSession({ url: '/' }, async ({ page }) => {
    const input = await openPalette(page);
    await input.fill('salas ohiggins');
    await visible(page.locator('[cmdk-item]').filter({ hasText: 'O’Higgins esq. Salas' }).first(), 'stop found without the apostrophe and in any order');
    // El código que muestra la ficha («Código 38520») y el del letrero («P38520») llevan a ese paradero primero.
    for (const code of ['38520', 'P38520']) {
      await input.fill(code);
      await visible(
        page.locator('[cmdk-group]').filter({ has: page.locator('[cmdk-group-heading]', { hasText: 'Paraderos' }) }).locator('[cmdk-item]').first().filter({ hasText: 'Paicaví esq. Martínez de Rosas' }),
        `stop code «${code}» finds Paicaví esq. Martínez de Rosas first`,
      );
    }
    // Siglas, b por v y lo que se pide de la tarjeta (estudio de usuarios, 7-dic-2026).
    await input.fill('ubb');
    await visible(page.locator('[cmdk-item]').filter({ hasText: 'Universidad del Bío-Bío' }).first(), '«ubb» finds Universidad del Bío-Bío');
    await input.fill('paicabi');
    await visible(page.locator('[cmdk-item]').filter({ hasText: /Paicaví/ }).first(), '«paicabi» finds Paicaví stops');
    await input.fill('tne');
    await visible(
      page.locator('[cmdk-group]').filter({ has: page.locator('[cmdk-group-heading]', { hasText: 'Herramientas' }) }).getByText('Tarjeta BusApp'),
      '«tne» offers the BusApp card tool',
    );
    await visible(page.locator('[cmdk-item]').filter({ hasText: /BusPay/ }).first(), '«tne» finds the BusPay article');
    await input.fill('clinica biobio');
    await visible(page.locator('[cmdk-group-heading]', { hasText: 'Lugares' }), 'palette places for "clinica biobio"');
    await page.locator('[cmdk-item]').filter({ hasText: 'Clínica Biobío' }).first().click();
    await surfaceWith(page, /Clínica Biobío/, 'place sheet from the palette');
    await page.getByRole('button', { name: UI.goHere }).click();
    await waitForUrl(page, (u) => param(u, 'panel') === 'planificador' && param(u, 'b') != null, 'Expected the planner with B after «Ir hasta aquí»');
    await waitForBody(page, /Cerca de Clínica Biobío/, 'B named after the place');
  }),
);

step('S2 enlaces a recorridos: id, variante y sentido', () =>
  withSession({}, async ({ page }) => {
    await goto(page, '/?route=gtfs-route-833');
    await surfaceWith(page, /02A|Mirador del Pacífico/, 'GTFS route deep link');
    await waitForUrl(page, (u) => param(u, 'route') === '02AD', 'Expected the id to be rewritten as the code 02AD');
    // La variante de un sentido ("10A", lo que muestra la micro y cita el
    // wiki) abre el recorrido oficial que la contiene, aunque llegue en el
    // chunk diferido, y el sentido queda en la URL.
    await goto(page, '/?focus=route:10A');
    await surfaceWith(page, /10A/, 'focus by direction variant 10A');
    await waitForUrl(
      page,
      (u) => param(u, 'route') === '10AN' && param(u, 'dir') === '0' && !u.searchParams.has('focus'),
      'Expected ?focus=route:10A to become ?route=10AN&dir=0',
    );
    await goto(page, '/?focus=route:10N');
    await waitForUrl(page, (u) => param(u, 'route') === '10AN' && param(u, 'dir') === '1', 'Expected dir=1 for 10N');
    await page.reload({ waitUntil: 'load' });
    await page.getByRole('tab', { name: UI.tabRoute }).click();
    await visible(
      page.getByRole('group', { name: UI.direction }).getByRole('button', { name: /^10N/, pressed: true }),
      'reloaded ?route=10AN&dir=1 opens the 10N direction',
    );
  }),
);

step('S3 paradero que solo toca el regreso de un recorrido', () =>
  withSession({ url: `/?stop=${returnOnlyStop.stopId}` }, async ({ page }) => {
    await surfaceWith(
      page,
      new RegExp(`\\b${returnOnlyStop.code}\\b`),
      `stop ${returnOnlyStop.stopId} served only by the ${returnOnlyStop.code} return direction`,
    );
  }),
);

step('S4 "Operando ahora" por fila según el horario oficial: solo la excepción lleva punto', () =>
  withSession({ url: '/' }, async ({ page }) => {
    // A las 08:30 de un lunes la 11C (solo 17:00–19:49) está fuera de horario y la 10AN no.
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    const search = sidebar.getByLabel('Buscar recorrido por número, empresa o destino');
    for (const [code, operating] of [['11C', false], ['10A/N', true]] as const) {
      await search.fill(code.replace('/', ''));
      const row = sidebar.locator(DATA.routeOperating).filter({ hasText: code }).first();
      await visible(row, `sidebar row ${code}`);
      if ((await row.getAttribute('data-operating')) !== String(operating)) fail(`Sidebar row ${code}: data-operating should be ${operating}.`);
      const dot = row.locator('[title="Fuera de horario ahora"]');
      if (operating && (await dot.count()) > 0) fail(`Sidebar row ${code} operates but carries the «Fuera de horario» dot.`);
      if (!operating) await visible(dot, `sidebar row ${code} says «Fuera de horario ahora»`);
      if ((await row.locator('[title="Operando ahora"]').count()) > 0) fail(`Sidebar row ${code} still has the green «Operando ahora» dot.`);
    }
    await search.fill('');
  }),
);

step('S4b barra: buscar paraderos (hasta 5 y «+N paraderos» en ⌘K) y, en el teléfono, un diálogo que deja el mapa fuera del teclado', async () => {
  await withSession({ url: '/' }, async ({ page }) => {
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    const search = sidebar.getByLabel('Buscar recorrido por número, empresa o destino');
    await search.fill('Nonguen');
    const stops = sidebar.locator(DATA.sidebarStops);
    await visible(stops, 'stops that match «Nonguen» in the sidebar');
    const rows = stops.locator('li');
    if ((await rows.count()) < 1 || (await rows.count()) > 5) fail(`Expected 1 to 5 stop rows for «Nonguen», got ${await rows.count()}.`);
    // «Concepción» calza con muchos más: el resto va al buscador del visor con lo escrito.
    await search.fill('Concepción');
    const more = sidebar.locator(DATA.sidebarMoreStops);
    await visible(more, '«+N paraderos» for «Concepción»');
    if (!/^\+\d+ paraderos?$/.test((await more.innerText()).trim())) fail(`«+N paraderos» reads «${await more.innerText()}».`);
    await more.click();
    const input = page.getByPlaceholder(UI.searchPlaceholder);
    await visible(input, 'palette opened from «+N paraderos»');
    if ((await input.inputValue()) !== 'Concepción') fail(`The palette opened with «${await input.inputValue()}» instead of «Concepción».`);
    await page.keyboard.press('Escape');
    // Elegir un paradero de la barra abre su ficha.
    await search.fill('Nonguen');
    const first = rows.first();
    const name = (await first.locator('button').first().innerText()).split('\n')[0].trim();
    await first.locator('button').first().click();
    await surfaceWith(page, new RegExp(literal(name)), 'stop sheet opened from the sidebar');
  });
  await withSession({ mobile: true, url: '/' }, async ({ page }) => {
    const toggle = page.locator(DATA.sidebarToggle);
    await toggle.tap();
    const dialog = page.getByRole('dialog', { name: UI.sidebar });
    await visible(dialog, 'the phone sidebar is a dialog');
    if ((await dialog.getAttribute('aria-modal')) !== 'true') fail('The phone sidebar dialog is not aria-modal.');
    for (const selector of ['main#mapa', 'header']) {
      if (!(await page.locator(selector).first().evaluate((el) => (el as HTMLElement).inert))) fail(`${selector} is not inert behind the phone sidebar.`);
    }
    // Con Tab no se sale de la barra: ni la cabecera ni el mapa reciben el foco.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const outside = await page.evaluate(() => !!document.activeElement?.closest('main, header'));
      if (outside) fail(`Tab ${i + 1} reached the map or the header with the phone sidebar open.`);
    }
    // Escape la cierra y el foco vuelve al botón de la barra.
    await page.keyboard.press('Escape');
    await page.locator(`aside[aria-label="${UI.sidebar}"][data-state="closed"]`).waitFor({ state: 'attached', timeout: 5_000 });
    await page
      .waitForFunction((sel) => document.activeElement?.matches(sel) ?? false, DATA.sidebarToggle, { timeout: 3_000 })
      .catch(() => fail('Closing the phone sidebar did not return the focus to its toggle.'));
    if (await page.locator('main#mapa').evaluate((el) => (el as HTMLElement).inert)) fail('The map stays inert after closing the sidebar.');
  });
});

step('S5b Condiciones de uso: la fuente no oficial y las distancias en línea recta, dichas una vez', () =>
  withSession({ url: '/?panel=fuentes' }, async ({ page }) => {
    const terms = page.locator('section[aria-label="Condiciones de uso"]');
    await visible(terms, '«Condiciones de uso» in Fuentes de datos');
    const text = await terms.innerText();
    for (const needle of [/Transapp/, /no oficial/, /en línea recta/, /no cuántas micros pasan/]) {
      if (!needle.test(text)) fail(`«Condiciones de uso» does not say ${needle}.`);
    }
  }),
);

step('S5+G6 paradero con llegadas en vivo: una sola ficha, sin pestañas; arriba lo en vivo, debajo «Más tarde» sin repetirlo, y el mapa junta GPS y estimadas', () =>
  // Con líneas en el mapa: el Biotrén, la 302 y la 304 no traen GPS y se
  // estiman siempre; la 421 no se pudo consultar (fixture) y también se estima.
  withSession({ url: `/?stop=gtfs-stop-37477&${BIOTREN_AND_INTERURBANS}` }, async ({ page }) => {
    await visible(page.locator('[data-live-state="live"]'), 'live block in "live" state', 15_000);
    if ((await surface(page).getByRole('tablist').count()) > 0) fail('The stop sheet still has tabs (Horario / GPS en vivo).');
    // La fuente y sus advertencias van una sola vez, en Condiciones de uso (Fuentes de datos), no al pie de cada bloque.
    const noDisclaimer = async () => {
      const sheetText = await surface(page).first().innerText();
      if (/no oficial|Transapp|en línea recta/i.test(sheetText) || /Según el programa/.test(sheetText)) {
        fail('The stop sheet repeats a source disclaimer; it belongs in «Condiciones de uso».');
      }
    };
    // Fixture: la 62H (sentido 0 de 62HM) llega en 40 s, a 211 m, patente de mentira PRUE20.
    // «a» y el destino con mayúscula: no «a 211 m» (en una fila con hora la
    // «a» va pegada al destino con un espacio duro, por eso `\s`). La hora va
    // en el renglón del destino y la patente debajo (line-row.tsx). A los
    // 40 s del fixture, según cuánto corrió el reloj, «1 min» o «llegando».
    await waitForBody(page, /Llegadas en vivo[\s\S]*62H[\s\S]*\ba\s\p{Lu}[\s\S]*(?:\b1 min|llegando)\n[\s\S]*patente PRUE20/u, 'live arrivals block');
    // Una fila por línea y sentido: la próxima y, debajo de sus minutos, las que siguen.
    // Las que el mapa dibuja son botones (el data-* pasa al botón): no se busca solo el <li>.
    const liveRows = page.locator('[data-live-state="live"] [data-realtime]');
    if ((await liveRows.count()) !== 2) fail(`Expected one live row per line and direction (62H, 30Q), got ${await liveRows.count()}.`);
    // La 62H que sigue (PRUE21) viene sin GPS: «~» como en los minutos de la fila.
    await visible(liveRows.filter({ hasText: '62H' }).locator('[data-later-passes]').filter({ hasText: /^luego ~\d+ min sin GPS$/ }), '62H later pass without GPS');
    // PRUE50 espera en la cabecera: su hora de salida, no los 8 min que le da la fuente.
    await visible(
      liveRows.filter({ hasText: '30Q' }).locator('[data-later-passes]').filter({ hasText: /^luego sale \d{2}:\d{2} y \d+ min$/ }),
      'bus waiting at its terminal shows its departure among the later passes',
    );
    // De la nota de la app de la 11R queda nada: su «pasa cada 10 minutos aprox.» es el programa, y cada cuánto
    // pasa según el GPS lo dice su fila de «Más tarde».
    if (await surface(page).getByText(/pasa cada/).count()) fail('The stop sheet shows the app\'s «pasa cada…» note.');

    // «Más tarde»: debajo de lo en vivo y antes del programa por hora, las demás líneas, cada fila abre la suya.
    // Ni la 62H ni la 30Q, que ya vienen arriba, se repiten.
    const later = page.locator('section[aria-label="Más tarde"][data-stop-schedule="later"]');
    await visible(later.getByRole('button').first(), '«Más tarde» rows that open their line');
    const order = await page.evaluate(() =>
      ['section[aria-label="Llegadas en vivo"]', '[data-stop-schedule]', 'section[aria-label="Programa por hora"]'].map((selector) =>
        [...document.querySelectorAll('[data-surface] *')].findIndex((el) => el.matches(selector)),
      ),
    );
    if (!(order[0] >= 0 && order.every((at, i) => i === 0 || at > order[i - 1]))) fail(`Section order (live, later, hourly): ${order.join(', ')}`);
    const fold = later.locator('[data-later-lines][aria-expanded="false"]');
    if (await fold.count()) await fold.click();
    const rows = await later.locator('li').evaluateAll((items) =>
      items.map((li) => ({ code: (li as HTMLElement).innerText.trim().split(/\s+/)[0], live: li.querySelector('[data-live-line]') != null, text: (li as HTMLElement).innerText.replace(/\s+/g, ' ') })),
    );
    if (rows.length < 20) fail(`Expected every 37477 line in «Más tarde», got ${rows.length}: ${rows.map((r) => r.code).join(' ')}`);
    // Las que vienen arriba no repiten su hora: quedan al final de lo plegado, «en vivo», para abrir su línea.
    const repeated = rows.filter((row) => (row.code === '62H' || row.code === '30Q') && !row.live);
    if (repeated.length > 0) fail(`«Más tarde» repeats a time for lines that come live above: ${repeated.map((r) => r.text).join(' | ')}`);
    const liveBelow = rows.filter((row) => row.live);
    // La 62H del fixture no es de las líneas del paradero en el GTFS (la fuente la anuncia igual): solo la 30Q.
    if (liveBelow.map((row) => row.code).join() !== '30Q') fail(`Expected the live 30Q as an «en vivo» row: ${liveBelow.map((r) => r.text).join(' | ')}`);
    if (liveBelow.some((row) => !/en vivo$/.test(row.text) || /\d{1,2}:\d{2}|\bmin\b/.test(row.text))) fail(`A live row below says a time: ${liveBelow.map((r) => r.text).join(' | ')}`);
    if (rows.slice(-liveBelow.length).some((row) => !row.live)) fail('The «en vivo» rows are not at the end of «Más tarde».');
    await noDisclaimer();
    // Una sola lista: «Recorridos que pasan» no se repite debajo (stop-schedule-list.ts). Filas <li> de una lista
    // dividida por líneas, sin una tarjeta con borde por fila.
    if ((await page.locator('section[aria-label="Recorridos que pasan"]').count()) > 0) fail('The stop sheet repeats «Recorridos que pasan» below «Más tarde».');
    const rowProblems = await later.evaluate((section) => {
      const list = section.querySelector('ul');
      if (!list?.classList.contains('divide-y')) return ['no ul.divide-y'];
      if (list.children.length === 0) return ['empty list'];
      return [...list.children].flatMap((li, i) => {
        if (li.tagName !== 'LI') return [`child ${i} is a ${li.tagName}`];
        // El <li> solo lleva la línea de arriba (divide-y); el botón de la fila, ningún borde.
        return [li, ...li.children].flatMap((el) => {
          const s = getComputedStyle(el);
          const sides = [el === li ? '0px' : s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth];
          return sides.some((w) => w !== '0px') ? [`row ${i} ${el.tagName.toLowerCase()} border ${sides.join(' ')}`] : [];
        });
      });
    });
    if (rowProblems.length > 0) fail(`Stop route rows are not a divided list: ${rowProblems.join(', ')}`);
    // El paradero abierto se marca aunque ninguno de sus recorridos esté visible.
    if ((await page.locator('.stop-marker.is-active').count()) !== 1) {
      fail('Expected the open stop to be drawn as exactly one active stop marker.');
    }
    if ((await page.locator('[role="dialog"][aria-modal="true"]').count()) > 0) {
      fail('Expected detail panels to be non-modal.');
    }
    // G6: un solo mapa. Las 3 micros del paradero con GPS y posición (ni la
    // estimada PRUE21 ni la sin señal) y, junto a ellas, las estimadas de lo que
    // no trae GPS. Ningún sentido con GPS se estima (lo comprueba G10).
    const map = await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.gps) >= 3 && Number(d.estimated) > 0, 'one map with GPS and estimates');
    if (!/^\d+$/.test(map.vehicles) || Number(map.vehicles) !== Number(map.gps) + Number(map.estimated)) {
      fail(`Canvas counts do not add up: ${JSON.stringify(map)}`);
    }
    if (param(new URL(page.url()), 'micros') != null) fail(`Opening the stop changed the map: ${page.url()}`);
  }),
);

step('S5c llegada con GPS: tocarla lleva el mapa a esa micro y abre su globo, en el computador y en el teléfono', async () => {
  for (const mobile of [false, true]) {
    await withSession({ url: '/?stop=gtfs-stop-37477', mobile }, async ({ page }) => {
      const where = mobile ? 'phone' : 'desktop';
      const rows = page.locator('[data-live-state="live"] [data-realtime]');
      await visible(rows.first(), `live arrivals (${where})`);
      // Fixture: la 62H llega con GPS y posición (patente de mentira PRUE20).
      const row = rows.filter({ hasText: '62H' });
      if ((await row.evaluate((el) => el.tagName)) !== 'BUTTON') fail(`The 62H arrival (GPS, on the map) is not a button (${where}).`);
      // La fila que el mapa dibuja lleva su marca; ninguna nota explica que se puede tocar.
      await visible(row.locator('[data-on-map-mark]'), `the 62H row is marked as drawn on the map (${where})`);
      const liveText = await page.locator('[data-live-state="live"]').innerText();
      if (/El mapa dibuja|para verla en el mapa|los calcula el visor/.test(liveText)) fail(`The live block explains itself (${where}): ${liveText}`);
      await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.gps) >= 3, 'GPS mode with the stop vehicles');
      if (mobile) await row.tap();
      else await row.click();
      const tip = page.locator('.leaflet-tooltip.map-tooltip-wrap');
      await visible(tip.filter({ hasText: 'PRUE20' }), `globo of the tapped 62H (${where})`);
      // Tras el vuelo el globo sigue abierto y la micro queda en la parte del mapa que no tapa la ficha.
      await wait(1_500);
      if (!(await tip.filter({ hasText: 'PRUE20' }).isVisible())) fail(`The globo of the tapped micro closed by itself (${where}).`);
      const tipBox = await tip.boundingBox();
      const sheetBox = await page.locator('[data-surface]').boundingBox();
      if (!tipBox || !sheetBox) fail(`No box for the globo or the sheet (${where}).`);
      const covered = mobile
        ? tipBox.y + tipBox.height > sheetBox.y + 1
        : tipBox.x < sheetBox.x + sheetBox.width - 1 && tipBox.x + tipBox.width > sheetBox.x + 1;
      if (covered) fail(`The tapped micro ended under the sheet (${where}): globo ${JSON.stringify(tipBox)}, sheet ${JSON.stringify(sheetBox)}.`);
      // La ficha del paradero sigue abierta: ir a la micro no la cambia.
      await visible(page.locator('[data-live-state="live"]'), `the stop sheet stays open (${where})`);
    });
  }
});

step('S5e ficha del paradero: con la medición del error de la app, los minutos de la app que quedan van corregidos; «sale HH:MM» y los sin GPS, no', () =>
  withSession({ url: '/?stop=gtfs-stop-49311', appError: 'fixtures' }, async ({ page }) => {
    const rows = page.locator('[data-live-state="live"] [data-realtime]');
    await visible(rows.first(), 'live arrivals');
    // Fixture: la 30Q (PRUE10) anunciada a 4 min, con GPS y sin la velocidad
    // medida de su camino, así que queda con los minutos de la app. En Arturo
    // Prat esq. Hipermercado Líder la app es optimista (src/realtime/app-error.fixtures.ts):
    // un lunes a las 08:30, a 2–5 min, +4,7 min con su línea y el paradero.
    const row = rows.filter({ hasText: '30Q' });
    await visible(row, 'the 30Q row');
    if ((await row.getAttribute('data-corrected')) !== 'true') fail('The 30Q row should go with the app’s minutes corrected.');
    if ((await row.getAttribute('data-realtime')) !== 'gps') fail('The corrected 30Q row should still be live.');
    const time = row.locator('[title^="En vivo: hora de la app, ajustada"]');
    await visible(time, 'the corrected time says so in its title');
    const minutes = Number(/(\d+) min/.exec(await time.innerText())?.[1] ?? NaN);
    if (!(minutes >= 7 && minutes <= 9)) fail(`The 4 min announced by the app were not corrected with the measured error: ${await time.innerText()}`);
    // La que espera en la cabecera sigue con su salida, no con minutos corregidos;
    // la 62H sin GPS (PRUE21), con «~» como siempre.
    await visible(row.locator('[data-later-passes]').filter({ hasText: /^luego sale \d{2}:\d{2} y \d+ min$/ }), 'the bus waiting at its terminal keeps its departure');
    await visible(rows.filter({ hasText: '62H' }).locator('[data-later-passes]').filter({ hasText: /^luego ~\d+ min sin GPS$/ }), '62H later pass without GPS');
    // En pantalla no se explica: la fila se ve como las demás (lo dicen solo el title y el texto para lectores de pantalla).
    const liveText = await page.locator('[data-live-state="live"]').evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement;
      for (const hidden of copy.querySelectorAll('.sr-only')) hidden.remove();
      return copy.textContent ?? '';
    });
    if (/corregid|se atrasa|suele errar/i.test(liveText)) fail(`The live block explains the correction: ${liveText}`);
  }),
);

/**
 * La ficha del paradero no tiene pestañas: debajo de las llegadas en vivo va
 * la lista de sus líneas, «Más tarde» (sin las que ya vienen en vivo) o, sin
 * nada en vivo, «Próximas pasadas». Espera a que la ficha la muestre.
 */
async function stopLines(page: Page): Promise<void> {
  await visible(page.locator(DATA.stopLines).or(page.locator('section[aria-label="Programa por hora"]')).first(), 'stop sheet lines');
  if (await page.locator('[data-surface] [role="tablist"]').count()) fail('The stop sheet still has tabs.');
}

/** Filas de «Últimas de hoy»: la hora (minutos del día de servicio: antes de las 04:00 es después de medianoche) y el texto. */
async function lastServiceRows(page: Page): Promise<Array<{ minutes: number; text: string }>> {
  return page.locator('section[aria-label="Últimas de hoy"] li').evaluateAll((items) =>
    items.map((li) => {
      const text = (li as HTMLElement).innerText.replace(/\s+/g, ' ').trim();
      const [h, m] = (/(\d{2}):(\d{2})(?!.*\d{2}:\d{2})/.exec(text) ?? ['', 'NaN', 'NaN']).slice(1).map(Number);
      return { minutes: (h < 4 ? h + 24 : h) * 60 + m, text };
    }),
  );
}

step('P1 «Últimas de hoy» en el paradero: a las 21:00 las 8 más próximas, todas al expandir, ordenadas y con su fuente; a las 10:00 no, a las 07:10 solo las cercanas, de madrugada la próxima', async () => {
  await withSession({ url: '/?stop=gtfs-stop-37477', clock: '2026-05-18T21:00:00-04:00' }, async ({ page }) => {
    await stopLines(page);
    const section = page.locator('section[aria-label="Últimas de hoy"]');
    await visible(section, '"Últimas de hoy" at 21:00');
    // Debajo de las llegadas en vivo y de «Más tarde», y antes del programa por hora.
    const order = await page.evaluate(() =>
      ['section[aria-label="Llegadas en vivo"]', '[data-stop-schedule]', 'section[aria-label="Últimas de hoy"]', 'section[aria-label="Programa por hora"]'].map((selector) => {
        const all = [...document.querySelectorAll('[data-surface] *')];
        return all.findIndex((el) => el.matches(selector));
      }),
    );
    if (!(order[0] >= 0 && order.every((at, i) => i === 0 || at > order[i - 1]))) {
      fail(`Section order (live, later, last, hourly): ${order.join(', ')}`);
    }
    if ((await section.locator('li').getByRole('button').count()) > 0) fail('"Últimas de hoy" rows are not supposed to be buttons.');
    // Se ven las 8 más próximas; el resto con «Mostrar las N».
    const shown = await lastServiceRows(page);
    if (shown.length !== 8) fail(`Expected the 8 nearest last services before expanding, got ${shown.length}.`);
    const more = section.getByRole('button', { name: /^Mostrar las \d+$/ });
    await visible(more, '"Mostrar las N" below the last services');
    await more.click();
    if ((await section.getByRole('button', { name: 'Mostrar menos' }).getAttribute('aria-expanded')) !== 'true') {
      fail('"Mostrar las N" does not expand the last services.');
    }
    const rows = await lastServiceRows(page);
    if (rows.length < 10) fail(`Expected many last services at 37477 at 21:00, got ${rows.length}.`);
    if (rows.slice(0, 8).map((r) => r.text).join() !== shown.map((r) => r.text).join()) fail('Expanding changed the first rows.');
    if (rows[0].minutes < 21 * 60) fail(`A last service that already passed is listed: ${rows[0].text}`);
    const unsorted = rows.findIndex((row, i) => i > 0 && row.minutes < rows[i - 1].minutes);
    if (unsorted > 0) fail(`"Últimas de hoy" not sorted by time: ${rows[unsorted - 1].text} before ${rows[unsorted].text}`);
    // Cada fila con su hora; la fuente se dice una vez, en Condiciones de uso, no en cada fila.
    const untimed = rows.filter((row) => Number.isNaN(row.minutes));
    if (untimed.length > 0) fail(`Rows without a time: ${untimed.map((r) => r.text).join(' | ')}`);
    const sourced = rows.filter((row) => /según el programa|lista del operador|itinerario EFE/.test(row.text));
    if (sourced.length > 0) fail(`Rows repeat the source: ${sourced.map((r) => r.text).join(' | ')}`);
  });
  await withSession({ url: '/?stop=gtfs-stop-37477', clock: '2026-05-18T10:00:00-04:00' }, async ({ page }) => {
    await stopLines(page);
    await visible(page.locator('[data-stop-schedule] li'), 'next services at 10:00');
    if ((await page.locator('section[aria-label="Últimas de hoy"]').count()) > 0) fail('"Últimas de hoy" shows at 10:00.');
  });
  // 07:10: antes de las 20:00 solo las que pasan dentro de 90 min (la 11M a las 08:35), no las de la noche.
  await withSession({ url: '/?stop=gtfs-stop-37477', clock: '2026-05-18T07:10:00-04:00' }, async ({ page }) => {
    await stopLines(page);
    await visible(page.locator('[data-stop-schedule] li'), 'next services at 07:10');
    const rows = await lastServiceRows(page);
    const far = rows.filter((row) => row.minutes > 7 * 60 + 10 + 90);
    if (rows.length > 2 || far.length > 0) fail(`At 07:10 "Últimas de hoy" lists ${rows.length} rows: ${rows.map((r) => r.text).join(' | ')}`);
  });
  // Martes 01:00: «hoy» sigue siendo el lunes, cuya última (la 80Q a las 00:27) ya pasó. Sin micros en vivo:
  // con alguna en camino arriba, «ya pasó la última de todas» no se dice (lo comprueba la sesión siguiente).
  await withSession({ url: '/?stop=gtfs-stop-37477', clock: '2026-05-19T01:00:00-04:00', live: 'empty' }, async ({ page }) => {
    await stopLines(page);
    const section = page.locator('section[aria-label="Últimas de hoy"]');
    await visible(section, '"Últimas de hoy" at 01:00');
    const text = await section.innerText();
    if (!/Por aquí ya pasó la última programada de todas las líneas; la próxima pasa (mañana )?a las \d{2}:\d{2}\./.test(text)) {
      fail(`Unexpected text after the last service: ${text}`);
    }
  });
  await withSession({ url: '/?stop=gtfs-stop-37477', clock: '2026-05-19T01:00:00-04:00' }, async ({ page }) => {
    await visible(page.locator('[data-live-state="live"]'), 'live arrivals at 01:00');
    await stopLines(page);
    await wait(1_000);
    if (await page.locator('section[aria-label="Últimas de hoy"]').count()) fail('«Ya pasó la última» is said with micros coming live above.');
  });
});

step('P3 con la ficha del paradero abierta, las pasadas programadas siguen al reloj', () =>
  // A las 21:05 la primera de «Últimas de hoy» pasa antes de las 21:15 (con la
  // red de Transapp, la 70H a las 21:14).
  withSession({ url: '/?stop=gtfs-stop-37477', clock: '2026-05-18T21:05:00-04:00', playwrightClock: true }, async ({ page }) => {
    await stopLines(page);
    await visible(page.locator('section[aria-label="Últimas de hoy"] li').first(), '"Últimas de hoy" at 21:05');
    const [first] = await lastServiceRows(page);
    if (!first || first.minutes > 21 * 60 + 15) fail(`Expected a last service by 21:15 at 37477: ${first?.text}`);
    await page.clock.fastForward('11:00');
    const deadline = Date.now() + 10_000;
    let rows = await lastServiceRows(page);
    while (rows[0] && rows[0].minutes < 21 * 60 + 16 && Date.now() < deadline) {
      await wait(250);
      rows = await lastServiceRows(page);
    }
    if (rows[0] && rows[0].minutes < 21 * 60 + 16) fail(`11 min later a passed last service is still listed: ${rows[0].text}`);
  }),
);

/** Horas de la ficha que salen de otra parte (interpoladas desde la cabecera) sin «aprox.» delante. */
async function unlabelledInterpolated(page: Page): Promise<string[]> {
  return page
    .locator('[data-stop-schedule] li, section[aria-label="Últimas de hoy"] li')
    .evaluateAll((items) =>
      items
        .map((li) => (li as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
        .filter((text) => /sale de (?!aquí)/.test(text) && !/aprox\. \d{2}:\d{2}/.test(text)),
    );
}

step('P2 Biotrén en Lomas Coloradas: pasadas interpoladas con «aprox.» y, tras el último tren, la próxima con su cabecera', async () => {
  await withSession({ url: '/?stop=osm-4593412639', clock: '2026-05-18T21:00:00-04:00' }, async ({ page }) => {
    const rows = page.locator('section[aria-label="Últimas de hoy"] li');
    await visible(rows.first(), '"Últimas de hoy" at Lomas Coloradas at 21:00');
    const texts = await rows.evaluateAll((items) => items.map((li) => (li as HTMLElement).innerText.replace(/\s+/g, ' ').trim()));
    if (!texts.some((text) => /sale de (Coronel|Concepción) \d{2}:\d{2}/.test(text))) {
      fail(`Expected interpolated last trains with their departure: ${texts.join(' | ')}`);
    }
    const missing = await unlabelledInterpolated(page);
    if (missing.length > 0) fail(`Interpolated passes without "aprox.": ${missing.join(' | ')}`);
  });
  // Martes 01:00: el último tren del lunes ya pasó y el primero del martes viene de Coronel.
  await withSession({ url: '/?stop=osm-4593412639', clock: '2026-05-19T01:00:00-04:00' }, async ({ page }) => {
    const section = page.locator('section[aria-label="Últimas de hoy"]');
    await visible(section, '"Últimas de hoy" at Lomas Coloradas at 01:00');
    const text = (await section.innerText()).replace(/\s+/g, ' ');
    if (!/la próxima pasa aprox\. a las \d{2}:\d{2} \(sale de Coronel \d{2}:\d{2}\)\./.test(text)) {
      fail(`The next train after the last one lacks "aprox." or its departure: ${text}`);
    }
    const missing = await unlabelledInterpolated(page);
    if (missing.length > 0) fail(`Interpolated passes without "aprox.": ${missing.join(' | ')}`);
  });
});

// «Programa, no itinerario»: la suma por hora del programa no es cuántas micros pasan.
step('P6 seguir un paradero: isla con la próxima micro, reabre la ficha, en pausa con otra ficha, vacía sin horas y nada en la URL', async () => {
  const followed = 'gtfs-stop-37477';
  await withSession({ url: `/?stop=${followed}` }, async ({ page, liveStops }) => {
    const follow = page.getByRole('button', { name: UI.followStop, exact: true });
    await visible(follow, '«Seguir» in the stop sheet');
    if ((await follow.getAttribute('aria-pressed')) !== 'false') fail('«Seguir» should start unpressed.');
    await follow.click();
    await visible(page.getByRole('button', { name: UI.followingStop, exact: true, pressed: true }), '«Siguiendo» pressed');
    await page.getByRole('button', { name: UI.close }).first().click();
    await noSurface(page, 'stop sheet closed');

    const island = page.locator(DATA.stopIsland);
    await visible(island.and(page.locator('[data-stop-island="live"]')), 'island with live arrivals');
    const first = island.locator('[data-realtime]').first();
    if ((await first.innerText()).trim() !== '1 min' || (await first.getAttribute('data-realtime')) !== 'gps') {
      fail(`Expected the first pass «1 min» with GPS, got ${await first.innerText()}`);
    }
    if (!(await island.innerText()).includes('62H')) fail('Expected the 62H badge on the island.');
    if (!/\btext-live\b/.test((await first.getAttribute('class')) ?? '')) fail('The GPS pass on the island is not green.');
    // Ni la URL ni el historial guardan el paradero seguido.
    const where = await page.evaluate(() => `${location.href} ${JSON.stringify(history.state)}`);
    if (where.includes('37477')) fail(`The followed stop leaked to the URL or history.state: ${where}`);

    // Tocarla reabre la ficha (push) y se esconde; Atrás cierra la ficha y la isla vuelve.
    await island.getByRole('button').first().click();
    await waitForUrl(page, (u) => param(u, 'stop') === followed, 'tapping the island opens the stop sheet');
    await gone(island, 'island hidden with the same stop sheet open');
    await page.goBack();
    await noSurface(page, 'Back closes the stop sheet');
    await visible(island, 'island back after Back');

    // Con la ficha de otro paradero, solo se consulta ese y la isla queda en pausa.
    const other = ROUTE_30QE.directions?.[1]?.stopIds?.[3];
    const otherName = GTFS_STOPS.find((stop) => stop.id === other)?.name ?? fail('No named 30QE stop');
    const before = liveStops.length;
    await pickFromPalette(page, otherName, new RegExp(otherName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await waitForUrl(page, (u) => param(u, 'stop') === other, 'another stop sheet');
    await visible(page.locator('[data-stop-island="paused"]').filter({ hasText: 'En pausa' }), 'island «En pausa»');
    const otherCode = `P${other!.replace(/^gtfs-stop-/, '')}`;
    for (let i = 0; i < 50 && !liveStops.slice(before).includes(otherCode); i++) await wait(100);
    const after = liveStops.slice(before);
    const firstOther = after.indexOf(otherCode);
    if (firstOther < 0) fail(`Expected a live query for ${otherCode}, got ${after.join(', ')}`);
    if (after.slice(firstOther).some((code) => code !== otherCode)) fail(`With another stop open the followed one was queried: ${after.join(', ')}`);

    // La × deja de seguir.
    await page.goBack();
    await page.locator(DATA.stopIsland).getByRole('button', { name: /^Dejar de seguir/ }).click();
    await gone(page.locator(DATA.stopIsland), 'island gone after ×');
  });

  // Sin micros en la fuente: lo dice, y nunca con horas del programa.
  await withSession({ url: `/?stop=${followed}`, live: 'empty' }, async ({ page }) => {
    await page.getByRole('button', { name: UI.followStop, exact: true }).click();
    await page.getByRole('button', { name: UI.close }).first().click();
    const island = page.locator('[data-stop-island="empty"]');
    await visible(island.filter({ hasText: 'Sin micros con GPS ahora' }), 'island «Sin micros con GPS ahora»');
    const text = await island.innerText();
    if (/\d{1,2}:\d{2}|\bmin\b/.test(text)) fail(`The empty island shows a time: ${text}`);
  });
});

step('P4 «Programa por hora» en el paradero: a qué horas hay servicio, sin contar pasadas', async () => {
  await withSession({ url: '/?stop=gtfs-stop-37477', clock: '2026-05-18T08:30:00-04:00' }, async ({ page }) => {
    await stopLines(page);
    const section = page.locator('section[aria-label="Programa por hora"]');
    await visible(section, '"Programa por hora" at 37477');
    await gone(section.locator('[role="status"]'), '"Programa por hora" loaded at 37477');
    const text = (await section.innerText()).replace(/\s+/g, ' ');
    if (/\d+ pasadas?/.test(text)) fail(`"Programa por hora" counts passes: ${text}`);
    // 37477 tiene pasadas a las 00 h del mismo día de servicio: no abren el servicio, lo cierran.
    if (!/con servicio programado 05:00–00:59/.test(text)) fail(`Expected the service window from 05:00 to 00:59: ${text}`);
    if (text.includes('lista del operador')) fail(`37477 (no 201) mentions the operator list: ${text}`);
    // Cada hora se nombra con texto dentro del <li> (un aria-label en un <li> vacío no siempre se lee).
    const names = await section.locator('ol li').evaluateAll((items) => items.map((li) => li.textContent ?? ''));
    if (names.length !== 24) fail(`Expected 24 hours in the strip, got ${names.length}`);
    const odd = names.filter((name) => !/^\d{2} h(, ahora)?: (hay|sin) servicio$/.test(name));
    if (odd.length > 0) fail(`Hour names with counts or without a state: ${odd.join(' | ')}`);
    if (names[0] !== '04 h: sin servicio' || names.at(-4) !== '00 h: hay servicio') {
      fail(`Expected the service day from 04 h to 03 h: ${names.join(' | ')}`);
    }
    if (!names.includes('08 h, ahora: hay servicio')) fail(`The current hour is not marked: ${names.join(' | ')}`);
    // Con y sin servicio se distinguen también por el alto, no solo por el tono.
    const heights = await section.locator('ol li > span[aria-hidden]').evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().height));
    if (!(heights[0] < heights[2] / 2)) fail(`An hour without service (04 h) is not lower than one with service (06 h): ${heights.join(', ')}`);
  });
  // A las 02:30 del martes sigue el lunes, con la hora actual entre las de después de medianoche.
  await withSession({ url: '/?stop=gtfs-stop-37477', clock: '2026-05-19T02:30:00-04:00' }, async ({ page }) => {
    await stopLines(page);
    const section = page.locator('section[aria-label="Programa por hora"]');
    await visible(section.locator('ol li').filter({ hasText: '02 h, ahora: sin servicio' }), 'current hour after midnight at 37477');
    await visible(section.getByText('lunes', { exact: true }), 'service day of 02:30 on Tuesday is Monday');
  });
  // La 201 de lunes a viernes va por la lista del operador: la tira sale de las mismas fuentes que «Próximas pasadas».
  // De dónde sale se dice una vez, en Condiciones de uso: la tira no lleva pie de fuente.
  await withSession({ url: '/?stop=gtfs-stop-20101', clock: '2026-05-18T08:30:00-04:00' }, async ({ page }) => {
    await stopLines(page);
    const section = page.locator('section[aria-label="Programa por hora"]');
    await visible(section.locator('ol li').first(), '"Programa por hora" strip at 20101 on Monday');
    const text = (await section.innerText()).replace(/\s+/g, ' ');
    if (/Según el programa|lista del operador|no cuántas micros/i.test(text)) fail(`The strip at 20101 repeats the source: ${text}`);
  });
});

/** Texto de la fila de la 201 hacia Concepción en una sección del paradero, en una línea. */
async function row201(page: Page, section: string): Promise<string> {
  // La fila de línea separa la insignia (código y nombre de la línea) y el sentido con un espacio que se lee:
  // «201 Santa Juana a Concepción…» (no «a Santa Juana»). En una fila con hora la «a» va pegada al destino
  // con un espacio duro (no queda sola al final del renglón): `\s` lo toma.
  // En «Próximas pasadas» lo que pasa en más de 30 min va plegado: se abre si hace falta.
  // «lines»: la lista de las líneas del paradero, «Más tarde» o «Próximas pasadas».
  const selector = section === 'lines' ? DATA.stopLines : `section[aria-label="${section}"]`;
  const box = page.locator(selector);
  await visible(box, `"${section}"`);
  await gone(box.locator('[role="status"]'), `"${section}" loaded`);
  const fold = box.locator('[data-later-lines][aria-expanded="false"]');
  if (await fold.count()) await fold.click();
  const row = page.locator(`${selector} li`).filter({ hasText: /^201 Santa Juana a\sConcepción/ }).first();
  await visible(row, `201 row to Concepción in "${section}"`);
  return (await row.innerText()).replace(/\s+/g, ' ').trim();
}

step('P5 paradero de la 201 un lunes: la tira, «Próximas pasadas» y «Últimas de hoy» no se contradicen, rotulan igual y siguen al reloj; con la 201 en vivo, una sola hora por salida', async () => {
  // 20150: de lunes a viernes la 201 (con sus buses con acceso universal) va por la lista del operador (sale de Santa Juana 06:30–22:01).
  await withSession({ url: '/?stop=gtfs-stop-20150', clock: '2026-05-18T21:30:00-04:00', playwrightClock: true }, async ({ page }) => {
    await stopLines(page);
    const strip = page.locator('section[aria-label="Programa por hora"]');
    await visible(strip.locator('ol li').first(), '"Programa por hora" at 20150');
    const text = (await strip.innerText()).replace(/\s+/g, ' ');
    // El programa trae la 201 de 05:54 a 24:09: esas horas no son las del día hábil.
    if (!/con servicio programado 06:00–22:59/.test(text)) fail(`Expected the weekday window of the operator list: ${text}`);
    const names = await strip.locator('ol li').evaluateAll((items) => items.map((li) => li.textContent ?? ''));
    const lastOn = names.filter((name) => name.includes('hay servicio')).at(-1) ?? '';
    const last = await row201(page, 'Últimas de hoy');
    const lastHour = /aprox\. (\d{2}):\d{2}/.exec(last)?.[1];
    if (!lastHour || !lastOn.startsWith(`${lastHour} h`)) fail(`The strip ends at "${lastOn}" but the last 201 passes at ${last}`);
    // Con la ficha abierta, la hora de la tira y la espera de las filas siguen al reloj.
    await page.clock.fastForward('31:00');
    await visible(strip.locator('ol li').filter({ hasText: '22 h, ahora: hay servicio' }), 'current hour 22 h after 31 min');
    await page
      .waitForFunction(() => /en 11 min/.test(document.querySelector<HTMLElement>('section[aria-label="Últimas de hoy"]')?.innerText ?? ''), null, { timeout: 10_000 })
      .catch(() => fail('31 min later the last 201 does not say "en 11 min"'));
  });
  // 20116, donde sale la 201 hacia Concepción: la misma pasada se rotula igual en las dos listas.
  await withSession({ url: '/?stop=gtfs-stop-20116', clock: '2026-05-18T21:30:00-04:00' }, async ({ page }) => {
    await stopLines(page);
    const next = await row201(page, 'lines');
    const last = await row201(page, 'Últimas de hoy');
    if (next !== last) fail(`The same 201 pass reads differently: "${next}" vs "${last}"`);
    if (!next.includes('sale de aquí')) fail(`Expected «sale de aquí» at the 201 terminal: ${next}`);
    if (next.includes('lista del operador')) fail(`The 201 row repeats its source: ${next}`);
  });
  // 20101 (Plaza de Armas de Santa Juana), miércoles 10:30: la lista dice que
  // la próxima sale a las 10:40, y la 201 que espera en la cabecera sale a las
  // 10:45. La ficha dice una sola hora para esa salida, la de la micro en vivo:
  // la de la lista no se repite debajo, en «Más tarde».
  const clock = '2026-11-25T10:30:00-03:00';
  const nowMs = new Date(clock).valueOf();
  await withSession({ clock }, async ({ page }) => {
    const waiting = {
      routeId: '9001',
      tripId: '201_I_L_1045',
      route: '201',
      direction: 'I',
      epochTime: nowMs / 1000 + 8 * 60,
      timeLabel: '7 a 9 min',
      realtime: true,
      resourceId: -1,
      isElectric: false,
      distanceLabel: '1.00Km',
      distance: 1000,
      latitude: -37.05,
      longitude: -72.937,
      events: [],
      licensePlate: 'PRUE92',
      machineId: '00000000-0000-4000-8000-000000000000',
    };
    await page.route('**/api/stop-arrivals**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        // Los buses con acceso universal de ese sentido sin GPS: con una 201 del mismo sentido en la lista, la nota sobra.
        body: JSON.stringify({
          fetchedAt: nowMs,
          data: { events: [], alerts: ['Servicio 201AU (Ida) no está enviando información en tiempo real'], routeInfo: [], predictions: [waiting] },
        }),
      }),
    );
    await goto(page, '/?stop=gtfs-stop-20101');
    await visible(page.locator('section[aria-label="Llegadas en vivo"]').getByText('sale 10:45'), '201 waiting at the terminal, leaving 10:45');
    if (await page.locator('section[aria-label="Llegadas en vivo"]').getByText(/sin datos en vivo/).count()) fail('«sin datos en vivo» for the 201 to Concepción, which has a 201 in the live list.');
    await stopLines(page);
    const lines = page.locator('[data-stop-schedule="later"]');
    await visible(lines, '«Más tarde» below the live 201');
    await gone(lines.locator('[role="status"]'), '«Más tarde» loaded');
    const fold = lines.locator('[data-later-lines][aria-expanded="false"]');
    if (await fold.count()) await fold.click();
    // La 201 a Concepción queda plegada, «en vivo» y sin hora: abre su línea, no repite la salida.
    const row = lines.locator('li').filter({ hasText: /^201 Santa Juana a\sConcepción/ });
    await visible(row.locator('[data-live-line]'), 'the live 201 as an «en vivo» row in «Más tarde»');
    if (/\d{1,2}:\d{2}/.test(await row.innerText())) fail(`The live 201 row in «Más tarde» says a time: ${await row.innerText()}`);
    if (await surface(page).getByText(/sale de Santa Juana 10:40/).count()) fail('The list\'s 10:40 departure is shown next to the live 201 leaving 10:45.');
  });
});

step('S5d lista del paradero: las líneas desviadas hoy van juntas, con el porqué dicho una vez, y abren su línea', () =>
  // Lientur esq. Barros Arana el 8-12-2026 a mediodía: el aviso del cerro La Virgen saca de ahí 28 líneas.
  withSession({ url: '/?stop=gtfs-stop-39600', clock: '2026-12-08T12:00:00-03:00' }, async ({ page }) => {
    await stopLines(page);
    const section = page.locator('[data-stop-schedule]');
    const group = section.locator('[data-detoured-lines]');
    await visible(group, 'detoured lines at 39600');
    const heading = (await group.locator('p').first().innerText()).replace(/\s+/g, ' ').trim();
    if (!/^\d+ líneas desviadas hoy por un aviso de desvío: no pasan por aquí\.$/.test(heading)) fail(`Unexpected detoured heading: ${heading}`);
    const rows = group.locator('[data-detoured="notice"]');
    if ((await rows.count()) < 20) fail(`Expected the ~28 lines of the notice as detoured rows, got ${await rows.count()}`);
    // El porqué no se repite en cada fila, y no se dice «nada en los próximos 30 min» cuando el horario sí trae pasadas.
    if (await group.getByText(/aviso de desvío/).count() !== 1) fail('The detour reason is repeated on the rows.');
    if (await section.getByText(/^Sin pasadas en los próximos/).count()) fail('«Sin pasadas en los próximos 30 min» shown above detoured lines.');
    await rows.filter({ hasText: /^14U/ }).first().click();
    await waitForUrl(page, (u) => param(u, 'route') != null && param(u, 'stop') == null, 'Expected the detoured row to open its line');
  }),
);

step('S6 paradero solo de la 302/304: no se consulta la fuente', () =>
  withSession({ url: `/?stop=${lotaOnlyStop}` }, async ({ page, liveStops }) => {
    // En GPS lo dice, y sin pestañas: no hay vista en vivo a la que cambiar; debajo, el horario.
    await visible(page.locator('[data-live-state="untracked"]'), `${lotaOnlyStop} (302/304 only) says the source does not follow its lines`);
    if (await page.locator('[data-surface] [role="tablist"]').count()) fail('Tabs on a 302/304-only stop.');
    const lotaCode = `P${lotaOnlyStop.replace(/^gtfs-stop-/, '')}`;
    if (liveStops.includes(lotaCode)) fail(`Expected no live query for ${lotaCode}, served only by 302/304.`);
    // Sin fuente en vivo no hay nada que seguir.
    if (await page.getByRole('button', { name: UI.followStop, exact: true }).count()) fail('«Seguir» offered on a 302/304-only stop.');
  }),
);

step('S7 metadatos PWA / iOS', () =>
  withSession({ url: '/' }, async ({ page }) => {
    const meta = await page.evaluate(() => ({
      manifest: document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href ?? '',
      appleIcon: document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')?.href ?? '',
      appleTitle: document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')?.content ?? '',
      appleCapable: document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-capable"]')?.content ?? '',
    }));
    if (
      !meta.manifest.endsWith('/manifest.webmanifest') ||
      !meta.appleIcon.endsWith('/apple-touch-icon.png') ||
      meta.appleTitle !== 'conce.patagua.dev' ||
      meta.appleCapable !== 'yes'
    ) {
      fail(`Unexpected PWA/iOS metadata: ${JSON.stringify(meta)}`);
    }
  }),
);

step('S8 capas con carga diferida: cobertura y áreas verdes', () =>
  withSession({ url: '/' }, async ({ page }) => {
    const dialog = await capas(page);
    await dialog.getByRole('switch', { name: UI.layerCoverage }).click();
    await waitForBody(page, /Cargando grilla|Distancia al paradero\b|No se pudo cargar/, 'coverage layer status');
    await dialog.getByRole('switch', { name: UI.layerGreen }).click();
    await waitForBody(page, /Cargando polígonos|Parques, plazas y reservas|No se pudo cargar/, 'greenspace layer status');
    await waitForUrl(page, (u) => param(u, 'cobertura') === '1' && param(u, 'verdes') === '1', 'Expected layers in the URL');
    // El WebGL de la prueba es por software: las dos capas van encima del mapa base, no dentro.
    await page.locator('img.coverage-overlay').waitFor({ state: 'attached' });
    await page.locator('.leaflet-greenspace-pane canvas').waitFor({ state: 'attached' });
    if ((await page.locator(`${DATA.basemapAreas}[data-area-layers~="coverage"]`).count()) > 0) fail('Software WebGL drew the coverage zones inside the basemap.');
  }),
);

step('S8b con tarjeta gráfica, cobertura y áreas verdes se dibujan dentro del mapa base', () =>
  withSession({ url: '/?cobertura=1&verdes=1', graphicsCard: true }, async ({ page }) => {
    await page.locator(`${DATA.basemapAreas}[data-area-layers="coverage greenspace"]`).waitFor({ state: 'attached' });
    if ((await page.locator('img.coverage-overlay, .leaflet-greenspace-pane canvas').count()) > 0) fail('Area layers drew their fallback on top of the basemap.');
    // Al apagarlas salen del estilo.
    const dialog = await capas(page);
    await dialog.getByRole('switch', { name: UI.layerCoverage }).click();
    await dialog.getByRole('switch', { name: UI.layerGreen }).click();
    await page.locator(`${DATA.basemapAreas}[data-area-layers=""]`).waitFor({ state: 'attached' });
  }),
);

step('S9 un solo mapa: GPS donde lo hay, estimadas solo donde no; «Toda la red» pide el GPS de todas las líneas', () =>
  // Fixtures: la 201 trae una micro con GPS; el Biotrén, la 302 y la 304 no
  // traen GPS en la fuente; la 421 no se pudo consultar (a las 08:30 no tiene
  // salidas que estimar); la 401 y la 411 responden sin micros (sin medición,
  // es una pausa: no se inventan).
  withSession({ url: `/?${BIOTREN_AND_INTERURBANS}` }, async ({ page, vehicleQueries }) => {
    const control = page.getByRole('region', { name: UI.microsMode });
    await visible(control, '«Ahora en el mapa»');
    if ((await control.getByRole('radio', { name: /^(Horario|GPS en vivo)$/ }).count()) > 0) {
      fail('«Ahora en el mapa» still offers Horario / GPS en vivo.');
    }
    const mine = await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.gps) > 0 && Number(d.estimated) > 0, 'GPS and estimates on one map');
    const status = control.locator('[data-micros-status][data-state="live"]');
    await visible(status.filter({ hasText: /\d+ con GPS/ }), 'the GPS count');
    await visible(status.filter({ hasText: /\d+ estimadas?/ }), 'the estimate count');
    const asked = new Set(vehicleQueries.flat());
    for (const pair of ['201AUI:I', '401I:I', '421I:I']) if (!asked.has(pair)) fail(`The map did not ask the GPS of ${pair}: ${[...asked].join(',')}`);
    // El detalle por línea (abierto en escritorio) dice qué es cada cosa.
    const row = (code: string) => control.locator(`[data-gps-line="${code}"]`);
    const rowText = (code: string) => row(code).locator(DATA.gpsLineStatus);
    await visible(rowText('L1').filter({ hasText: /^sin GPS · \d+ estimadas?$/ }), 'L1 estimated: no GPS in the source');
    await visible(rowText('421').filter({ hasText: /^no se pudo consultar/ }), '421: the source failed');
    if ((await row('401').getAttribute('data-status')) !== 'no-gps') fail(`401 without buses should be «sin GPS ahora», not ${await row('401').getAttribute('data-status')}`);
    if (/estimad/.test(await row('401').innerText())) fail('401, a usual pause, was filled with estimates.');
    await control.getByRole('radio', { name: UI.scopeNetwork }).click();
    await waitForUrl(page, (u) => param(u, 'red') === '1', 'Expected red=1 for "Toda la red"');
    await waitForCanvas(page, (d) => Number(d.gps) > Number(mine.gps), `all-network scope adds GPS vehicles (mine ${mine.gps})`);
    const all = new Set(vehicleQueries.flat());
    if (!all.has('24M:I') || !all.has('24F:R')) fail(`«Toda la red» did not ask the GPS of the 24MF: ${[...all].length} pairs`);
  }),
);

step('S10 herramientas: calidad de datos y fondo de pantalla con descarga', () =>
  withSession({ url: '/' }, async ({ page }) => {
    await capas(page);
    await tool(page, 'Planificador').click();
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Capas closes when a tool opens');
    await visible(page.getByRole('dialog', { name: UI_DIALOG.planner }), 'planner surface');
    await menuTool(page, 'Calidad de datos');
    await visible(page.getByRole('dialog', { name: UI_DIALOG.dataQuality }), 'data quality surface');
    await waitForBody(page, /Recorridos con horario|Tramo largo/, 'data quality tool');
    await waitForBody(page, /Programa a intervalo fijo/, 'fixed-interval program check');
    await menuTool(page, 'Fondo de pantalla');
    await visible(page.getByRole('dialog', { name: /Fondo de pantalla/ }), 'wallpaper surface');
    await page.getByRole('button', { name: /Editorial/ }).click();
    await page.getByRole('button', { name: 'Manual', exact: true }).click();
    await page.getByRole('button', { name: 'Generar vista previa' }).click();
    await visible(page.getByAltText('Vista previa del fondo de pantalla'), 'wallpaper preview', 30_000);
    const downloadPromise = page.waitForEvent('download', { timeout: 45_000 });
    await page.getByRole('button', { name: 'Descargar PNG' }).click();
    const download = await downloadPromise;
    if (!download.suggestedFilename().endsWith('.png')) fail(`Expected PNG wallpaper, got ${download.suggestedFilename()}`);
  }),
);

/**
 * En el teléfono la ficha a media altura no corta ningún botón del riel
 * derecho: o se ve entero o queda del todo bajo la ficha (expandida).
 */
async function railClearOfSheet(page: Page, what: string): Promise<void> {
  // La hoja cambia de alto con una transición de 300 ms.
  await wait(450);
  const clash = await page.evaluate(() => {
    const sheet = document.querySelector('[data-surface] [role="dialog"]')?.getBoundingClientRect();
    if (!sheet) return 'no sheet';
    for (const el of document.querySelectorAll('[data-map-rail] button')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const x = Math.min(r.right, sheet.right) - Math.max(r.left, sheet.left);
      const y = Math.min(r.bottom, sheet.bottom) - Math.max(r.top, sheet.top);
      if (x > 0 && y > 0 && y < r.height) {
        return `${el.getAttribute('aria-label')} [${Math.round(r.top)}–${Math.round(r.bottom)}] vs sheet top ${Math.round(sheet.top)}`;
      }
    }
    return null;
  });
  if (clash) fail(`Rail button cut by the sheet (${what}): ${clash}`);
}

step('S11 móvil: ficha de paradero, capas y menú de herramientas', () =>
  withSession({ mobile: true, url: '/?stop=gtfs-stop-37477' }, async ({ page }) => {
    await waitForBody(page, /Llegadas en vivo/, 'mobile stop panel');
    await visible(page.getByRole('button', { name: UI.close }), 'mobile sheet close button');
    await railClearOfSheet(page, 'stop sheet');
    await page.getByRole('button', { name: UI.expandPanel }).click();
    await visible(page.getByRole('button', { name: UI.collapsePanel }), 'expanded mobile sheet');
    await goto(page, '/');
    await capas(page);
    await tool(page, 'Planificador').click();
    await gone(page.getByRole('dialog', { name: UI.layers }), 'mobile Capas closes when the planner opens');
    // Las herramientas de nicho viven en el menú "Más herramientas".
    await menuTool(page, 'Calidad de datos');
    await visible(page.getByRole('dialog', { name: UI_DIALOG.dataQuality }), 'mobile data quality surface');
    if ((await page.getByRole('menu').count()) !== 0) fail('Mobile tools menu stayed open after choosing a tool.');
    // "Más herramientas" queda encendido (herramienta del menú a la vista) y entero sobre la ficha.
    await railClearOfSheet(page, 'tool from the overflow menu');
  }),
);

step('S12 wiki y enlaces desde el wiki (?focus=)', () =>
  withSession({}, async ({ page }) => {
    for (const slug of ['gtfs-gran-concepcion', 'ruta-201-santa-juana', 'openstreetmap-fuente-visor']) {
      await page.goto(`${BASE_URL}/wiki/${slug}`, { waitUntil: 'load' });
      await waitForBody(page, /Wiki|Fuente|Ruta|GTFS|OpenStreetMap/, `wiki article ${slug}`);
    }
    for (const [focus, text] of [
      ['route:201', /201|Santa Juana/],
      ['route:L1', /Hualqui|Biotrén|L1/],
      ['terminal:osm-way-135488014', /Intermodal|Concepción/],
    ] as const) {
      await goto(page, `/?focus=${focus}`);
      await surfaceWith(page, text, `focus ${focus}`);
      await visible(page.getByRole('link', { name: /Ver en el wiki/i }), `wiki link for ${focus}`);
      if (page.url().includes('focus=')) fail(`Expected focus= to be removed from the URL, got ${page.url()}`);
    }
    // G10: un corredor abre su ficha, sin popup de Leaflet.
    await goto(page, '/?focus=corridor:concepcion-florida');
    await surfaceWith(page, /Florida/, 'corridor sheet from ?focus=corridor:');
    if ((await page.locator('.leaflet-popup').count()) > 0) fail('Corridor opened a Leaflet popup.');
    await waitForUrl(page, (u) => param(u, 'corredor') === 'concepcion-florida', 'Expected ?corredor= in the URL');
  }),
);

step('S13 GPS en vivo vence con el reloj', () =>
  withSession({ playwrightClock: true }, async (session) => {
    const { page } = session;
    // Sin líneas en el mapa: solo las micros del paradero (las de /api/route-vehicles
    // traen la hora del servidor de ejemplo, que no avanza con este reloj).
    await goto(page, '/?stop=gtfs-stop-37477&lineas=');
    await visible(page.locator('[data-live-state="live"]'), 'live block before the clock moves', 15_000);
    await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.gps) >= 3, 'GPS vehicles before expiry');
    // Con la fuente caída, pasados 10 min las posiciones vencen: el bloque dice
    // "caída" (nunca "sin micros") y el mapa no dibuja ninguna.
    session.setLiveUp(false);
    await page.clock.fastForward('11:00');
    await page
      .locator('[data-live-state="down"]')
      .waitFor({ timeout: 15_000 })
      .catch(async () => {
        const state = await page.locator('[data-live-state]').getAttribute('data-live-state');
        fail(`Expected the live block to be "down" 11 min after a failure, got "${state}"`);
      });
    await waitForCanvas(page, (d) => d.gps === '0' && d.estimated === '0', 'no GPS vehicles after the data expired');
  }),
);

step('S13b fuente en vivo caída: «Reintentar ahora» consulta sin esperar el minuto', () =>
  withSession({}, async (session) => {
    const { page } = session;
    session.setLiveUp(false);
    await goto(page, '/?stop=gtfs-stop-37477');
    const down = page.locator('[data-live-state="down"]');
    await visible(down, 'live block "down" while the source fails', 15_000);
    const queries = session.liveStops.length;
    session.setLiveUp(true);
    await down.getByRole('button', { name: UI.retryLive }).click();
    // El próximo intento solo sería en 1 min: «live» antes de eso es el reintento.
    await visible(page.locator('[data-live-state="live"]'), 'live block back right after «Reintentar ahora»', 5_000);
    if (session.liveStops.length <= queries) fail('«Reintentar ahora» did not query the source again.');
  }),
);

step('S13d la consulta falla con el equipo «en línea»: la ficha dice que no se pudo actualizar y de qué hora son los datos', () =>
  withSession({ playwrightClock: true }, async (session) => {
    const { page } = session;
    await goto(page, '/?stop=gtfs-stop-37477');
    const block = page.locator('section[aria-label="Llegadas en vivo"]');
    await visible(page.locator('[data-live-state="live"]'), 'live block before the failure', 15_000);
    if (await block.locator('[data-live-update-failed]').count()) fail('«No se pudo actualizar» shown before any failure.');
    // La señal se cae sin que el navegador lo note: la consulta siguiente (a los 30 s) falla.
    session.setLiveUp(false);
    await page.clock.fastForward('00:45');
    const failed = block.locator('[data-live-update-failed]');
    await visible(failed, '«No se pudo actualizar» after a failed refresh', 10_000);
    if (!/^No se pudo actualizar: datos de las \d{2}:\d{2}/.test((await failed.innerText()).trim())) fail(`Unexpected text: ${await failed.innerText()}`);
    if (await block.locator('[data-live-offline]').count()) fail('Online, the block says «Sin conexión».');
    // Las filas y el ícono del título dejan el verde de «en vivo» (el ícono del mapa no es un estado).
    if (await block.locator('ul .text-live, :scope > div:first-child .text-live').count()) {
      fail('After a failed refresh, a row or the title of the live block is still green (en vivo).');
    }
    // Vuelve: la consulta siguiente lo saca.
    session.setLiveUp(true);
    await page.clock.fastForward('01:05');
    await gone(failed, '«No se pudo actualizar» once a refresh works', 10_000);
  }),
);

step('S13c sin conexión: lo dice, deja de verse en vivo y al volver la señal consulta ya', () =>
  withSession({ playwrightClock: true }, async (session) => {
    const { page } = session;
    await goto(page, '/?stop=gtfs-stop-37477');
    const block = page.locator('section[aria-label="Llegadas en vivo"]');
    await visible(page.locator('[data-live-state="live"]'), 'live block before going offline', 15_000);
    // El equipo pierde la red: la consulta siguiente falla y el navegador avisa «offline».
    session.setLiveUp(false);
    await page.context().setOffline(true);
    await visible(block.locator('[data-offline]').or(page.locator('section[data-offline]')), 'offline state in the live block');
    await page.clock.fastForward('05:00');
    const text = (await block.innerText()).replace(/\s+/g, ' ');
    if (!/sin conexión/i.test(text)) fail(`Offline, the live block should say «sin conexión»: ${text}`);
    if (!/datos de las \d{2}:\d{2}/.test(text)) fail(`Offline, the live block should say what time its data is from: ${text}`);
    if (/Fuente en vivo caída|la fuente no entrega/.test(text)) fail(`Offline, the live block blames the source: ${text}`);
    if (/\bllegando\b/.test(text)) fail(`Offline for 5 min, a row still says «llegando»: ${text}`);
    if (await block.locator('.text-live').count()) fail('Offline, something in the live block is still green (en vivo).');
    // Vuelve la señal: no espera el próximo intento (hasta 5 min tras varias
    // fallas). El dato de ejemplo trae la hora del inicio de la sesión, así
    // que tras los 5 min vuelve como «stale»: aquí vale que se consulte ya.
    const queries = session.liveStops.length;
    session.setLiveUp(true);
    await page.context().setOffline(false);
    await visible(page.locator('section[aria-label="Llegadas en vivo"]:not([data-offline])'), 'live block without «sin conexión» once the network returns', 5_000);
    const deadline = Date.now() + 5_000;
    while (session.liveStops.length <= queries && Date.now() < deadline) await page.waitForTimeout(100);
    if (session.liveStops.length <= queries) fail('Coming back online did not query the source again.');
    const state = await page.locator('section[aria-label="Llegadas en vivo"]').getAttribute('data-live-state');
    if (state !== 'live' && state !== 'stale') fail(`Expected the arrivals back after the network returns, got "${state}"`);
  }),
);

// El GTFS de la 201 trae 220 + 200 salidas cada 5 min (un programa, no un
// itinerario); de lunes a viernes la ficha usa las 113 que vende el operador,
// el sábado las 67 del sábado y el domingo (y los festivos, S14d) las 41 del
// domingo.
step('S14 la 201: salidas del operador todos los días, no las 420 del programa', () =>
  withSession({ url: '/?route=201' }, async ({ page }) => {
    await surfaceWith(page, /Salidas, ambos sentidos\s+113\b/, '201 shows the 113 operator departures');
    // De dónde salen lo dice «Sobre estos datos», no el tile.
    await visible(
      surface(page).first().locator('[data-about-data] > summary').filter({ hasText: /kupos\.cl/ }),
      '201 names the operator list in «Sobre estos datos»',
    );
    const info = await surface(page).first().innerText();
    if (/\b420\b/.test(info)) fail('201 route sheet shows the 420 departures of the GTFS program.');
    if (/según el operador|primera y última salida/.test(info)) fail(`201 Info explains its tiles: ${info}`);
    await page.getByRole('tab', { name: UI.tabSchedule }).click();
    await surfaceWith(page, /kupos\.cl/, '201 schedule cites the operator list');
    const days = page.getByRole('group', { name: UI.weekday });
    await days.getByRole('button', { name: /^Sáb/ }).click();
    await visible(departuresBoard(page), '201 departures board on Saturday');
    await surfaceWith(page, /kupos\.cl · 5 dic 2026/, '201 Saturday board cites the Saturday list');
    await days.getByRole('button', { name: /^Dom/ }).click();
    await surfaceWith(page, /kupos\.cl · 6 dic 2026/, '201 Sunday board cites the Sunday list');
    await visible(departuresBoard(page), '201 departures board on Sunday');
    const sunday = await surface(page).first().innerText();
    if (/cada 10 min/.test(sunday)) fail('201 on Sunday still shows the program frequency.');
  }),
);

// El tablero lista solo salidas publicadas una a una: la 201 de lunes a viernes
// (lista del operador) y el Biotrén (EFE). Las horas pasadas llevan data-past,
// la próxima aria-current="time", y al abrir se lleva a la vista desplazando
// solo el viewport de la pestaña.
const WEDNESDAY_0830 = '2026-05-20T08:30:00-04:00';
const WEDNESDAY_1200 = '2026-05-20T12:00:00-04:00';
const WEDNESDAY_1800 = '2026-05-20T18:00:00-04:00';
const SATURDAY_0810 = '2026-05-23T08:10:00-04:00';
const SUNDAY_1000 = '2026-05-24T10:00:00-04:00';

function departuresBoard(page: Page): Locator {
  return surface(page).locator('[data-departures-board]');
}

/** Elementos fuera del viewport de la pestaña que quedaron desplazados (la hoja, el mapa, la página). */
async function scrolledOutsideTab(board: Locator): Promise<string[]> {
  return board.evaluate((el) => {
    const viewport = el.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
    const scrolled: string[] = [];
    for (let node = viewport?.parentElement ?? null; node; node = node.parentElement) {
      if (node.scrollTop !== 0 || node.scrollLeft !== 0) {
        scrolled.push(`${node.tagName.toLowerCase()}.${String(node.className).slice(0, 60)} (${node.scrollTop})`);
      }
    }
    return scrolled;
  });
}

/** Horas del tablero que no están atenuadas como pasadas (o al revés) a las 08:30. */
async function wrongPast(board: Locator): Promise<string[]> {
  return board.locator('time').evaluateAll((els) =>
    els.flatMap((el) => {
      const time = el.getAttribute('datetime') ?? '';
      return time < '08:30' !== el.hasAttribute('data-past') ? [`${time}${el.hasAttribute('data-past') ? ' (past)' : ''}`] : [];
    }),
  );
}

/** Alto del viewport de la pestaña, su desplazamiento y qué se ve del tablero (la próxima y el encabezado de su sentido). */
async function boardLayout(board: Locator) {
  const layout = await board.evaluate((el) => {
    const viewport = el.closest<HTMLElement>('[data-radix-scroll-area-viewport]');
    if (!viewport) return null;
    const view = viewport.getBoundingClientRect();
    const current = el.querySelector('[aria-current="time"]');
    const next = current?.closest('tr')?.getBoundingClientRect();
    const head = current?.closest('[data-board-block]')?.querySelector('[data-board-head]')?.getBoundingClientRect();
    const days = document.querySelector('[role="group"][aria-label="Día de la semana"]')?.getBoundingClientRect();
    return {
      viewHeight: Math.round(view.height),
      scrollTop: Math.round(viewport.scrollTop),
      overflow: viewport.scrollWidth - viewport.clientWidth,
      boardOverflow: el.scrollWidth - el.clientWidth,
      shortRows: [...el.querySelectorAll('tbody tr')].filter((tr) => tr.getBoundingClientRect().height < 32).length,
      // La próxima entera, bajo el encabezado de su sentido (que va pegado arriba al desplazar).
      nextInView: !!next && !!head && next.top >= head.bottom - 1 && next.bottom <= view.bottom,
      headInView: !!head && head.top >= view.top - 1 && head.bottom <= view.bottom,
      daysInView: !!days && days.top >= view.top - 1 && days.bottom <= view.bottom,
    };
  });
  if (!layout) fail('Departures board is not inside the tab ScrollArea.');
  return layout;
}

/**
 * El desplazamiento espera a que la hoja termine de crecer (300 ms) y quieta
 * 150 ms más, y es suave: se lee cuando scrollTop deja de cambiar.
 */
async function settledScroll(board: Locator): Promise<void> {
  const tabTop = () => board.evaluate((el) => el.closest('[data-radix-scroll-area-viewport]')?.scrollTop ?? -1);
  await wait(800);
  let top = await tabTop();
  for (let previous = -1, deadline = Date.now() + 5_000; top !== previous && Date.now() < deadline; ) {
    await wait(250);
    previous = top;
    top = await tabTop();
  }
}

async function expandSheet(page: Page): Promise<void> {
  await page.getByRole('button', { name: UI.expandPanel }).click();
  await visible(page.getByRole('button', { name: UI.collapsePanel }), 'expanded mobile sheet');
}

step('S14b la 201 un miércoles a las 08:30: tablero del operador con la próxima marcada y a la vista', async () => {
  await withSession(
    { url: '/?route=201&tab=horarios&dir=0', clock: WEDNESDAY_0830, playwrightClock: true },
    async ({ page }) => {
      const board = departuresBoard(page);
      await visible(board, '201 departures board on a Wednesday');
      await surfaceWith(page, /Sale de Santa Juana\s*\n/, '201 board header');
      // En escritorio la próxima (08:35) ya se ve al abrir: nada se desplaza y el
      // selector de día sigue a la vista.
      await wait(1_000);
      const opened = await boardLayout(board);
      if (opened.scrollTop !== 0 || !opened.daysInView || !opened.nextInView) {
        fail(`Desktop Horarios moved although 08:35 was in view (scrollTop ${opened.scrollTop}, day picker in view ${opened.daysInView}).`);
      }
      await surfaceWith(page, /Próxima 08:35 · en [45] min/, '201 next departure from Santa Juana');
      await surfaceWith(page, /Transportes Santa Juana · kupos\.cl · 25 nov 2026/, '201 board cites its source');
      await surfaceWith(page, /Sale de Santa Juana\s*pueden faltar las primeras/, '201 board flags the first departures from Santa Juana');
      const current = board.locator('[aria-current="time"]');
      if ((await current.count()) !== 1) fail(`Expected one aria-current="time" with one direction, got ${await current.count()}.`);
      if ((await current.getAttribute('datetime')) !== '08:35') fail(`Next departure is ${await current.getAttribute('datetime')}, not 08:35.`);
      const wrong = await wrongPast(board);
      if (wrong.length > 0) fail(`Departures with the wrong data-past at 08:30: ${wrong.join(', ')}`);

      await page.getByRole('group', { name: UI.direction }).getByRole('button', { name: UI.directionBoth }).click();
      await waitForUrl(page, (u) => !u.searchParams.has('dir'), 'Expected "Ambos" to drop dir from the URL');
      await visible(board.locator('table').nth(1), 'second direction block with "Ambos"');
      const cells = await board.locator('time').count();
      if (cells !== 113) fail(`201 board with "Ambos" lists ${cells} departures (expected 53 + 60 = 113).`);
      for (const table of await board.locator('table').all()) {
        const count = await table.locator('[aria-current="time"]').count();
        if (count !== 1) fail(`Each direction block should mark one next departure, got ${count}.`);
      }
      const wrongBoth = await wrongPast(board);
      if (wrongBoth.length > 0) fail(`Departures with the wrong data-past at 08:30 ("Ambos"): ${wrongBoth.join(', ')}`);
      if ((await board.getByText(/kupos\.cl/).count()) !== 1) fail('Both directions share one source line.');

      // Biotrén: los dos sentidos siempre, del itinerario de EFE.
      await goto(page, '/?route=L2&tab=horarios');
      await visible(board.locator('table').nth(1), 'L2 board with both directions');
      const trains = await board.locator('time').count();
      if (trains !== 104) fail(`L2 board lists ${trains} trains on a weekday (expected 104).`);
      await surfaceWith(page, /EFE · itinerario · desde 15 jul 2026\s*solo cabecera a cabecera/, 'L2 board cites EFE');
      await wait(1_000);
      const l2 = await boardLayout(board);
      if (l2.scrollTop !== 0 || !l2.daysInView || !l2.nextInView) {
        fail(`L2 Horarios moved although its next train was in view (scrollTop ${l2.scrollTop}).`);
      }
    },
  );
  // En escritorio los sentidos también van apilados (Biotrén a las 18:00): se
  // desplaza por la próxima del primero, entera bajo su encabezado pegado.
  await withSession({ url: '/?route=L2&tab=horarios', clock: WEDNESDAY_1800, playwrightClock: true }, async ({ page }) => {
    const board = departuresBoard(page);
    await visible(board.locator('table').nth(1), 'L2 board with both directions at 18:00');
    await settledScroll(board);
    const layout = await boardLayout(board);
    if (layout.scrollTop === 0 || !layout.nextInView || !layout.headInView) {
      fail(`L2 at 18:00: the first next train or its direction is out of view (scrollTop ${layout.scrollTop}).`);
    }
  });
  // A 390 px: los bloques apilados caben, cada hora mide 32 px o más, y al
  // expandir la hoja la próxima queda en el viewport sin mover nada más.
  await withSession(
    { mobile: true, url: '/?route=201&tab=horarios', clock: WEDNESDAY_0830, playwrightClock: true },
    async ({ page }) => {
      const board = departuresBoard(page);
      await board.first().waitFor({ state: 'attached', timeout: 15_000 }).catch(() => fail('201 board on a phone'));
      // A media altura la pestaña casi no tiene alto: nada se desplaza todavía
      // (llevar la próxima a un viewport sin alto la dejaría arriba de todo al expandir).
      await wait(1_000);
      const early = await scrolledOutsideTab(board);
      if (early.length > 0) fail(`The half-height sheet scrolled other elements: ${early.join(', ')}`);
      const earlyTop = await board.evaluate((el) => el.closest('[data-radix-scroll-area-viewport]')?.scrollTop ?? -1);
      if (earlyTop !== 0) fail(`The tab scrolled (${earlyTop} px) while the half-height sheet hides it.`);
      await expandSheet(page);
      await visible(board.locator('[aria-current="time"]'), 'next departure after expanding the sheet');
      await settledScroll(board);
      const layout = await boardLayout(board);
      if (layout.overflow > 0 || layout.boardOverflow > 0) {
        fail(`201 board overflows at 390 px by ${Math.max(layout.overflow, layout.boardOverflow)} px.`);
      }
      if (layout.shortRows > 0) fail(`${layout.shortRows} hour rows are shorter than 32 px.`);
      if (!layout.nextInView || layout.scrollTop === 0) fail(`Next departure was not brought into view (scrollTop ${layout.scrollTop}).`);
      // Medido a mitad de la transición quedaría la próxima arriba y el sentido y «Próxima…» fuera.
      if (!layout.headInView) fail('After expanding the sheet the header of the next departure ("201 → Concepción · Próxima 08:35") is out of view.');
      const scrolled = await scrolledOutsideTab(board);
      if (scrolled.length > 0) fail(`Bringing the next departure into view scrolled other elements: ${scrolled.join(', ')}`);
    },
  );
  // Un teléfono más alto (412 × 839, como un Pixel 7): a media altura la
  // pestaña ya asoma ~115 px, y aun así no se desplaza hasta que la expanden.
  await withSession(
    { mobile: true, viewport: { width: 412, height: 839 }, url: '/?route=201&tab=horarios', clock: WEDNESDAY_0830, playwrightClock: true },
    async ({ page }) => {
      const board = departuresBoard(page);
      await board.first().waitFor({ state: 'attached', timeout: 15_000 }).catch(() => fail('201 board on a 412 px phone'));
      await wait(1_000);
      const half = await boardLayout(board);
      if (half.viewHeight === 0) fail('At 412 × 839 the half-height sheet was expected to show part of the tab.');
      if (half.scrollTop !== 0) fail(`The tab scrolled (${half.scrollTop} px) with the sheet at half height (tab ${half.viewHeight} px tall).`);
      await expandSheet(page);
      await settledScroll(board);
      const expanded = await boardLayout(board);
      if (!expanded.headInView || !expanded.nextInView) {
        fail(`After expanding at 412 × 839 the next departure or its direction is out of view (scrollTop ${expanded.scrollTop}).`);
      }
    },
  );
  // A las 12:00 la próxima queda lejos del encabezado del bloque: su sentido
  // va pegado arriba, así la tabla nunca queda sin decir hacia dónde va.
  await withSession(
    { mobile: true, url: '/?route=201&tab=horarios', clock: WEDNESDAY_1200, playwrightClock: true },
    async ({ page }) => {
      const board = departuresBoard(page);
      await board.first().waitFor({ state: 'attached', timeout: 15_000 }).catch(() => fail('201 board at 12:00 on a phone'));
      await expandSheet(page);
      await settledScroll(board);
      const layout = await boardLayout(board);
      if (layout.scrollTop === 0 || !layout.nextInView) fail(`At 12:00 the next departure was not brought into view (scrollTop ${layout.scrollTop}).`);
      if (!layout.headInView) fail('At 12:00 the direction of the block with the next departure is out of view.');
      const head = await board.evaluate(
        (el) =>
          el.querySelector('[aria-current="time"]')?.closest('[data-board-block]')?.querySelector<HTMLElement>('[data-board-head]')?.innerText ?? '',
      );
      if (!/201\s*a Concepción\s*Próxima 12:01/.test(head)) fail(`At 12:00 the pinned header reads "${head}".`);
    },
  );
});

step('S14c la 201 un sábado y un domingo: el tablero de su lista con la próxima marcada', async () => {
  await withSession({ url: '/?route=201&tab=horarios&dir=0', clock: SATURDAY_0810, playwrightClock: true }, async ({ page }) => {
    const board = departuresBoard(page);
    await visible(board, '201 departures board on a Saturday');
    await surfaceWith(page, /Sale de Santa Juana\s*\n/, '201 Saturday board header');
    // A las 08:10 la próxima del sábado desde Santa Juana es la de 08:30 (en día hábil sería la de 08:10).
    await surfaceWith(page, /Próxima 08:30 · en (19|20) min/, '201 next Saturday departure from Santa Juana');
    await surfaceWith(page, /kupos\.cl · 5 dic 2026/, '201 Saturday board cites its source');
  });
  await withSession({ url: '/?route=201&tab=horarios&dir=0', clock: SUNDAY_1000, playwrightClock: true }, async ({ page }) => {
    await visible(departuresBoard(page), '201 departures board on a Sunday');
    // A las 10:00 la próxima del domingo desde Santa Juana es la de 10:30 (sábado y día hábil, 10:01).
    await surfaceWith(page, /Próxima 10:30 · en (29|30) min/, '201 next Sunday departure from Santa Juana');
    await surfaceWith(page, /kupos\.cl · 6 dic 2026/, '201 Sunday board cites its source');
  });
});

// Un festivo la 201 va con la lista del domingo (kupos.cl vendió esas el martes
// festivo 8-12-2026): la ficha, «Operando ahora» y el mapa, como el paradero.
const HOLIDAY_1000 = '2026-12-08T10:00:00-03:00';
const HOLIDAY_0620 = '2026-12-08T06:20:00-03:00';
const TUESDAY_0600 = '2026-12-15T06:00:00-03:00';

step('S14d la 201 un festivo de lunes a viernes: la ficha y el mapa van con la lista del domingo', async () => {
  await withSession({ url: '/?route=201', clock: HOLIDAY_1000 }, async ({ page }) => {
    await surfaceWith(page, /hoy, martes festivo/, '201 Info names the holiday');
    // 20 desde Santa Juana y 21 desde Concepción, como el domingo (día hábil, 113).
    await surfaceWith(page, /Salidas, ambos sentidos\s+41\b/, '201 on a holiday counts the Sunday list');
    const info = await surface(page).first().innerText();
    if (/cada 5 min|\b113\b/.test(info)) fail(`201 on a holiday shows the program or the weekday list: ${info}`);
    await page.getByRole('tab', { name: UI.tabSchedule }).click();
    await surfaceWith(page, /Hoy es festivo: salen las mismas que el domingo/, '201 schedule says the holiday runs like Sunday');
    await visible(departuresBoard(page), '201 departures board on a holiday');
    await surfaceWith(page, /kupos\.cl · 6 dic 2026/, '201 holiday board cites the Sunday list');
    if ((await surface(page).first().locator('[data-schedule-holiday]').count()) > 0) {
      fail('201 on a holiday says the program applies instead of the list.');
    }
  });
  // A las 10:00 la próxima desde Santa Juana es la de 10:30, como el domingo (un martes cualquiera, 10:01).
  await withSession({ url: '/?route=201&tab=horarios&dir=0', clock: HOLIDAY_1000, playwrightClock: true }, async ({ page }) => {
    await visible(departuresBoard(page), '201 departures board on a holiday, towards Concepción');
    await surfaceWith(page, /Próxima 10:30 · en (29|30) min/, '201 next holiday departure from Santa Juana');
  });
  // Sin GPS (la fuente sin configurar: todo se estima) el mapa estima la 201
  // con la lista del día. La del domingo parte a las 06:30 desde Santa Juana:
  // a las 06:20 del festivo no hay ninguna.
  await withSession({ url: '/?lineas=201', clock: HOLIDAY_0620, playwrightClock: true, vehicles: 'unconfigured' }, async ({ page }) => {
    await waitForCanvas(page, (d) => d.mode === 'on', '201 micros on a holiday');
    await wait(2_000);
    const early = await canvasData(page);
    if (early.estimated !== '0') fail(`201 drew ${early.estimated} estimates at 06:20 on a holiday, before the Sunday list.`);
    await page.clock.fastForward('20:00');
    await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.estimated) > 0, '201 estimates at 06:40 on a holiday');
  });
  // Un martes cualquiera a las 06:00 no hay ninguna; a las 06:20 ya salió la primera de la lista.
  await withSession({ url: '/?lineas=201', clock: TUESDAY_0600, playwrightClock: true, vehicles: 'unconfigured' }, async ({ page }) => {
    await waitForCanvas(page, (d) => d.mode === 'on', '201 micros on a working Tuesday');
    await wait(2_000);
    const early = await canvasData(page);
    if (early.estimated !== '0') fail(`201 drew ${early.estimated} estimates at 06:00 on a working Tuesday, before the operator list.`);
    await page.clock.fastForward('20:00');
    await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.estimated) > 0, '201 estimates at 06:20 on a working Tuesday');
  });
});

// Anclada: el group que no debe aparecer en la 30QE existe donde sí corresponde
// (la 201), así un cambio de nombre no la deja pasando sola.
step('S15 micro urbana a intervalo fijo: frecuencia sin conteo, gráfico ni tablero', () =>
  withSession({ url: '/?route=201&tab=horarios' }, async ({ page }) => {
    await visible(page.getByRole('group', { name: /^Salidas por hora/ }), '201 weekday chart "Salidas por hora"');
    await goto(page, '/?route=30QE&tab=horarios');
    await surfaceWith(page, /cada 5 min/, '30QE schedule shows the program frequency');
    if ((await page.getByRole('group', { name: /^Salidas por hora/ }).count()) > 0) {
      fail('30QE schedule draws departures per hour for a fixed-interval program.');
    }
    if ((await departuresBoard(page).count()) > 0) fail('30QE lists the departures of a fixed-interval program.');
  }),
);

step('S16 paradero de enfrente: 20318 (hacia Concepción) lleva al 20317 (hacia Santa Juana) y Atrás vuelve', () =>
  withSession({ url: '/?stop=gtfs-stop-20318' }, async ({ page }) => {
    const front = page.getByRole('button', { name: /Al frente: Camino El Patagual Santa Juana/ });
    await visible(front, '"Al frente" row on stop 20318');
    await waitForBody(page, /en el otro sentido, hacia Santa Juana · a \d+ m/, 'opposite stop says where its buses go');
    await front.click();
    await waitForUrl(page, (u) => param(u, 'stop') === 'gtfs-stop-20317', 'Expected ?stop=gtfs-stop-20317 after "Al frente"');
    await visible(page.getByRole('button', { name: /Al frente: Camino El Patagual hacia Concepción/ }), '20317 points back to 20318');
    await page.goBack();
    await waitForUrl(page, (u) => param(u, 'stop') === 'gtfs-stop-20318', 'Back returns to 20318 in one step');
  }),
);

// Con «Ambos», Recorrido muestra cada sentido plegable (el primero abierto) sin
// tocar la URL ni el historial; la flota real de la DTPR va en su propio tile.
const stopNameOf = (directionId: 0 | 1, index: number) => {
  const id = ROUTE_30QE.directions?.[directionId]?.stopIds?.[index];
  const name = GTFS_STOPS.find((stop) => stop.id === id)?.name;
  if (!name) throw new Error(`30QE has no named stop ${index} in direction ${directionId}`);
  return name;
};

step('S17 ficha de recorrido: «Ambos» en Recorrido muestra paraderos; la 401 muestra su flota', () =>
  withSession({ url: '/?route=30QE&tab=recorrido' }, async ({ page }) => {
    const sheet = surface(page);
    await visible(page.getByRole('group', { name: UI.direction }).getByRole('button', { name: UI.directionBoth, pressed: true }), '"Ambos" pressed');
    const outbound = sheet.locator('[data-stops-direction="30Q"]');
    const inbound = sheet.locator('[data-stops-direction="30E"]');
    await visible(outbound.getByRole('button', { name: new RegExp(literal(stopNameOf(0, 2))) }), '30Q stops listed with "Ambos"');
    if (await inbound.getByRole('button', { name: new RegExp(literal(stopNameOf(1, 2))) }).first().isVisible()) {
      fail('The second direction should start folded.');
    }
    if ((await sheet.getByText(/El mapa muestra los dos sentidos/).count()) > 0) fail('"Ambos" still asks to pick a direction.');
    const before = { length: await page.evaluate(() => history.length), url: page.url() };
    await inbound.locator(':scope > summary').click();
    await visible(inbound.getByRole('button', { name: new RegExp(literal(stopNameOf(1, 2))) }), '30E stops after unfolding');
    await outbound.locator(':scope > summary').click();
    await gone(outbound.getByRole('button', { name: new RegExp(literal(stopNameOf(0, 2))) }), '30Q stops folded');
    const after = { length: await page.evaluate(() => history.length), url: page.url() };
    if (after.length !== before.length || after.url !== before.url) {
      fail(`Folding directions touched the history: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
    }
    if (new URL(after.url).searchParams.has('dir')) fail(`"Ambos" should keep the URL without dir, got ${after.url}`);

    await goto(page, '/?route=401');
    await surfaceWith(page, /Flota\s+65 buses\s+compartida con 401Y, 411 y 421/, '401 fleet tile with the DTPR figure');
    // «Reportar» es un enlace de verdad (se ve el destino, se abre con el menú), no un window.open:
    // un correo a la dirección de contacto con la línea ya escrita, sin cuenta de GitHub.
    const report = surface(page).getByRole('link', { name: 'Reportar un problema con este recorrido (abre el correo)' });
    await visible(report, '"Reportar" link');
    const [href, target] = await Promise.all(['href', 'target'].map((name) => report.getAttribute(name)));
    if (href !== routeReportMailto('401') || target !== null) {
      fail(`"Reportar" link is ${JSON.stringify({ href, target })}.`);
    }
  }),
);

// El programa no se explica en las pestañas: Info dice «programada» en el tile
// de la frecuencia y Horarios, «cada 5 min» por sentido; qué es el programa va
// una sola vez, en «Sobre estos datos». «Ahora» no proyecta una salida del
// intervalo fijo, y la fecha del programa queda a la vista.
step('S18 ficha de recorrido: el programa se explica solo en «Sobre estos datos» y «Ahora» va sin próxima del programa', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    const sheet = surface(page).first();
    await surfaceWith(page, /Ahora\s+En servicio\s+última salida \d{2}:\d{2}/, '30QE "Ahora" gives the last departure of the program');
    await surfaceWith(page, /Frecuencia por sentido\s+cada 5 min\s+programada/, '30QE frequency tile labelled «programada»');
    const info = await sheet.innerText();
    if (/próxima/.test(info)) fail('30QE "Ahora" names a departure projected from the program.');
    if (/¿Por qué|según el programa|ventana del programa|distintos/.test(info)) fail(`30QE Info explains its tiles: ${info}`);
    // La red es la copia de Transapp; la frecuencia, el programa de 2025 de la DTPR, con su fecha a la vista.
    const about = sheet.locator('[data-about-data]');
    await visible(
      about.locator('> summary').filter({ hasText: /GTFS Transapp .*frecuencia: programa DTPR \d{1,2} [a-z]{3} \d{4}/ }),
      'both sources, with the program date, in the summary',
    );
    // Cerrado, la frase del programa no está a la vista; al abrirlo, una vez.
    if (/no es un itinerario/.test(info)) fail('30QE Info shows the program sentence outside «Sobre estos datos».');
    await about.locator('> summary').click();
    // Cada dato en su fila con su fuente, y el rótulo «programada» con lo que quiere decir.
    await visible(about.locator('[data-row="frecuencia"]').filter({ hasText: /Frecuencia\s*programa DTPR · \d{1,2} [a-z]{3} \d{4}/ }), 'the frequency row with the program and its date');
    await visible(
      about.locator('[data-term-list]').filter({ hasText: /«programada» frecuencia del programa de 2025, a intervalo fijo: no es un itinerario y las salidas reales suelen ser menos/ }),
      'the program term inside «Sobre estos datos»',
    );

    await page.getByRole('tab', { name: UI.tabSchedule }).click();
    await surfaceWith(page, /\d{2}:\d{2}–\d{2}:\d{2} · cada 5 min/, '30QE schedule by direction');
    const schedule = await sheet.innerText();
    if (/programa cada|no es un itinerario/.test(schedule)) fail(`30QE Horarios explains the program outside «Sobre estos datos»: ${schedule}`);
    if ((await sheet.locator('[data-schedule-holiday]').count()) > 0) fail('30QE Horarios shows a holiday notice on a working day.');
  }),
);

// En un teléfono de 360 px cada subtítulo de los tiles de Info va en una línea,
// y la flota de la UN80 cuenta sus recorridos en vez de nombrarlos.
step('S19 ficha de recorrido en un teléfono angosto: subtítulos de los tiles en una línea', () =>
  withSession({ mobile: true, viewport: { width: 360, height: 740 }, url: '/?route=30QE' }, async ({ page }) => {
    for (const code of ['30QE', '80KH', '63FH', '401', '201', 'L2']) {
      if (code !== '30QE') await goto(page, `/?route=${code}`);
      await surfaceWith(page, /Ahora\s+(En servicio|Últimos viajes|Sin servicio)\s/, `${code} "Ahora" tile`);
      if (code === '80KH') {
        await surfaceWith(page, /Flota\s+106 buses\s+mínima · compartida con 5 recorridos/, '80KH fleet tile');
      }
      const details = surface(page).first().locator('[data-stat-detail]');
      // «Ahora» y «Recorrido» siempre llevan detalle; los demás tiles, solo si dicen algo.
      if ((await details.count()) < 2) fail(`${code}: expected at least 2 tile details.`);
      const wrapped = await details.evaluateAll((els) =>
        els.flatMap((el) => {
          const lines = Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
          return lines > 1 ? [`"${(el as HTMLElement).innerText}" (${lines} lines)`] : [];
        }),
      );
      if (wrapped.length > 0) fail(`${code}: tile details wrap at 360 px: ${wrapped.join(', ')}`);
    }
  }),
);

// Nombres de la ficha: cada sentido de «Ambos» dice qué cuenta (sin cortar el
// destino), ninguna región se llama como el grupo «Sentido», el tablero se
// llama como su título y el día se dice una vez.
// Las líneas nuevas de 2026 no estaban en el programa de la DTPR: la ficha dice
// a qué horas salen (Transapp) y que no se sabe cada cuánto, sin salidas ni
// frecuencia inventadas. La 20NF sale solo en días hábiles, en horas punta.
step('S24 línea nueva sin frecuencia: horario de servicio de Transapp, sin salidas inventadas', () =>
  withSession({ url: '/?route=20NF', clock: '2026-12-09T07:00:00-03:00' }, async ({ page }) => {
    const sheet = surface(page).first();
    await surfaceWith(page, /Frecuencia\s+Sin dato/, '20NF says its frequency is not known');
    await surfaceWith(page, /Horario\s+06:00–\d{2}:\d{2}/, '20NF "Horario" tile');
    // La pausa del mediodía la dibuja la tira del día (dos tramos); en palabras, solo para el lector de pantalla.
    const spans = await sheet.locator('[data-no-frequency] [data-service-strip] [data-strip-span]').count();
    if (spans !== 2) fail(`20NF "Horario" tile should draw its two windows of the day, got ${spans}.`);
    await visible(sheet.locator('[data-no-frequency] .sr-only', { hasText: 'sin salidas de 09:00 a 16:00' }), '20NF midday break for screen readers');
    await surfaceWith(page, /Ahora\s+En servicio\s+sale hasta las 09:00/, '20NF "Ahora" while it departs');
    const info = await sheet.innerText();
    if (/Sin horario publicado/.test(info)) fail('20NF Info still says it has no published schedule.');
    // El porqué va en «Sobre estos datos», no en un aviso sobre los tiles.
    if (/línea nueva de 2026|no está en el programa/.test(info)) fail(`20NF Info explains why it has no frequency: ${info}`);
    if (/próxima|cada \d+ min/.test(info)) fail(`20NF shows a departure or a frequency: ${info}`);
    await page.getByRole('tab', { name: UI.tabSchedule }).click();
    const hours = sheet.locator('section[aria-label="Horario de servicio"]');
    await visible(hours, '20NF service hours by day type');
    const text = (await hours.innerText()).replace(/\s+/g, ' ');
    if (!/Lun–Vie hoy 06:00/.test(text) || !/Sáb sin servicio/.test(text)) fail(`20NF service hours by day: ${text}`);
  }),
);

// Con la frecuencia medida (/api/frequency de src/realtime/frequency.fixtures.ts):
// la ficha da cada cuánto pasan de verdad y la espera; el programa solo queda
// donde no hay medición, rotulado «programada». «Ahora» cuenta solo los sentidos que
// salen a esa hora (la 20N no sale a las 18:00, la 20F sí).
const MEASURED_CLOCK = '2026-12-09T18:00:00-03:00';
step('S25 frecuencia medida con el GPS: fichas de línea y paradero, Horarios con barras por hora y la fuente dicha una vez', async () => {
  await withSession({ url: '/?route=30QE', clock: MEASURED_CLOCK, frequency: 'fixtures' }, async ({ page }) => {
    const sheet = surface(page).first();
    await surfaceWith(page, /Frecuencia por sentido\s+cada 13–14 min\s+espera ~9–10 min/, '30QE measured frequency now');
    await surfaceWith(page, /a Higueras[\s\S]*ahora cada 14 min/, '30QE direction with its measured frequency now');
    const info = await sheet.innerText();
    if (/programada|cada 5 min/.test(info)) fail(`30QE Info shows the program with a measurement: ${info}`);
    const about = sheet.locator('[data-about-data]');
    await visible(about.locator('> summary').filter({ hasText: /frecuencia: GPS al \d{1,2} [a-z]{3} \d{4}/ }), 'the measurement as a source');
    if ((await about.locator('> summary').innerText()).match(/frecuencia:/g)?.length !== 1) fail('«frecuencia:» named twice in the sources.');
    await about.locator('> summary').click();
    await visible(about.locator('[data-row="frecuencia"]').filter({ hasText: /GPS · 3 días hábiles · \d{1,2} [a-z]{3} \d{4}\s*donde no midió: programa DTPR/ }), 'the measured frequency row, with the program where it did not measure');
    await visible(about.locator('[data-term-list]').filter({ hasText: /«cada N min» intervalo mediano entre una micro y la siguiente/ }), 'what «cada N min» means, inside «Sobre estos datos»');

    await page.getByRole('tab', { name: UI.tabSchedule }).click();
    await surfaceWith(page, /05:00–21:00 · cada 10–26 min/, '30Q measured range by direction');
    await surfaceWith(page, /micros por hora · con GPS/, 'what the bars count');
    if ((await sheet.locator('[data-frequency-strip]').count()) !== 2) fail('30QE Horarios: expected one strip per direction.');
  });
  await withSession({ url: '/?route=20NF', clock: MEASURED_CLOCK, frequency: 'fixtures' }, async ({ page }) => {
    await surfaceWith(page, /Frecuencia por sentido\s+cada 31 min\s+espera ~17 min/, '20NF counts only the direction departing now');
    await surfaceWith(page, /a Lomas Coloradas[\s\S]*ahora cada 31 min/, '20F measured frequency now');
    const northRow = surface(page).first().locator('section[aria-label="Sentidos"] li', { hasText: 'Pta. Los Leones' });
    if ((await northRow.count()) !== 1) fail('20N direction row not found.');
    const north = await northRow.innerText();
    if (/ahora cada/.test(north)) fail(`20N, which does not depart at 18:00, shows a frequency «ahora»: ${north}`);
  });
  await withSession({ url: '/?stop=gtfs-stop-37520', clock: MEASURED_CLOCK, frequency: 'fixtures' }, async ({ page }) => {
    await stopLines(page);
    const rows = surface(page).first().locator('[data-measured-headway="gps"]');
    await visible(rows.first(), 'stop rows with the measured frequency');
    for (const text of await rows.allInnerTexts()) {
      if (!/cada ~\d+ min[\s\S]*espera ~\d+ min/.test(text)) fail(`Stop row without its measured wait: ${text}`);
      if (/con GPS/.test(text)) fail(`«con GPS» goes once in the section title, not in each row: ${text}`);
    }
    if ((await rows.locator('[data-headway-ticks]').count()) !== (await rows.count())) fail('A measured row lacks its frequency ticks.');
    const said = await page.locator(DATA.stopLines).getByText('con GPS', { exact: true }).count();
    if (said !== 1) fail(`The section title says «con GPS» ${said} times (expected 1).`);
  });
  await withSession({ mobile: true, viewport: { width: 360, height: 740 }, url: '/?route=30QE', clock: MEASURED_CLOCK, frequency: 'fixtures' }, async ({ page }) => {
    await surfaceWith(page, /cada 13–14 min\s+espera ~9–10 min/, '30QE measured tile on a phone');
    const wrapped = await surface(page).first().locator('[data-stat-detail]').evaluateAll((els) =>
      els.flatMap((el) => {
        const lines = Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
        return lines > 1 ? [`"${(el as HTMLElement).innerText}" (${lines} lines)`] : [];
      }),
    );
    if (wrapped.length > 0) fail(`30QE measured tile details wrap at 360 px: ${wrapped.join(', ')}`);
  });
});

// Las estimadas de un sentido medido salen al intervalo del GPS: la 30Q/E a
// las 18:00 pasa cada 13–14 min y no cada 5 como en el programa, así que el
// mapa dibuja menos de la mitad. Sin medición, el programa. Con la fuente del
// GPS sin configurar, todo se estima.
step('S26 estimadas con la frecuencia medida: menos de la mitad que con el programa en la 30Q/E', async () => {
  const counts: Record<string, number> = {};
  for (const frequency of ['empty', 'fixtures'] as const) {
    await withSession({ url: '/?lineas=30QE', clock: MEASURED_CLOCK, frequency, vehicles: 'unconfigured' }, async ({ page }) => {
      const drawn = await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.estimated) > 0, `30QE estimates (${frequency})`);
      // La medición llega después del horario: se espera a que la cuenta se asiente.
      await wait(1_500);
      const settled = await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.estimated) > 0, `30QE estimates settled (${frequency})`);
      counts[frequency] = Number(settled.estimated);
      if (drawn.gps !== '0') fail(`Without GPS the map drew GPS vehicles: ${JSON.stringify(drawn)}`);
    });
  }
  if (!(counts.fixtures > 0 && counts.fixtures * 2 < counts.empty)) {
    fail(`30QE estimates with the measured frequency (${counts.fixtures}) should be under half of the program's (${counts.empty}).`);
  }
});

// La primera y la última pasada que midió el GPS por el paradero reemplazan
// las del programa en la ficha, con «aprox.» y «con GPS». Se leen siguiendo el
// viaje de una micro por los paraderos vecinos: la última de la 22E en el
// 37520 (20:53 suelta, 21:32 y 21:33 en los dos siguientes) sale de la micro
// que siguió, y un sentido con un solo día en todos sus paraderos (20N) no
// tiene pasadas medidas.
step('S27 primera y última pasada medidas en la ficha del paradero', async () => {
  const edges = async (page: Page, region: string) => {
    await stopLines(page);
    const section = region === 'lines' ? page.locator(DATA.stopLines) : surface(page).first().getByRole('region', { name: region });
    await visible(section, region);
    // Lo de más tarde va plegado: se abre para ver todas.
    const fold = section.locator('[data-later-lines][aria-expanded="false"]');
    if (await fold.count()) await fold.click();
    await wait(1_000);
    return {
      gps: await section.locator('[data-measured-edge="gps"]').allInnerTexts(),
      program: await section.locator('[data-measured-edge="program"]').allInnerTexts(),
    };
  };
  await withSession({ url: '/?stop=gtfs-stop-37520', clock: '2026-12-09T21:15:00-03:00', frequency: 'fixtures' }, async ({ page }) => {
    const { gps, program } = await edges(page, 'Últimas de hoy');
    if (gps.length < 4) fail(`Only ${gps.length} measured last passes at 37520: ${gps.join(' | ')}`);
    for (const text of gps) if (!/aprox\. \d\d:\d\d/.test(text)) fail(`Measured last pass without «aprox.»: ${text}`);
    await visible(surface(page).first().getByRole('region', { name: 'Últimas de hoy' }).getByText('con GPS', { exact: true }), '«con GPS» in the title of «Últimas de hoy»');
    const e22 = gps.find((text) => /^22E/.test(text));
    if (!e22 || !/aprox\. 21:29/.test(e22)) fail(`22E should take the last pass of the micro seen at the next stops (aprox. 21:29), not its stray 20:53: GPS ${gps.join(' | ')} · program ${program.join(' | ')}`);
    for (const text of program) if (/con GPS|aprox\./.test(text)) fail(`Program last pass labelled as measured: ${text}`);
  });
  await withSession({ url: '/?stop=gtfs-stop-37520', clock: '2026-12-09T05:40:00-03:00', frequency: 'fixtures' }, async ({ page }) => {
    const { gps } = await edges(page, 'lines');
    if (gps.length < 4) fail(`Only ${gps.length} measured first passes at 37520: ${gps.join(' | ')}`);
    if (gps.some((text) => /^20N/.test(text))) fail(`20N, measured a single day at every stop, should not have a measured first pass: ${gps.join(' | ')}`);
    for (const text of gps) if (!/primera pasada del día/.test(text)) fail(`Measured first pass without its label: ${text}`);
  });
  await withSession({ url: '/?stop=gtfs-stop-37520', clock: '2026-12-09T21:15:00-03:00', frequency: 'empty' }, async ({ page }) => {
    const { gps } = await edges(page, 'Últimas de hoy');
    if (gps.length > 0) fail(`Without a measurement, last passes say «con GPS»: ${gps.join(' | ')}`);
  });
});

// Con 53 recorridos, encontrar el propio era bajar por toda la lista.
step('S28 buscar una línea en un paradero grande: la lupa de la cabecera filtra las llegadas y el resto, por código o por el destino con que para ahí', async () => {
  await withSession({ mobile: true, url: '/?stop=gtfs-stop-37477', live: 'withBuses' }, async ({ page }) => {
    const sheet = surface(page).first();
    await visible(sheet.locator('[data-live-state="live"]'), 'live arrivals');
    const open = sheet.getByRole('button', { name: 'Buscar una línea en este paradero' });
    await open.tap();
    const field = sheet.getByRole('textbox', { name: 'Buscar una línea en este paradero' });
    await visible(field, 'search field');
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'full');
    if (!(await field.evaluate((el) => el === document.activeElement))) fail('The search field opens without focus.');
    const codes = () =>
      sheet.locator('[data-live-state] [data-livery], [data-stop-schedule] [data-livery]').evaluateAll((els) => els.map((el) => (el.textContent ?? '').trim()));
    await field.fill('62');
    await wait(400);
    let shown = await codes();
    if (shown.length < 2 || shown.some((code) => !code.startsWith('62'))) fail(`Searching «62» lists ${shown.join(', ')}.`);
    // «penco» no trae la 30Q: en este paradero va a Higueras.
    await field.fill('higueras');
    await wait(400);
    shown = await codes();
    if (!shown.some((code) => code.startsWith('30Q'))) fail(`Searching «higueras» misses the 30Q: ${shown.join(', ')}.`);
    await field.fill('penco');
    await wait(400);
    if ((await codes()).some((code) => code.startsWith('30Q'))) fail('Searching «penco» lists the 30Q, which goes the other way at this stop.');
    await field.fill('zzz');
    await visible(sheet.getByText('Ninguna línea de este paradero con «zzz».'), 'no line matches');
    await field.press('Escape');
    await gone(field, 'search field after Escape');
    await visible(sheet.locator('[data-live-state="live"]'), 'live arrivals back');
  });
  // Con pocas líneas no hay lupa: caben casi a la vista.
  await withSession({ url: '/?stop=gtfs-stop-37520' }, async ({ page }) => {
    await stopLines(page);
    if ((await surface(page).first().locator('[data-stop-search]').count()) > 0) fail('A stop with 11 lines offers the search.');
  });
});

// En «Recorrido», los minutos del GPS desde el origen hasta cada paradero a
// esta hora, con «con GPS» en la fila del origen; sin medición, el número de
// orden de siempre.
step('D12 Recorrido con los minutos del GPS desde el origen', async () => {
  await withSession({ url: '/?route=30QE&tab=recorrido&dir=0', clock: MEASURED_CLOCK, travelTimes: 'fixtures' }, async ({ page }) => {
    const cells = surface(page).first().locator('[data-stop-minutes]');
    await visible(cells.first(), '30Q stop minutes');
    const minutes = (await cells.evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-stop-minutes')))));
    const texts = await cells.allInnerTexts();
    if (texts[0] !== 'con GPS') fail(`The origin row should label the minutes column «con GPS»: «${texts[0]}»`);
    if (minutes[0] !== 0 || minutes.some((m, i) => i > 0 && (m < minutes[i - 1] || texts[i] !== `${m} min`))) {
      fail(`30Q minutes should start at 0 and never go back: ${texts.slice(0, 12).join(', ')}`);
    }
    await goto(page, '/?route=30QE&tab=recorrido');
    const summary = surface(page).locator('[data-stops-direction="30Q"] > summary');
    await visible(summary, '30Q direction summary');
    // El total llega con los tiempos de viaje, un momento después del resumen: se espera, no se lee de una vez.
    const total = new RegExp(`· ${minutes[minutes.length - 1]} min$`);
    await summary
      .filter({ hasText: total })
      .waitFor({ timeout: 10_000 })
      .catch(async () => fail(`The 30Q summary should end with its total (${minutes[minutes.length - 1]} min): ${await summary.innerText()}`));
  });
  await withSession({ url: '/?route=30QE&tab=recorrido&dir=0', clock: MEASURED_CLOCK }, async ({ page }) => {
    await visible(surface(page).getByText('Paraderos hacia Higueras'), '30Q stops without minutes');
    await wait(1_000);
    if ((await surface(page).locator('[data-stop-minutes]').count()) > 0) fail('Without travel times, Recorrido shows minutes.');
  });
});

step('D15 Recorrido con las micros del mapa sobre la línea, entre los paraderos donde van', async () => {
  // 24M a Los Fresnos (route-vehicles.fixtures.ts): PRUE55 va sobre su trazado; PRUE56 queda a más de 300 m y no se ubica.
  await withSession({ url: '/?route=24MF&tab=recorrido&dir=0' }, async ({ page }) => {
    const markers = surface(page).first().locator('[data-stops-vehicle]');
    await visible(markers.first(), 'GPS micro on the 24M stop list');
    const symbols = await markers.evaluateAll((els) => els.map((el) => el.getAttribute('data-stops-vehicle')));
    if (symbols.join(',') !== 'gps') fail(`24M a Los Fresnos should show one micro with GPS on its stops: ${symbols.join(',')}`);
    await visible(surface(page).first().locator('[data-stops-micros="1"]'), 'micro count next to the list title');
    // Entre «Llacolén esq. Av. Michimalongo» y «Puente Llacolén Sur», donde la dibuja el mapa.
    const at = await markers.first().evaluate((el) => el.parentElement?.querySelector('button')?.textContent ?? '');
    if (!at.includes('Llacolén esq. Av. Michimalongo')) fail(`The 24M micro should sit after «Llacolén esq. Av. Michimalongo»: «${at}»`);
  });
  // Sin GPS en la fuente el mapa estima: la lista las dibuja como estimadas.
  await withSession({ url: '/?route=24MF&tab=recorrido&dir=0', vehicles: 'unconfigured' }, async ({ page }) => {
    const estimated = surface(page).first().locator('[data-stops-vehicle="estimate"]');
    await visible(estimated.first(), 'estimated micros on the 24M stop list');
    if ((await surface(page).first().locator('[data-stops-vehicle="gps"]').count()) > 0) fail('Without the GPS source, the list shows micros with GPS.');
  });
  // Con las micros ocultas, la lista tampoco las dibuja.
  await withSession({ url: '/?route=24MF&tab=recorrido&dir=0&micros=off' }, async ({ page }) => {
    await visible(surface(page).getByText('Paraderos hacia Los Fresnos'), '24M stops with micros hidden');
    await wait(1_500);
    if ((await surface(page).locator('[data-stops-vehicle]').count()) > 0) fail('With micros hidden, the stop list still draws them.');
  });
});

// Con el taco de ejemplo de Paicaví (anomalies.fixtures.ts) y la última hora de
// sus tramos a esa velocidad (speeds: 'taco'), los minutos de «Recorrido» llevan
// el taco de hoy y la línea de la lista marca el trecho del detector.
step('D16 Recorrido con el taco de hoy en los minutos y los tacos del detector sobre la línea', async () => {
  const url = '/?route=30NC&tab=recorrido&dir=1';
  await withSession({ url, clock: MEASURED_CLOCK, travelTimes: 'fixtures', anomalies: 'fixtures', speeds: 'taco' }, async ({ page }) => {
    const list = surface(page).first();
    const tag = list.locator('[data-stops-taco-tag="39615>39618"]');
    await visible(tag, 'Paicaví taco at the start of its stretch on the 30C list');
    const text = await tag.innerText();
    if (!/^Taco · \+\d+ min$/.test(text)) fail(`The taco tag should be «Taco · +N min»: «${text}»`);
    const at = await tag.evaluate((el) => el.closest('button')?.textContent ?? '');
    if (!at.includes('Paicaví esq. Paredes')) fail(`The Paicaví taco should start at «Paicaví esq. Paredes»: «${at}»`);
    const rows = await list.locator('li[data-stops-taco="39615>39618"]').count();
    if (rows !== 3) fail(`The Paicaví taco has 3 segments on the list, not ${rows}.`);
    const today = list.locator('[data-stops-today]').first();
    await visible(today, '«hoy +N min» over the 30C list');
    const diff = Number(await today.getAttribute('data-stops-today'));
    if (!(diff >= 2)) fail(`Paicaví at 6,8 km/h should add 2 min or more end to end: ${diff}`);
    const line = await today.evaluate((el) => el.closest('p')?.textContent ?? '');
    if (!/^\d+ min de punta a punta/.test(line)) fail(`The line over the list should start with the end-to-end minutes: «${line}»`);
  });
  // Sin tacos del detector ni la última hora de esos tramos: ni trecho marcado ni «hoy».
  await withSession({ url, clock: MEASURED_CLOCK, travelTimes: 'fixtures' }, async ({ page }) => {
    await visible(surface(page).first().locator('[data-stop-minutes]').first(), '30C stop minutes');
    await wait(1_500);
    if ((await surface(page).locator('[data-stops-taco], [data-stops-taco-tag]').count()) > 0) fail('Without tacos, the list marks a stretch.');
    if ((await surface(page).locator('[data-stops-today]').count()) > 0) fail('Without today\'s speeds on the route, the list says «hoy».');
  });
});

step('D1 ficha de recorrido: «Ambos» cuenta paraderos, sin región «Sentido», el tablero se llama «Salidas» y el día una vez', async () => {
  // En el teléfono (390 px), con la hoja expandida.
  await withSession({ mobile: true, url: '/?route=30QE&tab=recorrido' }, async ({ page }) => {
    await expandSheet(page);
    const summaries = surface(page).locator('[data-stops-direction] > summary');
    await visible(summaries.nth(1), '30QE directions with "Ambos"');
    for (const text of await summaries.allInnerTexts()) {
      if (!/\b\d+\s+paraderos\s+·\s+\d+(,\d)?\s+km\b/.test(text)) fail(`Recorrido summary "${text}" does not say what it counts.`);
    }
    // El conteo va bajo el sentido: al lado cortaba el destino («Penco C…»).
    const cut = await summaries.evaluateAll((els) =>
      els.flatMap((el) => [...el.querySelectorAll<HTMLElement>('span')].filter((span) => span.scrollWidth > span.clientWidth + 1).map((span) => span.innerText)),
    );
    if (cut.length > 0) fail(`Recorrido summaries cut "${cut.join('", "')}" at 390 px.`);
  });
  // 401Y: un solo sentido, sin selector; 201: el tablero del operador.
  await withSession({ url: '/?route=401Y&tab=horarios', clock: WEDNESDAY_0830, playwrightClock: true }, async ({ page }) => {
    for (const code of ['401Y', '201']) {
      if (code !== '401Y') await goto(page, `/?route=${code}&tab=horarios`);
      await surfaceWith(page, /hoy, miércoles/, `${code} schedule for today`);
      if ((await page.getByRole('region', { name: 'Sentido', exact: true }).count()) > 0) {
        fail(`${code} Horarios has a region named "Sentido", like the direction picker.`);
      }
      const days = (await surface(page).first().innerText()).match(/hoy, miércoles/g)?.length ?? 0;
      if (days !== 1) fail(`${code} Horarios says "hoy, miércoles" ${days} times (expected 1).`);
    }
    const region = page.getByRole('region', { name: 'Salidas', exact: true });
    await visible(region.locator('[data-departures-board]'), 'departures board inside the region "Salidas"');
    const title = (await region.locator(':scope > *').first().innerText()).trim();
    if (title !== 'Salidas') fail(`The board region "Salidas" is titled "${title}".`);
  });
});

/** Viewport de la pestaña a la vista de la ficha (el de Horarios, con o sin tablero). */
function tabViewport(page: Page): Locator {
  return surface(page).first().getByRole('tabpanel').locator('[data-radix-scroll-area-viewport]');
}

/** Anota cada scrollTop del viewport de la pestaña desde ahora: un desplazamiento suave deja varios. */
async function recordTabScroll(page: Page): Promise<() => Promise<number[]>> {
  const viewport = tabViewport(page);
  await viewport.evaluate((el: HTMLElement) => {
    el.dataset.smokeScroll = '';
    if (el.dataset.smokeListening) return;
    el.dataset.smokeListening = '1';
    el.addEventListener('scroll', () => {
      el.dataset.smokeScroll = `${el.dataset.smokeScroll ?? ''} ${Math.round(el.scrollTop)}`;
    });
  });
  return async () => {
    const marks = await viewport.evaluate((el: HTMLElement) => el.dataset.smokeScroll ?? '');
    return marks.trim().split(/\s+/).filter(Boolean).map(Number);
  };
}

// iPhone 13: elegir un sentido con la hoja a media altura y después expandir
// lleva su próxima a la vista (se busca al medir, no al montar). Suave la
// primera vez por apertura de la ficha; después y con movimiento reducido, salta.
step('D2 tablero en el teléfono: el sentido elegido a media altura se ve al expandir, suave solo la primera vez', () =>
  withSession({ mobile: true, url: '/?route=201&tab=horarios', clock: WEDNESDAY_0830, playwrightClock: true }, async ({ page }) => {
    const board = departuresBoard(page);
    const pickSantaJuana = async () => {
      await board.first().waitFor({ state: 'attached', timeout: 15_000 }).catch(() => fail('201 board on a phone'));
      await page.getByRole('group', { name: UI.direction }).getByRole('button', { name: 'a Santa Juana' }).click();
      await waitForUrl(page, (u) => u.searchParams.has('dir'), 'Expected "201 → Santa Juana" to set dir');
      await visible(board.locator('[aria-current="time"]'), 'next departure toward Santa Juana');
      await wait(1_000);
    };
    await pickSantaJuana();
    const firstMarks = await recordTabScroll(page);
    await expandSheet(page);
    await settledScroll(board);
    const opened = await boardLayout(board);
    if (opened.scrollTop === 0 || !opened.nextInView || !opened.headInView) {
      fail(`After expanding, the next departure toward Santa Juana or its direction is out of view (scrollTop ${opened.scrollTop}).`);
    }
    const first = await firstMarks();
    if (first.length < 2) fail(`The first scroll of the board jumped (${first.join(', ')}); expected a smooth scroll.`);

    // Arriba otra vez y de vuelta desde el domingo (otro día: su lista sin
    // próxima marcada): el tablero vuelve a llevar la próxima a la vista,
    // ahora sin animar.
    await tabViewport(page).evaluate((el) => el.scrollTo({ top: 0 }));
    await wait(300);
    const days = page.getByRole('group', { name: UI.weekday });
    await days.getByRole('button', { name: /^Dom/ }).click();
    await gone(board.locator('[aria-current="time"]'), 'next departure marked on a Sunday board (not today)');
    const againMarks = await recordTabScroll(page);
    await days.getByRole('button', { name: /^Lun/ }).click();
    await visible(board.locator('[aria-current="time"]'), '201 board back on a weekday');
    await settledScroll(board);
    const again = await againMarks();
    const back = await boardLayout(board);
    if (!back.nextInView || back.scrollTop === 0) fail(`Back on a weekday the next departure is out of view (scrollTop ${back.scrollTop}).`);
    if (again.length !== 1) fail(`The second scroll in the same sheet animated (${again.join(', ')}); expected one jump.`);

    // Con movimiento reducido, ni la primera vez.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await goto(page, '/?route=201&tab=horarios');
    await pickSantaJuana();
    const reducedMarks = await recordTabScroll(page);
    await expandSheet(page);
    await settledScroll(board);
    const reduced = await reducedMarks();
    if (reduced.length !== 1) fail(`With reduced motion the board scrolled in ${reduced.length} steps (${reduced.join(', ')}).`);
  }),
);

// El panel de escritorio mide 380–420 px: los sentidos van apilados (en dos
// columnas se cortaban los destinos y se partían las horas), y un tramo de
// horas sin salidas dice hasta qué minuto llega.
step('D3 tablero en escritorio: sentidos en una columna, horas sin partir y tramos sin salidas que dicen hasta cuándo', () =>
  withSession({ url: '/?route=201&tab=horarios', clock: WEDNESDAY_0830, playwrightClock: true }, async ({ page }) => {
    for (const code of ['201', 'L1']) {
      if (code !== '201') await goto(page, `/?route=${code}&tab=horarios`);
      const board = departuresBoard(page);
      await visible(board.locator('table').nth(1), `${code} board with both directions`);
      const layout = await board.evaluate((el) => {
        const blocks = [...el.querySelectorAll('[data-board-block]')].map((block) => block.getBoundingClientRect());
        const rows = [...el.querySelectorAll<HTMLElement>('tbody tr')];
        return {
          blocks: blocks.length,
          stacked: blocks.every(
            (box, i) => i === 0 || (Math.abs(box.left - blocks[0].left) < 1 && Math.abs(box.width - blocks[0].width) < 1 && box.top >= blocks[i - 1].bottom - 1),
          ),
          cut: [...el.querySelectorAll<HTMLElement>('[data-board-head] span:not(.sr-only)')].filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.innerText),
          wrapped: rows.filter((tr) => tr.getBoundingClientRect().height > 40).map((tr) => tr.innerText.replace(/\s+/g, ' ')),
          empty: rows.filter((tr) => /sin salidas/.test(tr.innerText)).map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()),
        };
      });
      if (layout.blocks !== 2 || !layout.stacked) fail(`${code}: the ${layout.blocks} direction blocks are not stacked in one column.`);
      if (layout.cut.length > 0) fail(`${code}: cut board headers: ${layout.cut.join(', ')}`);
      if (layout.wrapped.length > 0) fail(`${code}: hour rows wrap: ${layout.wrapped.join(' | ')}`);
      const unclear = layout.empty.filter((text) => !/^\d{2} sin salidas( hasta las \d{2}:59)?$/.test(text));
      if (unclear.length > 0) fail(`${code}: hours without departures read "${unclear.join('", "')}".`);
      if (code === 'L1' && !layout.empty.some((text) => /hasta las/.test(text))) fail('L1 on a weekday was expected to merge hours without trains.');
    }
  }),
);

// Teléfono plegable de 280 px: las dos acciones junto al título («Agregar»,
// que se llama «Agregar al mapa», y «Centrar en el mapa», su ícono), los íconos
// junto a la "×" y el enlace de reportar, al pie de Info, se ven enteros. Bajo 360 px los íconos se dibujan de 36 px (SHEET_TOOL):
// la zona para el dedo sigue de 44 × 44 px (la regla de index.css, U7).
step('D4 ficha a 280 px: los botones de la cabecera caben enteros y con su nombre', () =>
  withSession({ mobile: true, viewport: { width: 280, height: 653 }, url: '/?route=30QE' }, async ({ page }) => {
    const sheet = surface(page).first();
    for (const [role, name] of [
      ['button', UI.addToMap],
      ['button', 'Centrar en el mapa'],
      ['button', 'Compartir'],
      ['link', 'Reportar un problema con este recorrido (abre el correo)'],
      ['button', UI.close],
    ] as const) {
      const button = sheet.getByRole(role, { name, exact: true });
      await visible(button, `"${name}" at 280 px`);
      if (role === 'link') await button.scrollIntoViewIfNeeded();
      const fit = await button.evaluate((el) => {
        const box = el.getBoundingClientRect();
        let clip = el.parentElement;
        while (clip && getComputedStyle(clip).overflowX === 'visible') clip = clip.parentElement;
        const edge = clip?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth };
        const zone = getComputedStyle(el, '::after');
        return {
          width: Math.round(box.width),
          zone: zone.content === 'none' ? 0 : Math.min(parseFloat(zone.width) || 0, parseFloat(zone.height) || 0),
          inside: box.left >= edge.left - 0.5 && box.right <= edge.right + 0.5 && box.right <= window.innerWidth,
        };
      });
      if (!fit.inside) fail(`"${name}" is cut at 280 px.`);
      const icon = name === 'Compartir' || name === UI.close;
      const min = icon ? 36 : 40;
      if (fit.width < min) fail(`"${name}" is ${fit.width} px wide at 280 px (expected ≥ ${min}).`);
      if (Math.max(fit.width, fit.zone) < 44) fail(`"${name}" has a ${Math.max(fit.width, fit.zone)} px touch zone at 280 px (expected ≥ 44).`);
    }
  }),
);

step('D5 ficha de recorrido: cuántas de sus micros traen acceso universal según el GPS, solo si hay cuenta', async () => {
  await withSession({ url: '/?route=22XE', fleet: 'fixtures' }, async ({ page }) => {
    await surfaceWith(page, /Flota\s+15 micros ·\s+14 con acceso universal\s+93\s%\s+con GPS · 14 días/, '22XE fleet with its universal access count');
    if ((await surface(page).locator('[data-fleet-share]').count()) !== 1) fail('22XE fleet share is not drawn as a bar.');
    if ((await surface(page).first().locator('[data-access-symbol]').count()) < 1) fail('The universal access count has no access symbol.');
    // Acceso universal de forma recurrente (src/lib/universal-access.ts), 8 de 8 días: el símbolo al lado de la insignia, a la vista (antes que el medio, que se oculta si no cabe) y sobre el título.
    const headerMark = surface(page).first().getByRole('img', { name: 'Con micros de acceso universal: alguna anduvo 8 de 8 días' }).first();
    await visible(headerMark, '22XE header universal access mark');
    const [markBox, titleBox] = await Promise.all([headerMark.boundingBox(), surface(page).first().locator('h2').first().boundingBox()]);
    if (!markBox || !titleBox || markBox.y + markBox.height > titleBox.y) fail('22XE universal access mark is not next to its badge, above the title.');
    // Info no suma una fila para eso: los días van en el nombre del símbolo.
    if (/Acceso universal\s+\d+ de \d+ días?/.test(await surface(page).first().innerText())) fail('22XE Info has an «Acceso universal» row.');
    // La mitad de los días (cuatro micros los días hábiles, ninguna el fin de semana): sin el símbolo.
    await goto(page, '/?route=18PY');
    await surfaceWith(page, /Flota\s+15 micros ·\s+3 con acceso universal/, '18PY fleet');
    if (await surface(page).first().getByRole('img', { name: /^Con micros de acceso universal: alguna anduvo/ }).count()) {
      fail('18PY shows the universal access mark without having it most days.');
    }
    // Con flota oficial (la 201): los buses de la DTPR y, en la misma fila, los de acceso universal.
    await goto(page, '/?route=201');
    await surfaceWith(page, /Flota\s+23 buses ·\s+6 con acceso universal\s+26\s%\s+de 23 micros con GPS · 14 días/, '201 official fleet with its universal access count');
    // Un recorrido que no está en la cuenta no lleva la cifra.
    await goto(page, '/?route=80BV');
    await surfaceWith(page, /hoy, /, '80BV Info');
    if (/acceso universal/i.test(await surface(page).first().innerText())) fail('80BV shows a universal access count it does not have.');
  });
  // Sin cuenta (el recolector no la tiene al día), nada.
  await withSession({ url: '/?route=22XE' }, async ({ page }) => {
    await surfaceWith(page, /hoy, /, '22XE Info without a fleet count');
    if (/acceso universal/i.test(await surface(page).first().innerText())) fail('22XE shows a universal access count without one.');
  });
});

step('D5b barra y buscador: el símbolo de acceso universal al lado de la insignia de los recorridos que lo tienen de forma recurrente, del Biotrén y del encabezado de su línea', () =>
  withSession({ url: '/', viewport: { width: 1440, height: 900 }, fleet: 'fixtures' }, async ({ page }) => {
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    // La 201, interurbano de un recorrido: en su fila.
    await visible(sidebar.getByRole('img', { name: 'Con micros de acceso universal: alguna anduvo 8 de 8 días' }).first(), '201 universal access mark');
    // El Biotrén: sus dos líneas, por el medio (todos sus trenes lo tienen), sin la cuenta del GPS.
    const trainMarks = sidebar.locator('section[aria-label="Biotrén"]').getByRole('img', { name: 'Con acceso universal: todos los trenes del Biotrén' });
    await visible(trainMarks.first(), 'Biotrén universal access mark');
    if ((await trainMarks.count()) !== 2) fail(`Expected the universal access mark on L1 and L2, found ${await trainMarks.count()}.`);
    // La 22: el encabezado de la línea dice cuántos de sus recorridos; abierta, solo la 22X/E lo lleva.
    const line22 = sidebar.locator('button[aria-expanded]').filter({ hasText: /Línea\s*22(?!\d)/ });
    await visible(line22.getByRole('img', { name: 'Con micros de acceso universal en 1 de sus 5 recorridos' }), 'line 22 universal access mark');
    await line22.click();
    // La fila del recorrido: el <li> más adentro con su casilla (el de la línea también la contiene).
    const row = (code: string) => sidebar.locator('li').filter({ has: page.getByRole('checkbox', { name: `Ver ${code} en el mapa` }) }).last();
    await visible(row('22XE').getByRole('img', { name: 'Con micros de acceso universal: alguna anduvo 8 de 8 días' }), '22XE row universal access mark');
    // Una micro con acceso universal un solo día (22JO) no basta.
    await visible(row('22JO'), '22JO row');
    if (await row('22JO').locator('[data-access-symbol]').count()) fail('22JO shows the universal access mark for one day.');
    // Al lado de la insignia, no del texto; la 22J/O, sin él, no guarda su espacio: su texto empieza junto a su insignia.
    const [badgeXE, markBox, badgeJO, textJO] = await Promise.all([
      row('22XE').locator('[data-livery]').first().boundingBox(),
      row('22XE').locator('[data-route-mark]').first().boundingBox(),
      row('22JO').locator('[data-livery]').first().boundingBox(),
      row('22JO').locator('[data-livery] + span').first().boundingBox(),
    ]);
    if (!badgeXE || !markBox || markBox.x - (badgeXE.x + badgeXE.width) > 12) fail('22XE universal access mark is not next to its badge.');
    if (!badgeJO || !textJO || textJO.x - (badgeJO.x + badgeJO.width) > 12) fail(`22JO text leaves a gap after its badge: ${textJO && badgeJO ? textJO.x - badgeJO.x - badgeJO.width : '?'} px.`);
    // Sin la marca, la fila no cambia: ninguna fila sin la regla lleva el símbolo.
    const marks = await sidebar.locator('[data-access-symbol]').count();
    if (marks < 3) fail(`Expected the universal access mark in the sidebar, found ${marks}.`);
    // El buscador: la 30Z/H con el símbolo; la 30Q/E sin él.
    const input = await openPalette(page);
    await input.fill('30');
    await visible(page.locator('[cmdk-item]').filter({ hasText: /30Z/ }).first().locator('[data-access-symbol]'), '30ZH palette mark');
    if (await page.locator('[cmdk-item]').filter({ hasText: /30Q/ }).first().locator('[data-access-symbol]').count()) fail('30QE palette row shows the universal access mark.');
  }),
);

/** Los dos símbolos de un recorrido o una micro, uno sobre otro: la eléctrica arriba, el de acceso universal abajo (SymbolStack). */
async function electricAboveAccess(scope: Locator, label: string): Promise<void> {
  const stack = scope.locator('[data-symbol-stack]').first();
  await visible(stack, `${label} symbol stack`);
  const [electric, access] = await Promise.all([
    stack.locator('[data-electric-symbol]').first().boundingBox(),
    stack.locator('[data-access-symbol]').first().boundingBox(),
  ]);
  if (!electric || !access) fail(`${label}: the stack lacks the electric or the universal access symbol.`);
  if (electric.y + electric.height > access.y + 0.5) fail(`${label}: the electric symbol is not above the universal access one.`);
  if (Math.abs(electric.x + electric.width / 2 - (access.x + access.width / 2)) > 1) fail(`${label}: the two symbols are not one above the other.`);
}

step('D5c eléctricas: el rayo sobre el símbolo de acceso universal, junto a la insignia de los recorridos que las tienen de forma recurrente, del Biotrén y de cada micro', async () => {
  await withSession({ url: '/', viewport: { width: 1440, height: 900 }, fleet: 'fixtures' }, async ({ page }) => {
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    // El Biotrén: eléctrico entero, sin la cuenta del GPS, y con acceso universal.
    const trains = sidebar.locator('section[aria-label="Biotrén"]');
    const trainMarks = trains.getByRole('img', { name: 'Eléctrico: todos los trenes del Biotrén' });
    await visible(trainMarks.first(), 'Biotrén electric mark');
    if ((await trainMarks.count()) !== 2) fail(`Expected the electric mark on L1 and L2, found ${await trainMarks.count()}.`);
    await electricAboveAccess(trains, 'Biotrén');
    // La 30: el encabezado dice cuántos recorridos; abierta, la 30Z/H con los dos, la eléctrica arriba.
    const line30 = sidebar.locator('button[aria-expanded]').filter({ hasText: /Línea\s*30(?!\d)/ });
    await visible(line30.getByRole('img', { name: /^Con micros eléctricas en 1 de sus \d+ recorridos$/ }), 'line 30 electric mark');
    await line30.click();
    const row = (code: string) => sidebar.locator('li').filter({ has: page.getByRole('checkbox', { name: `Ver ${code} en el mapa` }) }).last();
    await visible(row('30ZH').getByRole('img', { name: 'Con micros eléctricas: alguna anduvo 6 de 6 días' }), '30ZH row electric mark');
    await electricAboveAccess(row('30ZH'), '30ZH row');
    // Junto a la insignia, como el de acceso universal.
    const [badge, mark] = await Promise.all([row('30ZH').locator('[data-livery]').first().boundingBox(), row('30ZH').locator('[data-route-mark]').first().boundingBox()]);
    if (!badge || !mark || mark.x - (badge.x + badge.width) > 12) fail('30ZH symbols are not next to its badge.');
    // La 10J/L: su única eléctrica anduvo 3 de 8 días, no basta.
    const line10 = sidebar.locator('button[aria-expanded]').filter({ hasText: /Línea\s*10(?!\d)/ });
    await line10.click();
    await visible(row('10JL'), '10JL row');
    if (await row('10JL').locator('[data-electric-symbol]').count()) fail('10JL shows the electric mark for 3 of 8 days.');
  });
  // La ficha del recorrido: junto a la insignia de la cabecera, sobre el título.
  await withSession({ url: '/?route=30ZH', fleet: 'fixtures' }, async ({ page }) => {
    const header = surface(page).first();
    await visible(header.getByRole('img', { name: 'Con micros eléctricas: alguna anduvo 6 de 6 días' }).first(), '30ZH header electric mark');
    await electricAboveAccess(header, '30ZH header');
    const [stack, title] = await Promise.all([header.locator('[data-symbol-stack]').first().boundingBox(), header.locator('h2').first().boundingBox()]);
    if (!stack || !title || stack.y + stack.height > title.y) fail('30ZH symbols are not above the title.');
  });
  // Las llegadas: PRUE10 es eléctrica por su patente (la lista del recolector) y tiene acceso universal por la fuente.
  await withSession({ url: '/?stop=gtfs-stop-37477', live: 'withBuses', fleet: 'fixtures' }, async ({ page }) => {
    await page.getByRole('button', { name: UI.expandPanel }).click().catch(() => {});
    const rows = surface(page).locator('[data-electric][data-universal-access]');
    await visible(rows.first(), 'electric arrival with universal access', 15_000);
    if ((await rows.count()) < 2) fail(`Expected PRUE20 (source) and PRUE10 (registry) as electric arrivals, found ${await rows.count()}.`);
    await electricAboveAccess(rows.first(), 'arrival');
  });
});

step('D6 desvíos que ve el GPS: un bloque por tramo con dónde dejan y retoman el recorrido y, el que terminó, desde qué hora', () =>
  withSession({ url: '/?panel=avisos', detours: 'fixtures' }, async ({ page }) => {
    const gps = page.locator('[data-service-notice="gps"]');
    await visible(gps.locator('[data-gps-detour="active"]').first(), 'GPS detour sections');
    const active = await gps.locator('[data-gps-detour="active"]').count();
    const ended = await gps.locator('[data-gps-detour="ended"]').count();
    if (active !== 4 || ended !== 1) fail(`Expected 4 GPS detours going on and 1 ended, found ${active} and ${ended}.`);
    // El resumen cuenta en etiquetas: uno se repite otros días a esta hora y 3 son nuevos.
    await surfaceWith(page, /41 líneas dejan su recorrido en 4 lugares\.\s*1 se repite\s+3 nuevos/, 'GPS detours summary');
    const causes = await gps.locator(DATA.gpsCause).evaluateAll((els) => els.map((el) => el.getAttribute('data-gps-cause')).join(' '));
    if (causes !== 'repite nuevo') fail(`Expected the summary labels «repite nuevo», found «${causes}».`);
    // Que puede no haber aviso oficial va una vez arriba; cada nuevo lleva su etiqueta corta.
    await surfaceWith(page, /3 nuevos\s+Un desvío nuevo puede no tener aviso oficial\./, 'the caveat of the new ones, once');
    if ((await gps.locator('[data-gps-new]').count()) !== 3) fail(`Expected 3 new sections, found ${await gps.locator('[data-gps-new]').count()}.`);
    if (/puede no haber aviso oficial/i.test(await gps.innerText())) fail('Each new section repeats that there may be no official notice.');
    // El de Víctor Lamas se repite otros días a la misma hora: lo dice su bloque, el último de los que siguen, y ningún otro.
    const repeats = gps.locator('[data-gps-repeats]');
    if ((await repeats.count()) !== 1) fail(`Expected one GPS detour that repeats, found ${await repeats.count()}.`);
    await visible(
      gps
        .locator('[data-gps-detour="active"]')
        .nth(3)
        .filter({ hasText: 'Serrano esq. Chacabuco' })
        .locator('[data-gps-repeats]')
        .filter({ hasText: 'Se repite · ayer' }),
      'Víctor Lamas section, after the new ones, says it repeats',
    );
    // Cada tramo, dibujado: dónde dejan y retoman el recorrido y, entre medio, por cuántos paraderos no pasan; al tocarlo, cuáles.
    const lientur = gps.locator('[data-gps-detour="active"]').filter({ hasText: 'Lientur esq. Freire' });
    await stripSays(
      lientur.locator(DATA.detourStrip),
      /^Dejan el recorrido después de Lientur esq\. Freire \/ No pasan por 6 paraderos \/ Lo retoman en O.Higgins esq\. Orompello$/,
      'the Lientur section',
    );
    await visible(lientur.locator('[data-fact="since"]').filter({ hasText: /^desde [^\n]*\d\d:\d\d$/ }), 'since when, in the Lientur section');
    const skipped = lientur.locator('[data-section-stops="6"]');
    if (await skipped.getByRole('button', { name: /O.Higgins esq\. Galvarino/ }).isVisible()) fail('The Lientur section lists its stops before asking for them.');
    await skipped.locator('summary').click();
    await visible(skipped.getByRole('button', { name: /O.Higgins esq\. Galvarino/ }), 'the stops of the Lientur section, unfolded');
    if ((await skipped.getByRole('button').count()) !== 6) fail(`The Lientur section unfolds ${await skipped.getByRole('button').count()} stops instead of 6.`);
    // Las líneas de un tramo del centro son decenas: las primeras y «+N», que las muestra todas.
    const badges = lientur.getByRole('button', { name: /^Abrir la línea / });
    if ((await badges.count()) !== 12) fail(`The Lientur section starts with ${await badges.count()} line badges instead of 12.`);
    await lientur.getByRole('button', { name: /^Ver las otras \d+ líneas$/ }).click();
    if ((await badges.count()) <= 12 || (await lientur.locator('[data-line-badges-more]').count()) > 0) fail('«+N» does not show the rest of the lines.');
    await surfaceWith(page, /Volvieron a pasar por 2 paraderos\s+a las \d\d:\d\d/, 'section that ended');
    if ((await gps.locator(`[data-gps-detour="ended"] ${DATA.detourStrip}`).count()) > 0) fail('A section that ended still draws its detour.');
    // En el mapa van los que siguen (el que terminó, no), y el de Lientur con la calle por donde van.
    await waitForDetourMap(page, (map) => map.drawings >= 3 && map.streets === 1, 'GPS detours on the map with the notices sheet');
    // «Ver en el mapa» acerca el mapa al tramo y lo deja a la vista, fuera de la ficha.
    const seenBefore = await detourPixelsInView(page);
    const zoom = await showDetourOnMap(page, gps.locator('[data-gps-detour="active"]').first().locator(DATA.detourShow));
    if (!(zoom.after >= zoom.before + 1)) fail(`«Ver en el mapa» left the map at zoom ${zoom.after} (it was ${zoom.before}).`);
    const seenAfter = await detourPixelsInView(page);
    if (seenAfter < Math.max(1_000, seenBefore)) fail(`After «Ver en el mapa» the detour shows ${seenAfter} sampled pixels outside the sheet (before: ${seenBefore}).`);
    // La ficha del paradero: el desvío que sigue, con sus puntas; donde terminó, a qué hora volvieron a pasar.
    await goto(page, '/?stop=gtfs-stop-37496');
    await surfaceWith(page, /No pasan por aquí\s+desde [^\n]*\d\d:\d\d/, 'stop with a GPS detour');
    // Este paradero va con su nombre; los otros 5, contados.
    await stripSays(
      page.locator(`[data-stop-detour] ${DATA.detourStrip}`),
      /^Dejan el recorrido después de Lientur esq\. Freire \/ No pasan por un paradero \/ No pasan por O.Higgins esq\. Galvarino, aquí \/ No pasan por 4 paraderos \/ Lo retoman en O.Higgins esq\. Orompello$/,
      'the stop sheet',
    );
    // Hay desvíos nuevos: el chip del mapa los cuenta.
    await visible(page.locator('[data-service-notice-chip]').filter({ hasText: 'Desvíos que ve el GPS' }), 'notices chip with new GPS detours');
    await waitForDetourMap(page, (map) => map.drawings === 1 && map.streets === 1 && map.stops > 0, 'the stop sheet draws its detour');
    await goto(page, '/?stop=gtfs-stop-49137');
    await surfaceWith(page, /Volvieron a pasar por aquí\s+a las \d\d:\d\d/, 'stop where the micros came back');
    const afterEnd = await detourMap(page);
    if (afterEnd.drawings !== 0) fail(`A detour that ended is still drawn on the map: ${JSON.stringify(afterEnd)}.`);
    // La ficha de la línea: solo su desvío, con la calle por donde va y sus 3 paraderos saltados.
    await goto(page, '/?route=14ZU');
    await surfaceWith(page, /14U a [^:]+: no pasa por 3 paraderos\s+desde [^\n]*\d\d:\d\d/, '14ZU with its GPS detour');
    // Con 3 paraderos saltados, el dibujo los nombra.
    await stripSays(
      page.locator(`[data-route-detour] ${DATA.detourStrip}`),
      /^Deja el recorrido después de Lientur esq\. Freire \/ No pasa por [^/]+ \/ No pasa por [^/]+ \/ No pasa por [^/]+ \/ Lo retoma en O.Higgins esq\. Orompello$/,
      'the 14ZU sheet',
    );
    await waitForDetourMap(page, (map) => map.drawings === 1 && map.streets === 1 && map.stops === 3, 'the 14ZU sheet draws its detour');
    // Con el otro sentido en el mapa no se dibuja; «Ver en el mapa» pasa al sentido desviado y lo encuadra.
    await goto(page, '/?route=14ZU&dir=0');
    await surfaceWith(page, /14U a [^:]+: no pasa por 3 paraderos/, '14ZU sheet showing the other direction');
    const otherDirection = await detourMap(page);
    if (otherDirection.drawings !== 0) fail(`The 14Z direction draws the 14U detour: ${JSON.stringify(otherDirection)}.`);
    const turn = await showDetourOnMap(page, page.locator('[data-route-detour]').locator(DATA.detourShow).first());
    await waitForUrl(page, (u) => param(u, 'dir') === '1', '«Ver en el mapa» switches the sheet to the detoured direction (dir=1)');
    await waitForDetourMap(page, (map) => map.drawings === 1 && map.streets === 1, 'the detoured direction draws its detour');
    if (!(turn.after >= turn.before + 1)) fail(`«Ver en el mapa» from the other direction left the map at zoom ${turn.after} (it was ${turn.before}).`);
    // La leyenda dice qué es cada trazo.
    await page.getByRole('region', { name: UI.legendRegion }).getByRole('button', { name: UI.legendToggle }).click();
    for (const symbol of ['detour-skipped', 'detour-street', 'detour-stop', 'detour-end']) {
      await visible(page.locator(`[data-legend-symbol="${symbol}"]`), `legend row ${symbol}`);
    }
  }),
);

step('D7 ficha de recorrido: «Ninguna micro con GPS ahora» solo si la app lo dice en casi todos los paraderos del sentido, sin anunciar micros suyas con GPS, y la línea opera', async () => {
  const noGps = (page: Page) => surface(page).first().locator(DATA.routeNoGps);
  /** Abre la ficha, espera la lista de la app y comprueba que no hay nota. */
  const without = async (page: Page, code: string, why: string) => {
    const asked = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/gps-alerts', { timeout: 15_000 });
    await goto(page, `/?route=${code}`);
    await asked.catch(() => fail(`${code}: the sheet did not ask for the app GPS alerts.`));
    await surfaceWith(page, /hoy, /, `${code} Info`);
    await wait(750);
    if ((await noGps(page).count()) > 0) fail(`${code} says no micro has GPS (${why}).`);
    if ((await surface(page).first().locator(DATA.routeNoGpsAbout).count()) > 0) fail(`${code} explains a note it does not show.`);
  };
  await withSession({ url: '/?route=10BO', gpsAlerts: 'fixtures' }, async ({ page }) => {
    // Los dos sentidos: sin nombrarlos.
    await surfaceWith(page, /Ninguna micro con GPS ahora, en ningún sentido\./, '10BO without GPS in both directions');
    if ((await noGps(page).getAttribute('data-route-no-gps')) !== '0 1') fail('The 10BO note does not carry both directions.');
    // De dónde sale va en «Sobre estos datos», no en la nota.
    const fold = surface(page).first().locator('[data-about-data]').first();
    const summary = fold.locator('summary');
    await visible(summary.filter({ hasText: /alertas GPS de la app/ }), '«Sobre estos datos» names the app GPS alerts');
    await summary.click();
    await visible(fold.locator('[data-row="sin-gps"]').filter({ hasText: /alertas GPS de la app, cada 5 min/ }), 'the GPS alerts row, every 5 min');
    await visible(fold.locator(DATA.routeNoGpsAbout), 'where the note comes from, in «Sobre estos datos»');
    // También en Recorrido.
    await page.getByRole('tab', { name: UI.tabRoute }).click();
    await visible(noGps(page), '10BO note in the Recorrido tab');
    // Un solo sentido: lo nombra.
    await goto(page, '/?route=24MF');
    await surfaceWith(page, /24F a Candelaria: ninguna micro con GPS ahora\./, '24MF without GPS towards Candelaria');
    if ((await noGps(page).getAttribute('data-route-no-gps')) !== '1') fail('The 24MF note does not carry its direction.');
    // La app lo dijo en una parte de los paraderos (17M), la misma ronda anunció micros suyas con GPS (201, y la 201 AU va aparte) o la línea no opera a esta hora (421: de 06:00 a 07:50 y de 18:00 a 21:26).
    await without(page, '17MC', 'the app said so in 16 of 89 stops');
    await without(page, '201', 'the round announced its micros with GPS');
    await without(page, '421', 'it does not run at 08:30');
  });
  // Sin una ronda reciente, nada.
  await withSession({ url: '/' }, async ({ page }) => {
    await without(page, '10BO', 'there is no recent round');
  });
});

step('D8 desvío del GPS que se repite otros días a la misma hora: las fichas lo dicen, se dibuja y el chip no lo cuenta como novedad', () =>
  withSession({ url: '/?stop=gtfs-stop-39547', detours: 'repeating' }, async ({ page }) => {
    await surfaceWith(page, /No pasan por aquí\s+desde [^\n]*\d\d:\d\d/, 'stop with a GPS detour that repeats');
    await stripSays(page.locator(`[data-stop-detour] ${DATA.detourStrip}`), /^Dejan el recorrido después de Serrano esq\. Chacabuco \/ /, 'the stop sheet');
    await visible(page.locator('[data-stop-detour] [data-gps-repeats]').filter({ hasText: /^Se repite · ayer$/ }), 'the stop sheet says the detour repeats');
    if (/puede no haber aviso oficial/i.test(await page.locator('[data-stop-detour]').innerText())) fail('The stop sheet of a detour that repeats says there may be no official notice.');
    // Esas micros igual no pasan: se dibuja como cualquier otro.
    await waitForDetourMap(page, (map) => map.drawings === 1 && map.stops > 0, 'the stop sheet draws the detour that repeats');
    // Los desvíos ya cargaron (la ficha los muestra): sin uno nuevo, no hay chip.
    if ((await page.locator('[data-service-notice-chip]').count()) > 0) fail('The notices chip counts a GPS detour that repeats as news.');
    await goto(page, '/?route=20VA');
    await visible(page.locator('[data-route-detour] [data-gps-repeats]').filter({ hasText: /^Se repite · ayer$/ }), 'the 20VA sheet says its detour repeats');
    // La ficha de avisos lo tiene como vigente y abierto: la etiqueta va en su lugar, una sola vez.
    await goto(page, '/?panel=avisos');
    const notice = surface(page).first().locator('[data-service-notice="gps"][open]');
    await visible(notice.locator('summary').filter({ hasText: '6 líneas dejan su recorrido.' }), 'notices sheet with a detour in force');
    await visible(notice.locator('[data-gps-detour] [data-gps-repeats]').filter({ hasText: /^Se repite · ayer$/ }), 'the notices sheet says the detour repeats');
    if ((await notice.innerText()).split('Se repite').length !== 2) fail('The notices sheet says more than once that the detour repeats.');
  }),
);

step('D9 paraderos por donde las micros van por otra calle: las fichas lo dicen con su evidencia, la lista del paradero no lo promete, se dibuja y no es un aviso del día', async () => {
  // Sin micros en vivo, la lista del paradero no promete una pasada de la 401 ni de la 411: van con las que no pasan, con el porqué una vez.
  await withSession({ url: '/?stop=gtfs-stop-42315', bypassed: 'fixtures', live: 'empty' }, async ({ page }) => {
    await stopLines(page);
    const group = page.locator('[data-stop-schedule] [data-detoured-lines]');
    await visible(group, 'lines that do not pass in the stop lines');
    const heading = (await group.locator('p').first().innerText()).replace(/\s+/g, ' ').trim();
    if (heading !== '2 líneas no pasan por aquí: van por otra calle.') fail(`Unexpected heading of the lines that go by another street: ${heading}`);
    if ((await group.locator('[data-detoured="bypass"]').count()) !== 2) fail('Expected the 401 and the 411 as rows that do not pass.');
  });
  // San Martín esq. Serrano: la 401 y la 411 a Tomé van por otra calle (la medición de la noche del 9-12-2026, como si fueran dos días).
  await withSession({ url: '/?stop=gtfs-stop-42315', bypassed: 'fixtures', live: 'bypassed' }, async ({ page }) => {
    const notice = page.locator('[data-stop-bypass]');
    await visible(notice.filter({ hasText: 'Estas líneas no pasan por aquí: van por otra calle.' }), 'stop whose lines go by another street');
    // La evidencia en cifras: micros, días y cuántas pasaron.
    const figures = (where: Locator) =>
      where.locator('[data-bypass-evidence] [data-figure]').evaluateAll((els) => els.map((f) => `${f.querySelector('dd')?.textContent} ${f.querySelector('dt')?.textContent}`).join(' · '));
    await visible(notice.locator('[data-bypass-evidence]'), 'the stop says how many micros and days');
    const evidence = await figures(notice);
    if (evidence !== '43 micros por otra calle · 2 días · 0 pasaron por aquí') fail(`Unexpected evidence at San Martín esq. Serrano: ${evidence}`);
    // Se dibuja el recorrido oficial por donde no pasan, con sus 3 paraderos y sin calle (no se sabe por dónde van).
    await waitForDetourMap(page, (map) => map.drawings === 1 && map.stops === 3 && map.streets === 0, 'the stop sheet draws where they do not pass');
    // No es un aviso del día: sin chip.
    if ((await page.locator('[data-service-notice-chip]').count()) > 0) fail('The notices chip counts the stops where the micros go by another street.');
    // La fuente anuncia igual la 401 y la 411: su fila de las llegadas en vivo lo dice; la de la 11F, que sí pasa, no.
    const live = page.locator('section[aria-label="Llegadas en vivo"]');
    await visible(live.locator('[data-detoured="bypass"]').filter({ hasText: 'va por otra calle' }).first(), 'live rows of the lines that go by another street');
    if ((await live.locator('[data-detoured="bypass"]').count()) !== 2) fail('Expected the live 401 and 411 rows to say they go by another street.');
    if ((await live.locator('[data-realtime]:not([data-detoured])').count()) !== 1) fail('Expected the live 11F row without the label.');
    // Ya dichas arriba, en vivo: la lista de abajo no las repite entre las que no pasan.
    await stopLines(page);
    if (await page.locator('[data-stop-schedule] [data-detoured="bypass"]').count()) fail('The live 401 and 411 are repeated below as lines that do not pass.');
    // La ficha de la línea: por sentido, sus paraderos y la evidencia; se dibuja con esa ficha.
    await goto(page, '/?route=401&dir=1');
    const routeBypass = page.locator('[data-route-bypass="1"]');
    await visible(routeBypass.filter({ hasText: /401\s*a [^:]+: va por otra calle/ }), '401 sheet with the direction that goes by another street');
    await visible(routeBypass.locator('[data-detour-strip="3"]'), '401 sheet with the 3 stops where it does not pass, drawn');
    await waitForDetourMap(page, (map) => map.drawings === 1 && map.stops === 3, 'the 401 sheet draws where it does not pass');
    // Un paradero suelto (Diego Portales, siete líneas): la nota, sin «Ver en el mapa» (el mapa ya está ahí).
    await goto(page, '/?stop=gtfs-stop-49281');
    await visible(notice.locator('[data-bypass-evidence]'), 'Diego Portales with seven lines');
    const portales = await figures(notice);
    if (portales !== '68 micros por otra calle · 2 días · 3 pasaron por aquí') fail(`Unexpected evidence at Diego Portales: ${portales}`);
    if ((await notice.locator(DATA.detourShow).count()) > 0) fail('A single stop offers «Ver en el mapa».');
  });
});

step('D10b la punta de la tarde real del 11-12-2026: 10 tacos nombrados por su calle, el que más minutos suma primero, «pocos días medidos» una vez, una nota por sentido en la ficha de la línea y el planificador dice qué taco cruza', async () => {
  await withSession({ url: '/?panel=avisos', anomalies: 'replay' }, async ({ page }) => {
    // Sola en la ficha, la fila de los tacos viene abierta.
    await surfaceWith(page, /10 tacos fuera de lo común\s*Gran Bretaña, Instituto Forestal y 8 más\.\s*Desde las \d\d:\d\d · pocos días medidos\./, 'the 10 real tacos named by place');
    const rows = surface(page).first().locator('[data-taco]');
    await visible(rows.first().filter({ hasText: /Gran Bretaña, de Edyce a Bb[\s\S]*hoy\s*21 min\s*lo común\s*1 min/ }), 'Gran Bretaña first, with how long it takes in bars');
    if ((await rows.count()) !== 10) fail(`The notices sheet lists ${await rows.count()} tacos instead of 10.`);
    if ((await surface(page).first().locator('[data-taco][data-few-days]').count()) !== 10) fail('Not every real taco is marked with few days.');
    // Todas las barras, contra el taco que más toma: la de Gran Bretaña llena la suya y la del último queda muy corta.
    const barOf = (row: Locator) => row.locator('[data-compare-bars] [style]').first().evaluate((el) => Number.parseFloat((el as HTMLElement).style.width));
    const [longest, shortest] = await Promise.all([barOf(rows.first()), barOf(rows.last())]);
    if (longest !== 100 || shortest > 30) fail(`The taco bars do not share a scale: ${longest} % for the longest, ${shortest} % for the last one.`);
    if ((await rows.filter({ hasText: 'pocos días medidos' }).count()) > 0) fail('Each taco repeats «pocos días medidos» when all of them have few days.');

    // La 10C/P cruza 3: los dos de la 10P van en una sola nota.
    await goto(page, '/?route=10CP');
    const group = surface(page).first().locator('[data-route-taco-group]');
    await visible(group.filter({ hasText: /10P\s*a Leonera: 2 tacos fuera de lo común[\s\S]*pocos días medidos/ }), 'one note for the two tacos of the 10P');
    if ((await group.locator('[data-route-taco]').count()) !== 2) fail('The 10P note does not list its two tacos.');
    if ((await surface(page).first().locator('[data-route-taco]').count()) !== 3) fail('The 10C/P sheet does not list its three tacos.');
  });
  // El planificador con «Ahora»: la 12Q de su paradero 80 al 92 cruza el de Gran Bretaña (paraderos 86 a 88).
  const trip = plannerTrip(byRef('12QA'), 0, 80, 92);
  await withSession({ url: trip.url, anomalies: 'replay', travelTimes: 'fixtures', live: 'empty' }, async ({ page }) => {
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await planner.locator('[data-planner-journey]').first().locator('button').first().click();
    await visible(planner.locator('[data-planner-taco="1"]').filter({ hasText: /Taco fuera de lo común\s*Gran Bretaña, de Edyce a Bb/ }), 'the pass names the taco it crosses');
  });
});

step('D10 tacos fuera de lo común y líneas que no pasan: el chip los cuenta por tipo, la ficha de avisos, las de línea y paradero los dicen con sus datos, la fila del paradero y el planificador no dan su espera de siempre y el mapa dibuja los tacos de lo que se mira', async () => {
  await withSession({ url: '/', anomalies: 'fixtures', gpsAlerts: 'fixtures', speeds: 'fixtures' }, async ({ page }) => {
    // Un aviso para los tacos y otro para las líneas que no pasan; ni la línea sin GPS ni los buses con acceso universal de la 201.
    const chip = page.locator('[data-service-notice-chip]');
    await visible(chip.filter({ hasText: /^2 avisos$/ }), 'notices chip with tacos and lines that do not pass');
    if ((await chip.getAttribute('data-service-notice-chip')) !== '2') fail('The notices chip does not count one notice per kind.');
    // Sin ficha y sin la capa de velocidad, el mapa no dibuja tacos.
    await waitForTacoMap(page, (n) => n === 0, 'no tacos on the bare map');
    await chip.click();
    await surfaceWith(page, /2 tacos fuera de lo común\s*Paicaví y 21 de Mayo\.\s*Desde las \d\d:\d\d\./, 'tacos row in the notices sheet names its places');
    await surfaceWith(page, /2 líneas no pasan\s*62M y 11Q\.\s*Hace 27 min o más\./, 'lines that do not pass in the notices sheet');
    await waitForTacoMap(page, (n) => n === 2, 'both tacos on the map with the notices sheet');
    await surface(page).first().locator('[data-service-notice="tacos"] summary').click();
    await surfaceWith(
      page,
      /Paicaví, de Paredes a Gral\. Cruz\s*Paicaví\s*Paredes\s*Gral\. Cruz\s*hoy\s*7 min\s*lo común\s*3 min\s*desde las \d\d:\d\d\s*7 km\/h\s*815 m\s*5 de 6 lentas/,
      'Paicaví taco with its street, minutes in bars, and since when, how fast, how long and how many micros in one line',
    );
    // El de 21 de Mayo se juzgó con un solo día de su tipo: lo dice; el de Paicaví, con 4, no.
    await visible(surface(page).first().locator('[data-taco="39637>49318"][data-few-days]').filter({ hasText: 'pocos días medidos' }), '21 de Mayo taco with few days');
    if ((await surface(page).first().locator('[data-taco="39615>39618"][data-few-days]').count()) > 0) fail('The Paicaví taco says few days with 4.');
    // El de Paicaví ya hubo otros días de su tipo a esta hora (el anterior y el tercero): lo dice; el de 21 de Mayo, no.
    const repeats = /^Se repite · (ayer|el \S+ \d+) y el \S+ \d+$/;
    await visible(surface(page).first().locator('[data-taco="39615>39618"] [data-taco-repeats]').filter({ hasText: repeats }), 'Paicaví taco that repeats on other days');
    if ((await surface(page).first().locator('[data-taco="39637>49318"] [data-taco-repeats]').count()) > 0) fail('The 21 de Mayo taco says it repeats.');
    const zoom = await showDetourOnMap(page, surface(page).first().locator('[data-taco="39615>39618"]').locator(DATA.detourShow));
    if (!(zoom.after >= zoom.before + 1)) fail(`«Ver en el mapa» of a taco left the map at zoom ${zoom.after} (it was ${zoom.before}).`);
    await surface(page).first().locator('[data-service-notice="no-pasa"] summary').click();
    await visible(surface(page).first().locator('[data-no-pass]').filter({ hasText: /sin pasar\s*38 min\s*lo común\s*cada 9 min/ }), '62M row');
    if ((await surface(page).first().locator('[data-no-pass]').count()) !== 2) fail('The notices sheet lists other lines than the 62M and the 11Q.');

    // La ficha de la línea: el sentido que no pasa y el taco por donde pasa; de dónde sale, en «Sobre estos datos».
    await goto(page, '/?route=11EQ');
    // La 11Q se juzgó con 2 días de su tipo: lo dice.
    await surfaceWith(page, /11Q\s*a Los Bloques no pasa\s*sin pasar\s*27 min\s*lo común\s*cada 8 min\s*pocos días medidos/, '11EQ that does not pass, with few days');
    if ((await surface(page).first().locator('[data-route-no-pass][data-few-days]').count()) !== 1) fail('The 11EQ note does not mark its few days.');
    await surfaceWith(page, /11Q\s*a Los Bloques: taco fuera de lo común\s*Paicaví, de Paredes a Gral\. Cruz[\s\S]*?hoy\s*7 min\s*lo común\s*3 min\s*desde las \d\d:\d\d/, '11EQ taco');
    await visible(surface(page).first().locator('[data-route-taco] [data-taco-repeats]').filter({ hasText: repeats }), 'the 11EQ taco note says it repeats');
    await waitForTacoMap(page, (n) => n === 1, 'the 11EQ sheet draws its taco');
    const fold = surface(page).first().locator('[data-about-data]').first();
    await visible(fold.locator('summary').filter({ hasText: /tacos: GPS contra lo normal/ }), '«Sobre estos datos» names where the notes come from');
    await fold.locator('summary').click();
    await visible(fold.locator('[data-row="anomalias"]').filter({ hasText: /GPS de las micros contra lo normal a esta hora, cada 5 min/ }), 'the row of the notes, with its source');
    await visible(fold.locator(DATA.routeAnomalyAbout), 'how the notes are worked out, in «Sobre estos datos»');
    // La 24F no tiene ni taco ni sentido que no pase (la nota sin GPS es otra).
    await goto(page, '/?route=24MF');
    await surfaceWith(page, /24F a Candelaria: ninguna micro con GPS ahora\./, '24MF without GPS');
    if ((await surface(page).first().locator(DATA.routeAnomaly).count()) > 0) fail('24MF shows a taco or a direction that does not pass.');

    // Un paradero del medio del taco y uno de la 62M.
    await goto(page, '/?stop=39617');
    await surfaceWith(page, /Taco fuera de lo común\s*Paicaví, de Paredes a Gral\. Cruz\s*Paicaví\s*Paredes\s*Gral\. Cruz/, 'stop inside the taco, its stretch drawn');
    await surfaceWith(page, /11Q\s*a Los Bloques no pasa\s*sin pasar\s*27 min\s*lo común\s*cada 8 min\s*pocos días medidos/, 'stop of the 11Q');
    await waitForTacoMap(page, (n) => n === 1, 'the stop sheet draws its taco');
    // Casi todas las líneas del paradero pasan por el taco: las primeras y «+N».
    const stopTaco = surface(page).first().locator('[data-stop-taco]');
    const badgeCount = await stopTaco.getByRole('button', { name: /^Abrir la línea / }).count();
    if (badgeCount !== 5 || (await stopTaco.locator('[data-line-badges-more]').count()) !== 1) {
      fail(`The stop taco lists ${badgeCount} line badges instead of the first 5 and «+N».`);
    }
    await goto(page, '/?stop=49317');
    await surfaceWith(page, /62M\s*a San Vicente no pasa\s*sin pasar\s*38 min\s*lo común\s*cada 9 min/, 'stop of a line that does not pass');
    // Su fila en la lista del paradero dice cuánto lleva sin pasar, no la espera de siempre.
    const laterFold = page.locator('[data-stop-schedule] [data-later-lines][aria-expanded="false"]');
    if ((await laterFold.count()) > 0) await laterFold.first().click();
    const stalledRow = page.locator('[data-stop-schedule] [data-stalled="38"]');
    await visible(stalledRow.filter({ hasText: 'no pasa hace 38 min' }), 'the 62M row in the stop list says how long it has not passed');
    if (/espera ~/.test(await stalledRow.innerText())) fail('The 62M row still gives its usual wait.');
    if ((await page.locator('[data-stop-schedule] [data-stalled]').count()) !== 1) fail('The stop list marks other lines than the 62M as not passing.');

    // Con la capa de velocidad, todos los tacos, y la leyenda dice qué son.
    await goto(page, '/?velocidad=1');
    await waitForTacoMap(page, (n) => n === 2, 'all tacos with the speeds layer');
    // Prender una capa con clave abre la leyenda; si no, se abre.
    const legend = page.getByRole('region', { name: UI.legendRegion }).getByRole('button', { name: UI.legendToggle });
    if ((await legend.getAttribute('aria-expanded')) !== 'true') await legend.click();
    await visible(page.locator('[data-legend-symbol="taco"]').filter({ hasText: 'Fuera de lo común' }), 'legend row for the tacos');
  });
  // El planificador con «Ahora»: una línea que no pasa no tiene la espera de siempre y lo dice.
  const trip = plannerTrip(byRef('62HM'), 1, 3, 30);
  await withSession({ url: trip.url, anomalies: 'fixtures', travelTimes: 'fixtures', live: 'empty' }, async ({ page }) => {
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    const row = planner.locator('[data-planner-journey]').first();
    await visible(row.filter({ hasText: /62M\s*no pasa hace 38 min/ }), 'planner option on the 62M says it does not pass');
    if (!/\d+\+ min/.test(await row.innerText())) fail(`The 62M option should have an open total: ${await row.innerText()}`);
    await row.locator('button').first().click();
    await visible(planner.locator('[data-planner-no-pass="38"]').filter({ hasText: /62M\s*no pasa hace 38 min/ }), 'the pass says the 62M does not pass');
    await visible(planner.locator('[data-planner-steps]').filter({ hasText: /Espera\s*no se sabe/ }), 'the pass has no usual wait for the 62M');
    if (/según el programa/.test(await planner.locator('[data-planner-steps]').innerText())) fail('The pass still gives the program interval of the 62M.');
    // De su paradero 3 al 30 no cruza el taco de 21 de Mayo (paraderos 48 a 50).
    if ((await planner.locator('[data-planner-taco]').count()) > 0) fail('The 62M pass names a taco it does not cross.');
  });
  // La fuente sin GPS en la mayoría de las líneas: un aviso, con su nota en la ficha.
  await withSession({ url: '/', anomalies: 'outage' }, async ({ page }) => {
    const chip = page.locator('[data-service-notice-chip]').filter({ hasText: 'Sin GPS en la mayoría de las líneas' });
    await visible(chip, 'notices chip with the source without GPS');
    await chip.click();
    await visible(page.locator(DATA.gpsOutage).filter({ hasText: /Sin GPS en la mayoría de las líneas\s*micros estimadas\s*llegadas estimadas/ }), 'outage note');
  });
  // Sin evaluación reciente, nada.
  await withSession({ url: '/?route=11EQ' }, async ({ page }) => {
    await surfaceWith(page, /hoy, /, '11EQ Info');
    await wait(750);
    if ((await surface(page).first().locator(DATA.routeAnomaly).count()) > 0) fail('A sheet shows a taco or a line that does not pass without a recent evaluation.');
    if ((await page.locator('[data-service-notice-chip]').count()) > 0) fail('The notices chip shows without anything to say.');
  });
});

step('D11 desvío del GPS que a esta hora es lo de siempre: las fichas dicen desde qué hora hasta qué hora, se dibuja y el chip no lo cuenta como novedad', () =>
  withSession({ url: '/?stop=gtfs-stop-39547', detours: 'habitual' }, async ({ page }) => {
    await surfaceWith(page, /No pasan por aquí\s+desde [^\n]*\d\d:\d\d/, 'stop with a usual GPS detour');
    await stripSays(page.locator(`[data-stop-detour] ${DATA.detourStrip}`), /^Dejan el recorrido después de Serrano esq\. Chacabuco \/ /, 'the stop sheet');
    await visible(
      page.locator('[data-stop-detour] [data-gps-habit="7-9"]').filter({ hasText: /^Lo de siempre · días hábiles · 07:00–09:00$/ }),
      'the stop sheet says the detour is the usual one at this hour',
    );
    if ((await page.locator('[data-stop-detour] [data-gps-repeats]').count()) > 0) fail('The stop sheet still says the usual detour repeats.');
    // Esas micros igual no pasan: se dibuja como cualquier otro.
    await waitForDetourMap(page, (map) => map.drawings === 1 && map.stops > 0, 'the stop sheet draws the usual detour');
    if ((await page.locator('[data-service-notice-chip]').count()) > 0) fail('The notices chip counts a usual GPS detour as news.');
    await goto(page, '/?route=20VA');
    await visible(
      page.locator('[data-route-detour] [data-gps-habit]').filter({ hasText: /^Lo de siempre · días hábiles · 07:00–09:00$/ }),
      'the 20VA sheet says its detour is the usual one',
    );
    await goto(page, '/?panel=avisos');
    const notice = surface(page).first().locator('[data-service-notice="gps"][open]');
    await visible(notice.locator('summary').filter({ hasText: '6 líneas dejan su recorrido.' }), 'notices sheet with a detour in force');
    await visible(notice.locator('[data-gps-detour] [data-gps-habit]').filter({ hasText: /^Lo de siempre · días hábiles · 07:00–09:00$/ }), 'the notices sheet says the detour is the usual one');
    if ((await notice.innerText()).split('Lo de siempre').length !== 2) fail('The notices sheet says more than once that the detour is the usual one.');
  }),
);

step('D13 desvío del GPS de una parte de las micros: las fichas dicen que pasan menos y cuántas de cada 10 se van; el que terminó, desde cuándo volvieron', () =>
  withSession({ url: '/?panel=avisos', detours: 'partial' }, async ({ page }) => {
    // Los dos reales del 11-12-2026: Juan Antonio Ríos sigue (pasan 2 de cada 10), La Reconquista terminó.
    const gps = page.locator('[data-service-notice="gps"]');
    await visible(gps.locator('[data-gps-detour="active"][data-gps-passing="2"]'), 'partial GPS detour in the notices sheet');
    await surfaceWith(page, /Micros de 7 líneas dejan su recorrido\./, 'summary that does not say the lines leave their route');
    await surfaceWith(page, /Pasan menos micros por 6 paraderos[\s\S]*?desde [^\n]*\d\d:\d\d/, 'partial section');
    await stripSays(
      gps.locator(`[data-gps-detour="active"][data-gps-passing="2"] ${DATA.detourStrip}`),
      /^Dejan el recorrido después de Alto Horno esq\. Gran Bretaña Oriente \/ Pasan menos micros por 6 paraderos \/ Lo retoman en España esq\. Malaquías Concha$/,
      'the partial section',
    );
    await surfaceWith(page, /8 de cada 10 micros se desvían/, 'partial section with how many of every 10 leave');
    // Junto a la cifra, diez marcas: 8 en ámbar.
    await visible(gps.locator(`[data-gps-detour="active"][data-gps-passing="2"] ${DATA.tenthsMeter}[data-tenths-meter="8"]`), 'the ten marks of the partial section');
    if (/No pasan por 6 paraderos/.test(await gps.innerText())) fail('The notices sheet still says no micro goes by a partial detour.');
    await surfaceWith(page, /Volvieron a pasar por [^\n]+\s+a las \d\d:\d\d/, 'section that ended, with when they came back');
    // Se dibuja como cualquier otro: la mayoría igual no pasa.
    await waitForDetourMap(page, (map) => map.drawings >= 1, 'the partial detour is drawn with the notices sheet');
    await goto(page, '/?stop=gtfs-stop-49349');
    await surfaceWith(page, /Pasan menos micros por aquí\s+desde [^\n]*\d\d:\d\d/, 'stop with a partial GPS detour');
    await surfaceWith(page, /8 de cada 10 micros se desvían/, 'stop with how many of every 10 leave');
    await visible(page.locator(`[data-stop-detour] ${DATA.tenthsMeter}[data-tenths-meter="8"]`), 'the ten marks of the stop sheet');
    // La lista del paradero dice lo mismo que el aviso: pasan menos, no que no pasan.
    await surfaceWith(page, /7 líneas desviadas hoy según el GPS: pasan menos por aquí\./, 'stop list heading for a partial detour');
    await visible(page.locator('[data-detoured="fewer"]').filter({ hasText: 'pasa menos hoy' }).first(), 'stop list row of a line that passes less');
    if ((await page.locator('[data-detoured="gps"]').count()) > 0) fail('The stop list says a line of a partial detour does not pass.');
    await goto(page, '/?route=62ON');
    await surfaceWith(page, /62N a [^:]+: pasan menos micros por \d+ paraderos\s+desde [^\n]*\d\d:\d\d/, '62ON with its partial GPS detour');
    await stripSays(page.locator(`[data-route-detour] ${DATA.detourStrip}`), /^Dejan el recorrido después de Alto Horno[^/]* \/ Pasan menos micros por /, 'the 62ON sheet');
    await surfaceWith(page, /9 de cada 10 micros se desvían/, '62ON with how many of every 10 leave');
    // El que terminó: la hora de la primera micro que volvió a pasar, no la de cuándo se supo; los nombres, sin «958esq976».
    await goto(page, '/?route=41QV');
    await surfaceWith(page, /41Q a [^:]+: volvió a su recorrido\s+a las \d\d:\d\d\s+[^\n]*Corral 958 esq\. 976/, '41QV after its detour, with the stop name tidied');
  }),
);

step('D14 desvíos junto a una feria libre de hoy: las fichas dicen la feria y no que puede no haber aviso oficial, el mapa la dibuja junto al desvío y la capa «Ferias libres» muestra las de hoy y las de otros días', () =>
  withSession({ url: '/?panel=avisos', detours: 'ferias', clock: FERIA_SUNDAY }, async ({ page }) => {
    // El domingo 13-12-2026 a las 11:00 (gps-detours-feria.fixtures.ts): 4 de los 5 tramos están junto a
    // ferias de ese día; el de la 30N en Penco, no (la feria de Penco es de los sábados). Las ferias
    // son las de src/data/ferias.generated.ts, como las baja el visor.
    const feria = (id: number) =>
      FERIAS.find((f) => f.id === id) ?? fail(`Feria ${id} is no longer in src/data/ferias.generated.ts: update gps-detours-feria.fixtures.ts and this step.`);
    const gps = page.locator('[data-service-notice="gps"]');
    await visible(gps.locator(DATA.gpsFeria).first(), 'GPS detours next to a feria');
    const ids = await gps.locator(DATA.gpsFeria).evaluateAll((els) => els.map((el) => el.getAttribute('data-gps-feria')).join(' '));
    if (ids !== '985 948 961 961') fail(`Expected the ferias 985 948 961 961 next to the GPS detours, found «${ids}».`);
    /** La etiqueta de la feria (FeriaChip): solo sus calles y su horario. */
    const feriaChip = (id: number) => `Feria libre · ${feriaStreets(feria(id))} · ${feriaHours(feria(id))}`;
    // El resumen cuenta en etiquetas; que puede no haber aviso oficial lo dice el detalle, una vez, arriba.
    await surfaceWith(page, /dejan su recorrido en 5 lugares\.\s*4 por ferias libres\s+1 nuevo/, 'summary that says 4 detours are for ferias');
    const causes = await gps.locator(DATA.gpsCause).evaluateAll((els) => els.map((el) => el.getAttribute('data-gps-cause')).join(' '));
    if (causes !== 'feria nuevo') fail(`Expected the summary labels «feria nuevo», found «${causes}».`);
    // Nuevo es solo el de Penco, y lo dice su etiqueta.
    await surfaceWith(page, /Un desvío nuevo puede no tener aviso oficial\./, 'the caveat of the new one, once');
    const caveats = gps.locator('[data-gps-new]');
    await visible(gps.locator('[data-gps-detour="active"]').first().locator('[data-gps-new]').filter({ hasText: /^Nuevo$/ }), 'the Penco section is new');
    if ((await caveats.count()) !== 1) fail(`Expected only the Penco section as new, found ${await caveats.count()}.`);
    await visible(gps.locator('[data-gps-feria="985"]').filter({ hasText: feriaChip(985) }), 'the Hualpén section says the feria of today');
    // El de Penco es el nuevo: va primero y sin feria.
    if ((await gps.locator('[data-gps-detour="active"]').first().locator(DATA.gpsFeria).count()) > 0) fail('The first section (Penco, no feria today) says a feria.');
    // El mapa dibuja cada feria junto a su desvío, una vez aunque dos tramos estén junto a la misma.
    await waitForDetourMap(page, (map) => map.drawings >= 5 && map.ferias === 3, 'GPS detours with their ferias on the map');
    const legend = page.getByRole('region', { name: UI.legendRegion }).getByRole('button', { name: UI.legendToggle });
    if ((await legend.getAttribute('aria-expanded')) !== 'true') await legend.click();
    await visible(page.locator('[data-legend-symbol="detour-feria"]').filter({ hasText: 'Feria libre de hoy' }), 'legend row for the feria next to a detour');

    // La ficha del paradero: la feria en vez de «Puede no haber aviso oficial».
    await goto(page, '/?stop=gtfs-stop-91066');
    await surfaceWith(page, /No pasan por aquí\s+desde [^\n]*\d\d:\d\d/, 'stop with a GPS detour next to a feria');
    const stopDetour = page.locator('[data-stop-detour]');
    await visible(stopDetour.locator('[data-gps-feria="961"]').filter({ hasText: feriaChip(961) }), 'the stop sheet says the feria of today');
    await visible(stopDetour.locator(DATA.detourStrip), 'the stop sheet draws the detour next to the feria');
    if (/puede no haber aviso oficial/i.test(await stopDetour.innerText())) fail('The stop sheet of a detour next to a feria says there may be no official notice.');
    await waitForDetourMap(page, (map) => map.drawings >= 1 && map.ferias === 1, 'the stop sheet draws its detour with the feria');
    // El de Penco sí es novedad: el chip lo cuenta.
    await visible(page.locator('[data-service-notice-chip]').filter({ hasText: 'Desvíos que ve el GPS' }), 'notices chip with the new Penco detour');
    await goto(page, '/?route=30NC');
    await visible(page.locator('[data-route-detour] [data-gps-new]').filter({ hasText: /^Puede no haber aviso oficial$/ }), 'the 30NC sheet keeps the caveat');
    if ((await page.locator(`[data-route-detour] ${DATA.gpsFeria}`).count()) > 0) fail('The 30NC sheet says a feria.');

    // La capa «Ferias libres»: las de hoy con su pin (y su calle si se sabe), las de otro día en un punto chico.
    const sunday = Date.parse(FERIA_SUNDAY);
    const today = FERIAS.filter((f) => feriaDay(f, sunday)).length;
    if (today === 0) fail('No feria in src/data/ferias.generated.ts is on Sundays.');
    await goto(page, '/');
    let dialog = await capas(page);
    await dialog.getByRole('switch', { name: UI.layerFerias }).click();
    await waitForUrl(page, (u) => param(u, 'ferias') === '1', 'Expected ferias=1 after the switch');
    await page.keyboard.press('Escape');
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Escape closes Capas');
    const drawn = async () =>
      page.evaluate(() => {
        const map = document.querySelector<HTMLElement>('.leaflet-container');
        return { all: Number(map?.dataset.ferias ?? 0), today: Number(map?.dataset.feriasToday ?? 0) };
      });
    let layer = await drawn();
    for (let i = 0; i < 50 && layer.all === 0; i++) {
      await wait(200);
      layer = await drawn();
    }
    if (layer.all !== FERIAS.length || layer.today !== today) fail(`The ferias layer draws ${JSON.stringify(layer)}; expected ${FERIAS.length} ferias, ${today} of them today.`);
    // La leyenda lleva el mismo pin: se cuentan los del mapa.
    const pins = page.locator(`.leaflet-marker-pane ${DATA.feriaPin}`);
    if ((await pins.count()) !== today) fail(`Expected ${today} feria pins, found ${await pins.count()}.`);
    for (const symbol of ['feria-today', 'feria-street', 'feria-other-day']) {
      await visible(page.locator(`[data-legend-symbol="${symbol}"]`), `legend row ${symbol}`);
    }
    // El globo de una feria de hoy dice su horario.
    const index = await pins.evaluateAll((els) =>
      els.findIndex((el) => {
        const box = el.getBoundingClientRect();
        return box.left > 420 && box.right < window.innerWidth - 120 && box.top > 120 && box.bottom < window.innerHeight - 160;
      }),
    );
    if (index < 0) fail('No feria pin in the middle of the map.');
    await pins.nth(index).hover();
    await visible(page.locator('.leaflet-tooltip.map-tooltip-wrap').filter({ hasText: /Hoy · \d\d:\d\d–\d\d:\d\d/ }), 'globo of a feria of today with its hours');
    dialog = await capas(page);
    await dialog.getByRole('switch', { name: UI.layerFerias }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('ferias'), 'Expected no ferias after turning it off');
    await page.keyboard.press('Escape');
    await gone(pins.first(), 'feria pins gone with the layer off');
    await gone(page.locator('[data-legend-symbol="feria-today"]'), 'legend rows gone with the layer off');
  }),
);

step('D17 desvíos con aviso oficial de un corte: las fichas nombran el aviso con su calle y su horario y llevan a su ficha, el mapa lo dibuja junto al desvío y la leyenda lo dice', () =>
  withSession({ url: '/?panel=avisos', detours: 'poda', officialNotices: 'fixtures', clock: PODA_SATURDAY }, async ({ page }) => {
    // El sábado 12-12-2026 a las 12:00 (official-notices.fixtures.ts): la poda de Abdón Cifuentes, de 09:00
    // a 16:00. Dos de los cuatro tramos que siguen son por ella (Sady Zañartu y la 60XL en Benjamín
    // Subercasseaux); O'Carrol y Andalién no (con las ferias de ODEPA de hoy, son por ferias de ese sábado),
    // y el de Brasil esq. Talcahuano ya terminó.
    const gps = page.locator('[data-service-notice="gps"]');
    await surfaceWith(page, /dejan su recorrido en 4 lugares\.\s*2 con aviso oficial\s/, 'summary that counts the detours with an official notice');
    const causes = await gps.locator(DATA.gpsCause).evaluateAll((els) => els.map((el) => el.getAttribute('data-gps-cause')));
    if (causes[0] !== 'aviso' || causes.filter((c) => c === 'aviso').length !== 1) fail(`Expected the summary to start with the label «aviso», found «${causes.join(' ')}».`);
    // El corte va también en su propia fila, antes (D18): las dos filas empiezan cerradas.
    await visible(page.locator('[data-service-notice="cortes-avisados"]'), 'row of the corte next to the GPS detours');
    if (!(await gps.evaluate((el) => (el as HTMLDetailsElement).open))) await gps.locator('summary').first().click();
    // En el detalle, cada uno con el aviso lo nombra en un enlace a su ficha, que abre otra pestaña.
    const links = gps.locator(`a${DATA.gpsNotice}`);
    await visible(links.first(), 'link to the official notice next to a GPS detour');
    if ((await links.count()) !== 2) fail(`Expected 2 detours with the official notice, found ${await links.count()}.`);
    for (const link of await links.all()) {
      const [href, target, rel, text] = await Promise.all([link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel'), link.innerText()]);
      if (href !== PODA_NOTICE.url) fail(`The official notice links to ${href}, expected its page ${PODA_NOTICE.url}.`);
      if (target !== '_blank' || !/\bnoopener\b/.test(rel ?? '') || !/\bnoreferrer\b/.test(rel ?? '')) fail(`The official notice link opens with target=${target} rel=${rel}.`);
      if (!/^Aviso oficial · Abdón Cifuentes · 09:00–16:00/.test(text.trim())) fail(`The official notice says «${text.trim()}».`);
    }
    await visible(gps.getByRole('link', { name: /^Aviso oficial · Abdón Cifuentes · 09:00–16:00 \(abre en otra pestaña\)$/ }).first(), 'the link says it opens another tab');
    // «Puede no haber aviso oficial» nunca junto al aviso.
    const both = await gps.locator('[data-gps-detour="active"]').evaluateAll((sections) =>
      sections.filter((el) => el.querySelector('[data-gps-notice]') && el.querySelector('[data-gps-new]')).length,
    );
    if (both > 0) fail(`${both} detours say both the official notice and that there may be none.`);
    // El mapa dibuja el aviso una vez, aunque sea de dos tramos, y la leyenda lo dice.
    await waitForDetourMap(page, (map) => map.drawings >= 4 && map.notices === 1, 'GPS detours with their official notice on the map');
    const legend = page.getByRole('region', { name: UI.legendRegion }).getByRole('button', { name: UI.legendToggle });
    if ((await legend.getAttribute('aria-expanded')) !== 'true') await legend.click();
    await visible(page.locator('[data-legend-symbol="detour-notice"]').filter({ hasText: 'Aviso oficial' }), 'legend row for the official notice next to a detour');

    // La ficha del paradero: el aviso en vez de «Puede no haber aviso oficial».
    await goto(page, '/?stop=gtfs-stop-39537');
    await surfaceWith(page, /(No pasan|Pasan menos micros) por aquí\s+desde [^\n]*\d\d:\d\d/, 'stop with a GPS detour by the official notice');
    const stopDetour = page.locator('[data-stop-detour]');
    await visible(stopDetour.locator(`a${DATA.gpsNotice}`).filter({ hasText: 'Aviso oficial · Abdón Cifuentes · 09:00–16:00' }), 'the stop sheet links the official notice');
    if (/puede no haber aviso oficial/i.test(await stopDetour.innerText())) fail('The stop sheet of a detour with an official notice says there may be none.');
    await waitForDetourMap(page, (map) => map.drawings >= 1 && map.notices === 1, 'the stop sheet draws its detour with the official notice');
    // Siguen siendo novedad: el chip los cuenta, con el corte (dos filas en la ficha de avisos).
    await visible(page.locator('[data-service-notice-chip="2"]').filter({ hasText: /^2 avisos$/ }), 'notices chip with the corte and the detours by it');
    // La nota del corte no se repite donde el desvío del GPS ya lleva su etiqueta.
    if ((await stopDetour.locator('[data-official-corte]').count()) > 0) fail('The stop sheet repeats the corte next to the GPS detour tagged with it.');
    // La de la línea: la 60XL deja su recorrido por la poda en los dos sentidos.
    await goto(page, '/?route=60XL');
    await visible(page.locator(`[data-route-detour] a${DATA.gpsNotice}`).first(), 'the 60XL sheet links the official notice');
    if (/puede no haber aviso oficial/i.test(await page.locator('[data-route-detour]').innerText())) fail('The 60XL sheet says there may be no official notice.');
    if ((await page.locator('[data-route-detour] [data-official-corte]').count()) > 0) fail('The 60XL sheet repeats the corte next to its GPS detours.');
  }),
);

step('D18 cortes avisados de hoy sin desvío del GPS: el chip los cuenta, la ficha de avisos los lista con sus líneas, el mapa los dibuja solos y las fichas de la línea y del paradero los dicen', () =>
  withSession({ url: '/', officialNotices: 'fixtures', clock: PODA_SATURDAY }, async ({ page }) => {
    // El sábado 12-12-2026 a las 12:00, la poda de Abdón Cifuentes (de 09:00 a 16:00), sin desvíos del GPS:
    // pasan por ella 7 líneas (las 6 que el GPS vio desviarse ese día y la 60ZM).
    const chip = page.locator('[data-service-notice-chip="1"]').filter({ hasText: /^Corte avisado$/ });
    await visible(chip, 'notices chip counting the corte');
    await chip.click();
    const row = page.locator('[data-service-notice="cortes-avisados"]');
    await surfaceWith(page, /Corte avisado\s+7 líneas pasan por el corte\./, 'cortes row with how many lines pass');
    // Una sola fila: abierta. La etiqueta del aviso lleva a su ficha.
    const corte = row.locator('[data-official-corte="soon"]');
    await visible(corte.filter({ hasText: /^Trabajos en la calle\s*Concepción/ }), 'what the corte is and where');
    const link = corte.getByRole('link', { name: /^Aviso oficial · Abdón Cifuentes · 09:00–16:00 \(abre en otra pestaña\)$/ });
    await visible(link, 'link to the official notice of the corte');
    if ((await link.getAttribute('href')) !== PODA_NOTICE.url) fail(`The corte links to ${await link.getAttribute('href')}, expected ${PODA_NOTICE.url}.`);
    const lines = await corte.getByRole('button', { name: /^Abrir la línea / }).count();
    if (lines !== 7) fail(`Expected the 7 lines that pass by the corte, found ${lines}.`);
    // El mapa lo dibuja solo, sin desvío, y la leyenda dice lo que hay: el aviso, no paraderos por donde no pasan.
    await waitForDetourMap(page, (map) => map.drawings === 1 && map.notices === 1 && map.stops === 0, 'the corte alone on the map');
    const legend = page.getByRole('region', { name: UI.legendRegion }).getByRole('button', { name: UI.legendToggle });
    if ((await legend.getAttribute('aria-expanded')) !== 'true') await legend.click();
    await visible(page.locator('[data-legend-symbol="detour-notice"]').filter({ hasText: 'Aviso oficial' }), 'legend row for the corte');
    const detourRows = await page.locator('[data-legend-symbol="detour-stop"], [data-legend-symbol="detour-skipped"]').count();
    if (detourRows > 0) fail(`The legend shows ${detourRows} detour rows with only a corte on the map.`);
    if ((await legend.getAttribute('aria-expanded')) === 'true') await legend.click();
    // «Ver en el mapa» acerca el mapa al corte y lo deja a la vista.
    const zoom = await showDetourOnMap(page, corte.locator(DATA.detourShow));
    if (!(zoom.after >= zoom.before + 1)) fail(`«Ver en el mapa» left the map at zoom ${zoom.after} (it was ${zoom.before}).`);
    if ((await detourPixelsInView(page)) === 0) fail('After «Ver en el mapa» the corte is not in view.');
    // La ficha de una línea que pasa por él lo dice y lo dibuja; la de una que no, nada.
    await goto(page, '/?route=43JT');
    const routeNote = page.locator('[data-route-detour] [data-official-corte]');
    await visible(routeNote.filter({ hasText: 'Corte avisado en su recorrido' }), 'the 43JT sheet tells the corte');
    await visible(routeNote.getByRole('link', { name: /^Aviso oficial · Abdón Cifuentes/ }), 'the 43JT sheet links the official notice');
    await waitForDetourMap(page, (map) => map.notices === 1, 'the route sheet draws its corte');
    await goto(page, '/?route=30QE');
    await surfaceWith(page, /30Q\/E/, 'a route that does not pass by the corte');
    if ((await page.locator('[data-official-corte]').count()) > 0) fail('The 30QE sheet tells a corte it does not pass by.');
    // La de un paradero cerca: qué líneas de aquí pasan por el corte.
    await goto(page, '/?stop=gtfs-stop-39537');
    const stopNote = page.locator('[data-stop-detour] [data-official-corte]');
    await visible(stopNote.filter({ hasText: 'Corte avisado cerca' }), 'the stop sheet tells the corte nearby');
    const stopLines = await stopNote.getByRole('button', { name: /^Abrir la línea / }).count();
    if (stopLines !== 6) fail(`Expected the 6 lines of this stop that pass by the corte, found ${stopLines}.`);
    await waitForDetourMap(page, (map) => map.notices === 1, 'the stop sheet draws the corte nearby');
  }),
);

step('D19 avisos de X: el incendio que corta Manuel Rodríguez sale entre los cortes de hoy con el enlace a su post y desde cuándo, y un choque solo junto al taco de 21 de Mayo', () =>
  withSession({ url: '/', officialNotices: 'x', anomalies: 'fixtures', speeds: 'fixtures', clock: INCENDIO_MONDAY }, async ({ page }) => {
    // El lunes 21-12-2026 a las 11:30: el incendio de Chiguayante (@TTIBiobio, 10:58, sin hora de fin) y un choque en 21 de Mayo esq. Argomedo.
    const chip = page.locator('[data-service-notice-chip]');
    await visible(chip.filter({ hasText: /^3 avisos$/ }), 'notices chip with the corte, the tacos and the lines that do not pass');
    await chip.click();
    const row = surface(page).first().locator('[data-service-notice="cortes-avisados"]');
    await visible(row, 'cortes row');
    if ((await row.getAttribute('open')) == null) await row.locator('summary').click();
    // Uno solo: el choque no corta la calle.
    const cortes = row.locator('[data-official-corte]');
    await visible(cortes.filter({ hasText: /^Corte de tránsito\s*Chiguayante/ }), 'the fire as a corte in Chiguayante');
    if ((await cortes.count()) !== 1) fail(`Expected only the fire among the cortes, found ${await cortes.count()}.`);
    const link = cortes.getByRole('link', { name: /^Aviso oficial · Manuel Rodríguez · desde las 10:58 \(abre en otra pestaña\)$/ });
    await visible(link, 'link to the post of the fire, since when');
    if ((await link.getAttribute('href')) !== INCENDIO_X_NOTICE.url) fail(`The corte links to ${await link.getAttribute('href')}, expected ${INCENDIO_X_NOTICE.url}.`);
    const lines = await cortes.getByRole('button', { name: /^Abrir la línea / }).count();
    if (lines === 0) fail('No line passes by the fire on Manuel Rodríguez.');
    // El choque va con el taco de 21 de Mayo, no con el de Paicaví.
    const tacos = surface(page).first().locator('[data-service-notice="tacos"]');
    if ((await tacos.getAttribute('open')) == null) await tacos.locator('summary').click();
    const choque = xChoqueNoticeFixture(Date.parse(INCENDIO_MONDAY));
    const tacoLink = tacos.locator(`[data-taco="39637>49318"] [data-taco-notice="${choque.id}"]`);
    await visible(tacoLink.filter({ hasText: /Aviso oficial\s*·?\s*21 de Mayo\s*·?\s*desde las 11:14/ }), 'the 21 de Mayo taco with the crash on X');
    if ((await tacoLink.getAttribute('href')) !== choque.url) fail(`The taco links to ${await tacoLink.getAttribute('href')}, expected ${choque.url}.`);
    if ((await tacos.locator('[data-taco="39615>39618"] [data-taco-notice]').count()) > 0) fail('The Paicaví taco has a notice that is not there.');
  }),
);

step('N1 ⌘K → ficha → recorrido → sentido → paradero; Atrás/Adelante', () =>
  withSession({ url: '/' }, async ({ page }) => {
    // "30Q" es la variante del sentido 0: abre el recorrido 30QE en ese sentido.
    await pickFromPalette(page, '30Q', /^\s*30Q(?!\/)/);
    await surfaceWith(page, /30Q\/E/, 'route sheet 30Q/E');
    await waitForUrl(page, (u) => param(u, 'route') === '30QE' && param(u, 'dir') === '0', 'Expected the variant 30Q to open dir=0');
    await page.getByRole('tab', { name: UI.tabRoute }).click();
    await page.getByRole('group', { name: UI.direction }).getByRole('button', { name: /^30E/ }).click();
    await waitForUrl(
      page,
      (u) => param(u, 'route') === '30QE' && param(u, 'dir') === '1' && param(u, 'tab') === 'recorrido',
      'Expected ?route=30QE&dir=1&tab=recorrido',
    );
    await wait(1_500);
    const routeZoom = await mapZoom(page);
    // Un paradero del sentido 30E, por su nombre en la lista del recorrido.
    const stopId = ROUTE_30QE.directions?.[1]?.stopIds?.[3];
    const stopName = GTFS_STOPS.find((stop) => stop.id === stopId)?.name;
    if (!stopName) fail('30QE has no named stop in direction 1');
    await surface(page).getByRole('button', { name: new RegExp(stopName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click();
    await visible(page.getByRole('button', { name: 'Volver a 30Q/E' }), 'stop sheet with "← 30Q/E"');
    // El enlace del paradero es corto: solo su código, sin «gtfs-stop-».
    if (new URL(page.url()).searchParams.get('stop') !== stopLinkRef(stopId!)) fail(`Expected a short ?stop=${stopLinkRef(stopId!)} after tapping a stop, got ${page.url()}`);
    await wait(1_500);
    await page.goBack();
    await waitForUrl(
      page,
      (u) => param(u, 'route') === '30QE' && param(u, 'dir') === '1' && param(u, 'tab') === 'recorrido' && !u.searchParams.has('stop'),
      'Back returns to the route sheet with tab and direction',
    );
    await visible(page.getByRole('tab', { name: UI.tabRoute, selected: true }), 'Recorrido tab kept after Back');
    await wait(1_500);
    const restoredZoom = await mapZoom(page);
    if (Number.isFinite(routeZoom) && restoredZoom !== routeZoom) {
      fail(`Expected Back to restore the map zoom ${routeZoom}, got ${restoredZoom}`);
    }
    await page.goBack();
    await noSurface(page, 'second Back closes the route sheet');
    if (new URL(page.url()).origin !== BASE_URL || new URL(page.url()).search !== '') {
      fail(`Expected to stay on the visor at "/", got ${page.url()}`);
    }
    await page.goForward();
    await surfaceWith(page, /30Q\/E/, 'Forward re-opens the route sheet');
    await wait(1_500);
    const forwardZoom = await mapZoom(page);
    if (Number.isFinite(routeZoom) && forwardZoom !== routeZoom) {
      fail(`Expected Forward to restore the map zoom ${routeZoom}, got ${forwardZoom}`);
    }
  }),
);

step('N2 enlace directo: el primer Atrás cierra la ficha y queda en el visor', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await surfaceWith(page, /30Q\/E/, 'deep-linked route sheet');
    await page.goBack();
    await noSurface(page, 'first Back after a deep link');
    const url = new URL(page.url());
    if (url.origin !== BASE_URL || url.pathname !== '/') fail(`Expected to stay on the visor, got ${page.url()}`);
  }),
);

step('N3 Escape: cierra solo ⌘K; en un campo de texto no cierra la ficha', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await surfaceWith(page, /30Q\/E/, 'route sheet');
    await openPalette(page);
    await page.keyboard.press('Escape');
    await gone(page.getByPlaceholder(UI.searchPlaceholder), 'palette closed by Escape');
    await surfaceWith(page, /30Q\/E/, 'route sheet survives Escape on the palette');
    const search = page.getByRole('complementary', { name: UI.sidebar }).getByLabel('Buscar recorrido por número, empresa o destino');
    await search.click();
    await search.fill('10');
    await page.keyboard.press('Escape');
    await wait(500);
    await surfaceWith(page, /30Q\/E/, 'route sheet survives Escape in the sidebar search');
    // Un tooltip de ayuda (foco en una herramienta) no se queda con el Escape: un solo toque cierra la ficha.
    await tool(page, 'Planificador').focus();
    await visible(page.getByRole('tooltip').filter({ hasText: 'Planificador' }), 'tool hint tooltip');
    await page.keyboard.press('Escape');
    await noSurface(page, 'one Escape closes the sheet even with a hint tooltip open');
    await page.locator('.leaflet-container').focus();
    await page.keyboard.press('Escape');
    await noSurface(page, 'Escape on the map closes the sheet');
  }),
);

step('S20 ⌘K en el teléfono: pantalla completa, la lista al alto que queda y sin pie de atajos', () =>
  withSession({ url: '/', mobile: true, viewport: { width: 390, height: 664 } }, async ({ page }) => {
    await openPalette(page);
    const dialog = page.getByRole('dialog').filter({ has: page.locator('[cmdk-input]') });
    // Espera a que termine la animación de entrada (zoom-in-95) antes de medir.
    let rects = { dialog: '', listBottom: 0 };
    for (let i = 0; i < 20; i += 1) {
      rects = await dialog.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const list = el.querySelector('[cmdk-list]')?.getBoundingClientRect();
        return { dialog: [r.x, r.y, r.width, r.height].map(Math.round).join(','), listBottom: Math.round(list?.bottom ?? 0) };
      });
      if (rects.dialog === '0,0,390,664') break;
      await wait(100);
    }
    if (rects.dialog !== '0,0,390,664') fail(`Palette on a 390×664 phone is at ${rects.dialog} (expected the whole viewport 0,0,390,664).`);
    if (rects.listBottom < 660) fail(`Palette list ends at ${rects.listBottom} px on a 664 px phone: it should use the height left.`);
    if (await dialog.locator('kbd', { hasText: '↵' }).isVisible()) fail('Keyboard shortcuts footer is visible on a touch phone.');
    // Sin fondo que tocar, se sale con el botón de cerrar.
    await dialog.getByRole('button', { name: UI.searchClose }).click();
    await gone(page.getByPlaceholder(UI.searchPlaceholder), 'palette closed with its close button');
    // Con teclado (Tab desde el campo y Enter) también cierra, sin abrir el primer resultado.
    const input = await openPalette(page);
    await input.fill('30');
    await visible(page.locator('[cmdk-item]').first(), 'route results for "30"');
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
    if (focused !== 'Cerrar buscador') fail(`Tab from the palette input lands on "${focused}", not on the close button.`);
    await page.keyboard.press('Enter');
    await gone(page.getByPlaceholder(UI.searchPlaceholder), 'palette closed with Enter on its close button');
    await noSurface(page, 'Enter on the close button opens no result');
    if (new URL(page.url()).search) fail(`Enter on the close button changed the URL to ${page.url()}.`);
  }),
);

step('S21 ⌘K en escritorio: «Ctrl» fuera de Mac, cabecera sin cortar y «30» con la línea 30 primero', () =>
  withSession({ url: '/' }, async ({ page }) => {
    const button = page.getByRole('banner').getByRole('button', { name: UI.search, exact: true });
    await visible(button, 'header search button');
    const header = await button.evaluate((el) => {
      const text = [...el.querySelectorAll('span')].find((span) => !span.querySelector('kbd'));
      return {
        keys: [...el.querySelectorAll('kbd')].map((kbd) => kbd.textContent).join(' '),
        shortcuts: el.getAttribute('aria-keyshortcuts'),
        text: text?.textContent ?? '',
        cut: text ? text.scrollWidth > text.clientWidth : true,
      };
    });
    if (header.keys !== 'Ctrl K') fail(`Header shortcut on Linux reads "${header.keys}" (expected "Ctrl K").`);
    if (header.shortcuts !== 'Meta+K Control+K') fail(`Header button aria-keyshortcuts is "${header.shortcuts}".`);
    if (header.cut) fail(`Header search text "${header.text}" is cut at 1440 px.`);
    // El nombre del botón es el texto que se ve (WCAG 2.5.3): se dice lo que se lee.
    if (header.text !== 'Buscar recorrido o paradero') fail(`Header search text reads "${header.text}", not its accessible name.`);
    await page.locator('.leaflet-container').focus();
    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder(UI.searchPlaceholder);
    await visible(input, 'palette opened with Ctrl+K');
    await visible(page.getByRole('dialog').locator('kbd', { hasText: '↵' }), 'keyboard shortcuts footer on desktop');
    if (await page.getByRole('button', { name: UI.searchClose }).isVisible()) fail('Palette close button shows on desktop, where the backdrop closes it.');
    await input.fill('30');
    const items = page.locator('[cmdk-group]').filter({ has: page.locator('[cmdk-group-heading]', { hasText: 'Recorridos' }) }).locator('[cmdk-item]');
    await visible(items.first(), 'route results for "30"');
    const rows = await items.evaluateAll((els) =>
      els.map((el) => {
        const kind = el.lastElementChild as HTMLElement | null;
        return {
          text: el.textContent ?? '',
          kind: kind?.textContent ?? '',
          spacing: kind ? getComputedStyle(kind).letterSpacing : '',
        };
      }),
    );
    const firstFour = rows.slice(0, 4).map((row) => row.text);
    if (!firstFour.every((text) => /^30[A-Z]\/[A-Z]/.test(text))) fail(`First results for "30" are ${firstFour.join(' | ')} (expected the line 30 variants).`);
    const at302 = rows.findIndex((row) => row.text.startsWith('302'));
    if (at302 < 4) fail(`302 is result ${at302} for "30": it should come after the line 30.`);
    const row302 = rows[at302];
    if (row302.kind !== 'Interurbano' || row302.spacing !== 'normal') {
      fail(`302 in the palette is labelled "${row302.kind}" with letter-spacing ${row302.spacing} (expected "Interurbano", normal).`);
    }
  }),
);

step('S22 ⌘K en un teléfono horizontal: la paleta no pasa del borde de abajo', () =>
  withSession({ url: '/', mobile: true, viewport: { width: 844, height: 390 } }, async ({ page }) => {
    await openPalette(page);
    const dialog = page.getByRole('dialog').filter({ has: page.locator('[cmdk-input]') });
    // Espera a que termine la animación de entrada antes de medir.
    let box = { bottom: 0, listBottom: 0, scrolls: false };
    for (let i = 0; i < 20; i += 1) {
      const next = await dialog.evaluate((el) => {
        const list = el.querySelector<HTMLElement>('[cmdk-list]');
        return {
          bottom: Math.round(el.getBoundingClientRect().bottom),
          listBottom: Math.round(list?.getBoundingClientRect().bottom ?? 0),
          scrolls: !!list && list.scrollHeight > list.clientHeight,
        };
      });
      if (next.bottom === box.bottom) break;
      box = next;
      await wait(100);
    }
    if (box.bottom > 390 || box.listBottom > 390) fail(`Palette on an 844×390 phone ends at ${box.bottom} px (list ${box.listBottom} px), below the screen.`);
    if (!box.scrolls) fail('Palette list on an 844×390 phone does not scroll: it was not shortened to fit.');
  }),
);

// Todos los nombres «como en la micro» que puede llevar una insignia (routeLiveryName), más el del Biotrén.
const { routeLiveryName } = await import('../src/lib/route-labels.ts');
const LIVERIES = [
  ...new Map(
    [
      ['Biotrén'] as const,
      ...GTFS_BUS_ROUTES.map((r) => routeLiveryName({ code: r.ref, type: 'bus', operator: r.operator, network: r.network })),
    ]
      .filter((livery): livery is NonNullable<typeof livery> => !!livery)
      .map((livery) => [livery.join(' / '), livery] as const),
  ).values(),
];
/** El código más ancho que lleva una insignia con nombre (el de la línea con sus dos sentidos). */
const WIDEST_CODE = '42F/W';
/** Más ancha, en el teléfono el destino queda en pocas letras: se le da otro corte en LIVERY_LINES. */
const MAX_NAMED_BADGE_PX = 136;

/**
 * Pone cada nombre en una copia de la insignia real de `sample` (la letra y el
 * CSS del visor), con el código más ancho, y devuelve los que no quedan en sus
 * renglones, cambian el alto de la insignia o la hacen pasar de
 * MAX_NAMED_BADGE_PX, y la más ancha.
 */
async function liveriesThatDoNotFit(sample: Locator): Promise<{ wrong: string[]; widest: string }> {
  return sample.evaluate(
    async (badge, { liveries, code, maxWidth }) => {
      // Con la letra de respaldo (más ancha) mientras carga, la medida no sirve.
      await document.fonts.load('500 11px "Roboto Condensed"');
      await document.fonts.load('700 22px "Roboto Condensed"');
      const height = badge.getBoundingClientRect().height;
      const wrong: string[] = [];
      let widest = { name: '', width: 0 };
      for (const livery of liveries) {
        // Fuera de la lista: la columna de una lista se estiraría con la copia.
        const copy = badge.cloneNode(true) as HTMLElement;
        Object.assign(copy.style, { position: 'absolute', left: '0', top: '0', visibility: 'hidden' });
        (copy.firstElementChild as HTMLElement).textContent = code;
        const name = copy.querySelector<HTMLElement>('[data-line-name]') as HTMLElement;
        name.replaceChildren(
          ...livery.map((line, i) => {
            const span = document.createElement('span');
            span.textContent = (i > 0 ? ' ' : '') + line;
            return span;
          }),
        );
        document.body.append(copy);
        const lineHeight = parseFloat(getComputedStyle(name).lineHeight);
        const lines = Math.round(name.getBoundingClientRect().height / lineHeight);
        const box = copy.getBoundingClientRect();
        const label = livery.join(' / ');
        if (lines !== livery.length) wrong.push(`${label} (${lines} renglones, van ${livery.length})`);
        if (Math.abs(box.height - height) > 0.5) wrong.push(`${label} (alto ${box.height} px, no ${height})`);
        if (box.width > maxWidth) wrong.push(`${label} (${Math.round(box.width)} px de ancho con ${code})`);
        if (box.width > widest.width) widest = { name: label, width: Math.round(box.width) };
        copy.remove();
      }
      return { wrong, widest: `${widest.name} ${widest.width} px` };
    },
    { liveries: LIVERIES, code: WIDEST_CODE, maxWidth: MAX_NAMED_BADGE_PX },
  );
}

/** Ancho de cada insignia de una lista y dónde empieza el texto que la sigue: tienen que ser iguales en todas las filas. */
async function badgeColumns(badges: Locator): Promise<{ widths: number[]; textStarts: number[] }> {
  return badges.evaluateAll((list) => {
    const widths: number[] = [];
    const textStarts: number[] = [];
    for (const badge of list) {
      const box = badge.getBoundingClientRect();
      widths.push(Math.round(box.width));
      const next = badge.nextElementSibling;
      if (next) textStarts.push(Math.round(next.getBoundingClientRect().left));
    }
    return { widths, textStarts };
  });
}

function sameColumn(where: string, { widths, textStarts }: { widths: number[]; textStarts: number[] }): void {
  if (widths.length < 2) fail(`Expected several named badges in ${where}, got ${widths.length}.`);
  if (new Set(widths).size !== 1) fail(`Badges in ${where} are not all as wide as the widest: ${widths.join(', ')} px.`);
  if (new Set(textStarts).size !== 1) fail(`Text after the badges in ${where} does not start in one column: ${textStarts.join(', ')} px.`);
}

step('S23 insignia «como en la micro»: cada nombre en sus renglones y del mismo ancho en cada lista', async () => {
  if (LIVERIES.length < 30) fail(`Expected every line name, got ${LIVERIES.length}.`);
  for (const mobile of [false, true]) {
    // Las líneas del paradero van en «Más tarde», debajo de las llegadas en vivo (con lo plegado abierto).
    await withSession({ mobile, url: '/?stop=gtfs-stop-37477' }, async ({ page }) => {
      const where = `«Más tarde» (${mobile ? 'phone' : 'desktop'})`;
      await stopLines(page);
      const fold = page.locator('[data-stop-schedule] [data-later-lines][aria-expanded="false"]');
      if (await fold.count()) await fold.click();
      const badges = page.locator('[data-stop-schedule] [data-livery]');
      const named = badges.filter({ has: page.locator('[data-line-name]') }).first();
      await visible(named, `named badge in ${where}`);
      const { wrong, widest } = await liveriesThatDoNotFit(named);
      if (wrong.length) fail(`Line names that do not fit the badge (${mobile ? 'phone' : 'desktop'}): ${wrong.join(' | ')}`);
      if (!mobile) console.log(`    widest named badge: ${widest}`);
      sameColumn(where, await badgeColumns(badges));
    });
  }
  // En el buscador, las insignias de los recorridos van en las columnas del grupo.
  await withSession({ url: '/' }, async ({ page }) => {
    await openPalette(page);
    await page.getByPlaceholder(UI.searchPlaceholder).fill('Hualpén');
    const badges = page.locator('[cmdk-item] [data-livery]');
    await visible(badges.filter({ has: page.locator('[data-line-name]') }).first(), 'named badge in the palette');
    sameColumn('the palette', await badgeColumns(badges));
  });
});

step('N4 elegir origen/destino: barra en el punto que se elige, cancelar, cerrar, captura y paso a B', () =>
  withSession({ url: '/?lineas=30QE&micros=off' }, async ({ page }) => {
    await tool(page, 'Planificador').click();
    await page.getByRole('button', { name: UI.pickOrigin }).click();
    await visible(page.locator('[data-map-hint="pick"]').filter({ hasText: 'Toca el mapa para elegir el origen' }), 'origin pick banner');
    if (!(await page.locator('.leaflet-container.is-picking').count())) fail('Expected the crosshair (is-picking) while picking.');
    // El punto que se elige se marca con una barra, no solo con el fondo (1,1:1 sobre blanco).
    const marks = await page
      .locator('[data-planner-point]')
      .evaluateAll((rows) => rows.map((row) => `${row.getAttribute('data-planner-point')}:${getComputedStyle(row).boxShadow}`));
    if (!marks.some((m) => m.startsWith('a:') && /inset/.test(m)) || marks.some((m) => m.startsWith('b:') && /inset/.test(m))) {
      fail(`Expected only the origin row to carry the active bar: ${marks.join(' | ')}`);
    }
    await page.locator('.leaflet-container').focus();
    await page.keyboard.press('Escape');
    await gone(page.locator('[data-map-hint="pick"]').filter({ hasText: 'Toca el mapa para elegir' }), 'Escape cancels the pick');
    if (new URL(page.url()).searchParams.has('a')) fail('Escape while picking set a point.');
    await visible(page.getByRole('dialog', { name: UI_DIALOG.planner }), 'planner stays after cancelling the pick');
    // Elegir de nuevo y cerrar el planificador termina la elección.
    await page.getByRole('button', { name: UI.pickOrigin }).click();
    await page.getByRole('button', { name: UI.close }).first().click();
    await noSurface(page, 'planner closed with ×');
    await gone(page.locator('.leaflet-container.is-picking'), 'pick ends when the planner closes');
    await zoomOutForLines(page);
    const onLine = await linePoint(page, COLOR_30QE);
    await page.mouse.click(onLine.x, onLine.y);
    await surfaceWith(page, /30Q\/E/, 'map clicks select lines again after the pick ended');
    // En modo elegir, tocar una línea fija el punto y no abre nada; luego pasa a B.
    await tool(page, 'Planificador').click();
    await page.getByRole('button', { name: UI.pickOrigin }).click();
    const a = await linePoint(page, COLOR_30QE);
    await page.mouse.click(a.x, a.y);
    await waitForUrl(page, (u) => u.searchParams.has('a'), 'Expected a= after picking the origin');
    await visible(page.locator('[data-map-hint="pick"]').filter({ hasText: 'Toca el mapa para elegir el destino' }), 'pick moves to B');
    await visible(page.getByRole('dialog', { name: UI_DIALOG.planner }), 'still the planner after tapping a line in pick mode');
    const b = await emptyMapPoint(page, 0.35, 0.6);
    await page.mouse.click(b.x, b.y);
    await waitForUrl(page, (u) => u.searchParams.has('b'), 'Expected b= after picking the destination');
    await gone(page.locator('[data-map-hint="pick"]').filter({ hasText: 'Toca el mapa para elegir' }), 'pick ends after B');
    await gone(page.locator('.leaflet-container.is-picking'), 'crosshair gone after B');
  }),
);

step('N5 "Salir desde aquí": planificador con A y destino; Atrás en dos pasos', () =>
  withSession({ url: '/?stop=gtfs-stop-37477' }, async ({ page }) => {
    await page.getByRole('button', { name: UI.startHere }).click();
    await visible(page.getByRole('dialog', { name: UI_DIALOG.planner }), 'planner after "Salir desde aquí"');
    await waitForBody(page, /Cerca de/, 'origin shown as the nearest stop');
    await visible(page.locator('[data-map-hint="pick"]').filter({ hasText: 'Toca el mapa para elegir el destino' }), 'destination pick banner');
    await page.goBack();
    await gone(page.locator('[data-map-hint="pick"]').filter({ hasText: 'Toca el mapa para elegir' }), 'first Back ends the pick');
    await visible(page.getByRole('dialog', { name: UI_DIALOG.planner }), 'planner stays after the first Back');
    await page.goBack();
    await visible(page.locator(DATA.stopLines), 'second Back returns to the stop sheet');
  }),
);

step('N6 Capas no toca la selección; Escape y Atrás cierran solo Capas', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await surfaceWith(page, /30Q\/E/, 'route sheet');
    const dialog = await capas(page);
    if (param(new URL(page.url()), 'route') !== '30QE') fail('Opening Capas changed the route in the URL.');
    // Paraderos viene encendida: tocarla la apaga y el enlace lo dice.
    await dialog.getByRole('switch', { name: UI.layerStops }).click();
    await waitForUrl(page, (u) => param(u, 'paraderos') === '0', 'Expected paraderos=0');
    await surfaceWith(page, /30Q\/E/, 'route sheet stays while toggling a layer');
    await page.keyboard.press('Escape');
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Escape closes Capas');
    await surfaceWith(page, /30Q\/E/, 'route sheet stays after Escape on Capas');
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
    if (!focused?.startsWith('Capas del mapa')) fail(`Closing Capas should return focus to its button, focus is on ${focused}`);
    await capas(page);
    await page.goBack();
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Back closes Capas');
    await surfaceWith(page, /30Q\/E/, 'route sheet stays after Back on Capas');
    if (param(new URL(page.url()), 'paraderos') !== '0') fail('Back undid a layer toggle.');
    // Recargar con Capas abierta: Capas no vuelve y el primer Atrás no cae en la misma pantalla.
    await capas(page);
    await page.reload({ waitUntil: 'load' });
    await surfaceWith(page, /30Q\/E/, 'route sheet after reloading with Capas open');
    await wait(1_000);
    if ((await page.getByRole('dialog', { name: UI.layers }).count()) > 0) fail('Capas came back after a reload.');
    await page.goBack();
    await noSurface(page, 'first Back after reloading with Capas open closes the sheet');
  }),
);

step('N7 "Operando ahora" de noche: foco, aviso, catálogo vacío y conteos', () =>
  withSession({ clock: NIGHT, url: `/?route=30QE&activos=1&${BIOTREN_AND_INTERURBANS}` }, async ({ page }) => {
    await surfaceWith(page, /Fuera de horario ahora/, 'route sheet says it is out of service');
    const chip = page.locator('[data-map-hint="operating"]');
    await visible(chip.filter({ hasText: /Operando ahora · \d+ líneas? ocultas?/ }), 'operating filter chip');
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    await visible(sidebar.getByRole('button', { name: 'Quitar filtro' }), 'sidebar empty catalog offers "Quitar filtro"');
    // «N en el mapa» las cuenta aunque no se dibujen, y apretado las lista (L1 incluida).
    const onMap = sidebar.locator('section[aria-label="En el mapa"]');
    await visible(onMap.filter({ hasText: /\d+ fuera de horario\s*$/ }), '"En el mapa" says how many are out of service');
    await onMap.getByRole('button', { name: /^\d+ en el mapa$/ }).click();
    await visible(sidebar.getByRole('button', { name: /^L1\b/ }).first(), '"N en el mapa" lists the hidden lines');
    await chip.getByRole('button', { name: UI.remove }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('activos'), 'Expected "Quitar" to clear activos=1');
  }),
);

step('N8 elegir el recorrido abierto otra vez no lo cierra', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await surfaceWith(page, /30Q\/E/, 'route sheet');
    const before = await page.evaluate(() => history.length);
    await pickFromPalette(page, '30QE', /30Q\/E/);
    await surfaceWith(page, /30Q\/E/, 'still open after choosing it again from ⌘K');
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    await sidebar.getByLabel('Buscar recorrido por número, empresa o destino').fill('30Q');
    await sidebar.getByRole('button', { name: /^30Q\/E/ }).first().click();
    await surfaceWith(page, /30Q\/E/, 'still open after choosing it again from the sidebar');
    const after = await page.evaluate(() => history.length);
    if (after !== before) fail(`Re-selecting pushed history entries (${before} → ${after}).`);
  }),
);

step('N9 líneas: elegir no agrega; operadores con Deshacer; quitar todo; recarga y wiki', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await surfaceWith(page, /30Q\/E/, 'route sheet');
    await visible(page.getByRole('button', { name: UI.addToMap }), 'sheet offers "Agregar al mapa"');
    if (new URL(page.url()).searchParams.has('lineas')) fail('Selecting a line added it to the map.');
    await menuTool(page, 'Operadores');
    const panel = page.getByRole('dialog', { name: /Operadores/ });
    await visible(panel, 'operators panel');
    const first = panel.locator('[data-operator]').first();
    if ((await first.getByRole('button', { name: /^Abrir la línea / }).count()) === 0) fail('An operator shows no line badges.');
    await first.getByRole('checkbox', { name: /^Ver los recorridos de/ }).click();
    await visible(page.locator('[data-map-notice]').filter({ hasText: /Agregados \d+/ }), 'notice "Agregados N"');
    await visible(panel, 'operators panel stays open');
    await waitForUrl(page, (u) => u.searchParams.has('lineas'), 'Expected lineas= after adding an operator');
    await page.locator('[data-map-notice]').getByRole('button', { name: 'Deshacer' }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('lineas'), 'Expected Deshacer to go back to no lines');
    // El panel quedó encima de la ficha: Atrás vuelve a ella y "Agregar al mapa" la suma.
    await page.goBack();
    await surfaceWith(page, /30Q\/E/, 'route sheet after Back from the operators panel');
    await page.getByRole('button', { name: UI.addToMap }).click();
    await waitForUrl(page, (u) => (param(u, 'lineas') ?? '').includes('30QE'), 'Expected 30QE in lineas=');
    await page.reload({ waitUntil: 'load' });
    await waitForUrl(page, (u) => (param(u, 'lineas') ?? '').includes('30QE'), 'lineas= survives a reload');
    await page.goto(`${BASE_URL}/wiki`, { waitUntil: 'load' });
    await page.goBack({ waitUntil: 'load' });
    await waitForUrl(page, (u) => (param(u, 'lineas') ?? '').includes('30QE'), 'lineas= survives a round trip to the wiki');
    await page.getByRole('button', { name: 'Quitar todo' }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('lineas'), 'Expected "Quitar todo" to drop lineas=');
  }),
);

step('FV1 favoritos: estrella en la ficha de línea y de paradero, «Favoritos» en la barra y el buscador, recarga, «Quitar todos» con Deshacer y nada en la URL', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await surfaceWith(page, /30Q\/E/, 'route sheet');
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    const favorites = sidebar.locator('section[data-favorites]');
    if ((await favorites.count()) > 0) fail('«Favoritos» shows in the sidebar with no favorites.');
    await surface(page).getByRole('button', { name: UI.favoriteSave }).click();
    await visible(surface(page).getByRole('button', { name: UI.favoriteRemove }), 'route star saved');
    await goto(page, '/?stop=gtfs-stop-37477');
    await surface(page).getByRole('button', { name: UI.favoriteSave }).click();
    await visible(surface(page).getByRole('button', { name: UI.favoriteRemove }), 'stop star saved');
    // Siguen tras recargar, en la barra (la línea con su casilla, el paradero con su código).
    await page.reload({ waitUntil: 'load' });
    await visible(favorites.locator('li').filter({ hasText: /30Q\/E/ }), 'favorite line in the sidebar after a reload');
    await visible(favorites.locator('li').filter({ hasText: /37477/ }), 'favorite stop in the sidebar after a reload');
    // Sin escribir nada, el buscador los pone primero.
    await openPalette(page);
    const group = page.locator('[data-palette-favorites]');
    await visible(group.locator('[cmdk-item]').filter({ hasText: /30Q\/E/ }), 'favorite line in the palette');
    await visible(group.locator('[cmdk-item]').filter({ hasText: /37477/ }), 'favorite stop in the palette');
    await page.keyboard.press('Escape');
    // Un favorito no es una línea en el mapa ni va a la URL.
    const url = new URL(page.url());
    if (url.searchParams.has('lineas')) fail('Saving a line as favorite added it to the map.');
    if (/37477.*37477|30QE/.test(url.search)) fail(`Favorites leaked into the URL: ${url.search}`);
    await favorites.getByRole('button', { name: 'Quitar todos' }).click();
    await gone(favorites, '«Favoritos» after «Quitar todos»');
    if ((await page.evaluate(() => localStorage.getItem('conce.favoritos'))) !== null) fail('«Quitar todos» left favorites in localStorage.');
    await page.locator('[data-map-notice]').getByRole('button', { name: 'Deshacer' }).click();
    await visible(favorites.locator('li').filter({ hasText: /30Q\/E/ }), '«Favoritos» back after Deshacer');
    const stored = (await page.evaluate(() => localStorage.getItem('conce.favoritos'))) ?? '';
    if (!stored.includes('30QE') || !stored.includes('gtfs-stop-37477')) fail(`Deshacer did not store the favorites again: ${stored}`);
  }),
);

step('FV2 recientes: el buscador sin escribir muestra lo abierto, el último primero, y nada queda al recargar ni en el equipo', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await surfaceWith(page, /30Q\/E/, 'route sheet');
    await pickFromPalette(page, '37477', /37477/);
    await surfaceWith(page, /37477/, 'stop sheet from the palette');
    await openPalette(page);
    const recents = page.locator('[data-palette-recents] [cmdk-item]');
    await visible(recents.first(), '«Recientes» in the palette');
    const rows = await recents.allInnerTexts();
    if (rows.length !== 2 || !/37477/.test(rows[0]) || !/30Q\/E/.test(rows[1])) fail(`«Recientes» should be the stop, then the line: ${JSON.stringify(rows)}`);
    await page.keyboard.press('Escape');
    const stored = await page.evaluate(() => Object.keys(localStorage).map((k) => `${k}=${localStorage.getItem(k)}`).join(' '));
    if (/37477|30QE/.test(stored)) fail(`Recents leaked into localStorage: ${stored}`);
    await page.reload({ waitUntil: 'load' });
    await surfaceWith(page, /37477/, 'stop sheet after a reload');
    await openPalette(page);
    // Recargar los borra; la ficha abierta (de la URL) vuelve a ser la única.
    const after = await page.locator('[data-palette-recents] [cmdk-item]').allInnerTexts();
    if (after.length !== 1 || !/37477/.test(after[0])) fail(`After a reload «Recientes» should only have the open stop: ${JSON.stringify(after)}`);
  }),
);

/**
 * A y B sobre dos paraderos de un sentido del GTFS (índices; negativos desde
 * el final), y la URL del planificador con solo esa línea en el mapa.
 */
function plannerTrip(route: ReturnType<typeof byRef>, directionId: 0 | 1, from: number, to: number) {
  const ids = route.directions?.find((d) => d.directionId === directionId)?.stopIds ?? [];
  const stopAt = (index: number) => {
    const stop = GTFS_STOPS.find((s) => s.id === ids.at(index));
    if (!stop?.name) throw new Error(`${route.ref} has no named stop ${index} in direction ${directionId}`);
    return stop;
  };
  const [board, alight] = [stopAt(from), stopAt(to)];
  const point = (stop: typeof board) => `${stop.lat.toFixed(5)},${stop.lng.toFixed(5)}`;
  return { board, alight, url: `/?panel=planificador&lineas=${route.ref}&a=${point(board)}&b=${point(alight)}` };
}

step('N10 resultado de una herramienta: ficha con "←" y vuelta con el estado intacto', () =>
  withSession({}, async ({ page }) => {
    await goto(page, plannerTrip(ROUTE_30QE, 0, 3, -4).url);
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await visible(planner, 'planner from the URL');
    await planner.locator(DATA.plannerTrip).first().getByRole('button').first().click();
    await planner.getByRole('button', { name: UI.plannerRouteSheet }).click();
    await visible(page.getByRole('button', { name: UI.backToPlanner }), 'route sheet with "← Planificador"');
    await page.getByRole('button', { name: UI.backToPlanner }).click();
    await visible(planner.locator(DATA.plannerTrip).first(), 'planner results intact after Back');
    if (!new URL(page.url()).searchParams.has('a')) fail('Planner points lost after Back.');

    await menuTool(page, 'Calidad de datos');
    const quality = page.getByRole('dialog', { name: UI_DIALOG.dataQuality });
    await visible(quality, 'quality panel');
    const result = quality.getByRole('button', { name: /^Ver la ficha del recorrido/ }).first();
    await result.click();
    await visible(page.getByRole('button', { name: 'Volver a Calidad de datos' }), 'route sheet with "← Calidad de datos"');
    await page.goBack();
    await visible(quality, 'quality panel after Back');

    // El formulario del fondo de pantalla sobrevive a cerrarlo y abrirlo.
    await menuTool(page, 'Fondo de pantalla');
    await page.getByRole('button', { name: /Editorial/ }).click();
    await page.getByRole('button', { name: UI.close }).first().click();
    await menuTool(page, 'Fondo de pantalla');
    await visible(page.getByRole('button', { name: /Editorial/, pressed: true }), 'wallpaper form kept after reopening');
  }),
);

step('N15 planificador: sentido y destino, pase sin minutos si el GPS no midió, ver el paradero con Atrás; la 201 un martes', async () => {
  const trip = plannerTrip(ROUTE_30QE, 0, 3, -4);
  const outbound = ROUTE_30QE.directions?.find((d) => d.directionId === 0);
  await withSession({ url: trip.url }, async ({ page }) => {
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await visible(planner, 'planner from the URL');
    const row = planner.locator(DATA.plannerTrip).first();
    await visible(row, 'a trip for 30Q/E');
    // El sentido 0 de la 30QE: su letrero, «a <destino>»; nada de «A 0 m · B 0 m».
    const direction = await row.getAttribute('data-planner-direction');
    if (!direction?.endsWith('#0')) fail(`Expected the trip on direction 0, got ${direction}`);
    const rowText = (await row.innerText()).replace(/\s+/g, ' ');
    if (outbound?.variant && !rowText.includes(outbound.variant)) fail(`Trip row lacks the direction badge ${outbound.variant}: ${rowText}`);
    if (!rowText.includes(`a ${outbound?.destination}`)) fail(`Trip row lacks «a ${outbound?.destination}»: ${rowText}`);
    if (!/(\d+ m a pie|\d+,\d km a pie|sin caminar) ?\d+ paradas/.test(rowText)) fail(`Trip row lacks the walk and stops: ${rowText}`);
    if ((await row.locator(DATA.plannerBar).count()) > 0) fail('A trip without GPS minutes draws a time bar.');
    if (/A \d+ m · B \d+ m/.test(rowText)) fail(`Trip row still reads like the old match: ${rowText}`);

    const toggle = row.getByRole('button').first();
    if ((await toggle.getAttribute('aria-expanded')) !== 'false') fail('The pass should start closed.');
    await toggle.click();
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') fail('Expected aria-expanded=true on the open pass.');
    const pass = planner.locator(DATA.plannerPass);
    await visible(pass, 'trip pass');
    // El paso a paso, de A a B.
    const steps = await pass.locator(DATA.plannerStep).evaluateAll((els) => els.map((el) => el.getAttribute('data-step')));
    if (steps.join(' ') !== 'start walk board ride alight walk end' && steps.join(' ') !== 'start board ride alight end') {
      fail(`Unexpected steps for a trip without GPS minutes: ${steps.join(' ')}`);
    }
    // Un pasaje con su monto lo dice la fila de la opción: el pase no lo repite.
    await visible(planner.locator(DATA.plannerTrip).first().locator('[data-planner-fare]'), 'fare in the option row');
    if ((await pass.locator('dt').count()) > 0) fail('The pass repeats the fare of its row.');
    await visible(pass.locator(DATA.plannerNext).filter({ hasText: /según el programa/ }), 'next pass labelled with its source');
    const passText = (await pass.innerText()).replace(/\s+/g, ' ');
    if (!passText.includes(trip.board.name) || !passText.includes(trip.alight.name)) fail(`Pass lacks the stops: ${passText}`);
    // Sin medición del GPS: ni cifras de salidas ni minutos en micro (los de la caminata sí).
    if (/salidas|de viaje|en micro|\d+ min(?! a pie| desde A| hasta B)/.test(passText.replace(/cada ~\d+ min/, ''))) {
      fail(`The urban pass shows departure counts or travel minutes: ${passText}`);
    }
    // A y B en los mismos paraderos: «junto a A», sin «0 m».
    if (!passText.includes('junto a A') || !passText.includes('junto a B') || /\b0 m\b/.test(passText)) {
      fail(`The pass should say the stops are at A and B: ${passText}`);
    }

    // «Sube en …» abre la ficha del paradero con push; Atrás vuelve al pase abierto.
    await pass.getByRole('button', { name: `Sube en ${trip.board.name}: ver el paradero`, exact: true }).click();
    await waitForUrl(page, (u) => param(u, 'stop') === trip.board.id, `Expected ?stop=${trip.board.id}`);
    await visible(page.locator(DATA.stopLines), 'stop sheet from the pass');
    await page.goBack();
    await visible(planner, 'planner after Back');
    await visible(planner.locator(DATA.plannerPass), 'the pass is still open after Back');
    if ((await planner.locator(DATA.plannerTrip).first().getAttribute('data-planner-direction')) !== direction) {
      fail('Back did not return to the same results.');
    }

    // «Ir»: en el computador el planificador sigue abierto y el pase marca la subida como lo de ahora.
    await planner.locator(DATA.plannerPass).getByRole('button', { name: 'Ir paso a paso', exact: true }).click();
    await visible(planner.getByRole('button', { name: 'Terminar el viaje paso a paso' }), '«Terminar» in the pass');
    await visible(planner.locator(`${DATA.guideStep}[data-step="board"][data-guide-step="now"]`), 'the pass marks the boarding as now');
    // Al cerrar el planificador queda la isla de la subida y el viaje en el mapa.
    await page.getByRole('button', { name: UI.close }).first().click();
    const island = page.locator(DATA.guideIsland);
    await visible(island.filter({ hasText: `Espera en ${trip.board.name}` }), 'Ir island: wait at the boarding stop');
    await visible(page.locator('[data-planner-journey-line]').first(), 'the trip stays on the map with the planner closed');
    await island.getByRole('button', { name: 'Terminar' }).click();
    await gone(island, 'Ir island after ×');
  });

  // Martes 19-05-2026, día hábil: la 201 va por la lista del operador, y la espera dice qué salida se alcanza.
  const santaJuana = plannerTrip(byRef('201'), 0, 1, -3);
  await withSession({ url: santaJuana.url, clock: '2026-05-19T08:00:00-04:00', playwrightClock: true }, async ({ page }) => {
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await planner.locator(DATA.plannerTrip).first().getByRole('button').first().click();
    await visible(
      planner.locator(DATA.plannerPass).getByText(/la salida de las \d\d:\d\d/),
      '201 wait up to its scheduled departure',
    );
    // Con horario no va «Próxima» desde ahora: puede irse antes de llegar al paradero.
    if ((await planner.locator(DATA.plannerNext).count()) > 0) fail('The 201 pass repeats «Próxima» next to its scheduled departure.');
  });
});

// Un viaje corto de la 30QE (de su cuarto paradero al decimotercero) y la ubicación simulada que va por él, en el teléfono.
step('N15c «Ir» paso a paso: espera en la subida, cuenta las paradas con tu ubicación, avisa una vez cerca de la bajada y termina en B, sin poner nada en la URL', () => {
  const trip = plannerTrip(ROUTE_30QE, 0, 3, 12);
  const ids = ROUTE_30QE.directions?.find((d) => d.directionId === 0)?.stopIds ?? [];
  const stopAt = (index: number) => GTFS_STOPS.find((s) => s.id === ids.at(index))!;
  const between = (a: number, b: number, t: number) => ({
    latitude: stopAt(a).lat + (stopAt(b).lat - stopAt(a).lat) * t,
    longitude: stopAt(a).lng + (stopAt(b).lng - stopAt(a).lng) * t,
    accuracy: 12,
  });
  // Lejos del recorrido: todavía no se sube.
  return withSession({ mobile: true, geolocation: { latitude: trip.board.lat + 0.004, longitude: trip.board.lng + 0.004 } }, async ({ page }) => {
    await goto(page, trip.url);
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await planner.locator(DATA.plannerTrip).first().getByRole('button').first().click();
    await planner.locator(DATA.plannerPass).getByRole('button', { name: 'Ir paso a paso', exact: true }).click();
    // En el teléfono el planificador se cierra solo y queda el mapa con la isla.
    await gone(planner, 'planner after «Ir» on the phone');
    const island = page.locator(DATA.guideIsland);
    await visible(island.and(page.locator('[data-guide-stage="wait"]')).filter({ hasText: `Espera en ${trip.board.name}` }), 'Ir island: wait at the boarding stop');
    await visible(island.locator('[data-guide-live]'), 'Ir island: the micros that come (or how often)');
    // Sin «Cerca de ti»: la ubicación la encendió «Ir».
    if ((await page.locator(DATA.nearbyCard).count()) > 0) fail('«Cerca de ti» opened with «Ir».');
    const urlGoing = page.url();

    await page.context().setGeolocation(between(5, 6, 0.5));
    await visible(
      page.locator('[data-guide-stage="ride"][data-guide-island="going"]').filter({ hasText: `Bajas en ${trip.alight.name}` }).filter({ hasText: /faltan \d+ paradas · \d/ }),
      'Ir island counting the stops',
    );
    await page.context().setGeolocation(between(11, 12, 0.3));
    await visible(page.locator('[data-guide-island="near"]').filter({ hasText: 'Bájate en la próxima' }), 'Ir island: next stop is yours');
    if ((await island.getByRole('alert').innerText()) !== `Bajas pronto en ${trip.alight.name}`) fail('«Ir» did not announce the alighting once.');
    await page.context().setGeolocation({ latitude: trip.alight.lat, longitude: trip.alight.lng, accuracy: 12 });
    await visible(page.locator('[data-guide-island="arrived"]').filter({ hasText: `Llegaste a ${trip.alight.name}` }), 'Ir island: arrived');
    // B está en la bajada: después de «Llegaste» viene el fin y se va sola.
    await visible(page.locator('[data-guide-island="done"]').filter({ hasText: 'Llegaste a B' }), 'Ir island: at B', 15_000);
    await gone(island, 'Ir island after B', 15_000);
    // Nada del viaje ni de tu posición en la URL ni en el almacenamiento.
    if (page.url() !== urlGoing) fail(`«Ir» changed the URL: ${urlGoing} → ${page.url()}`);
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    if (/guide|ir paso|bajar|-36\.|-73\./i.test(stored)) fail(`The trip or the position was stored: ${stored}`);

    // Otra vez, y la × lo termina.
    await goto(page, trip.url);
    const again = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await again.locator(DATA.plannerTrip).first().getByRole('button').first().click();
    await again.locator(DATA.plannerPass).getByRole('button', { name: 'Ir paso a paso', exact: true }).click();
    await visible(island, 'Ir island again');
    await island.getByRole('button', { name: 'Terminar' }).click();
    await gone(island, 'Ir island after ×');
  });
});

step('N15b planificador con minutos del GPS: total, espera y trayecto por fila y en el pase, por «Tiempo» de la más rápida a la más lenta, sin el intervalo del programa, y «Sobre estos datos» con su artículo', () =>
  // La fuente en vivo sin micros: queda la espera media del GPS (con micros anunciadas, N21).
  withSession({ url: plannerTrip(ROUTE_30QE, 0, 3, -4).url.replace(/&lineas=[^&]+/, ''), travelTimes: 'fixtures', live: 'empty' }, async ({ page }) => {
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    const row = planner.locator(DATA.plannerTrip).first();
    await visible(row.locator(DATA.plannerTotal), 'total minutes on the first trip');
    const rowText = (await row.innerText()).replace(/\s+/g, ' ');
    // Cada cifra con su pictograma; el lector de pantalla oye qué es (a pie, espera, micro).
    if (!/(\d+ m a pie|\d+,\d km a pie|sin caminar) ?espera ~\d+ min ?micro \d+ min/.test(rowText)) fail(`Trip row lacks walk, wait and ride minutes: ${rowText}`);
    await visible(row.locator(DATA.plannerBar), 'time bar on a measured trip');
    // Una sola lista, con y sin cambios; por «Tiempo», de la más rápida a la más lenta (al abrir va la recomendada, N18).
    await planner.getByRole('combobox', { name: 'Ordenar por' }).selectOption({ label: 'Tiempo' });
    const totals = await planner.locator(DATA.plannerTotal).allInnerTexts();
    const firsts = totals.map((text) => Number(/^\d+/.exec(text)?.[0]));
    if (firsts.length < 2 || firsts.some((n, i) => !Number.isFinite(n) || (i > 0 && n < firsts[i - 1]))) {
      fail(`Options are not ordered by total time: ${totals.join(' | ')}`);
    }
    // De dónde salen los minutos va al pie, plegado: cerrado dice la medición; abierto, cómo se leen y el artículo.
    const about = planner.locator(DATA.plannerAbout);
    const summary = about.locator('summary');
    await visible(summary.filter({ hasText: /Sobre estos datos.*GPS de \d+ (día hábil|días hábiles|sábados?|domingos? o festivos?) · al \d{1,2} [a-z]{3} \d{4}/ }), '«Sobre estos datos» with the GPS measurement');
    await summary.click();
    await visible(about.locator(DATA.plannerTimesNote), 'note on where the minutes come from, in «Sobre estos datos»');
    const article = about.locator(DATA.plannerArticle);
    if ((await article.getAttribute('href')) !== '/wiki/como-calcula-el-planificador') fail(`«Sobre estos datos» does not link the article: ${await article.getAttribute('href')}`);
    await row.getByRole('button').first().click();
    const pass = planner.locator(DATA.plannerPass);
    // El total y el pasaje van en la fila de la opción, justo arriba: el pase no los repite.
    if ((await pass.locator('dt').count()) > 0) fail('The pass repeats the total or the fare of its row.');
    for (const step of ['board', 'wait', 'ride', 'alight']) await visible(pass.locator(`[data-step="${step}"]`).first(), `pass step «${step}»`);
    const passText = (await pass.innerText()).replace(/\s+/g, ' ');
    // De dónde salen los minutos lo dice «Sobre estos datos» (arriba), no cada paso.
    if (/según el GPS|en promedio a esta hora|un día normal y uno lento/.test(passText)) fail(`Pass repeats where the minutes come from: ${passText}`);
    // Con la espera medida, el intervalo del programa (que puede decir otra cosa) no se repite.
    if (/cada ~\d+ min según el programa/.test(passText)) fail(`Pass repeats the program interval next to the measured wait: ${passText}`);
    // Cada cuánto pasa, en un chip: una línea sola «cada», varias juntas en el mismo tramo «entre todas, cada».
    if (!/Espera ~\d+ min (entre todas, )?cada ~\d+ min/.test(passText)) fail(`Pass lacks the measured wait: ${passText}`);
    // Y el enlace de «Sobre estos datos» abre el artículo que lo explica entero.
    await article.click();
    await waitForBody(page, /Lo que se camina[\s\S]*Con «Ahora»: lo que pasa hoy/, 'planner article from «Sobre estos datos»');
  }),
);

step('N16 planificador sin líneas en el mapa: busca en todas sin «Mis líneas»; con líneas, solo en esas', () =>
  withSession({}, async ({ page }) => {
    // El visor abre sin líneas: buscar solo en las del mapa respondería siempre «Ninguno va».
    const trip = plannerTrip(ROUTE_30QE, 0, 3, -4);
    await goto(page, trip.url.replace(/&lineas=[^&]+/, ''));
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await visible(planner.locator(DATA.plannerTrip).first(), 'trips without lines on the map');
    await visible(planner.getByText(/\d+ opci(ón|ones) en todas las líneas/), 'pool is every line without lines on the map');
    const pool = planner.getByRole('combobox', { name: 'Buscar en' });
    if ((await pool.count()) > 0) fail('«Mis líneas» offered with no lines on the map.');
    // Con líneas elegidas busca en esas, y «Toda la red» amplía.
    await goto(page, trip.url);
    await visible(planner.getByText(/\d+ opci(ón|ones) en la única línea del mapa/), 'pool is the map line');
    await pool.selectOption({ label: 'Toda la red' });
    await visible(planner.getByText(/\d+ opci(ón|ones) en todas las líneas/), 'pool is every line after «Toda la red»');
    await pool.selectOption({ label: 'Mis líneas' });
    await visible(planner.getByText(/\d+ opci(ón|ones) en la única línea del mapa/), 'back to the map lines');
  }),
);

step('N17 planificador sin micro directa: lo dice y ofrece combinar, con dónde cambiar, cada pasaje y la caminata por calles', () =>
  withSession({}, async ({ page }) => {
    // De la plaza de Lota al Mall Plaza Trébol no hay directo: la 302 y la 304 pasan a unos 2 km a pie y
    // cambiar a otra en Concepción cuesta menos que esa caminata (cuánto se camina lo decide el costo; al Arco
    // de la UdeC, en cambio, la 302 va directo con 1,4 km a pie al final). Sin la espera medida de la 302, el
    // Biotrén después no se promete: un mal día se llegaría tarde a ese tren (src/lib/journeys.ts), así que
    // puede quedar una sola opción.
    await goto(page, '/?panel=planificador&a=-37.08800,-73.15700&b=-36.79390,-73.06670');
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await visible(planner.getByText(/Sin micro directa: con .*cambios?\./), 'no-direct notice that points to the options');
    if ((await planner.locator(DATA.plannerTrip).count()) > 0) fail('Direct trips listed from Lota to the Trébol.');
    const transfers = planner.locator(DATA.plannerTransfer);
    await visible(transfers.first(), 'combinations with changes');
    const first = transfers.first();
    const row = (await first.getByRole('button').first().innerText()).replace(/\s+/g, ' ');
    if (!/^30[24]/.test(row) || !/cambia en .+ (\d+ m|\d+,\d km) a pie ?\d+ paradas/.test(row)) fail(`Unexpected combination row: ${row}`);
    if ((await first.locator(DATA.plannerBar).count()) > 0) fail('An option without GPS minutes draws a time bar.');
    // Sin el GPS de la 302 la opción va sin minutos, y lo dice.
    if (!row.includes('sin medición')) fail(`A combination with the 302 shows minutes without GPS: ${row}`);
    await first.getByRole('button').first().click();
    const pass = first.locator(DATA.plannerPass);
    await visible(pass.locator('[data-step="change"], [data-step="board"]').nth(1), 'the pass says where to change');
    const text = (await pass.innerText()).replace(/\s+/g, ' ');
    // Cada pasaje junto a la insignia de su línea: «[302] según el tramo», «[41C] $580»; cuántos y sin transbordo, en chips.
    if (!/30[24] ?según el tramo .+ [23] pasajes ?sin transbordo/.test(text)) fail(`The combination pass does not say each fare: ${text}`);
    if (/\b\d+ min en micro|viaje de \d+ min/i.test(text)) fail(`The combination pass invents travel minutes: ${text}`);
    if (!/o ?30[34]/.test(text)) fail(`The 302/304 twin is not offered on the first leg: ${text}`);
    // Lo que se camina, por calles (el chunk de caminatas bajó al abrir el planificador): metros sin «~», que es la marca del estimado en recta.
    const steps = await pass.locator(DATA.plannerStep).evaluateAll((els) => els.map((el) => el.getAttribute('data-step')));
    const walks = await pass.locator('[data-step="walk"]').allInnerTexts();
    if (steps[1] !== 'walk' || steps.at(-2) !== 'walk' || walks.length < 2 || !walks.every((walk) => /^Camina (\d+ m|\d+,\d km)\s+\d+ min/.test(walk.trim()))) {
      fail(`The combination pass should say the walk by streets: ${steps.join(' ')} / ${walks.join(' | ')}`);
    }
  }),
);

step('N18 planificador: la recomendada primero con su razón, ordenar por tiempo, a pie, precio o cambios, el pasaje del tipo de pasajero y la opción abierta en el mapa, con la caminata por calles solo al pedirla', () =>
  withSession({ url: '/?panel=planificador&a=-36.72400,-73.11700&b=-36.82970,-73.03670', travelTimes: 'fixtures' }, async ({ page }) => {
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    const rows = planner.locator('[data-planner-journey]');
    await visible(rows.first(), 'options from Talcahuano to the UdeC');
    if ((await rows.count()) < 2) fail('Expected several options from Talcahuano to the UdeC.');
    const order = planner.getByRole('combobox', { name: 'Ordenar por' });
    const kind = planner.getByRole('combobox', { name: 'Pasaje de' });
    if ((await order.inputValue()) !== 'recomendada') fail(`The recommended order is not the default: ${await order.inputValue()}`);
    if ((await kind.inputValue()) !== 'adult') fail(`The adult fare is not the default: ${await kind.inputValue()}`);
    // Con dos opciones medidas o más, la recomendada va primero; si no es la más rápida, dice por qué en esa fila.
    const recommended = planner.locator(`${DATA.plannerLabel}[data-planner-label="recomendada"]`);
    await visible(rows.first().locator(`${DATA.plannerLabel}[data-planner-label="recomendada"]`), '«Recomendada» on the first option');
    if ((await recommended.count()) !== 1) fail(`Expected one «Recomendada», got ${await recommended.count()}.`);
    const why = planner.locator(DATA.plannerWhy);
    if ((await why.count()) > (await rows.first().locator(DATA.plannerWhy).count())) fail('The reason is on an option that is not the recommended one.');
    if ((await why.count()) > 0) {
      const reason = (await why.innerText()).replace(/\s+/g, ' ');
      // Diferencias con signo contra la más rápida: «contra la más rápida: +4 min −700 m a pie».
      if (!/^contra la más rápida: ?(\+\d+ min|mismo tiempo) ?\S.*/.test(reason)) fail(`Unexpected reason: ${reason}`);
    }
    // Cada etiqueta en una sola opción.
    const labels = await planner.locator(DATA.plannerLabel).evaluateAll((els) => els.map((el) => el.getAttribute('data-planner-label')));
    if (new Set(labels).size !== labels.length) fail(`A label is on more than one option: ${labels.join(', ')}`);
    // Por «Tiempo», la recomendada queda donde le toca y la primera es la que llega antes.
    await order.selectOption({ label: 'Tiempo' });
    const totals = (await planner.locator(DATA.plannerTotal).allInnerTexts()).map((text) => Number(/^\d+/.exec(text)?.[0]));
    if (totals.some((n, i) => !Number.isFinite(n) || (i > 0 && n < totals[i - 1]))) fail(`Options are not sorted by time: ${totals.join(' | ')}`);
    if ((await recommended.count()) !== 1) fail('«Recomendada» is lost when sorting by time.');
    const meters = async () =>
      (await rows.evaluateAll((els) => els.map((el) => (el.querySelector('button')?.innerText ?? '').replace(/\s+/g, ' ')))).map((text) => {
        const km = /(\d+),(\d) km a pie/.exec(text);
        if (km) return Number(km[1]) * 1000 + Number(km[2]) * 100;
        const m = /(\d+) m a pie/.exec(text);
        return m ? Number(m[1]) : /sin caminar/.test(text) ? 0 : NaN;
      });
    await order.selectOption({ label: 'A pie' });
    const walked = await meters();
    if (walked.some((n, i) => !Number.isFinite(n) || (i > 0 && n < walked[i - 1] - 100))) fail(`Options are not sorted by walking: ${walked.join(' | ')}`);
    const fares = async () =>
      rows.evaluateAll((els) =>
        els.map((el) => {
          const text = el.querySelector('[data-planner-fare]')?.textContent ?? '';
          return text ? Number(text.replace(/\D/g, '')) : null;
        }),
      );
    await order.selectOption({ label: 'Precio' });
    const adult = await fares();
    const known = adult.filter((n): n is number => n != null);
    if (known.length === 0 || known.some((n, i) => i > 0 && n < known[i - 1]) || adult.indexOf(null) >= 0 && adult.slice(adult.indexOf(null)).some((n) => n != null)) {
      fail(`Options are not sorted by fare: ${adult.join(' | ')}`);
    }
    await kind.selectOption({ label: 'Estudiante (TNE)' });
    const student = await fares();
    if (!student.some((n) => n === 190)) fail(`No urban option shows the TNE fare: ${student.join(' | ')}`);
    // La caminata por calles se pide a routing.openstreetmap.de solo al apretar su botón: aquí responde una calle de mentira.
    const routed: string[] = [];
    await page.route('https://routing.openstreetmap.de/**', (route) => {
      routed.push(route.request().url());
      const pair = /\/foot\/([^?]+)\?/.exec(route.request().url())?.[1] ?? '0,0;0,0';
      const [from, to] = pair.split(';').map((point) => point.split(',').map(Number));
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'Ok',
          routes: [{ geometry: { type: 'LineString', coordinates: [from, [from[0], to[1]], to] }, distance: 400, duration: 300 }],
        }),
      });
    });
    await rows.first().locator('button').first().click();
    // La opción abierta va dibujada en el mapa (sus micros, caminatas y paraderos) y se va al cerrarla.
    // (El panel del mapa no tiene tamaño: se espera que esté, no que se vea.)
    const drawn = page.locator(DATA.plannerJourneyMap);
    await drawn.waitFor({ state: 'attached', timeout: 10_000 }).catch(() => fail('The open option is not drawn on the map.'));
    const openKey = await rows.first().getAttribute('data-planner-journey');
    if ((await drawn.getAttribute('data-planner-journey-map')) !== openKey) fail(`The map draws another option than the open one (${openKey}).`);
    const walkOf = () => drawn.getAttribute('data-planner-journey-walk');
    if ((await walkOf()) !== 'recta') fail(`The walk is not drawn straight by default: ${await walkOf()}`);
    // De Talcahuano a la UdeC siempre se camina algo: el pase ofrece trazarlo.
    const trace = planner.locator(DATA.plannerWalkTrace);
    await visible(trace, '«Trazar la caminata por calles» in the open pass');
    if (routed.length > 0) fail(`The walk went to the router before asking: ${routed.join(' ')}`);
    const walkSteps = await planner.locator('[data-planner-pass] [data-step="walk"]').count();
    const tripZoom = await mapZoom(page);
    await trace.click();
    await page.waitForFunction(() => document.querySelector('[data-planner-journey-map]')?.getAttribute('data-planner-journey-walk') === 'calles', null, { timeout: 10_000 })
      .catch(async () => fail(`The walk is not drawn by streets after asking: ${await walkOf()} / ${await trace.getAttribute('data-planner-walk-trace')}`));
    if (routed.length !== walkSteps) fail(`Expected one route per walk (${walkSteps}), got ${routed.length}.`);
    if ((await trace.getAttribute('aria-pressed')) !== 'true') fail('The walk button is not pressed while the walk goes by streets.');
    // Trazada, el mapa se acerca al trecho más largo; cada «Camina …» lleva el mapa a su trecho.
    await page.waitForTimeout(1500);
    const tracedZoom = await mapZoom(page);
    if (!(tracedZoom > tripZoom)) fail(`The map does not come closer to the traced walk: ${tripZoom} → ${tracedZoom}`);
    await rows.first().locator('button').first().click();
    await rows.first().locator('button').first().click();
    await page.waitForTimeout(1500);
    await planner.locator('[data-planner-walk-step="0"]').click();
    await page.waitForTimeout(1500);
    const walkZoom = await mapZoom(page);
    if (!(walkZoom > tripZoom)) fail(`Tapping a walk step does not bring the map closer: ${tripZoom} → ${walkZoom}`);
    await trace.click();
    await page.waitForFunction(() => document.querySelector('[data-planner-journey-map]')?.getAttribute('data-planner-journey-walk') === 'recta', null, { timeout: 10_000 })
      .catch(() => fail('The walk does not go back to straight on the second tap.'));
    await trace.click();
    await page.waitForFunction(() => document.querySelector('[data-planner-journey-map]')?.getAttribute('data-planner-journey-walk') === 'calles', null, { timeout: 10_000 })
      .catch(() => fail('The traced walk does not come back on the third tap.'));
    if (routed.length !== walkSteps) fail(`The walk was asked again instead of reused: ${routed.length} requests.`);
    // El pasaje del estudiante: con monto, en la fila de la opción; sin monto publicado, el pase lo dice.
    const passFare = [
      ...(await rows.first().locator(DATA.plannerFare).allInnerTexts()),
      ...(await planner.locator(DATA.plannerPassFare).allInnerTexts()),
    ].join(' ').replace(/\s+/g, ' ');
    if (!/estudiante con TNE|\$190/.test(passFare)) fail(`The fare is not the student one: ${passFare}`);
    await rows.first().locator('button').first().click();
    await drawn.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => fail('The option stays on the map after its pass closes.'));
    await order.selectOption({ label: 'Cambios' });
    const firstIsDirect = (await rows.first().getAttribute('data-planner-match')) != null;
    if ((await planner.locator(DATA.plannerTrip).count()) > 0 && !firstIsDirect) fail('Sorted by changes, a direct option is not first.');
  }),
);

step('N19 planificador: escribir A y B (esquina y código de paradero) sin mandar lo escrito a ningún lado, e invertirlos', () =>
  withSession({ url: '/?panel=planificador' }, async ({ page }) => {
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    await visible(planner, 'planner');
    // Lo escrito se busca en el teléfono: ninguna consulta lo lleva.
    const leaks: string[] = [];
    page.on('request', (request) => {
      const url = decodeURIComponent(request.url()).toLowerCase();
      if (/barros|arana/.test(url) && !/\/(src|assets|node_modules|@fs|@id)\//.test(url)) leaks.push(request.url());
    });
    await planner.locator(DATA.plannerPointSearch('a')).click();
    const search = page.getByRole('dialog', { name: 'Buscar origen' });
    await visible(search, 'search dialog for A');
    await visible(search.getByRole('option', { name: /Mi ubicación/ }), '«Mi ubicación» without typing');
    await visible(search.getByRole('option', { name: /Elegir en el mapa/ }), '«Elegir en el mapa» without typing');
    await search.locator(DATA.pointSearchInput).fill('colo colo con barros arana');
    const corner = search.locator(DATA.pointHit('corner')).first();
    await visible(corner, 'a corner hit');
    const cornerText = (await corner.innerText()).replace(/\s+/g, ' ');
    if (!/Colo Colo esq\. Barros Arana Concepción/.test(cornerText)) fail(`Unexpected first corner: ${cornerText}`);
    await corner.click();
    // Con A y sin B, sigue con B.
    const searchB = page.getByRole('dialog', { name: 'Buscar destino' });
    await visible(searchB, 'search dialog for B after choosing A');
    await searchB.locator(DATA.pointSearchInput).fill('37477');
    const stop = searchB.locator(DATA.pointHit('stop')).first();
    await visible(stop, 'the stop by its code');
    if (!(await stop.innerText()).includes('37477')) fail(`The first stop is not 37477: ${await stop.innerText()}`);
    await stop.click();
    await gone(searchB, 'the search closes with both points');
    await waitForUrl(page, (u) => param(u, 'a') != null && param(u, 'b') != null, 'Expected a= and b= in the URL');
    const url = new URL(page.url());
    if (/barros|colo/i.test(url.search)) fail(`The typed text went to the URL: ${url.search}`);
    const rowA = planner.locator('[data-planner-point="a"]');
    const rowB = planner.locator('[data-planner-point="b"]');
    await visible(rowA.getByText('Colo Colo esq. Barros Arana, Concepción'), 'A named as the chosen corner');
    await visible(rowB.getByText(/O.Higgins esq\. Salas/), 'B named as the chosen stop');
    // Invertir: A y B cambian de lugar, con sus nombres.
    const [a, b] = [param(url, 'a'), param(url, 'b')];
    await planner.getByRole('button', { name: 'Invertir origen y destino' }).click();
    await waitForUrl(page, (u) => param(u, 'a') === b && param(u, 'b') === a, 'Expected A and B swapped in the URL');
    await visible(rowA.getByText(/O.Higgins esq\. Salas/), 'after swapping, A is the stop');
    await visible(rowB.getByText('Colo Colo esq. Barros Arana, Concepción'), 'after swapping, B is the corner');
    if (leaks.length > 0) fail(`The typed text left the browser: ${leaks.join(', ')}`);
  }),
);

step('N20 planificador: salir ahora, salir a las o llegar a las, con día y hora, sin que la hora vaya a la URL', () =>
  withSession({ url: '/?panel=planificador&a=-36.72400,-73.11700&b=-36.82970,-73.03670', travelTimes: 'fixtures' }, async ({ page }) => {
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    const rows = planner.locator('[data-planner-journey]');
    await visible(rows.first(), 'options from Talcahuano to the UdeC');
    const when = planner.getByRole('combobox', { name: 'Cuándo' });
    if ((await when.inputValue()) !== 'now') fail(`«Ahora» is not the default: ${await when.inputValue()}`);
    if ((await planner.locator(DATA.plannerWhenDay).count()) > 0) fail('«Ahora» should not show a day or a time.');
    // Lunes 08:30 (el reloj avanza): «Llegar a las» propone en una hora, al paso de 5 min; se pide 09:00.
    await when.selectOption({ label: 'Llegar a las' });
    const time = planner.locator(DATA.plannerWhenTime);
    await visible(time, 'the time field');
    if (!/^09:(30|35)$/.test(await time.inputValue())) fail(`Expected about 09:30 as the proposed arrival, got ${await time.inputValue()}`);
    await time.fill('09:00');
    await visible(rows.first().getByText(/sal a las \d\d:\d\d/), 'rows say when to leave');
    const leaves = (await rows.evaluateAll((els) => els.map((el) => (el.querySelector('button')?.innerText ?? '').replace(/\s+/g, ' '))))
      .map((text) => /sal a las (\d\d):(\d\d)/.exec(text))
      .filter((m): m is RegExpExecArray => m != null)
      .map((m) => Number(m[1]) * 60 + Number(m[2]));
    if (leaves.length === 0 || leaves.some((minute) => minute >= 9 * 60 || minute < 6 * 60)) fail(`Unexpected departure times for 09:00: ${leaves.join(', ')}`);
    await rows.first().locator('button').first().click();
    const arrive = planner.locator('[data-planner-pass-arrive]').first();
    await visible(arrive, 'the pass says when you arrive');
    const last = /(\d\d):(\d\d)$/.exec((await arrive.innerText()).trim());
    if (!last || Number(last[1]) * 60 + Number(last[2]) > 9 * 60) fail(`Arrives after 09:00 on a slow day: ${await arrive.innerText()}`);
    await visible(planner.locator('[data-planner-pass-leave]').first(), 'the pass says when to leave');
    // Mañana a las 02:00 no corre nada: lo dice y nombra las que irían directo.
    await when.selectOption({ label: 'Salir a las' });
    await planner.locator(DATA.plannerWhenDay).selectOption({ label: 'Mañana' });
    await time.fill('02:00');
    const none = planner.locator('[data-planner-none]');
    await visible(none, 'no options at 02:00');
    if (!/Directas de A a B:\s*[0-9A-Z]{2,5}\b[\s\S]*no corren? a esa hora/.test(await none.innerText())) {
      fail(`The direct lines that do not run at 02:00 are not shown: ${await none.innerText()}`);
    }
    // De vuelta a «Ahora»: sin día ni hora, y las filas sin reloj.
    await when.selectOption({ label: 'Salir ahora' });
    await visible(rows.first(), 'options again');
    if (/sal a las|llegas \d/.test(await rows.first().innerText())) fail('«Ahora» rows should not show clock times.');
    const keys = [...new URL(page.url()).searchParams.keys()].sort().join(',');
    if (keys !== 'a,b,panel') fail(`The chosen time went to the URL: ${page.url()}`);
  }),
);

step('N21 planificador en vivo: con «Ahora», la espera de las primeras es hasta la micro anunciada, con a lo más 3 paraderos consultados', () =>
  withSession(
    { url: '/?panel=planificador&a=-36.82854,-73.05890&b=-36.79191,-73.06989', travelTimes: 'fixtures', live: 'withBuses' },
    async ({ page, liveStops }) => {
      const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
      const rows = planner.locator('[data-planner-journey]');
      await visible(rows.first(), 'options from Plaza Perú to the north');
      // La 30Q con GPS a 4 min (ejemplo de la fuente): se alcanza caminando desde A.
      const liveRow = rows.filter({ has: page.locator(DATA.plannerLive) }).first();
      await visible(liveRow, 'an option waiting for the announced bus');
      const label = await liveRow.locator(DATA.plannerLive).innerText();
      if (!/30Q\s*pasa en \d+ min/.test(label)) fail(`Unexpected live label: ${label}`);
      if (new Set(liveStops).size > 3 || liveStops.length > 3) fail(`The planner asked for too many stops: ${liveStops.join(', ')}`);
      await liveRow.locator('button').first().click();
      const passLive = planner.locator(DATA.plannerPassLive).first();
      await visible(passLive, 'the pass says the bus is announced live');
      if (!/30Q\s*pasa en \d+ min/.test(await passLive.innerText())) fail(`Unexpected live wait: ${await passLive.innerText()}`);
      if ((await planner.locator('[data-planner-next]').count()) > 0) fail('With a live bus, the pass should not repeat the program’s next pass.');
      // Con otra hora no hay nada en vivo.
      await planner.getByRole('combobox', { name: 'Cuándo' }).selectOption({ label: 'Salir a las' });
      await visible(rows.first().getByText(/llegas \d\d:\d\d/), 'rows with a clock');
      if ((await planner.locator(DATA.plannerLive).count()) > 0) fail('«Salir a las» should not use live arrivals.');
    },
  ),
);

step('N21b planificador en vivo: con la medición del error de la app, los minutos de la micro anunciada se corrigen', () =>
  withSession(
    { url: '/?panel=planificador&a=-36.82854,-73.05890&b=-36.79191,-73.06989', travelTimes: 'fixtures', live: 'withBuses', appError: 'fixtures' },
    async ({ page }) => {
      const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
      const rows = planner.locator('[data-planner-journey]');
      await visible(rows.first(), 'options from Plaza Perú to the north');
      // La 30Q que la app anuncia a 4 min: a esa hora y plazo, en Arturo Prat la app es optimista (src/realtime/app-error.fixtures.ts).
      const liveRow = rows.filter({ has: page.locator(DATA.plannerLive) }).first();
      await visible(liveRow, 'an option waiting for the announced bus');
      const label = await liveRow.locator(DATA.plannerLive).innerText();
      const minutes = Number(/30Q\s*pasa en (\d+) min/.exec(label)?.[1] ?? NaN);
      if (!(minutes >= 6)) fail(`The announced 4 min were not corrected with the measured error: ${label}`);
      await liveRow.locator('button').first().click();
      const passLive = planner.locator(DATA.plannerPassLive).first();
      await visible(passLive, 'the pass says the bus is announced live');
      // El minuto puede cambiar entre la fila y el pase (se rehace cada minuto).
      const inPass = Number(/30Q\s*pasa en (\d+) min, en vivo/.exec((await passLive.textContent()) ?? '')?.[1] ?? NaN);
      if (!(inPass >= minutes - 1 && inPass <= minutes)) fail(`Unexpected live wait: ${await passLive.innerText()}`);
      const wait = passLive.locator('xpath=..');
      if (!/suele errar ±1 min/.test(await wait.innerText())) fail(`The pass should give the corrected minutes' error: ${await wait.innerText()}`);
    },
  ),
);

step('N22 planificador: cada opción se compara con ir todo a pie, y a pie se dice si conviene tanto o más', () =>
  withSession({ url: '/?panel=planificador&a=-36.82700,-73.05030&b=-36.82350,-73.04470', travelTimes: 'fixtures' }, async ({ page }) => {
    // De la Plaza de la Independencia a Freire con Orompello (~800 m a pie): ninguna micro le gana a caminar con
    // ningún peso del costo (src/lib/journey-cost.ts), así que no se ofrece ninguna y se dice cuánto es a pie.
    const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
    const none = planner.locator('[data-planner-none]');
    await visible(none.locator(DATA.plannerOnFoot), '«Mejor todo a pie» from the Plaza to Freire and Orompello');
    const best = (await none.locator(DATA.plannerOnFoot).innerText()).trim();
    if (!/^Mejor todo a pie\s+\d+ min\s+~\d+ m$/.test(best)) fail(`Unexpected on-foot notice: ${best}`);
    if ((await planner.locator('[data-planner-journey]').count()) > 0) fail('Options listed where walking beats them all.');
    // A la estación Concepción del Biotrén (~1,3 km a pie) hay micros que le ganan con algún peso, y con otro gana
    // caminar: van las dos cosas.
    await goto(page, '/?panel=planificador&a=-36.82700,-73.05030&b=-36.83250,-73.06050');
    const rows = planner.locator('[data-planner-journey]');
    await visible(rows.first(), 'options from the Plaza to the station');
    const foot = planner.locator(DATA.plannerOnFoot);
    await visible(foot, '«Todo a pie» next to the options');
    const text = (await foot.innerText()).trim();
    if (!/^Todo a pie\s+\d+ min\s+~(\d+ m|\d+,\d km)$/.test(text)) fail(`Unexpected on-foot note: ${text}`);
    // Lejos (de Talcahuano a la UdeC) no se compara: no hay medición de las calles más allá de 2 km.
    await goto(page, '/?panel=planificador&a=-36.72400,-73.11700&b=-36.82970,-73.03670');
    await visible(rows.first(), 'options from Talcahuano to the UdeC');
    if ((await foot.count()) > 0) fail('«Todo a pie» offered from Talcahuano to the UdeC.');
  }),
);

step('N11 móvil: tres alturas, barra lateral, elegir punto y bienvenida', () =>
  withSession({ mobile: true, welcome: true, url: '/' }, async ({ page }) => {
    await visible(page.getByRole('button', { name: /Buscar recorrido|Buscar/ }).first(), 'welcome / search');
    await pickFromPalette(page, '30QE', /30Q\/E/);
    const sheet = surface(page);
    await visible(sheet, 'mobile route sheet');
    const snap = () => sheet.first().getAttribute('data-snap');
    const handle = page.getByRole('button', { name: /Expandir panel|Reducir panel/ }).first();
    const box = await handle.boundingBox();
    if (box && (await snap()) === 'half') {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 160, { steps: 8 });
      await page.mouse.up();
      await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'peek', null, { timeout: 5_000 }).catch(async () =>
        fail(`Expected a swipe down from half to peek, got ${await snap()}`),
      );
    }
    // La barra lateral es una capa del historial: asoma la ficha y Atrás la cierra.
    await page.getByRole('button', { name: UI.sidebarToggle }).click();
    await visible(page.locator('aside[aria-label="Recorridos"][data-state="open"]'), 'mobile sidebar open');
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'peek', null, { timeout: 5_000 }).catch(() =>
      fail('Expected the sheet to peek while the mobile sidebar is open'),
    );
    await page.goBack();
    await page
      .locator('aside[aria-label="Recorridos"][data-state="closed"]')
      .waitFor({ state: 'attached', timeout: 5_000 })
      .catch(() => fail('Back did not close the mobile sidebar'));
    // Asomada, la hoja muestra solo el título corto: se comprueba por la URL.
    if (param(new URL(page.url()), 'route') !== '30QE') fail(`Back closed more than the sidebar: ${page.url()}`);
    await visible(surface(page), 'route sheet stays after closing the sidebar');
    // Elegir un punto también asoma la hoja.
    await page.getByRole('button', { name: 'Planificador', exact: true }).last().click();
    await page.getByRole('button', { name: UI.pickOrigin }).click();
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'peek', null, { timeout: 5_000 }).catch(() =>
      fail('Expected the sheet to peek while picking a point'),
    );
    await page.locator('[data-map-hint="pick"]').filter({ hasText: 'Toca el mapa para elegir' }).getByRole('button', { name: UI.cancel }).click();
    // La bienvenida no vuelve tras el primer uso; "Cómo empezar" la muestra.
    await goto(page, '/');
    await wait(1_000);
    if (await page.getByRole('region', { name: UI.welcome }).count()) fail('Welcome card came back after first use.');
    await page.getByRole('button', { name: 'Cómo empezar' }).click();
    await visible(page.getByRole('region', { name: UI.welcome }).getByRole('button', { name: 'Toda la red' }), 'welcome card shown again from "?"');
  }),
);

step('N12 la flecha del wiki vuelve a la misma entrada del visor', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await surfaceWith(page, /30Q\/E/, 'route sheet');
    const wikiLink = page.getByRole('link', { name: /Ver en el wiki/i }).first();
    if ((await wikiLink.count()) === 0) {
      // 30QE puede no tener artículo: se usa el 201, que sí lo tiene.
      await goto(page, '/?route=201');
    }
    await surfaceWith(page, /201|30Q\/E/, 'route sheet with a wiki article');
    const before = page.url();
    await page.getByRole('link', { name: /Ver en el wiki/i }).first().click();
    await page.waitForURL(/\/wiki/, { timeout: 10_000 });
    // Leer otro artículo antes de volver: la flecha igual vuelve al visor, no al artículo anterior.
    const articleUrl = page.url();
    const nav = page.getByRole('navigation', { name: UI.wikiIndex });
    if ((await nav.count()) > 0 && (await nav.isVisible())) {
      await nav.locator('a:not([aria-current])').nth(1).click();
      await page.waitForURL((u) => u.href !== articleUrl, { timeout: 10_000 });
    }
    await page.getByRole('link', { name: 'Volver al visor' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/wiki'), { timeout: 10_000 });
    await page.locator('.leaflet-container').waitFor();
    if (page.url() !== before) fail(`Expected the wiki arrow to return to ${before}, got ${page.url()}`);
    await visible(surface(page), 'route sheet open after returning from the wiki');
  }),
);

step('N12b un <MapLink> del wiki: Atrás vuelve al artículo en un paso', () =>
  withSession({}, async ({ page }) => {
    for (const [href, text] of [
      ['/?focus=route:L1', /Hualqui|L1/],
      ['/?focus=route:NOEXISTE', null],
    ] as const) {
      await page.goto(`${BASE_URL}/wiki/biotren`, { waitUntil: 'load' });
      await waitForBody(page, /Biotrén/, 'wiki article');
      // Un enlace del artículo (misma web, con referrer del wiki).
      await page.evaluate((h) => {
        const a = document.createElement('a');
        a.href = h;
        a.id = 'smoke-map-link';
        a.textContent = 'Ver en el mapa';
        document.body.prepend(a);
      }, href);
      await page.click('#smoke-map-link');
      await page.locator('.leaflet-container').waitFor({ timeout: 20_000 });
      if (text) await surfaceWith(page, text, `sheet from ${href}`);
      else await visible(page.locator('[data-map-notice]'), `notice for ${href}`);
      await page.goBack();
      await page
        .waitForURL((u) => u.pathname === '/wiki/biotren', { timeout: 10_000 })
        .catch(() => fail(`Back after the MapLink ${href} should return to the article, got ${page.url()}`));
    }
  }),
);

// Bajo lg el índice del wiki no va acoplado: el botón del índice en la
// cabecera lo abre en un panel que entra desde la izquierda, con el buscador
// fijo arriba y la categoría del artículo abierta. Las tablas se desplazan de
// lado en vez de aplastarse, los pares clave-valor van apilados y cada
// <MapLink> mide 40 px para el dedo.
const WIKI_TITLE = 'Wiki — conce.patagua.dev';

step('W1 wiki en el teléfono: marca entera, índice en un panel, tabla que se desplaza, pares apilados, enlaces de 40 px que no agrandan la ficha ni la línea y título', () =>
  withSession({ mobile: true, viewport: { width: 390, height: 664 } }, async ({ page }) => {
    await page.goto(`${BASE_URL}/wiki`, { waitUntil: 'load' });
    await waitForTitle(page, (t) => t === WIKI_TITLE, 'Expected the wiki home title');
    await page.goto(`${BASE_URL}/wiki/biotren`, { waitUntil: 'load' });
    await waitForBody(page, /Horario oficial y trenes en el mapa/, 'Biotrén article');
    await waitForTitle(page, (t) => t === `Biotrén · ${WIKI_TITLE}`, 'Expected the article in the title');

    // La marca entera junto al botón del índice, también en un plegable de 280 px.
    const brand = page.getByRole('banner').getByText('Wiki', { exact: true });
    for (const width of [280, 360, 390]) {
      await page.setViewportSize({ width, height: 664 });
      await visible(brand, `wiki brand at ${width} px`);
      const cut = await brand.evaluate((el) => {
        const title = el.parentElement!;
        return title.scrollWidth > title.clientWidth ? `${title.clientWidth}/${title.scrollWidth}` : null;
      });
      if (cut) fail(`The wiki brand is cut at ${width} px: ${cut}`);
    }

    const button = page.getByRole('banner').getByRole('button', { name: UI.wikiIndex, exact: true });
    const sheet = page.getByRole('dialog', { name: UI.wikiIndex });
    const nav = sheet.getByRole('navigation', { name: UI.wikiIndex });
    const length = await page.evaluate(() => history.length);
    await button.click();
    await visible(nav, 'wiki index in a panel');
    // Abre con el foco en la «×» (el buscador sacaría el teclado), con el buscador a la vista, todas las
    // categorías y solo la del artículo abierta, con el artículo marcado.
    if (!(await sheet.getByRole('button', { name: UI.wikiIndexClose }).evaluate((el) => el === document.activeElement))) {
      fail('The wiki index panel did not open with the focus on its close button.');
    }
    await visible(sheet.getByRole('searchbox', { name: UI.wikiSearch }), 'wiki search at the top of the index panel');
    const groups = await nav.locator('button[aria-expanded]').evaluateAll((els) =>
      els.map((el) => `${el.textContent?.replace(/\d+ artículos$/, '').trim()}:${el.getAttribute('aria-expanded')}`),
    );
    const open = groups.filter((g) => g.endsWith(':true'));
    if (groups.length < 6 || open.length !== 1 || !open[0].startsWith('Micros, tren y colectivos')) {
      fail(`The wiki index should list every category with only the article's open: ${groups.join(' | ')}`);
    }
    await visible(nav.locator('a[aria-current="page"]', { hasText: 'Biotrén' }), 'current article marked in the wiki index');
    await page.keyboard.press('Escape');
    await gone(sheet, 'index panel after Escape');
    if (!(await button.evaluate((el) => el === document.activeElement))) fail('Escape did not return the focus to the index button.');
    if ((await page.evaluate(() => history.length)) !== length) fail('Opening and closing the index touched the history.');

    // Como en un wiki móvil, las secciones van plegadas bajo su título (un <h2>
    // dentro del <summary>) y se abren al tocarlo: se abren todas para medir.
    const folds = page.locator('article details[data-toc]:not([open]) > summary');
    if ((await folds.count()) < 3) fail('The Biotrén sections are not folded on the phone.');
    if ((await page.locator('article details[data-toc] > summary h2').count()) < 3) fail('The folded section titles are not headings.');
    for (let left = await folds.count(); left > 0; left = await folds.count()) await folds.first().click();

    const table = await page.evaluate(() => {
      const title = [...document.querySelectorAll('article h2')].find((h) => h.textContent === 'Horario oficial y trenes en el mapa');
      const wrapper = title?.closest('section')?.querySelector('table')?.parentElement;
      return wrapper ? { scroll: wrapper.scrollWidth, client: wrapper.clientWidth } : null;
    });
    if (!table || table.scroll <= table.client) fail(`The Biotrén schedule table does not scroll sideways: ${JSON.stringify(table)}.`);
    // La que se desplaza se alcanza con el teclado y tiene nombre; la que cabe no es una parada más.
    const region = page.getByRole('region', { name: 'Tabla: Horario oficial y trenes en el mapa' });
    await visible(region, 'Biotrén schedule table as a named scroll region');
    if ((await region.getAttribute('tabindex')) !== '0') fail('The Biotrén schedule table cannot be reached with the keyboard.');
    const fitting = await page.evaluate(() => {
      const title = [...document.querySelectorAll('article h2')].find((h) => h.textContent === 'Tarifas vigentes 2026');
      const wrapper = title?.closest('section')?.querySelector('table')?.parentElement;
      return wrapper ? wrapper.getAttribute('tabindex') : 'no table';
    });
    if (fitting !== null) fail(`The fare table fits at 390 px but is still a tab stop (tabindex ${fitting}).`);
    const narrow = await page
      .locator('article dl > div > dd')
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)).filter((width) => width < 300));
    if (narrow.length > 0) fail(`Key-value rows narrower than 300 px at 390 px: ${narrow.join(', ')}`);
    // MapLink y enlaces de las novedades: 40×40 px para el dedo.
    const small = await page.evaluate(() => {
      const news = [...document.querySelectorAll('section[aria-label="Novedades recientes"] a:not(.wiki-cite a)')];
      const links = [...document.querySelectorAll('article a[href^="/?focus="]'), ...news];
      return links.flatMap((el) => {
        const box = el.getBoundingClientRect();
        return box.height < 40 || box.width < 40 ? [`${Math.round(box.width)}x${Math.round(box.height)} ${el.textContent?.trim().slice(0, 30)}`] : [];
      });
    });
    if (small.length > 0) fail(`${small.length} wiki links are under 40×40 px: ${small.slice(0, 3).join(' | ')}`);
    // Las llamadas a una fuente ([3]): 40 px de alto y 24 de ancho, sin pisar a la de al lado.
    const cites = await page.locator('article sup.wiki-cite a').evaluateAll((els) => {
      const boxes = els.map((el) => el.getBoundingClientRect());
      return {
        count: els.length,
        small: boxes.flatMap((box, i) => (box.width < 24 || box.height < 40 ? [`${els[i].textContent} ${Math.round(box.width)}x${Math.round(box.height)}`] : [])),
        overlap: boxes.flatMap((box, i) => {
          const next = boxes[i + 1];
          return next && Math.abs(next.top - box.top) < 1 && next.left < box.right - 0.5 ? [`${els[i].textContent}${els[i + 1].textContent}`] : [];
        }),
      };
    });
    if (cites.count < 5) fail(`Expected the Biotrén sources as numbered citations, found ${cites.count}.`);
    if (cites.small.length > 0) fail(`Citation marks under 24×40 px: ${cites.small.slice(0, 3).join(' | ')}`);
    if (cites.overlap.length > 0) fail(`Citation marks overlap their neighbour: ${cites.overlap.slice(0, 3).join(' | ')}`);
    // ...sin agrandar lo que los rodea: en la ficha, la fila de un enlace mide
    // lo mismo que una fila de una línea y el texto del enlace va en la línea
    // base de su rótulo; las líneas de un párrafo con enlaces van al mismo paso.
    const rows = await page.getByRole('complementary', { name: UI.wikiInfobox }).evaluate((box) => {
      const bottom = (node: Node | null) => {
        if (!node) return NaN;
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().bottom;
      };
      const all = [...box.querySelectorAll('tbody tr')];
      const single = Math.min(...all.filter((row) => !row.querySelector('a')).map((row) => row.getBoundingClientRect().height));
      return all.flatMap((row) => {
        const link = row.querySelector('a[href^="/?focus="]');
        if (!link) return [];
        const height = row.getBoundingClientRect().height;
        const offset = Math.abs(bottom(row.querySelector('th')?.firstChild ?? null) - bottom(link.querySelector('span')?.lastChild ?? null));
        return height > single + 1 || offset > 1
          ? [`${row.textContent} (${Math.round(height)} px, una línea ${Math.round(single)} px, ${offset.toFixed(1)} px off)`]
          : [];
      });
    });
    if (rows.length > 0) fail(`Infobox rows with a map link grew or lost their baseline: ${rows.join(' | ')}`);
    const uneven = await page.evaluate(() =>
      [...new Set([...document.querySelectorAll('article a[href^="/?focus="], article .wiki-cite a')].map((a) => a.parentElement?.closest('p, li, dd')))].flatMap((block) => {
        if (!block) return [];
        const tops: number[] = [];
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim() || node.parentElement?.closest('a[href^="/?focus="], .wiki-cite')) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) tops.push(rect.top);
        }
        const lines = [...new Set(tops.map(Math.round))].sort((a, b) => a - b).filter((top, i, all) => i === 0 || top - all[i - 1] > 6);
        const steps = lines.slice(1).map((top, i) => top - lines[i]);
        return steps.length > 0 && Math.max(...steps) - Math.min(...steps) > 2 ? [`${block.textContent?.trim().slice(0, 30)} (${steps.join(', ')})`] : [];
      }),
    );
    if (uneven.length > 0) fail(`MapLinks or citation marks stretch the lines of their paragraph: ${uneven.join(' | ')}`);
    const prices = await page
      .locator('article td')
      .evaluateAll((els) =>
        els.filter((el) => /^\$\d/.test(el.textContent?.trim() ?? '')).map((el) => getComputedStyle(el).fontFamily),
      );
    if (prices.length === 0 || prices.some((font) => /mono/i.test(font))) {
      fail(`Price cells should be in the sans font: ${[...new Set(prices)].join(' | ') || 'none found'}`);
    }

    // Elegir un artículo de otra categoría (se abre su grupo) lo cierra y cambia el título.
    await button.click();
    const rules = nav.getByRole('button', { name: /^Reglas, contratos y pago/ });
    await rules.click();
    if ((await rules.getAttribute('aria-expanded')) !== 'true') fail('«Reglas, contratos y pago» did not open in the wiki index.');
    await nav.getByRole('link', { name: /^BusPay/ }).click();
    await waitForUrl(page, (u) => u.pathname === '/wiki/buspay', 'Expected /wiki/buspay after picking it in the index');
    await gone(sheet, 'index panel after picking an article');
    await waitForTitle(page, (t) => /^BusPay/.test(t) && t.endsWith(` · ${WIKI_TITLE}`), 'Expected BusPay in the title');

    // Buscar en el panel: Enter abre el primer resultado y lo cierra.
    await button.click();
    await sheet.getByRole('searchbox', { name: UI.wikiSearch }).fill('lirquen');
    await visible(sheet.getByRole('link', { name: /^Biotrén · extensiones/ }), 'search result in the index panel');
    await sheet.getByRole('searchbox', { name: UI.wikiSearch }).press('Enter');
    await waitForUrl(page, (u) => u.pathname === '/wiki/biotren-extensiones-proyectos', 'Expected Enter to open the first result');
    await gone(sheet, 'index panel after opening a search result');

    // Atrás (el gesto de Android) con el panel abierto: vuelve al artículo anterior y el panel se cierra.
    await button.click();
    await visible(nav, 'wiki index in a panel, again');
    await page.goBack();
    await waitForUrl(page, (u) => u.pathname === '/wiki/buspay', 'Expected Back to return to /wiki/buspay');
    await gone(sheet, 'index panel after Back');

    // La lupa de la cabecera abre el panel con el foco en el buscador; Escape con el campo vacío lo
    // cierra y el foco vuelve a la lupa.
    const searchButton = page.getByRole('banner').getByRole('button', { name: UI.wikiSearch });
    await searchButton.click();
    await visible(nav, 'wiki index panel from the header search button');
    if (!(await sheet.getByRole('searchbox', { name: UI.wikiSearch }).evaluate((el) => el === document.activeElement))) {
      fail('The header search button did not open the index panel with the focus on its search.');
    }
    await page.keyboard.press('Escape');
    await gone(sheet, 'index panel after Escape from its search');
    if (!(await searchButton.evaluate((el) => el === document.activeElement))) fail('Closing the panel did not return the focus to the search button.');
  }),
);

// Escritorio: el artículo como en un wiki. Tabla de contenidos a la derecha
// que lleva a su sección sin sumar historial, «Véase también» y migas que
// cambian de página sin recargar, llamadas numeradas que llevan a
// «Referencias» y vuelven, y el índice acoplado,
// con el artículo marcado, su buscador (Enter abre el primer resultado) y el
// botón de la cabecera que lo oculta (Ctrl K lo vuelve a mostrar).
step('W3 artículo «Micros de alto estándar»: la cuenta del GPS al día y, sin ella, la del 8 dic 2026', async () => {
  await withSession({ viewport: { width: 1440, height: 900 }, fleet: 'fixtures' }, async ({ page }) => {
    await page.goto(`${BASE_URL}/wiki/micros-alto-estandar`, { waitUntil: 'load' });
    await waitForBody(page, /60 de 1\.588 micros/, 'fleet count in the article');
    await waitForBody(page, /se rehace cada día/, 'live fleet count note');
    const row = page.locator('tr', { hasText: 'Buses San Pedro' }).first();
    const cells = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
    if (cells[2] !== '14' || cells[3] !== '50') fail(`Line 22 row reads ${JSON.stringify(cells)} (expected 14 of 50).`);
    // Los recorridos con acceso universal de forma recurrente (los mismos del símbolo del visor).
    const recurrent = page.locator('[data-recurrent-access-routes]');
    await visible(recurrent, 'recurrent access routes table');
    if (await recurrent.locator('tr', { hasText: '18PY' }).count()) fail('18PY (half the days) is listed among the routes with universal access.');
    const b02 = (await recurrent.locator('tr').filter({ has: page.locator('td', { hasText: /^B02$/ }) }).first().locator('td').allInnerTexts()).map((t) => t.trim());
    if (b02[1] !== '8 de 8 días' || b02[2] !== '94\u00a0%') fail(`B02 access row reads ${JSON.stringify(b02)}.`);
  });
  await withSession({ viewport: { width: 390, height: 664 } }, async ({ page }) => {
    await page.goto(`${BASE_URL}/wiki/micros-alto-estandar`, { waitUntil: 'load' });
    // En el teléfono las secciones van plegadas: se abren tocando su título.
    for (const title of ['Cuántas hay, línea por línea', 'Buscar una micro']) {
      await page.locator('article details[data-toc] > summary', { hasText: title }).click();
    }
    await waitForBody(page, /cuenta del 8 dic 2026\)/, 'snapshot fleet count when the live one is missing');

    // La lista de micros: buscar una patente con ficha del registro.
    const bus = FLEET_REGISTRY.find((item) => item.make && item.year && item.routes.length > 0);
    if (!bus) fail('The fleet list has no bus with its registry record.');
    await page.getByLabel('Patente, línea o recorrido').fill(bus.plate.slice(0, 5));
    await waitForBody(page, /\d+ micros?\./, 'fleet search result count');
    const row = page.locator('tr', { hasText: bus.plate }).first();
    await visible(row, `fleet list row for ${bus.plate}`);
    const cells = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
    if (cells[1] !== bus.routes.join(', ') || !cells[2].startsWith(bus.make!) || cells[3] !== String(bus.year)) {
      fail(`Fleet row reads ${JSON.stringify(cells)} for ${bus.plate}.`);
    }
    if (/responsable del servicio:/i.test(await page.locator('main').innerText())) fail('The article shows a service responsible.');
  });
});

step('W4 wiki: una dirección que no existe lo dice, sugiere artículos parecidos y lleva a la portada', () =>
  withSession({ viewport: { width: 1440, height: 900 } }, async ({ page }) => {
    await page.goto(`${BASE_URL}/wiki/biotren-tarifas-viejas`, { waitUntil: 'load' });
    const box = page.locator('[data-wiki-not-found]');
    await visible(box.getByRole('heading', { name: 'No encontramos esta página' }), '«No encontramos esta página»');
    if (!(await page.title()).startsWith('No encontramos esta página')) fail(`Unexpected title: ${await page.title()}`);
    await visible(box.getByRole('region', { name: 'Artículos parecidos' }).getByRole('link', { name: /Biotrén/ }).first(), 'the Biotrén article suggested');
    await box.getByRole('link', { name: 'Ir a la portada del wiki' }).click();
    await waitForUrl(page, (u) => u.pathname === '/wiki', 'Expected the wiki home');
    await gone(page.locator('[data-wiki-not-found]'), 'not-found page after going home');
  }),
);

step('W2 wiki en el escritorio: contenido, migas, véase también, referencias, portada y buscador', () =>
  withSession({ viewport: { width: 1440, height: 900 } }, async ({ page }) => {
    await page.goto(`${BASE_URL}/wiki/biotren`, { waitUntil: 'load' });
    await waitForBody(page, /Horario oficial y trenes en el mapa/, 'Biotrén article');
    await page.evaluate(() => Object.assign(window, { __sameDocument: true }));
    const viewport = page.locator('main [data-radix-scroll-area-viewport]').first();
    const index = page.getByRole('navigation', { name: UI.wikiIndex });
    await visible(index.locator('a[aria-current="page"]', { hasText: 'Biotrén' }), 'current article marked in the docked wiki index');

    const contents = page.getByRole('complementary', { name: 'Contenido', exact: true });
    await visible(contents, 'table of contents beside the article');
    const length = await page.evaluate(() => history.length);
    await contents.getByRole('link', { name: 'Tarifas vigentes 2026' }).click();
    await waitForUrl(page, (u) => u.hash === '#tarifas-vigentes-2026', 'Expected the section anchor in the URL');
    await page.waitForFunction(() => {
      const top = document.getElementById('tarifas-vigentes-2026')?.getBoundingClientRect().top ?? -1;
      return top >= 0 && top < 200;
    }, undefined, { timeout: 5_000 }).catch(() => fail('The table of contents did not bring «Tarifas vigentes 2026» to the top.'));
    if ((await page.evaluate(() => history.length)) !== length) fail('Jumping to a section added history entries.');
    await visible(contents.locator('a[aria-current="location"]', { hasText: 'Tarifas vigentes 2026' }), 'current section marked in the table of contents');

    // Plegada: la tabla de contenidos la abre.
    const folded = await page.locator('details[data-toc]').first().getAttribute('id');
    if (folded) {
      await contents.locator(`a[href="#${folded}"]`).click();
      if (!(await page.locator(`details#${folded}`).evaluate((el) => (el as HTMLDetailsElement).open))) fail(`The table of contents did not open «${folded}».`);
    }

    const cited = page.getByRole('region', { name: 'Referencias' });
    if ((await cited.getByRole('link').count()) < 5) fail('Expected at least 5 references at the foot of the Biotrén article.');
    const hrefs = await cited.getByRole('link').evaluateAll((els) => els.map((el) => (el as HTMLAnchorElement).href));
    if (new Set(hrefs).size !== hrefs.length) fail('A source is listed twice in «Referencias».');
    // La llamada [n] lleva a su referencia, que se marca, y la flecha vuelve a la llamada.
    const mark = page.locator('.wiki-body sup.wiki-cite a[data-cite-n]').first();
    const n = await mark.getAttribute('data-cite-n');
    await mark.click();
    const reference = page.locator(`#ref-${n}`);
    await page.waitForFunction((id) => {
      const el = document.getElementById(id);
      const box = el?.getBoundingClientRect();
      return !!box && box.top >= 0 && box.bottom <= window.innerHeight && el!.hasAttribute('data-highlight');
    }, `ref-${n}`, { timeout: 5_000 }).catch(() => fail(`Citation [${n}] did not bring its reference into view, highlighted.`));
    if ((await page.evaluate(() => history.length)) !== length) fail('Opening a reference added history entries.');
    await reference.getByRole('button', { name: `Volver a la llamada ${n}` }).click();
    await page.waitForFunction(() => document.activeElement?.closest('.wiki-cite') !== null, undefined, { timeout: 5_000 })
      .catch(() => fail(`«Volver a la llamada ${n}» did not return to the citation.`));

    const seeAlso = page.getByRole('region', { name: 'Véase también' });
    await seeAlso.getByRole('link', { name: /^Biotrén · extensiones/ }).click();
    await waitForUrl(page, (u) => u.pathname === '/wiki/biotren-extensiones-proyectos' && u.hash === '', 'Expected the related article');
    await waitForTitle(page, (t) => t.startsWith('Biotrén · extensiones'), 'Expected the related article in the title');
    if ((await viewport.evaluate((el) => el.scrollTop)) > 0) fail('The related article did not open at the top.');
    if (!(await page.evaluate(() => '__sameDocument' in window))) fail('Opening a related article reloaded the page.');
    await visible(index.locator('a[aria-current="page"]', { hasText: 'Extensiones del Biotrén' }), 'related article marked in the wiki index');

    // Las migas llevan a la página de la categoría, como «Categoría:» de un wiki: sus artículos de la A a la Z.
    await page.getByRole('navigation', { name: 'Migas de pan' }).getByRole('link', { name: 'Micros, tren y colectivos' }).click();
    await waitForUrl(page, (u) => u.pathname === '/wiki/categoria:urbanos', 'Expected the category page');
    await waitForTitle(page, (t) => t.startsWith('Categoría: Micros, tren y colectivos'), 'Expected the category page in the title');
    if (!(await page.evaluate(() => '__sameDocument' in window))) fail('Opening a category page reloaded the page.');
    await visible(page.locator('main a[href="/wiki/biotren"]'), 'category page with its articles');
    await visible(page.getByRole('navigation', { name: 'Categorías del wiki' }).locator('[aria-current="page"]', { hasText: 'Micros, tren y colectivos' }), 'current category marked in the navbox');

    // La portada como la de un wiki: «Actualidad» al lado del artículo destacado, «¿Sabías que…?», el plano de la red.
    await page.getByRole('navigation', { name: 'Migas de pan' }).getByRole('link', { name: 'Wiki', exact: true }).click();
    await waitForUrl(page, (u) => u.pathname === '/wiki' && u.hash === '', 'Expected the home page');
    const plan = page.locator('#plano-de-la-red').getByRole('link', { name: /^Plano esquemático de la red de transporte público/ });
    await visible(plan, 'network plan on the home page');
    if ((await plan.getAttribute('href')) !== '/wiki/plano-red-gran-concepcion') fail('The home plan does not lead to its article.');
    const [newsBox, featuredBox] = await Promise.all(
      ['#actualidad', '#articulo-destacado'].map((id) => page.locator(id).evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect)),
    );
    if (!(newsBox.left > featuredBox.right && newsBox.top < featuredBox.bottom)) fail('«Actualidad» is not beside the featured article at 1440 px.');
    await visible(page.locator('#articulo-destacado').getByRole('link', { name: 'Leer el artículo' }), 'featured article');
    if ((await page.locator('#sabias-que li').count()) !== 5) fail('Expected five «¿Sabías que…?» on the home page.');
    if ((await page.locator('#actualidad > div > ul > li').count()) !== 5) fail('Expected five news items in «Actualidad».');
    // Los enlaces viejos a una categoría (/wiki#urbanos) siguen bajando a su lista en la portada.
    await visible(page.locator('#urbanos').getByRole('link', { name: 'Biotrén', exact: true }), 'category with its articles on the home page');

    // «Cambios recientes» del índice es su página: todos los artículos, por el día de su último cambio.
    await index.getByRole('link', { name: 'Cambios recientes' }).click();
    await waitForUrl(page, (u) => u.pathname === '/wiki/cambios-recientes', 'Expected the «Cambios recientes» page');
    await visible(page.locator('main h1', { hasText: 'Cambios recientes' }), '«Cambios recientes» page');
    await visible(index.locator('a[aria-current="page"]', { hasText: 'Cambios recientes' }), '«Cambios recientes» marked in the wiki index');
    const listed = await page.locator('main section li a[href^="/wiki/"]').count();
    if (listed < 30) fail(`Expected every article in «Cambios recientes», found ${listed}.`);

    // El del índice lateral (la portada tiene otro, más grande, después).
    const search = page.getByRole('searchbox', { name: UI.wikiSearch }).first();
    // Lo que calza va marcado, con su tilde aunque se escriba sin ella.
    await search.fill('tome');
    await visible(page.locator('#indice-del-wiki mark', { hasText: 'Tomé' }), 'match marked in the search results');
    await search.fill('lirquen');
    await visible(page.getByRole('link', { name: /^Biotrén · extensiones/ }).first(), 'search result without accents');
    // Las flechas pasan del campo al primer resultado y de vuelta.
    await search.press('ArrowDown');
    if (!(await page.evaluate(() => document.activeElement?.textContent?.startsWith('Biotrén · extensiones')))) {
      fail('ArrowDown in the wiki search did not move to the first result.');
    }
    await page.keyboard.press('ArrowUp');
    if (!(await search.evaluate((el) => el === document.activeElement))) fail('ArrowUp from the first result did not return to the wiki search.');
    await search.press('Enter');
    await waitForUrl(page, (u) => u.pathname === '/wiki/biotren-extensiones-proyectos', 'Expected Enter to open the first result');
    if (!(await page.evaluate(() => '__sameDocument' in window))) fail('The search reloaded the page.');

    // El botón de la cabecera oculta el índice y lo vuelve a mostrar; Ctrl K lo muestra con el foco en el buscador.
    const toggle = page.getByRole('banner').getByRole('button', { name: UI.wikiIndex, exact: true });
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') fail('The docked wiki index button should start expanded.');
    await toggle.click();
    await gone(index, 'docked wiki index after hiding it');
    if ((await toggle.getAttribute('aria-expanded')) !== 'false') fail('The docked wiki index button does not say it is hidden.');
    await page.keyboard.press('Control+K');
    await visible(index, 'docked wiki index after Ctrl K');
    if (!(await search.evaluate((el) => el === document.activeElement))) fail('Ctrl K did not bring the focus to the wiki search.');
  }),
);

step('N13 enlaces inválidos avisan y se limpian; aviso de zoom de paraderos', async () => {
  for (const [path, text] of [
    ['/?route=NOEXISTE', /No encontramos el recorrido «NOEXISTE»/],
    ['/?stop=NOEXISTE', /No encontramos el paradero «NOEXISTE»/],
  ] as const) {
    // Sesión nueva (about:blank + el enlace): el enlace inválido no deja una entrada muerta.
    await withSession({ url: path }, async ({ page }) => {
      await visible(page.locator('[data-map-notice]').filter({ hasText: text }), `notice for ${path}`);
      await waitForUrl(page, (u) => u.search === '', `Expected ${path} to be cleaned from the URL`);
      await noSurface(page, `no sheet for ${path}`);
      const length = await page.evaluate(() => history.length);
      if (length !== 2) fail(`${path} left ${length - 2} extra history entries (history.length ${length}).`);
      await page.goBack();
      await page
        .waitForURL((u) => u.href === 'about:blank', { timeout: 10_000 })
        .catch(() => fail(`The first Back after ${path} should leave the visor, got ${page.url()}`));
    });
  }
  await withSession({}, async ({ page }) => {
    // Paraderos viene encendida: al abrir no hay aviso; sale al encenderla a mano en Capas.
    await goto(page, '/');
    const chip = page.getByText('Acércate para ver paraderos');
    await wait(1_000);
    if ((await chip.count()) > 0) fail('The paraderos zoom chip shows on landing, where the layer is on by default.');
    const dialog = await capas(page);
    const toggle = dialog.getByRole('switch', { name: UI.layerStops });
    await toggle.click();
    await waitForUrl(page, (u) => param(u, 'paraderos') === '0', 'Expected paraderos=0 after turning it off');
    await toggle.click();
    await waitForUrl(page, (u) => !u.searchParams.has('paraderos'), 'Expected no paraderos param once it is back on');
    await page.keyboard.press('Escape');
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Capas closed');
    await visible(chip, 'paraderos zoom chip at the initial zoom after turning the layer on');
    await page.getByRole('button', { name: 'Acercar', exact: true }).click();
    await gone(chip, 'chip hides after zooming in');
  });
});

step('TR1 tráfico: apagado no pide teselas; prendido las pide al Worker (nunca a TomTom), con leyenda y aviso de TomTom', () =>
  withSession({}, async (session) => {
    const { page } = session;
    const tomtom: string[] = [];
    page.on('request', (request) => {
      if (/(^|\.)tomtom\.com$/.test(new URL(request.url()).hostname)) tomtom.push(request.url());
    });
    await goto(page, '/?lineas=&micros=off');
    await wait(1_000);
    if (session.trafficTiles.length > 0) fail('Traffic tiles were requested with the layer off.');
    const attribution = page.locator('.leaflet-control-attribution');
    if ((await attribution.filter({ hasText: 'TomTom' }).count()) > 0) fail('TomTom notice with the layer off.');

    let dialog = await capas(page);
    await dialog.getByRole('switch', { name: UI.layerTraffic }).click();
    await waitForUrl(page, (u) => param(u, 'trafico') === '1', 'Expected trafico=1 after the switch');
    await page.keyboard.press('Escape');
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Escape closes Capas');
    await visible(page.locator('[data-legend-symbol="traffic-jammed"]'), 'legend row for the traffic layer');
    // Plegados, los créditos del mapa llevan el aviso dentro: el (i) lo muestra.
    const credits = page.getByRole('button', { name: UI.mapCredits });
    if ((await credits.getAttribute('aria-expanded')) !== 'true') await credits.click();
    await visible(attribution.getByText(/© 1992-\d{4}/), 'TomTom notice in the map credits');
    for (let i = 0; i < 50 && session.trafficTiles.length === 0; i++) await wait(200);
    if (session.trafficTiles.length === 0) fail('No traffic tile was requested with the layer on.');
    for (const query of session.trafficTiles) {
      const p = new URLSearchParams(query);
      const z = Number(p.get('z'));
      if (!(z >= 10 && z <= 14) || !p.has('x') || !p.has('y') || !p.has('v')) fail(`Unexpected traffic tile query ${query}`);
    }

    dialog = await capas(page);
    await dialog.getByRole('switch', { name: UI.layerTraffic }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('trafico'), 'Expected no trafico after turning it off');
    await page.keyboard.press('Escape');
    await gone(page.locator('[data-legend-symbol="traffic-jammed"]'), 'legend row gone with the layer off');
    await gone(attribution.filter({ hasText: 'TomTom' }), 'TomTom notice gone with the layer off');
    if (tomtom.length > 0) fail(`The browser called TomTom directly: ${tomtom[0]}`);
  }),
);

step('V1 velocidad de las micros: apagada no consulta; prendida dibuja los tramos con leyenda; sin recolector dice que no cargó', async () => {
  await withSession({}, async (session) => {
    const { page } = session;
    await goto(page, '/?lineas=&micros=off');
    await wait(1_000);
    if (session.speedQueries.length > 0) fail(`Speeds were requested with the layer off: ${session.speedQueries.join(', ')}`);

    let dialog = await capas(page);
    await dialog.getByRole('switch', { name: UI.layerSpeeds }).click();
    await waitForUrl(page, (u) => param(u, 'velocidad') === '1', 'Expected velocidad=1 after the switch');
    await page.keyboard.press('Escape');
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Escape closes Capas');
    for (const level of [0, 1, 2, 3, 4, 'lone']) {
      await visible(page.locator(`[data-legend-symbol="speed-${level}"]`), `legend row speed-${level}`);
    }
    // La hora es la del cierre del ciclo, en Chile.
    await visible(
      page.locator('[data-legend-speeds-note]').filter({ hasText: /^Medido a las 08:27$/ }),
      'speeds note with the cycle time',
    );
    for (const path of ['/api/speed-segments', '/api/speeds']) {
      if (!session.speedQueries.includes(path)) fail(`Expected a request to ${path}`);
    }

    dialog = await capas(page);
    await dialog.getByRole('switch', { name: UI.layerSpeeds }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('velocidad'), 'Expected no velocidad after turning it off');
    await page.keyboard.press('Escape');
    await gone(page.locator('[data-legend-symbol="speed-0"]'), 'legend rows gone with the layer off');
  });

  await withSession({ speeds: 'unconfigured', url: '/?lineas=&micros=off&velocidad=1' }, async ({ page }) => {
    const dialog = await capas(page);
    const row = dialog.locator('label').filter({ has: page.getByRole('switch', { name: UI.layerSpeeds }) });
    await visible(row.getByText('No se pudo cargar'), 'speeds row says it could not load');
    await visible(dialog.getByRole('button', { name: 'Reintentar', exact: true }), 'retry button on the speeds row');
    await gone(page.locator('[data-legend-speeds-note]'), 'no speeds note without data');
    // Tocar la fila con error apaga la capa (antes el rótulo era del botón Reintentar).
    await row.getByText(UI.layerSpeeds, { exact: true }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('velocidad'), 'Expected the row to turn the failing layer off');
  });
});

step('N14 clic en una línea tras prender y apagar cada capa vectorial', () =>
  withSession({ url: '/?lineas=30QE&micros=off' }, async ({ page }) => {
    await zoomOutForLines(page);
    for (const layer of [UI.layerStops, UI.layerCoverage, 'Ciclovías', UI.layerGreen, 'Educación', UI.layerFerias]) {
      const dialog = await capas(page);
      const toggle = dialog.getByRole('switch', { name: new RegExp(`^${layer}`) }).first();
      await toggle.click();
      await wait(1_500);
      await toggle.click();
      await page.keyboard.press('Escape');
      await gone(page.getByRole('dialog', { name: UI.layers }), `Capas closed after ${layer}`);
      const point = await linePoint(page, COLOR_30QE);
      await page.mouse.click(point.x, point.y);
      await surfaceWith(page, /30Q\/E/, `line click works after toggling ${layer}`);
      await page.getByRole('button', { name: UI.close }).first().click();
      await noSurface(page, `sheet closed after ${layer}`);
    }
  }),
);

for (const [label, options] of [
  ['1440x900', { viewport: { width: 1440, height: 900 } }],
  ['1280x720', { viewport: { width: 1280, height: 720 } }],
  ['iPhone 13', { mobile: true }],
] as const) {
  step(`G1 «Ahora en el mapa» visible (${label})`, () =>
    // Con una línea: sin ninguna, en su lugar va «Por dónde partir» (G4c).
    withSession({ ...options, url: '/?lineas=30QE' }, async ({ page }) => {
      const bar = page.getByRole('region', { name: UI.microsMode });
      await visible(bar, '«Ahora en el mapa»');
      const inCapas = await page.locator(`[role="dialog"][aria-label="Capas del mapa"] ${DATA.microsControl}`).count();
      if (inCapas > 0) fail('The micros bar is inside Capas.');
      const box = await bar.boundingBox();
      const viewport = page.viewportSize();
      if (!box || !viewport || box.x < 0 || box.y < 0 || box.x + box.width > viewport.width) {
        fail(`Micros bar is off screen: ${JSON.stringify(box)}`);
      }
    }),
  );
}

step('G14 leyenda con muchas líneas a 1280×720: la micro estimada se ve sin desplazar', () =>
  withSession({ viewport: { width: 1280, height: 720 }, url: `/?lineas=${TWENTY_LINES.slice(0, 14).join(',')},L1` }, async ({ page }) => {
    const legend = page.getByRole('region', { name: UI.legendRegion });
    await visible(legend, 'map legend');
    const symbol = legend.locator('[data-legend-symbol="estimate"]');
    await visible(symbol, 'estimate row in the legend');
    const fits = await symbol.evaluate((row) => {
      const list = row.closest('ul');
      if (!list) return false;
      const a = row.getBoundingClientRect();
      const b = list.getBoundingClientRect();
      return a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5;
    });
    if (!fits) fail('The estimate symbol is below the fold of the legend list.');
  }),
);

/** Alto de «Ahora en el mapa» sin la fila de avisos (que antes era un chip aparte y solo está si rige alguno). */
async function microsBarHeight(page: Page): Promise<number> {
  return page.locator(DATA.microsControl).evaluate((el) => {
    const notice = el.querySelector('[data-service-notice-chip]');
    return el.getBoundingClientRect().height - (notice?.getBoundingClientRect().height ?? 0);
  });
}

/** Algún renglón de las cifras de la barra no cabe entero. */
async function countsCut(page: Page): Promise<string | null> {
  return page
    .locator(DATA.microsControl)
    .locator('[data-micros-status]')
    .first()
    .evaluate((el) => {
      const cut = [el, ...el.children].find((line) => line.scrollWidth > line.clientWidth + 1);
      return cut ? (cut.textContent ?? '') : null;
    });
}

step('G13 móvil: «Ahora en el mapa» en una fila, con las cifras a la vista', () =>
  withSession({ mobile: true, url: `/?${BIOTREN_AND_INTERURBANS}` }, async ({ page }) => {
    const control = page.locator(DATA.microsControl);
    await visible(control, '«Ahora en el mapa»');
    if ((await control.getAttribute('aria-label')) !== UI.microsMode) fail(`The micros bar is not named «${UI.microsMode}».`);
    // Las dos cifras, cada una con la forma que tiene en el mapa, sin cortar a 390 px.
    const status = control.locator('[data-micros-status]');
    await visible(status.filter({ hasText: /\d+ con GPS/ }).filter({ hasText: /\d+ estimadas?/ }), 'GPS and estimate counts, collapsed');
    const height = await microsBarHeight(page);
    if (height > 52) fail(`Collapsed micros bar is ${height} px tall (max 52).`);
    const cut = await countsCut(page);
    if (cut) fail(`The counts are cut: ${cut}`);
    // El alcance y el detalle, tras "Estado de las micros".
    const allNetwork = page.getByRole('radio', { name: UI.scopeNetwork });
    if (await allNetwork.isVisible()) fail('"Toda la red" is visible with the micros bar collapsed.');
    const toggle = control.getByRole('button', { name: UI.microsStatus });
    await toggle.click();
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') fail('"Estado de las micros" did not expand.');
    await visible(allNetwork, '"Toda la red" after opening "Estado de las micros"');
  }),
);

for (const [label, viewport] of [
  ['390', undefined],
  ['360×740', { width: 360, height: 740 }],
] as const) {
  step(`G13 móvil (${label}): la barra plegada no se corta y avisa del dato viejo`, () =>
    withSession({ mobile: true, viewport, url: '/?lineas=24MF,401,421,L1,302' }, async ({ page }) => {
      await waitForCanvas(page, (d) => d.mode === 'on' && d.stale === '1', 'one stale GPS vehicle');
      const control = page.locator(DATA.microsControl);
      const height = await microsBarHeight(page);
      if (height > 52) fail(`Collapsed micros bar is ${height} px tall (max 52).`);
      const status = control.locator('[data-micros-status]');
      await visible(status.filter({ hasText: /5 con GPS/ }), 'GPS count');
      const cut = await countsCut(page);
      if (cut) fail(`The counts are cut: ${cut}`);
      // El dato viejo se ve sin abrir la barra: un ícono con su nombre para lectores de pantalla.
      await visible(status.getByLabel('Con dato viejo'), 'stale flag next to the GPS count');
      await control.getByRole('button', { name: UI.microsStatus }).click();
      await visible(control.locator('[data-micros-notes]').filter({ hasText: '1 con dato viejo' }), 'stale count once the bar is open');
    }),
  );
}

step('G15 leyenda: abierta y compacta en escritorio ancho, plegada a 768 px', async () => {
  // Cuánto del mapa tapan los controles (micros, leyenda, riel, zoom, atribución).
  const covered = (page: Page) =>
    page.evaluate(() => {
      const map = document.querySelector('.leaflet-container')!.getBoundingClientRect();
      const selector =
        'section[aria-label="Ahora en el mapa"], section[aria-label="Leyenda del mapa"], [data-map-rail] button, .leaflet-control-zoom a, .leaflet-control-attribution';
      let area = 0;
      for (const el of document.querySelectorAll(selector)) {
        const r = el.getBoundingClientRect();
        const w = Math.max(0, Math.min(r.right, map.right) - Math.max(r.left, map.left));
        const h = Math.max(0, Math.min(r.bottom, map.bottom) - Math.max(r.top, map.top));
        area += w * h;
      }
      return (100 * area) / (map.width * map.height);
    });
  for (const [url, max, label] of [
    ['/', 12, 'inicio'],
    // Con líneas, "Detalle por línea" va abierto en escritorio (antes de este diseño, 13,9 %;
    // con los créditos del mapa plegados en un (i), 14,8 %).
    ['/?lineas=24MF,24TR,30QE,201-AU', 15, 'con líneas'],
  ] as const) {
    await withSession({ viewport: { width: 1440, height: 900 }, url }, async ({ page }) => {
      const legend = page.getByRole('region', { name: UI.legendRegion });
      await visible(legend, 'map legend');
      if ((await legend.getByRole('button', { name: UI.legendToggle }).getAttribute('aria-expanded')) !== 'true') {
        fail(`Legend starts collapsed at 1440 px (${label}).`);
      }
      // Lo que tapan quietos: los créditos del mapa se pliegan solos a los 5 s (H4).
      const credits = page.getByRole('button', { name: UI.mapCredits });
      if ((await credits.getAttribute('aria-expanded')) === 'true') await credits.click();
      await wait(600);
      const pct = await covered(page);
      if (pct > max) fail(`Map controls cover ${pct.toFixed(1)} % of the map at 1440×900 (${label}, max ${max} %).`);
    });
  }
  await withSession({ viewport: { width: 768, height: 1024 }, url: '/' }, async ({ page }) => {
    const button = page.getByRole('region', { name: UI.legendRegion }).getByRole('button', { name: UI.legendToggle });
    await visible(button, 'legend button at 768 px');
    if ((await button.getAttribute('aria-expanded')) !== 'false') fail('Legend starts open at 768 px.');
  });
});

for (const [label, options, mobile] of [
  ['1440×900', { viewport: { width: 1440, height: 900 } }, false],
  ['390×664', { mobile: true, viewport: { width: 390, height: 664 } }, true],
] as const) {
  step(`G16 (${label}): «Toda la red» no mueve el selector del alcance`, () =>
    withSession({ ...options, url: `/?${BIOTREN_AND_INTERURBANS}` }, async ({ page }) => {
      const control = page.locator(DATA.microsControl);
      await visible(control, '«Ahora en el mapa»');
      if (mobile) await control.getByRole('button', { name: UI.microsStatus }).click();
      const scope = page.getByRole('radiogroup', { name: UI.microsScope });
      await visible(scope, 'scope radiogroup');
      const count = control.locator('[data-micros-status][data-state="live"]');
      await visible(count.filter({ hasText: /\d con GPS/ }), 'GPS count with Mis líneas');
      const gps = async () => Number((/([\d.]+) con GPS/.exec(await count.innerText())?.[1] ?? '0').replace(/\./g, ''));
      // La cuenta cambia con el alcance (fixtures: toda la red suma las 5 de la 24MF).
      const until = async (test: (n: number) => boolean, label: string) => {
        const deadline = Date.now() + 10_000;
        while (!test(await gps())) {
          if (Date.now() > deadline) fail(`Timed out waiting for ${label}: "${await count.innerText()}".`);
          await wait(100);
        }
      };
      const mine = await gps();
      const top = () => scope.evaluate((el) => el.getBoundingClientRect().top);
      const before = await top();
      await scope.getByRole('radio', { name: UI.scopeNetwork }).click();
      await until((n) => n > mine, 'the GPS count of Toda la red');
      const all = await top();
      await scope.getByRole('radio', { name: UI.scopeMine }).click();
      await until((n) => n === mine, 'the GPS count back with Mis líneas');
      const back = await top();
      if (all !== before || back !== before) {
        fail(`The scope selector moved: top ${before} → ${all} (Toda la red) → ${back} (Mis líneas).`);
      }
    }),
  );
}

step('G2 ocultar las micros va en la URL, con replace', () =>
  withSession({ url: '/?lineas=24MF' }, async ({ page }) => {
    const control = page.locator(DATA.microsControl);
    const hide = control.getByRole('button', { name: UI.hideMicros });
    await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.gps) > 0, 'GPS vehicles before hiding');
    // En escritorio el botón lleva la palabra; el nombre accesible la contiene («Ocultar micros»).
    if ((await hide.innerText()).trim() !== 'Ocultar') fail(`The hide button reads «${(await hide.innerText()).trim()}» on desktop (expected «Ocultar»).`);
    const before = await page.evaluate(() => history.length);
    await hide.click();
    await waitForUrl(page, (u) => param(u, 'micros') === 'off', 'Expected micros=off');
    const after = await page.evaluate(() => history.length);
    if (after !== before) fail(`Hiding micros pushed a history entry (${before} → ${after}).`);
    await waitForCanvas(page, (d) => d.mode === 'off' || (d.gps === '0' && d.estimated === '0'), 'no vehicles with micros off');
    await visible(control.locator('[data-micros-status][data-state="off"]'), '«Micros ocultas»');
    await page.reload({ waitUntil: 'load' });
    await visible(control.getByRole('button', { name: UI.hideMicros, pressed: true }), '?micros=off keeps them hidden');
    await control.getByRole('button', { name: UI.hideMicros }).click();
    await waitForUrl(page, (u) => param(u, 'micros') == null, 'Expected no micros= once shown again');
    await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.gps) > 0, 'GPS vehicles back');
  }),
);

step('G3 un solo mapa con datos: conteos, estimadas solo donde no hay GPS y estado por línea', () =>
  withSession({ url: '/?lineas=24MF,401,421,L1,302' }, async ({ page }) => {
    // 24F:R: 2 al día + 1 vieja (4 min) + 1 vencida (7 min, fuera); 24M:I: 2 al día.
    // El Biotrén y la 302 no traen GPS: van estimadas; la 401 responde sin
    // micros (una pausa): ninguna inventada.
    const data = await waitForCanvas(page, (d) => d.mode === 'on' && d.gps === '5' && Number(d.estimated) > 0, 'GPS vehicles of 24MF and estimates');
    if (data.stale !== '1') fail(`Expected 1 stale GPS vehicle, got ${JSON.stringify(data)}`);
    // Con las velocidades de ejemplo avanzan desde su último GPS las que van por su trazado
    // (PRUE52, PRUE53 y PRUE55); PRUE51 y PRUE56 reportan lejos de él y quedan donde reportaron.
    // De lejos la estela mide menos que la micro: se dibuja al acercarse.
    if (data.ahead !== '0') fail(`${data.ahead} trails drawn with the whole city in view.`);
    await useMapProbe(page);
    await page.evaluate("void window.__map.setView([-36.8355, -73.0795], 14, { animate: false })");
    await waitForCanvas(page, (d) => d.ahead === '3', 'three GPS vehicles drawn ahead with a trail');
    const legend = page.getByRole('region', { name: UI.legendRegion });
    await visible(legend.locator('[data-legend-symbol="gps-ahead"]').filter({ hasText: 'avance estimado' }), 'legend explains the dotted trail');
    for (const symbol of ['gps', 'estimate']) await visible(legend.locator(`[data-legend-symbol="${symbol}"]`), `legend row ${symbol}`);
    await openGpsDetail(page);
    const status = page.locator(DATA.gpsStatus);
    for (const [line, state, text] of [
      ['24MF', 'live', /^5 con GPS$/],
      ['401', 'no-gps', /^sin GPS ahora$/],
      // «sin GPS» a secas: no tiene y no es cosa de ahora.
      ['L1', 'untracked', /^sin GPS · \d+ estimadas?$/],
      ['302', 'untracked', /^sin GPS · \d+ estimadas?$/],
      // A las 08:30 la 421 no tiene salidas que estimar (con la fuente sin configurar, G4, la 401 y la 411 sí).
      ['421', 'unavailable', /^no se pudo consultar$/],
    ] as const) {
      await visible(
        status.locator(`[data-gps-line="${line}"][data-status="${state}"] ${DATA.gpsLineStatus}`).filter({ hasText: text }),
        `GPS row ${line} ${state}`,
      );
    }
    // Filas de una lista, sin pastilla, y primero las líneas con micros en el mapa.
    const rows = await status.locator(DATA.gpsLine).evaluateAll((els) =>
      els.map((el) => ({ tag: el.tagName, code: el.getAttribute('data-gps-line'), text: el.textContent ?? '', chip: el.querySelector('.rounded-md:not([data-livery])') != null })),
    );
    if (rows.some((r) => r.tag !== 'LI')) fail(`A GPS row is not a list item: ${rows.map((r) => r.tag).join(',')}`);
    const withMicros = rows.map((r) => /con GPS|estimad/.test(r.text));
    if (withMicros.indexOf(false) !== -1 && withMicros.lastIndexOf(true) > withMicros.indexOf(false)) {
      fail(`Lines without micros come before lines with micros: ${rows.map((r) => r.code).join(', ')}`);
    }
    if (rows[0]?.code !== '24MF') fail(`The line with GPS buses is not first: ${rows.map((r) => r.code).join(', ')}`);
    // Lo que dice el detalle, en el botón que lo abre: líneas consultadas con GPS y un punto por cada una (plegado).
    const toggle = page.locator(DATA.microsControl).getByRole('button', { name: /Detalle por línea/ });
    await visible(toggle.filter({ hasText: '1 de 3 con GPS' }), '«1 de 3 con GPS» on the detail toggle');
    await toggle.click();
    const dots = await toggle.locator('[data-gps-dots] [data-dot]').evaluateAll((els) => els.map((el) => el.getAttribute('data-dot')));
    if (dots.join(',') !== 'live,no-gps,unavailable' && dots.join(',') !== 'live,unavailable,no-gps') {
      fail(`Folded detail dots are ${dots.join(',')} (expected one per queried line, the live one first).`);
    }
  }),
);

step('G4 sin micros con GPS, sin configurar y sin velocidades', async () => {
  // Las líneas responden sin micros: sin medición es una pausa y nada se inventa.
  await withSession({ url: '/?lineas=401,421', vehicles: 'empty' }, async ({ page }) => {
    await visible(page.locator(DATA.microsControl).locator('[data-micros-status][data-state="empty"]').filter({ hasText: 'Ninguna micro con GPS ahora' }), 'empty GPS state');
    const data = await waitForCanvas(page, (d) => d.mode === 'on', 'micros canvas');
    await wait(1_000);
    const after = await canvasData(page);
    if (data.gps !== '0' || after.gps !== '0' || after.estimated !== '0') fail(`Expected no vehicles, got ${JSON.stringify(after)}`);
  });
  // Sin la fuente del GPS, todo se estima y la barra lo dice.
  await withSession({ url: '/?lineas=401,411', vehicles: 'unconfigured' }, async ({ page }) => {
    const status = page.locator(DATA.microsControl).locator('[data-micros-status][data-state="down"]');
    await visible(status.filter({ hasText: 'Sin GPS ahora' }).filter({ hasText: /\d+ estimadas?/ }), 'unconfigured GPS state with estimates');
    const data = await waitForCanvas(page, (d) => d.mode === 'on' && Number(d.estimated) > 0, 'estimates without the GPS source');
    if (data.gps !== '0') fail(`Without the GPS source the map drew GPS vehicles: ${JSON.stringify(data)}`);
  });
  // Sin velocidades medidas, las micros con GPS se dibujan donde reportaron, sin estela.
  await withSession({ url: '/?lineas=24MF', speeds: 'unconfigured' }, async ({ page }) => {
    const data = await waitForCanvas(page, (d) => d.mode === 'on' && d.gps === '5', 'GPS vehicles without speeds');
    await wait(1_000);
    const after = await canvasData(page);
    if (data.ahead !== '0' || after.ahead !== '0') fail(`GPS vehicles moved without speeds: ${JSON.stringify(after)}`);
  });
});

step('G5 treinta líneas: se consultan todas, en llamadas de a lo más 45 sentidos', () =>
  withSession({ url: `/?lineas=${THIRTY_LINES.join(',')}` }, async ({ page, vehicleQueries }) => {
    await waitForCanvas(page, (d) => d.mode === 'on', 'micros canvas');
    const deadline = Date.now() + 10_000;
    while (new Set(vehicleQueries.flat()).size < 60 && Date.now() < deadline) await wait(200);
    const asked = new Set(vehicleQueries.flat());
    if (asked.size < 60) fail(`Asked ${asked.size} of 60 pairs for 30 lines.`);
    const widest = Math.max(...vehicleQueries.map((q) => q.length));
    if (widest > 45) fail(`Requested ${widest} pairs in one URL (max 45).`);
    await openGpsDetail(page);
    const rows = page.locator(`${DATA.gpsStatus} [data-gps-line]`);
    if ((await rows.count()) !== 30) fail(`GPS detail lists ${await rows.count()} lines, expected 30.`);
    if ((await page.getByText(/sin consultar|tope de \d+ sentidos/).count()) > 0) fail('A line is still left out by a cap.');
  }),
);

step('G5b treinta líneas sin micros: la barra dice que ninguna trae GPS, sin líneas sin consultar', () =>
  withSession({ url: `/?lineas=${THIRTY_LINES.join(',')}`, vehicles: 'empty' }, async ({ page }) => {
    await visible(page.locator(DATA.microsControl).locator('[data-micros-status]').filter({ hasText: 'Ninguna micro con GPS ahora' }), 'empty state');
    if ((await page.getByText(/sin consultar|tope de \d+ sentidos/).count()) > 0) fail('A line is still left out by a cap.');
  }),
);

step('G4b móvil con una ficha abierta: el GPS que falta se dice una vez', async () => {
  const compactRow = (page: Page) => page.locator(DATA.microsControl).locator('[data-micros-status][data-state="compact"]');
  // Con otras líneas con GPS, la línea de la ficha sin GPS se nombra abajo, como en el detalle por línea.
  await withSession({ mobile: true, url: '/?lineas=24MF&route=401' }, async ({ page }) => {
    await visible(compactRow(page).and(page.locator('[data-gps-selected-line="401"]')).filter({ hasText: 'sin GPS ahora' }), 'compact 401 row');
  });
  // Lo que ya dice la fila de arriba no se repite debajo: sin GPS en la fuente, sin líneas en el mapa.
  await withSession({ mobile: true, url: '/?route=24MF', vehicles: 'unconfigured' }, async ({ page }) => {
    await visible(page.locator(DATA.microsControl).locator('[data-micros-status][data-state="down"]').filter({ hasText: 'Sin GPS ahora' }), 'headline without the GPS source');
    if ((await compactRow(page).count()) > 0) fail(`The compact row repeats the headline: ${await compactRow(page).innerText()}`);
  });
  await withSession({ mobile: true, url: '/?panel=avisos', detours: 'ferias', clock: FERIA_SUNDAY }, async ({ page }) => {
    await visible(surface(page).first(), 'notices sheet');
    await wait(400);
    if (await page.locator(DATA.microsControl).count()) fail(`Without lines on the map the bar has nothing to tell, yet it shows: ${await page.locator(DATA.microsControl).innerText()}`);
  });
});

step('G4c mapa vacío: por dónde partir en vez de «Sin líneas en el mapa», con los favoritos a un toque en el teléfono; con una ficha abierta, nada', async () => {
  await withSession({ mobile: true, url: '/' }, async ({ page }) => {
    const bar = page.locator(DATA.microsControl);
    const tiles = bar.locator('[data-start-tiles] button');
    await visible(tiles.first(), 'start tiles');
    if ((await tiles.allInnerTexts()).join(' ') !== 'Líneas Paraderos Planificar Toda la red') fail(`Start tiles: ${(await tiles.allInnerTexts()).join(' ')}`);
    if (await bar.locator('[data-start-favorites]').count()) fail('Favorites show on the empty map with none saved.');
    await tiles.filter({ hasText: 'Líneas' }).tap();
    await visible(page.locator('aside[aria-label="Recorridos"][data-state="open"]'), 'sidebar from «Líneas»');
    await page.goBack();
    await tiles.filter({ hasText: 'Planificar' }).tap();
    await visible(page.getByRole('dialog', { name: UI_DIALOG.planner }), 'planner from «Planificar»');
    if (await bar.count()) fail('The bar stays over the map with the planner open and no lines.');
    await page.goBack();
    // Un favorito: su insignia (o el nombre del paradero) abre la ficha de un toque.
    await page.evaluate(() => localStorage.setItem('conce.favoritos', JSON.stringify({ lines: ['30QE'], stops: ['gtfs-stop-37477'] })));
    await page.reload({ waitUntil: 'load' });
    const favorites = bar.locator('[data-start-favorites]');
    await visible(favorites.getByRole('button', { name: 'Línea 30Q/E' }), 'favorite line on the empty map');
    await favorites.getByRole('button', { name: /Salas/ }).tap();
    await surfaceWith(page, /37477/, 'stop sheet from a favorite');
    await page.goBack();
    // Con más de los que caben, la misma fila se desliza: ni un renglón más ni nada cortado sin aviso.
    await page.evaluate(() => localStorage.setItem('conce.favoritos', JSON.stringify({ lines: ['30QE', '201', '24MF', '10AN', '62M'], stops: ['gtfs-stop-37477'] })));
    await page.reload({ waitUntil: 'load' });
    await visible(page.locator('[data-start-favorites][data-more="end"]'), 'the row of favorites fades where it goes on');
    const high = await bar.evaluate((el) => el.getBoundingClientRect().height);
    if (high > 112) fail(`The start card is ${Math.round(high)} px high on the phone (at most 112).`);
    await tiles.filter({ hasText: 'Toda la red' }).tap();
    await visible(bar.locator('[data-micros-status]').filter({ hasText: /con GPS|estimadas?|Sin micros/ }), 'the whole network counted');
  });
  // En el computador la barra de recorridos ya está a la vista: sin «Líneas» ni favoritos.
  await withSession({ url: '/' }, async ({ page }) => {
    const tiles = page.locator(DATA.microsControl).locator('[data-start-tiles] button');
    await visible(tiles.first(), 'start tiles on desktop');
    if ((await tiles.allInnerTexts()).join(' ') !== 'Paraderos Planificar Toda la red') fail(`Start tiles on desktop: ${(await tiles.allInnerTexts()).join(' ')}`);
  });
  // Con favoritos, los avisos van al final de su fila, solo con sus íconos: el nombre queda en el botón.
  await withSession({ mobile: true, url: '/', anomalies: 'fixtures', gpsAlerts: 'fixtures', speeds: 'fixtures' }, async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('conce.favoritos', JSON.stringify({ lines: ['30QE'], stops: [] })));
    await page.reload({ waitUntil: 'load' });
    const chip = page.locator(DATA.microsControl).getByRole('button', { name: '2 avisos', exact: true });
    await visible(chip, 'notices next to the favorites');
    const high = await page.locator(DATA.microsControl).evaluate((el) => el.getBoundingClientRect().height);
    if (high > 112) fail(`The start card with notices is ${Math.round(high)} px high on the phone (at most 112).`);
    await chip.tap();
    await surfaceWith(page, /2 tacos fuera de lo común/, 'notices sheet from the start card');
  });
});

step('G19 pellizco: con los dedos puestos, líneas, paraderos y micros se redibujan a su tamaño, sin estirarse', () =>
  withSession({ mobile: true, url: '/?lineas=24MF' }, async ({ page }) => {
    await waitForCanvas(page, (d) => Number(d.gps) > 0, 'GPS vehicles before the pinch');
    await wait(900);
    const cdp = await page.context().newCDPSession(page);
    const { x, y } = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight * 0.45 }));
    const fingers = (half: number) => [
      { x: x - half, y, id: 0 },
      { x: x + half, y, id: 1 },
    ];
    /** Cuánto estira el CSS cada canvas del mapa respecto de lo que se dibujó en él. */
    const stretch = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLCanvasElement>('.leaflet-overlay-pane canvas, canvas[data-vehicles]')].map(
          (canvas) => canvas.getBoundingClientRect().width / canvas.offsetWidth,
        ),
      );
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(45) });
    for (let i = 1; i <= 12; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(45 + i * 6) });
      await wait(16);
    }
    // Sin soltar: el último cuadro del gesto queda dibujado (en un aparato lento, un momento después).
    const deadline = Date.now() + 3000;
    let now = await stretch();
    while (now.some((scale) => Math.abs(scale - 1) > 0.01) && Date.now() < deadline) {
      await wait(100);
      now = await stretch();
    }
    if (now.length < 2) fail(`Expected the lines and the vehicles canvas, found ${now.length}.`);
    if (now.some((scale) => Math.abs(scale - 1) > 0.01)) fail(`The map stays stretched with the fingers down: ${now.map((n) => n.toFixed(2)).join(', ')}.`);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }),
);

step('N1c buscador: primero lo que mejor calza, sin lo que calza de casualidad, y una docena de filas a la vista en el computador', () =>
  withSession({ url: '/' }, async ({ page }) => {
    const input = await openPalette(page);
    const inView = await page.locator('[cmdk-list]').evaluate((list) => {
      const box = list.getBoundingClientRect();
      return [...list.querySelectorAll('[cmdk-item]')].filter((el) => el.getBoundingClientRect().bottom <= box.bottom).length;
    });
    if (inView < 10) fail(`The search shows ${inView} whole rows on desktop (expected 10 or more).`);
    await input.fill('colo colo');
    await visible(page.locator('[cmdk-item]').filter({ hasText: 'Caupolicán esq. Colo Colo' }), 'stop on Colo Colo');
    const names = await page.locator('[cmdk-item]').allInnerTexts();
    const stray = names.filter((name) => !/colo ?colo/i.test(name));
    if (stray.length > 0) fail(`«colo colo» also lists: ${stray.map((n) => n.split('\n')[0]).join(', ')}.`);
    // «Avisos de servicio» traía «desvío», que con b suena a «bio».
    await input.fill('bio bio');
    await visible(page.locator('[cmdk-item]').filter({ hasText: 'Clínica Biobío' }), 'Clínica Biobío');
    if (await page.locator('[cmdk-group]').filter({ hasText: 'Herramientas' }).count()) fail('«bio bio» offers a tool.');
    // Un paradero que empieza con lo escrito va antes que un lugar que solo lo trae.
    await input.fill('hospital');
    await visible(page.locator('[cmdk-item]').filter({ hasText: 'Hospital Las Higueras' }).first(), 'hospital');
    const heads = await page.locator('[cmdk-group-heading]').allInnerTexts();
    if (heads.indexOf('Lugares') > heads.indexOf('Paraderos')) fail(`With equal matches places go first: ${heads.join(', ')}.`);
  }),
);

step('G12 pines A/B fuera del planificador: se explican, se tocan y se quitan', () =>
  withSession({ url: '/?a=-36.81423,-73.07264&b=-36.84322,-73.05376' }, async ({ page }) => {
    const chip = page.locator('[data-map-hint="planner-points"]');
    await visible(chip, '"Puntos A/B del planificador" chip');
    await page.locator('.planner-pin').filter({ hasText: 'A' }).first().click();
    await visible(page.getByRole('dialog', { name: UI_DIALOG.planner }), 'tapping pin A opens the planner');
    await page.goBack();
    await noSurface(page, 'Back closes the planner');
    await chip.getByRole('button', { name: UI.remove }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('a') && !u.searchParams.has('b'), '"Quitar" removes a= and b=');
    if ((await page.locator('.planner-pin').count()) > 0) fail('Planner pins stayed after "Quitar".');
  }),
);

// Plaza de la Independencia: paraderos y comercios de recarga a pocos metros.
const PLAZA = { latitude: -36.8268, longitude: -73.0497 };

step('L1 Mi ubicación: punto, Cerca de ti, próximas micros, pines, micros que vienen, paradero y Salir desde aquí (móvil)', () =>
  withSession({ mobile: true, url: '/', geolocation: PLAZA }, async ({ page, liveStops }) => {
    const storedView = () =>
      page.evaluate(() => JSON.stringify((window.history.state as { view?: unknown } | null)?.view ?? null));
    await page.waitForTimeout(600);
    const viewBefore = await storedView();
    await page.getByRole('button', { name: UI.myLocation }).click();
    await visible(page.locator('[data-my-location="on"]'), 'locate button on');
    await visible(page.locator('.my-location-dot'), 'location dot');
    const card = page.locator(DATA.nearbyCard);
    await visible(card, '"Cerca de ti" card');
    // El encuadre que sigue a la ubicación no se guarda en el historial (el vuelo dura cerca de un segundo).
    const leaked = await page
      .waitForFunction(
        (before) => JSON.stringify((window.history.state as { view?: unknown } | null)?.view ?? null) !== before,
        viewBefore,
        { timeout: 3_000 },
      )
      .then(
        () => true,
        () => false,
      );
    if (leaked) fail(`The view framed on the location reached history.state: ${viewBefore} → ${await storedView()}`);
    // En el teléfono es una hoja de abajo: la recarga y «Salir desde aquí» van en la hoja subida (L1c).
    await page.getByRole('button', { name: 'Expandir Cerca de ti' }).click();
    await visible(page.locator(`${DATA.nearbyCard}[data-expanded="true"]`), '"Cerca de ti" expanded');
    await visible(card.locator('[data-nearby-recharge]'), 'nearest recharge point');
    if (/-36\.82|-73\.04/.test(page.url())) fail(`The location leaked into the URL: ${page.url()}`);
    const pins = page.locator('.leaflet-marker-pane .nearby-stop-pin');
    await visible(pins, 'nearby stop pins on the map');
    // Las próximas micros del paradero más cercano, del fixture de llegadas en vivo.
    await visible(card.locator('[data-next-live="live"] [data-realtime]'), 'next arrivals of the nearest stop');
    // La misma fila con hora de la ficha del paradero (no insignias sueltas con una leyenda «verde: con GPS»):
    // Un renglón por llegada, con la insignia chica: sin la que sigue (PRUE50) ni la patente, así la tarjeta cabe con su pie.
    const live = card.locator('[data-next-live="live"]');
    if ((await live.locator('[data-later-passes], [data-row-below], [data-livery]').count()) > 0) {
      fail('"Cerca de ti" arrivals take more than one line (later passes, a second floor or the named badge).');
    }
    const rows = await card.locator('[data-next-live="live"] [data-realtime]').evaluateAll((els) =>
      els.map((el) => ({ kind: el.getAttribute('data-realtime'), text: el.textContent ?? '' })),
    );
    if (rows.length > 3) fail(`"Cerca de ti" shows ${rows.length} rows of arrivals (expected at most 3).`);
    const unmarked = rows.filter((row) => row.kind === 'estimate' && !row.text.includes('sin GPS'));
    if (unmarked.length > 0) fail(`An arrival without GPS in "Cerca de ti" does not say so: ${unmarked[0].text}`);
    if (/verde: con GPS/.test(await card.innerText())) fail('"Cerca de ti" still explains its marks with a legend.');
    if (!liveStops.length) fail('The nearest stop was not queried for live arrivals.');
    // De noche puede no venir ninguna: basta con que el mapa esté marcando.
    await page
      .waitForFunction(() => document.querySelector<HTMLElement>('canvas.vehicle-canvas')?.dataset.coming != null, null, { timeout: 10_000 })
      .catch(() => fail('The vehicle canvas is not marking the micros that come (no data-coming).'));
    await card.locator('ul button').first().click();
    await waitForUrl(page, (u) => u.searchParams.has('stop'), 'a nearby stop opens its sheet');
    await gone(pins, 'nearby pins give way to the open stop');
    if ((await canvasData(page)).coming != null) fail('The stop sheet is open but the map still marks the micros that come.');
    await page.goBack();
    await noSurface(page, 'Back closes the stop');
    await visible(pins, 'nearby pins come back after Back');
    await page.getByRole('button', { name: 'Expandir Cerca de ti' }).click();
    await card.getByRole('button', { name: UI.startHere }).click();
    await waitForUrl(
      page,
      (u) => u.searchParams.get('panel') === 'planificador' && u.searchParams.get('a') === '-36.82680,-73.04970',
      '"Salir desde aquí" sets point A',
    );
  }),
);

step('L1c Cerca de ti en el teléfono: hoja de abajo con la próxima micro, sin tapar el punto azul ni dejar botones a medias; sube, baja y se cierra hacia abajo; en el escritorio, la tarjeta de siempre', async () => {
  for (const viewport of [
    { width: 390, height: 664 },
    { width: 320, height: 568 },
  ]) {
    await withSession({ mobile: true, viewport, url: '/', geolocation: PLAZA }, async ({ page }) => {
      const where = `${viewport.width}×${viewport.height}`;
      await page.getByRole('button', { name: UI.myLocation }).click();
      const sheet = page.locator(`${DATA.nearbyCard}[data-placement="bottom"]`);
      await visible(sheet, `${where}: "Cerca de ti" as a bottom sheet`);
      await visible(sheet.locator('[data-next-live="live"] [data-realtime]'), `${where}: the next micro of the nearest stop`);
      await wait(900);
      const geometry = () =>
        page.evaluate(() => {
          const box = (el: Element | null | undefined) => {
            const r = el?.getBoundingClientRect();
            return r && r.width > 0 && r.height > 0 ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right } : null;
          };
          const pins = [...document.querySelectorAll('.leaflet-marker-pane .nearby-stop-pin')];
          const nearest = pins.sort((a, b) => parseInt(a.textContent ?? '99', 10) - parseInt(b.textContent ?? '99', 10))[0];
          const sheetEl = document.querySelector('[data-nearby-card]');
          return {
            height: innerHeight,
            sheet: box(sheetEl),
            firstArrival: box(sheetEl?.querySelector('[data-next-live] li')),
            dot: box(document.querySelector('.my-location-dot')),
            pin: box(nearest),
            overlay: box(document.querySelector('[data-map-overlay="top-left"]')),
            rail: box(document.querySelector('[data-map-rail]')),
            legend: box(document.querySelector('[data-map-legend]')),
            controls: [...document.querySelectorAll('.leaflet-control-zoom, .my-location-control')].map(box).filter((b) => b != null),
          };
        });
      const g = await geometry();
      if (!g.sheet || !g.dot || !g.firstArrival) fail(`${where}: missing sheet, dot or arrival: ${JSON.stringify(g)}`);
      if (g.sheet.bottom - g.sheet.top > 150.5) fail(`${where}: the collapsed sheet is ${Math.round(g.sheet.bottom - g.sheet.top)} px tall (max 150).`);
      if (g.sheet.top < g.height * 0.6) fail(`${where}: the collapsed sheet starts at ${Math.round(g.sheet.top)} px, above 60 % of the screen.`);
      if (g.firstArrival.bottom > g.sheet.bottom + 1) fail(`${where}: the next micro is cut by the edge of the sheet.`);
      for (const [what, b] of [['blue dot', g.dot], ['nearest pin', g.pin]] as const) {
        if (!b) fail(`${where}: no ${what} on the map.`);
        if (b.bottom > g.sheet.top) fail(`${where}: the ${what} is under the sheet.`);
        if (g.overlay && b.top < g.overlay.bottom && b.left < g.overlay.right) fail(`${where}: the ${what} is under the micros control.`);
      }
      // Los botones de la derecha y la leyenda van sobre la hoja, enteros, o no van.
      for (const b of g.controls) {
        if (b.bottom > g.sheet.top - 4) fail(`${where}: a map button is half under the sheet (${Math.round(b.top)}–${Math.round(b.bottom)}).`);
        if (g.rail && b.top < g.rail.bottom) fail(`${where}: a map button overlaps the right rail.`);
      }
      if (g.legend && g.legend.bottom > g.sheet.top - 4) fail(`${where}: the legend is under the sheet.`);
      // La manija sube y baja la hoja; subida, la recarga se ve entera y lo de abajo del mapa se esconde.
      const handle = page.getByRole('button', { name: /Expandir Cerca de ti|Reducir Cerca de ti/ });
      if ((await handle.getAttribute('aria-expanded')) !== 'false') fail(`${where}: the handle does not say the sheet is collapsed.`);
      await handle.click();
      await visible(page.locator(`${DATA.nearbyCard}[data-expanded="true"]`), `${where}: expanded`);
      if ((await handle.getAttribute('aria-expanded')) !== 'true') fail(`${where}: the handle does not say the sheet is expanded.`);
      await wait(500);
      const open = await geometry();
      if (!open.sheet || open.sheet.top > g.sheet.top - 150) fail(`${where}: the sheet did not go up.`);
      if (open.legend && open.legend.bottom > open.sheet.top - 4) fail(`${where}: the legend is under the expanded sheet.`);
      for (const b of open.controls) if (b.bottom > open.sheet.top - 4) fail(`${where}: a map button is half under the expanded sheet.`);
      await handle.click();
      await visible(page.locator(`${DATA.nearbyCard}[data-expanded="false"]`), `${where}: collapsed again`);
      // Hacia abajo, recogida, se cierra como con la «×».
      const hb = await handle.boundingBox();
      if (!hb) fail(`${where}: no handle box`);
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
      await page.mouse.down();
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 120, { steps: 8 });
      await page.mouse.up();
      await gone(page.locator(DATA.nearbyCard), `${where}: a swipe down closes "Cerca de ti"`);
      const traces = await page.evaluate(() => JSON.stringify({ storage: { ...localStorage }, state: history.state, url: location.href }));
      if (/-36\.8268|-73\.0497/.test(traces)) fail(`${where}: the location reached storage, history or the URL.`);
    });
  }
  // Desde 640 px sigue siendo la tarjeta de la columna, y los botones de abajo, en su lugar.
  await withSession({ url: '/', geolocation: PLAZA }, async ({ page }) => {
    await page.getByRole('button', { name: UI.myLocation }).click();
    await visible(page.locator(`[data-map-overlay="top-left"] ${DATA.nearbyCard}`), 'desktop: the card in the map column');
    if ((await page.locator('[data-nearby-card][data-placement="bottom"]').count()) > 0) fail('desktop: "Cerca de ti" became a bottom sheet.');
    const gap = await page.evaluate(() => {
      const locate = document.querySelector('.my-location-control')?.getBoundingClientRect();
      const attribution = document.querySelector('.leaflet-control-attribution')?.getBoundingClientRect();
      return locate && attribution ? attribution.top - locate.bottom : null;
    });
    if (gap == null || Math.abs(gap - 6) > 2) fail(`desktop: «Mi ubicación» moved (${gap} px over the attribution, expected 6).`);
  });
});

// A unos 280 m de la Estación Concepción (L1 y L2), un lunes 08:30 (MORNING).
const NEAR_STATION = { latitude: -36.8282, longitude: -73.059 };

step('L1b Cerca de ti con la estación del Biotrén a una caminata: próximos trenes de EFE y su ficha', async () => {
  await withSession({ url: '/', geolocation: NEAR_STATION }, async ({ page }) => {
    await page.getByRole('button', { name: UI.myLocation }).click();
    const station = page.locator(`${DATA.nearbyCard} [data-nearby-station="osm-310000768"]`);
    await visible(station.filter({ hasText: 'Estación Concepción' }).filter({ hasText: /\d+ m · \d+ min a pie/ }), 'the nearest station with its walk');
    // El próximo tren de cada sentido que sale de aquí, del itinerario EFE del lunes: el L2 a Coronel sale a las 08:31.
    const trains = page.locator(`${DATA.nearbyCard} [data-nearby-train]`);
    await visible(trains.filter({ hasText: 'Coronel' }).filter({ hasText: '08:31' }), 'next L2 train to Coronel');
    if ((await trains.count()) > 3) fail(`"Cerca de ti" lists ${await trains.count()} trains (expected at most 3).`);
    // Fuera de la cabecera la hora la calcula el visor: «aprox.».
    await visible(trains.filter({ hasText: 'Hualqui' }).filter({ hasText: /aprox\. \d{2}:\d{2}/ }), 'L1 to Hualqui, approximate');
    // La fila de la estación es el botón mismo (data-nearby-station va en él).
    await station.click();
    await waitForUrl(page, (u) => u.searchParams.get('stop') === 'osm-310000768', 'the station row opens its sheet');
    // En la ficha, con la próxima van las dos salidas que le siguen en el itinerario.
    const next = page.getByRole('region', { name: 'Próximas pasadas' });
    await visible(next.filter({ hasText: /sale de aquí · luego \d{2}:\d{2} y \d{2}:\d{2}/ }), 'the following L2 departures');
  });
  // A más de 1.500 m de toda estación, ninguna fila de estación.
  await withSession({ url: '/', geolocation: { latitude: -36.8432, longitude: -73.0335 } }, async ({ page }) => {
    await page.getByRole('button', { name: UI.myLocation }).click();
    await visible(page.locator(DATA.nearbyCard), '"Cerca de ti" card');
    await wait(500);
    if ((await page.locator('[data-nearby-station]').count()) > 0) fail('A station more than 1,500 m away shows in "Cerca de ti".');
  });
});

step('L2 Mi ubicación sin permiso: aviso y sin tarjeta', () =>
  withSession({ url: '/', geolocation: 'denied' }, async ({ page }) => {
    await page.getByRole('button', { name: UI.myLocation }).click();
    await waitForBody(page, /No hay permiso para usar tu ubicación/, 'denied notice');
    await visible(page.locator('[data-my-location="error"]'), 'locate button in error');
    if ((await page.locator(DATA.nearbyCard).count()) > 0) fail('"Cerca de ti" showed without a location.');
  }),
);

/** La cifra de estimadas de la barra «Ahora en el mapa» («12 estimadas»). */
async function estimateCount(page: Page, label: string): Promise<number> {
  const text = (await page.locator(DATA.microsControl).locator('[data-micros-status]').first().innerText()).replace(/\s+/g, ' ');
  const match = /([\d.]+) estimadas?/.exec(text);
  if (!match) fail(`No estimate count in the micros bar (${label}): "${text}"`);
  return Number(match[1].replace(/\./g, ''));
}

// G17 y G18 cuentan estimadas: con la fuente del GPS sin configurar, todo se
// estima (como el Horario de antes).
step('G17 Cerca de ti: la cifra no suma las micros que el mapa no dibuja y «Toda la red» no esconde ninguna (móvil)', () =>
  withSession({ mobile: true, url: `/?${BIOTREN_AND_INTERURBANS}`, geolocation: PLAZA, playwrightClock: true, vehicles: 'unconfigured' }, async ({ page }) => {
    const control = page.locator(DATA.microsControl);
    await visible(control.locator('[data-micros-status]').filter({ hasText: /\d+ estimadas?/ }), 'estimate count');
    // Reloj detenido y un tic a mano: las dos cifras son del mismo instante del programa.
    await page.clock.pauseAt(new Date('2026-05-18T08:31:30-04:00'));
    await page.clock.runFor(1000);
    await wait(500);
    const before = await estimateCount(page, 'before «Cerca de ti»');
    await control.getByRole('button', { name: UI.microsStatus }).click();
    await page.getByRole('button', { name: UI.myLocation }).click();
    await visible(page.locator(DATA.nearbyCard), '"Cerca de ti" card');
    await wait(500);
    const after = await estimateCount(page, 'with «Cerca de ti»');
    if (after !== before) fail(`"Mis líneas" changed from ${before} to ${after} estimates with "Cerca de ti" on.`);
    // Que la prueba no pase en vacío: los recorridos urbanos que pasan por la Plaza también se
    // simulan y, si no vienen, no se dibujan (el canvas publica al dibujar, con el reloj andando).
    await page.clock.resume();
    await waitForCanvas(
      page,
      (d) => Number(d.vehicles) >= 2 * before && Number(d.hidden) > 0,
      `nearby routes simulated beyond the ${before} of "Mis líneas", the ones not coming hidden`,
    );
    // En «Toda la red» todos los recorridos están en el mapa: ninguna se esconde por no venir.
    await control.getByRole('radio', { name: UI.scopeNetwork }).click();
    await waitForUrl(page, (u) => param(u, 'red') === '1', 'Expected red=1 for "Toda la red"');
    await waitForCanvas(page, (d) => d.coming != null && d.hidden === '0', 'no micro hidden with "Toda la red" and "Cerca de ti"');
  }),
);

step('G18 con un sentido elegido, la cifra no cuenta las del otro sentido, que el mapa no dibuja', () =>
  withSession({ url: '/?lineas=30QE&route=30QE&tab=recorrido', playwrightClock: true, vehicles: 'unconfigured' }, async ({ page }) => {
    const status = page.locator(DATA.microsControl).locator('[data-micros-status]');
    await visible(status.filter({ hasText: /\d+ estimadas?/ }), 'estimate count');
    await page.clock.pauseAt(new Date('2026-05-18T08:31:30-04:00'));
    await page.clock.runFor(1000);
    const count = async (label: string) => {
      await wait(500);
      return estimateCount(page, label);
    };
    const both = await count('Ambos');
    const sentido = page.getByRole('group', { name: UI.direction });
    await sentido.getByRole('button', { name: /^30Q / }).click();
    await waitForUrl(page, (u) => param(u, 'dir') === '0', 'Expected dir=0 for 30Q');
    const outbound = await count('30Q');
    await sentido.getByRole('button', { name: /^30E / }).click();
    await waitForUrl(page, (u) => param(u, 'dir') === '1', 'Expected dir=1 for 30E');
    const inbound = await count('30E');
    if (outbound === 0 || inbound === 0 || outbound + inbound !== both) {
      fail(`With a direction picked the count should drop the other one: 30Q ${outbound} + 30E ${inbound} vs Ambos ${both}.`);
    }
  }),
);

// Número inventado: el saldo sale del fixture, nunca de mibusapp.cl.
const TEST_CARD = 'TEST0000001AB';

step('C1 Tarjeta BusApp: el número no va a la URL; recarga en mibusapp.cl con el número (móvil)', () =>
  withSession({ mobile: true, url: '/?panel=tarjeta' }, async ({ page, cardBalanceBodies }) => {
    const tool = page.locator('[data-busapp-card]');
    await visible(tool, 'card tool');
    await page.getByLabel('Número de la tarjeta').fill('test 0000-001ab');
    await page.getByRole('button', { name: UI.useCard }).click();
    await visible(page.locator('[data-busapp-card-masked]', { hasText: '01AB' }), 'masked card');
    const href = await page.locator('[data-busapp-recharge-link]').getAttribute('href');
    if (href !== `https://mibusapp.cl/recargar/?c=${encodeURIComponent(Buffer.from(TEST_CARD).toString('base64'))}`) {
      fail(`Unexpected recharge link: ${href}`);
    }
    // Apagada: no hay botón de saldo ni consulta; el enlace muestra el saldo allá.
    if ((await page.getByRole('button', { name: UI.checkBalance }).count()) > 0) fail('Balance button shown with the lookup off.');
    if (cardBalanceBodies.length > 0) fail('The card number was sent with the lookup off.');
    const leaked = await page.evaluate((card) => {
      const inHistory = JSON.stringify(history.state ?? null).includes(card);
      return location.href.includes(card) || inHistory || localStorage.getItem('conce.busapp-card') !== null;
    }, TEST_CARD);
    if (leaked) fail('The card number leaked to the URL, the history state or localStorage without asking.');
    await visible(page.locator('[data-busapp-trips]'), 'trips table');
  }),
);

step('C2 Tarjeta BusApp: saldo con la consulta activada, recordar y olvidar', () =>
  withSession({ url: '/?panel=tarjeta', cardBalance: 'on' }, async ({ page, cardBalanceBodies }) => {
    await page.getByLabel('Número de la tarjeta').fill(TEST_CARD);
    await page.getByRole('switch', { name: UI.rememberCard }).click();
    await page.getByRole('button', { name: UI.useCard }).click();
    await page.getByRole('button', { name: UI.checkBalance }).click();
    await visible(page.locator('[data-busapp-balance="ok"]', { hasText: '$3.420' }), 'balance from the fixture');
    await visible(page.getByText('5 pasajes de adulto · $580'), 'trips for the balance');
    if (cardBalanceBodies.length !== 1 || JSON.parse(cardBalanceBodies[0]).cardNumber !== TEST_CARD) {
      fail(`Unexpected balance requests: ${cardBalanceBodies.join(' | ')}`);
    }
    if (page.url().includes(TEST_CARD)) fail(`The card number leaked into the URL: ${page.url()}`);
    // Recordada: sigue al recargar la página; olvidada, ya no.
    await page.reload();
    await visible(page.locator('[data-busapp-card-masked]', { hasText: '01AB' }), 'remembered card after reload');
    await page.getByRole('button', { name: 'Olvidar' }).click();
    await visible(page.locator('[data-busapp-card-form]'), 'form after forgetting');
    if (await page.evaluate(() => localStorage.getItem('conce.busapp-card') !== null)) fail('Forgetting kept the card in localStorage.');
  }),
);

step('C3 ficha de recorrido: "Tu tarjeta" abre la herramienta y Atrás vuelve', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    await page.locator('[data-fare-card-link]').click();
    await waitForUrl(page, (u) => u.searchParams.get('panel') === 'tarjeta', '"Tu tarjeta" opens ?panel=tarjeta');
    await visible(page.locator('[data-busapp-card]'), 'card tool');
    await page.goBack();
    await waitForUrl(page, (u) => !u.searchParams.has('panel') && u.searchParams.get('route') === '30QE', 'Back returns to the route');
  }),
);

step('R1 ficha de recorrido: cómo pagar y Dónde recargar abre la capa', () =>
  withSession({ url: '/?route=30QE' }, async ({ page }) => {
    const fare = page.locator('[data-fare-busapp]');
    await visible(fare, 'payment block in the fare card');
    await fare.getByRole('button', { name: 'Dónde recargar' }).click();
    await waitForUrl(page, (u) => u.searchParams.get('recarga') === '1', '"Dónde recargar" turns on recarga=1');
    await visible(page.locator('[data-recharge-center]'), 'service center pins');
    const centers = await page.locator('[data-recharge-center]').count();
    if (centers < 1) fail('No BusApp service center pins on the map.');
  }),
);

// En «Cómo pagar», la fecha de la tarifa se partía en el guion («23-» y
// «feb-2025»): en la 30QE de 422 a 440 px y en la 401 de 320 a 324 px. Con la
// fecha única del visor («23 feb 2025») se cortaría en los espacios.
step('R2 tarifa: las fechas de la nota no se cortan, de 320 a 440 px', () =>
  withSession({ mobile: true, viewport: { width: 440, height: 900 }, url: '/?route=30QE' }, async ({ page }) => {
    for (const [code, date] of [['30QE', '23 feb 2025'], ['401', '23 feb 2025'], ['L2', '2 ene 2026']] as const) {
      if (code !== '30QE') await goto(page, `/?route=${code}`);
      await surface(page)
        .getByText(new RegExp(literal(date)))
        .first()
        .waitFor({ state: 'attached', timeout: 15_000 })
        .catch(() => fail(`${code}: fare note with ${date}`));
      // Un teléfono de W px deja la hoja en W − 16 (inset-x-2): se mide cada
      // ancho moviendo solo la hoja, en una pasada.
      const result = await page.evaluate((pattern) => {
        document.querySelectorAll<HTMLDetailsElement>('[data-fare-busapp] details').forEach((d) => (d.open = true));
        const sheet = document.querySelector<HTMLElement>('[data-surface]')!;
        sheet.style.right = 'auto';
        const broken: number[] = [];
        let missing = 0;
        for (let width = 320; width <= 440; width++) {
          sheet.style.width = `${width - 16}px`;
          // Líneas que ocupa cada fecha (rangos de texto, sin depender de cómo se marque).
          const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
          let found = 0;
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            for (const match of (node.textContent ?? '').matchAll(new RegExp(pattern, 'g'))) {
              const range = document.createRange();
              range.setStart(node, match.index);
              range.setEnd(node, match.index + match[0].length);
              const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.bottom))).size;
              if (lines > 0) found++;
              if (lines > 1) broken.push(width);
            }
          }
          if (found === 0) missing++;
        }
        sheet.style.removeProperty('width');
        sheet.style.removeProperty('right');
        return { broken, missing };
      }, literal(date));
      if (result.missing > 0) fail(`${code}: no "${date}" laid out in the route sheet.`);
      const broken = result.broken;
      if (broken.length > 0) fail(`${code}: "${date}" breaks across lines at ${broken.join(', ')} px.`);
    }
  }),
);

// Marcha blanca del pago electrónico: 1-12-2026 a 28-02-2027 (src/lib/bus-payment.ts).
const MARCHA_BLANCA_DAY_4 = '2026-12-04T10:30:00-03:00';

step('M1 marcha blanca el 4-12-2026: barra con hoy en las micros BusApp y en Tarjeta BusApp, no en el Biotrén ni en la 302', () =>
  withSession({ url: '/?route=30QE', clock: MARCHA_BLANCA_DAY_4 }, async ({ page }) => {
    const label = 'Marcha blanca: día 4 de 90; efectivo hasta el 28 feb 2027';
    const fare = page.locator('[data-fare-busapp="mixed"]');
    await visible(fare.getByRole('img', { name: label, exact: true }), '30QE payment timeline');
    await visible(fare.getByText('quedan 87 días', { exact: true }), '30QE days left');
    if ((await fare.locator('[data-fare-cash-days]').count()) > 0) fail('87 days left already shows the last-two-weeks warning.');
    // El cronograma no se repite en viñetas dentro de «Cómo pagar».
    await fare.locator('details').evaluate((d) => ((d as HTMLDetailsElement).open = true));
    if (/Marcha blanca del/i.test(await fare.innerText())) fail('«Cómo pagar» repeats the payment schedule next to the timeline.');
    // Tomé cobra por tramo: validar al subir y al bajar, a la vista y no en la nota plegada.
    await goto(page, '/?route=401');
    const tome = page.locator('[data-fare-busapp="mixed"]');
    await visible(tome.getByRole('img', { name: label, exact: true }), '401 payment timeline');
    // En dos pasos dibujados («valida [al subir] → [al bajar]»); la oración, para el lector de pantalla.
    const validation = surface(page).locator('[data-fare-steps]');
    await visible(validation.getByText('al subir', { exact: true }), '401 validation steps');
    await visible(validation.getByText('al bajar', { exact: true }), '401 validation steps');
    if (!/valida al subir y otra vez al bajar/.test(await validation.innerText())) fail('The 401 validation steps lack their sentence.');
    if ((await validation.evaluate((el) => el.closest('details') !== null))) fail('The 401 validation steps are folded inside «Cómo pagar».');
    for (const code of ['L1', '302']) {
      await goto(page, `/?route=${code}`);
      await visible(surface(page).getByText('Tarifa', { exact: true }), `${code} fare card`);
      if ((await page.locator('[data-payment-timeline]').count()) > 0) fail(`${code} shows the BusApp payment timeline.`);
    }
    await goto(page, '/?panel=tarjeta');
    await visible(page.locator('[data-busapp-card]').getByRole('img', { name: label, exact: true }), 'card tool payment timeline');
  }),
);

step('M2 marcha blanca: los últimos días se avisan en la barra; desde el 1-03-2027, solo la línea de la etapa', async () => {
  await withSession({ url: '/?route=30QE', clock: '2027-02-20T10:30:00-03:00' }, async ({ page }) => {
    const fare = page.locator('[data-fare-busapp="mixed"]');
    await visible(fare.getByRole('img', { name: 'Marcha blanca: día 82 de 90; efectivo hasta el 28 feb 2027', exact: true }), 'timeline on day 82');
    await visible(fare.getByText('quedan 9 días', { exact: true }), '9 days left');
    const days = await fare.locator('[data-fare-cash-days]').getAttribute('data-fare-cash-days');
    if (days !== '9') fail(`Expected data-fare-cash-days="9" on 20-02-2027, got ${days}.`);
  });
  await withSession({ url: '/?route=30QE', clock: '2027-03-01T10:30:00-03:00' }, async ({ page }) => {
    const fare = page.locator('[data-fare-busapp="electronic"]');
    await visible(fare.getByText('sin efectivo desde el 1 mar 2027', { exact: true }), 'electronic-only phase chip');
    if ((await page.locator('[data-payment-timeline]').count()) > 0) fail('The payment timeline is still shown after the cash period.');
  });
  // Tarjeta BusApp abierta al pasar la medianoche del último día: la barra sigue al reloj.
  await withSession({ url: '/?panel=tarjeta', clock: '2027-02-28T23:58:30-03:00', playwrightClock: true }, async ({ page }) => {
    const timeline = page.locator('[data-busapp-card] [data-payment-timeline]');
    await visible(timeline.getByText('hoy es el último día', { exact: true }), 'last cash day in Tarjeta BusApp');
    await page.clock.fastForward('03:00');
    await page
      .waitForFunction(() => document.querySelector('[data-busapp-card] [data-payment-timeline]') === null, null, { timeout: 5_000 })
      .catch(() => fail('Tarjeta BusApp still shows the cash period after midnight of 28-02-2027.'));
  });
});

const FUTURE_PROJECT = FUTURE_PROJECTS[0];
// El smoke corre en claro: el color del trazado en el canvas es el del tema claro.
const FUTURE_COLOR = FUTURE_PROJECT_COLOR.light[FUTURE_PROJECT.mode];
// La ficha muestra el tipo de respaldo y el comienzo de la etiqueta del acto.
const FUTURE_ACT = new RegExp(
  `${literal(FUTURE_BACKING_LABEL[FUTURE_PROJECT.backing])}[\\s\\S]*${literal(FUTURE_PROJECT.act.label.slice(0, 40))}`,
);

step('F1 tramos futuros: capa con replace, leyenda, ficha con Atrás y clic en el trazado', () =>
  withSession({}, async ({ page }) => {
    // El listener va antes de navegar: así cuenta también lo que pide la carga inicial.
    const geometryRequests: string[] = [];
    page.on('request', (request) => {
      if (/future-projects-geometry/.test(request.url())) geometryRequests.push(request.url());
    });
    await goto(page, '/?lineas=&micros=off');
    await wait(1_000);
    if (geometryRequests.length > 0) fail('The future projects geometry loaded with the layer off.');
    const dialog = await capas(page);
    const length = await page.evaluate(() => history.length);
    await dialog.getByRole('switch', { name: UI.layerFuture }).click();
    await waitForUrl(page, (u) => param(u, 'futuros') === '1', 'Expected futuros=1 after the switch');
    if ((await page.evaluate(() => history.length)) !== length) fail('Turning on Tramos futuros pushed a history entry.');
    await page.keyboard.press('Escape');
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Escape closes Capas');
    await visible(
      page.locator(`[data-legend-symbol="future-${FUTURE_PROJECT.mode}"]`).filter({ hasText: 'Tramo futuro' }),
      'legend row for the future layer',
    );
    if (geometryRequests.length === 0) fail('The future projects geometry never loaded with the layer on.');

    await goto(page, `/?lineas=&micros=off&futuros=1&proyecto=${FUTURE_PROJECT.id}`);
    await surfaceWith(page, /Todavía no existe/, 'project sheet says it does not exist yet');
    await surfaceWith(page, FUTURE_ACT, 'project sheet shows the official backing');
    await visible(page.getByRole('link', { name: /Ver en el wiki/i }), 'project sheet links to the wiki');
    await page.goBack();
    await noSurface(page, 'Back closes the project sheet');
    await waitForUrl(page, (u) => !u.searchParams.has('proyecto') && param(u, 'futuros') === '1', 'Back keeps futuros=1');

    // El mapa quedó sobre el tramo: tocar el trazado del canvas abre la ficha.
    await wait(800);
    const point = await linePoint(page, FUTURE_COLOR);
    await page.mouse.click(point.x, point.y);
    await surfaceWith(page, /Todavía no existe/, 'clicking the dashed line opens the project sheet');
    await waitForUrl(page, (u) => param(u, 'proyecto') === FUTURE_PROJECT.id, 'Expected ?proyecto= after the click');

    // Un <MapLink project> del wiki: ?focus=project:<id> abre la ficha y sale de
    // la URL. Con la capa apagada el proyecto abierto se dibuja solo y se borra
    // al cerrar la ficha.
    await goto(page, `/?lineas=&micros=off&focus=project:${FUTURE_PROJECT.id}`);
    await surfaceWith(page, /Todavía no existe/, 'project sheet from ?focus=project:');
    await waitForUrl(
      page,
      (u) => param(u, 'proyecto') === FUTURE_PROJECT.id && !u.searchParams.has('focus') && !u.searchParams.has('futuros'),
      'Expected ?proyecto= instead of focus=, with the layer off',
    );
    await wait(1_000);
    await linePoint(page, FUTURE_COLOR);
    await page.keyboard.press('Escape');
    await noSurface(page, 'Escape closes the project sheet');
    await wait(500);
    const stillDrawn = await linePoint(page, FUTURE_COLOR).then(
      () => true,
      () => false,
    );
    if (stillDrawn) fail('The project line stayed on the map after closing its sheet with the layer off.');
  }),
);

step('F2 proyectos: «En proyecto» en la ficha de la línea y sus líneas de hoy en la del proyecto', () =>
  withSession({}, async ({ page }) => {
    const geometryRequests: string[] = [];
    page.on('request', (request) => {
      if (/future-projects-geometry/.test(request.url())) geometryRequests.push(request.url());
    });
    // La 30QE no se cruza con ningún proyecto: su ficha no baja la geometría.
    await goto(page, '/?lineas=&micros=off&route=30QE');
    await surfaceWith(page, /Sentidos/, '30QE route sheet');
    await wait(1_000);
    if (geometryRequests.length > 0) fail('Opening the 30QE route sheet loaded the future projects geometry.');
    if ((await surface(page).locator('[data-route-projects]').count()) > 0) fail('The 30QE route sheet shows «En proyecto».');

    // La 302 va por el corredor de la Ruta 160 y en paralelo al Biotrén a Lota.
    await goto(page, '/?lineas=&micros=off&route=302');
    const projects = surface(page).locator('[data-route-projects]');
    await visible(projects.locator('[data-route-project="corredor-ruta-160"][data-relation="via"]'), '302 runs on the Ruta 160 corridor');
    await visible(
      projects.locator('[data-route-project="biotren-extension-coronel-lota"][data-relation="parallel"]'),
      '302 runs along the Biotrén extension to Lota',
    );
    await visible(projects.getByText('Todavía no existen', { exact: true }), '«Todavía no existen» once, by the section title');
    if (geometryRequests.length === 0) fail('The 302 route sheet never loaded the future projects geometry.');

    await projects.locator('[data-route-project="biotren-extension-coronel-lota"]').click();
    await surfaceWith(page, /Todavía no existe/, 'project sheet from its row in the route sheet');
    await waitForUrl(page, (u) => param(u, 'proyecto') === 'biotren-extension-coronel-lota', 'Expected ?proyecto= after the row');
    const today = surface(page).locator('[data-future-routes]');
    for (const code of ['L2', '302', '304']) await visible(today.getByRole('button', { name: `Abrir la línea ${code}` }), `${code} in «Líneas de hoy por aquí»`);
    await today.getByRole('button', { name: 'Abrir la línea L2' }).click();
    await waitForUrl(page, (u) => param(u, 'route') === 'L2', 'Expected ?route=L2 from «Líneas de hoy por aquí»');
    await visible(
      surface(page).locator('[data-route-project="biotren-extension-coronel-lota"][data-relation="extends"]').getByText('sigue desde Coronel'),
      'L2 says the extension follows it from Coronel',
    );
    await page.goBack();
    await waitForUrl(page, (u) => param(u, 'proyecto') === 'biotren-extension-coronel-lota', 'Back returns to the project sheet');
    await page.goBack();
    await waitForUrl(page, (u) => param(u, 'route') === '302', 'Back again returns to the 302');
  }),
);

const RURAL = RURAL_SERVICE_BY_CODE.get('CTR0402')!;

step('RU1 buses rurales: capa con replace, leyenda, ficha con Atrás y focus del wiki', () =>
  withSession({}, async ({ page }) => {
    const geometryRequests: string[] = [];
    page.on('request', (request) => {
      if (/rural-routes/.test(request.url())) geometryRequests.push(request.url());
    });
    await goto(page, '/?lineas=&micros=off');
    await wait(1_000);
    if (geometryRequests.length > 0) fail('The rural routes loaded with the layer off.');
    const dialog = await capas(page);
    const length = await page.evaluate(() => history.length);
    await dialog.getByRole('switch', { name: UI.layerRural }).click();
    await waitForUrl(page, (u) => param(u, 'rurales') === '1', 'Expected rurales=1 after the switch');
    if ((await page.evaluate(() => history.length)) !== length) fail('Turning on Buses rurales pushed a history entry.');
    // Los que caen fuera del mapa de la ciudad se cuentan, con «Ver» para encuadrarlos.
    const outside = page.locator('[data-map-notice]').filter({ hasText: /\d+ servicios? rurales? fuera de la vista/ });
    await visible(outside, 'notice "N servicios rurales fuera de la vista"');
    await page.keyboard.press('Escape');
    await gone(page.getByRole('dialog', { name: UI.layers }), 'Escape closes Capas');
    await outside.getByRole('button', { name: 'Ver' }).click();
    if ((await page.evaluate(() => history.length)) !== length) fail('«Ver» on the out-of-view notice pushed a history entry.');
    await visible(page.locator('[data-legend-symbol="rural"]'), 'legend row for the rural layer');
    if (geometryRequests.length === 0) fail('The rural routes never loaded with the layer on.');

    await goto(page, `/?lineas=&micros=off&rurales=1&rural=${RURAL.code}`);
    await surfaceWith(page, /Bus rural subsidiado/, 'rural sheet opens from ?rural=');
    await surfaceWith(page, /Persona natural/, 'rural sheet hides the name of a natural-person operator');
    await visible(page.getByRole('link', { name: /Ver en el wiki/i }), 'rural sheet links to the wiki');
    await page.goBack();
    await noSurface(page, 'Back closes the rural sheet');
    await waitForUrl(page, (u) => !u.searchParams.has('rural') && param(u, 'rurales') === '1', 'Back keeps rurales=1');

    // Un <MapLink rural> del wiki: ?focus=rural:<código> abre la ficha y sale de la URL.
    await goto(page, `/?lineas=&micros=off&focus=rural:${RURAL.code}`);
    await surfaceWith(page, new RegExp(literal(RURAL.name)), 'rural sheet from ?focus=rural:');
    await waitForUrl(
      page,
      (u) => param(u, 'rural') === RURAL.code && !u.searchParams.has('focus') && !u.searchParams.has('rurales'),
      'Expected ?rural= instead of focus=, with the layer off',
    );
  }),
);

/** Luminancia relativa (WCAG) de un color computado: "rgb(82, 82, 91)". */
function luminance(color: string): number {
  const [r, g, b] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map((c) => {
    const v = Number(c) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const computed = (locator: Locator) =>
  locator.evaluate((el) => {
    const s = getComputedStyle(el);
    return { color: s.color, background: s.backgroundColor };
  });

/** Segmentos (SegmentedControl) y pestañas a la vista con menos de 40 px de alto. */
function shortControls(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[role="tab"], [role="radiogroup"] > [role="radio"], [role="group"] > button[aria-pressed]')]
      .filter((el) => el.checkVisibility())
      .flatMap((el) => {
        const { height } = el.getBoundingClientRect();
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '';
        return height < 39.5 ? [`«${name}» ${height.toFixed(1)} px`] : [];
      }),
  );
}

/**
 * Con el foco de teclado, la sombra de un control debe ser solo el anillo de
 * .focus-ring (index.css): 2 px del fondo y 2 px de --ring. Devuelve lo que
 * sobra o falta, o '' si está.
 */
async function keyboardFocusRing(page: Page, locator: Locator): Promise<string> {
  // Tras una tecla, focus() cuenta como foco de teclado (:focus-visible).
  await page.keyboard.press('Shift');
  await locator.focus();
  await wait(250); // la transición de 150 ms de la sombra
  return locator.evaluate((el) => {
    if (!el.matches(':focus-visible')) return 'no :focus-visible';
    const probe = document.createElement('div');
    probe.style.color = 'hsl(var(--background))';
    probe.style.backgroundColor = 'hsl(var(--ring))';
    document.body.append(probe);
    const { color: background, backgroundColor: ring } = getComputedStyle(probe);
    probe.remove();
    const shadow = getComputedStyle(el).boxShadow;
    return shadow === `${background} 0px 0px 0px 2px, ${ring} 0px 0px 0px 4px` ? '' : shadow;
  });
}

step('T1 táctil: segmentos y pestañas de 40 px, sin hover pegado y la elegida a la vista en oscuro', () =>
  withSession({ mobile: true, url: '/?route=401&tab=recorrido' }, async ({ page }) => {
    // Un teléfono no tiene hover: las clases hover: no aplican (future.hoverOnlyWhenSupported).
    if (await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)) {
      fail('The touch context reports a hover-capable fine pointer.');
    }
    const sentido = page.getByRole('group', { name: UI.direction });
    await visible(sentido, '401 direction group');
    const both = sentido.getByRole('button', { name: UI.directionBoth });
    const toConcepcion = sentido.getByRole('button', { name: /Concepción$/ });
    const toTome = sentido.getByRole('button', { name: /Tomé$/ });
    const short: string[] = [];
    short.push(...(await shortControls(page)));
    await page.getByRole('tab', { name: UI.tabSchedule }).tap();
    await visible(page.getByRole('group', { name: UI.weekday }), 'day selector in Horarios');
    short.push(...(await shortControls(page)));
    await page.getByRole('tab', { name: UI.tabRoute }).tap();

    // Tocar un sentido y volver a "Ambos": el sentido tocado no queda marcado
    // (el dedo sobre él deja el :hover, como en un teléfono).
    await toConcepcion.tap();
    await visible(sentido.getByRole('button', { name: /Concepción$/, pressed: true }), '401 → Concepción pressed');
    await both.tap();
    await visible(sentido.getByRole('button', { name: UI.directionBoth, pressed: true }), '"Ambos" pressed again');
    await toConcepcion.hover();
    await wait(300);
    const [concepcion, tome] = [await computed(toConcepcion), await computed(toTome)];
    if (concepcion.color !== tome.color || concepcion.background !== tome.background) {
      fail(`Sticky hover after tapping: Concepción ${JSON.stringify(concepcion)} vs Tomé ${JSON.stringify(tome)}.`);
    }
    const lightSelected = await computed(both);
    if (lightSelected.background !== 'rgb(255, 255, 255)') fail(`Light chosen segment is ${lightSelected.background}, not white.`);
    // El anillo de foco se ve sobre la elegida: la sombra de la pestaña activa no lo tapa.
    const activeTab = page.getByRole('tab', { name: UI.tabRoute });
    for (const theme of ['light', 'dark'] as const) {
      if (theme === 'dark') {
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.reload({ waitUntil: 'load' });
        await visible(both, '401 direction group in dark');
      }
      for (const [name, control] of [['active tab "Recorrido"', activeTab], ['chosen segment "Ambos"', both]] as const) {
        const wrong = await keyboardFocusRing(page, control);
        if (wrong) fail(`Keyboard focus ring missing on the ${name} in ${theme}: ${wrong}`);
      }
    }

    // En oscuro la elegida (segmento y pestaña, la misma receta) se ve más clara que el riel.
    if (!(await page.evaluate(() => document.documentElement.classList.contains('dark')))) fail('Dark scheme did not apply.');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await wait(300);
    const selected = await computed(both);
    const rail = await computed(sentido);
    const tab = await computed(activeTab);
    if (contrast(selected.background, rail.background) < 1.8) {
      fail(`Dark chosen segment ${selected.background} vs rail ${rail.background}: ${contrast(selected.background, rail.background).toFixed(2)}:1 (min 1.8).`);
    }
    if (tab.background !== selected.background) fail(`Dark active tab ${tab.background} differs from the chosen segment ${selected.background}.`);

    // Fuera de la ficha: el alcance de «Ahora en el mapa» (que va con alguna línea) y los filtros de la barra lateral.
    await goto(page, '/?lineas=401');
    await page.getByRole('button', { name: UI.microsStatus }).tap();
    await visible(page.getByRole('radiogroup', { name: UI.microsScope }), `"${UI.microsScope}"`);
    short.push(...(await shortControls(page)));
    await page.getByRole('button', { name: UI.sidebarToggle }).tap();
    await visible(page.getByRole('group', { name: 'Filtrar la lista' }), 'sidebar filters');
    short.push(...(await shortControls(page)));
    if (short.length > 0) fail(`Segments or tabs under 40 px at 390 px: ${[...new Set(short)].join(', ')}`);
  }),
);

/** Lo que el rect de [data-surface] (o del selector dado) tapa de la atribución del mapa, en px de alto; null si no se cruzan. */
function attributionCovered(page: Page, selector = '[data-surface]'): Promise<string | null> {
  return page.evaluate((sel) => {
    const attribution = document.querySelector('.leaflet-control-attribution')?.getBoundingClientRect();
    const sheet = document.querySelector(sel)?.getBoundingClientRect();
    if (!attribution || !sheet) return `missing ${attribution ? sel : 'attribution'}`;
    const x = Math.min(attribution.right, sheet.right) - Math.max(attribution.left, sheet.left);
    const y = Math.min(attribution.bottom, sheet.bottom) - Math.max(attribution.top, sheet.top);
    return x > 0.5 && y > 0.5 ? `${y.toFixed(1)} px (attribution ${attribution.top}–${attribution.bottom}, ${sel} bottom ${sheet.bottom})` : null;
  }, selector);
}

const scrollEdge = (page: Page) =>
  page.locator('[data-surface] [data-scroll-edge]').evaluate((el) => {
    const s = getComputedStyle(el);
    const area = document.querySelector<HTMLElement>('[data-surface] .scroll-fade-y');
    return {
      scrolled: el.getAttribute('data-scrolled'),
      width: s.borderBottomWidth,
      color: s.borderBottomColor,
      atEnd: area?.getAttribute('data-at-end') ?? null,
    };
  });

step('H1 hoja móvil: el sentido en una fila de 44 px, borde de la zona fija al desplazar y la atribución a la vista', () =>
  withSession({ mobile: true, url: '/?route=30QE&tab=recorrido' }, async ({ page }) => {
    const sentido = page.getByRole('group', { name: UI.direction });
    await visible(sentido.getByRole('button', { name: /^30E / }), '30E direction');
    const boxes = await sentido.getByRole('button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    if (boxes.length !== 3) fail(`Expected Ambos and two directions, got ${boxes.length} buttons.`);
    if (new Set(boxes.map((b) => Math.round(b.top))).size !== 1) fail(`Direction buttons are not in one row: tops ${boxes.map((b) => b.top).join(', ')}.`);
    const short = boxes.filter((b) => b.height < 44);
    if (short.length > 0) fail(`Direction buttons under 44 px: ${boxes.map((b) => b.height).join(', ')}.`);
    // En Info los dos sentidos son filas que se tocan, sin el selector encima.
    await page.getByRole('tab', { name: UI.tabInfo }).click();
    await gone(sentido, 'the direction picker in Info');
    await visible(surface(page).getByRole('button', { name: /^30E / }), '30E row in Info');

    // Sin desplazar: sin borde y, con contenido debajo, el degradado de abajo (data-at-end="false").
    await page.waitForFunction(() => document.querySelector('[data-surface] [data-scroll-edge]')?.getAttribute('data-scrolled') === 'false');
    let edge = await scrollEdge(page);
    if (edge.color !== 'rgba(0, 0, 0, 0)' || edge.atEnd !== 'false') fail(`Unscrolled Info: ${JSON.stringify(edge)}.`);
    await page.locator('[data-surface] [data-radix-scroll-area-viewport]').evaluate((el) => el.scrollTo({ top: 40 }));
    await page.waitForFunction(() => document.querySelector('[data-surface] [data-scroll-edge]')?.getAttribute('data-scrolled') === 'true', null, { timeout: 3_000 }).catch(() =>
      fail('Scrolling Info by 40 px did not mark the fixed zone (data-scrolled).'),
    );
    await wait(250);
    edge = await scrollEdge(page);
    if (edge.width !== '1px' || edge.color === 'rgba(0, 0, 0, 0)') fail(`Fixed zone border after scrolling: ${JSON.stringify(edge)}.`);
    await page.locator('[data-surface] [data-radix-scroll-area-viewport]').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await page.waitForFunction(() => document.querySelector('[data-surface] .scroll-fade-y')?.getAttribute('data-at-end') === 'true', null, { timeout: 3_000 }).catch(() =>
      fail('At the end of Info the area is not marked data-at-end="true".'),
    );
    // Otra pestaña monta otra área, que parte arriba: la zona fija pierde el borde.
    const snap = () => surface(page).first().getAttribute('data-snap');
    if ((await snap()) !== 'half') fail(`The route sheet should open at half height, got ${await snap()}.`);
    await page.getByRole('tab', { name: UI.tabRoute }).click();
    await page.waitForFunction(() => document.querySelector('[data-surface] [data-scroll-edge]')?.getAttribute('data-scrolled') === 'false', null, { timeout: 3_000 }).catch(() =>
      fail('The fixed zone kept its scrolled border after switching tabs.'),
    );
    // A media altura, bajo el encabezado de la ficha no quedaba nada de la
    // pestaña pedida (iPhone 13 con las barras de Safari): la hoja sube entera.
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'full', null, { timeout: 3_000 }).catch(async () =>
      fail(`Switching tabs at half height left the sheet at ${await snap()}, with the tab under the edge.`),
    );

    // La atribución del mapa queda entera bajo la hoja en sus tres alturas.
    await page.getByRole('tab', { name: UI.tabInfo }).click();
    await page.getByRole('button', { name: UI.collapsePanel }).click();
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'half');
    await railClearOfSheet(page, 'route sheet at half height');
    let covered = await attributionCovered(page);
    if (covered) fail(`Half-height sheet covers the map attribution: ${covered}.`);
    await page.getByRole('button', { name: UI.expandPanel }).click();
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'full');
    await wait(450);
    covered = await attributionCovered(page);
    if (covered) fail(`Full sheet covers the map attribution: ${covered}.`);
    await page.getByRole('button', { name: UI.collapsePanel }).click();
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'half');
    // La hoja baja con una transición de 300 ms: la manija se mide ya en su lugar.
    await wait(450);
    const handle = await page.getByRole('button', { name: UI.expandPanel }).boundingBox();
    if (!handle) fail('No sheet handle');
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 160, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'peek', null, { timeout: 5_000 }).catch(async () =>
      fail(`Expected peek after a swipe down, got ${await snap()}`),
    );
    await wait(450);
    covered = await attributionCovered(page);
    if (covered) fail(`Peeking sheet covers the map attribution: ${covered}.`);
  }),
);

step('H2 Capas en el teléfono: sin manija que no se arrastra y sobre la atribución', () =>
  withSession({ mobile: true, url: '/' }, async ({ page }) => {
    const dialog = await capas(page);
    // Lo primero del panel es su encabezado (rótulo, «Capas» y «×»), no una manija.
    const first = await dialog.evaluate((el) => {
      const head = el.firstElementChild;
      return head?.querySelector('h2')?.textContent ?? `${head?.tagName} aria-hidden=${head?.getAttribute('aria-hidden')}`;
    });
    if (first !== 'Capas') fail(`The mobile Capas panel starts with ${first}, not its header (a handle that does not drag?).`);
    const covered = await attributionCovered(page, '[role="dialog"][aria-label="Capas del mapa"]');
    if (covered) fail(`Mobile Capas covers the map attribution: ${covered}.`);
  }),
);

step('H3 teléfono plegado de 280 px: la atribución entera, aunque ocupe dos líneas, y la hoja y Capas sobre ella', () =>
  withSession({ mobile: true, viewport: { width: 280, height: 653 }, url: '/?route=30QE' }, async ({ page }) => {
    await visible(page.getByRole('tab', { name: UI.tabInfo }), 'route sheet at 280 px');
    const box = await page.locator('.leaflet-control-attribution').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, height: r.height, overflow: el.scrollWidth - el.clientWidth };
    });
    if (box.left < 0 || box.right > 280 || box.overflow > 0) fail(`The map attribution is cut at 280 px: ${JSON.stringify(box)}.`);
    await wait(450);
    let covered = await attributionCovered(page);
    if (covered) fail(`Half-height sheet covers the map attribution at 280 px: ${covered}.`);
    await page.getByRole('button', { name: UI.expandPanel }).click();
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'full');
    await wait(450);
    covered = await attributionCovered(page);
    if (covered) fail(`Full sheet covers the map attribution at 280 px: ${covered}.`);
    await goto(page, '/');
    await capas(page);
    covered = await attributionCovered(page, '[role="dialog"][aria-label="Capas del mapa"]');
    if (covered) fail(`Mobile Capas covers the map attribution at 280 px: ${covered}.`);
  }),
);

step('H4 créditos del mapa: desplegados al abrir, plegados a los 5 s o con un gesto sobre el mapa (no cuando el visor lo mueve), el (i) los despliega y con el mapa de Esri no se pliegan solos', async () => {
  const toggle = (page: Page) => page.getByRole('button', { name: UI.mapCredits });
  const isOpen = async (page: Page) => (await toggle(page).getAttribute('aria-expanded')) === 'true';
  const folds = (page: Page, timeout: number, what: string) =>
    page
      .waitForFunction(() => document.querySelector('.map-credits-toggle')?.getAttribute('aria-expanded') === 'false', null, { timeout })
      .catch(() => fail(what));
  // Al abrir con una línea (el visor encuadra el mapa solo): desplegados en una
  // fila, con OpenStreetMap enlazado a su licencia; a los 5 s, el (i) solo en la esquina.
  await withSession({ mobile: true, url: '/?route=30QE' }, async ({ page }) => {
    await visible(surface(page).first(), 'route sheet');
    if (!(await isOpen(page))) fail('The map credits are not open when the viewer starts (did the viewer fitting the map fold them?).');
    const osm = page.locator('.map-credits').getByRole('link', { name: '© OpenStreetMap' });
    await visible(osm, 'OpenStreetMap credit');
    if ((await osm.getAttribute('href')) !== 'https://www.openstreetmap.org/copyright') fail('The OpenStreetMap credit does not link to its licence.');
    const row = await page.locator('.map-credits').evaluate((el) => el.getBoundingClientRect().height);
    if (row > 15) fail(`Open map credits take ${row} px on a 390 px phone, expected one 14 px row.`);
    await folds(page, 7_000, 'The map credits did not fold by themselves after 5 s.');
    const chip = await page.locator('.map-credits').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height, right: innerWidth - r.right, text: (el as HTMLElement).innerText.trim() };
    });
    if (chip.width > 24 || chip.height > 15 || Math.abs(chip.right) > 0.5 || chip.text) fail(`Folded credits are not a small (i) in the corner: ${JSON.stringify(chip)}.`);
    const covered = await attributionCovered(page);
    if (covered) fail(`The route sheet covers the folded map credits: ${covered}.`);
  });
  // Desplegados con el (i) no se pliegan solos; un toque al mapa sí.
  await withSession({ mobile: true, url: '/' }, async ({ page }) => {
    await folds(page, 7_000, 'The map credits did not fold by themselves after 5 s.');
    await toggle(page).tap();
    await visible(page.locator('.map-credits').getByRole('link', { name: '© OpenStreetMap' }), 'credits after tapping (i)');
    await wait(5_500);
    if (!(await isOpen(page))) fail('Credits opened with (i) folded by themselves.');
    await page.touchscreen.tap(160, 420);
    await folds(page, 2_000, 'A tap on the map did not fold the credits opened with (i).');
  });
  // Una rueda sobre el mapa los pliega antes de los 5 s.
  await withSession({ url: '/' }, async ({ page }) => {
    if (!(await isOpen(page))) fail('The map credits are not open when the viewer starts on a desktop.');
    const box = (await page.locator('.leaflet-container').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -200);
    await folds(page, 2_000, 'Zooming the map with the wheel did not fold the credits.');
  });
  // Sin WebGL2 queda el mapa de Esri, que pide sus nombres a la vista: no se pliegan solos.
  await withSession({ mobile: true }, async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, 'WebGL2RenderingContext');
    });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    await page.route('**/server.arcgisonline.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: png }));
    await goto(page, '/');
    await visible(page.locator('.map-credits').getByRole('link', { name: 'Esri' }), 'Esri credit with the fallback basemap');
    await page.touchscreen.tap(160, 420);
    await wait(5_500);
    if (!(await isOpen(page))) fail('With the Esri basemap the map credits folded by themselves.');
  });
});

const fontSize = (locator: Locator) => locator.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

/** Textos a la vista bajo 11 px, sin la atribución del mapa (Leaflet la deja en 10 px). */
function smallText(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.body.querySelectorAll<HTMLElement>('*')].flatMap((el) => {
      if (el.closest('.leaflet-control-attribution') || !el.checkVisibility()) return [];
      const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      const size = parseFloat(getComputedStyle(el).fontSize);
      return ownText && size < 10.95 ? [`${size} px «${el.textContent?.trim().slice(0, 30)}»`] : [];
    }),
  );
}

/**
 * Textos a la vista con un tamaño fuera de la escala (src/lib/type-scale.ts):
 * nota 11, detalle 12, cuerpo 13, destacado 15, título 18 e insignia 22. Fuera
 * quedan la atribución del mapa (10 px), los campos de texto (16 px en el
 * teléfono) y las cifras dentro de una marca del mapa.
 */
function offScaleText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const scale = new Set([11, 12, 13, 15, 18, 22]);
    return [...document.body.querySelectorAll<HTMLElement>('*')].flatMap((el) => {
      if (el.closest('.leaflet-control-attribution, .leaflet-marker-icon, input, textarea, [cmdk-input], .sr-only') || !el.checkVisibility()) return [];
      const ownText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      const size = parseFloat(getComputedStyle(el).fontSize);
      return ownText && !scale.has(size) ? [`${size} px «${el.textContent?.trim().slice(0, 30)}»`] : [];
    });
  });
}

step('T2 escala de letras: títulos de sección de 15 px, filas de 13, insignia chica de 13 y contadores de 11', async () => {
  await withSession({ url: '/?route=30QE' }, async ({ page }) => {
    const sheet = surface(page);
    const label = sheet.getByText('Sentidos', { exact: true });
    await visible(label, '"Sentidos" section label');
    const [labelSize, rowSize] = [await fontSize(label), await fontSize(sheet.locator('li').getByText('a Higueras', { exact: true }))];
    if (labelSize !== 15 || rowSize !== 13) fail(`Section label is ${labelSize} px; its row title "30Q a Higueras" is ${rowSize} px (expected 15 and 13).`);
    const off = await offScaleText(page);
    if (off.length > 0) fail(`Text off the type scale in the 30Q/E sheet: ${off.join(', ')}`);
    const aside = sheet.getByText(/^hoy, lunes$/).first();
    const asideStyle = await aside.evaluate((el) => {
      const s = getComputedStyle(el);
      return `${s.fontSize} ${s.fontVariantNumeric}`;
    });
    if (asideStyle !== '12px tabular-nums') fail(`Section label aside is "${asideStyle}" (expected 12px tabular-nums).`);
  });
  await withSession({ url: '/?lineas=24MF,401,421,L1,302&recarga=1' }, async ({ page }) => {
    const badge = page.locator('[data-gps-line]').first().locator(':scope > :first-child');
    await visible(badge, 'small route badge in the GPS detail');
    // La misma letra que la grande (Roboto Condensed 700), más chica: 13 px y al menos 2,5 rem.
    const { size, minWidth, family, weight } = await badge.evaluate((el) => {
      const s = getComputedStyle(el);
      return { size: parseFloat(s.fontSize), minWidth: parseFloat(s.minWidth), family: s.fontFamily, weight: s.fontWeight };
    });
    if (size !== 13 || minWidth !== 40 || !family.includes('Roboto Condensed') || weight !== '700') {
      fail(`Small route badge is ${size} px ${weight} ${family} with min-width ${minWidth} px (expected 13 px Roboto Condensed 700, 40).`);
    }
    const counter = page.getByRole('button', { name: UI.layers }).locator('span').filter({ hasText: /^\d+$/ });
    await visible(counter, 'Capas counter with a layer on');
    const counterBox = await counter.boundingBox();
    if ((await fontSize(counter)) !== 11 || Math.round(counterBox?.height ?? 0) !== 18) {
      fail(`Capas counter is ${await fontSize(counter)} px, ${counterBox?.height} px tall (expected 11 and 18).`);
    }
    const small = await smallText(page);
    if (small.length > 0) fail(`Text under 11 px with the GPS detail open: ${small.join(', ')}`);
    const off = await offScaleText(page);
    if (off.length > 0) fail(`Text off the type scale with the GPS detail open: ${off.join(', ')}`);
  });
  await withSession({ url: '/', geolocation: PLAZA }, async ({ page }) => {
    await page.getByRole('button', { name: UI.myLocation }).click();
    await visible(page.locator('[data-nearby-card] [data-next-live="live"] [data-realtime]'), 'next arrivals in "Cerca de ti"');
    const small = await smallText(page);
    if (small.length > 0) fail(`Text under 11 px in "Cerca de ti": ${small.join(', ')}`);
    const off = await offScaleText(page);
    if (off.length > 0) fail(`Text off the type scale in "Cerca de ti": ${off.join(', ')}`);
  });
});

// En el teléfono el mouseover emulado y el clic llegan del mismo toque: el
// clic no debe cerrar el globo que acaba de abrir (en iPhone duraba lo que el
// desvanecido de Leaflet). Tocar un lugar vacío del mapa sí lo cierra. Lo
// mismo en un marcador DOM sin ficha (calidad del aire, SINCA simulado).
const SINCA_FIXTURE = [
  {
    nombre: 'Estación de prueba',
    key: 'smoke',
    latitud: -36.8201,
    longitud: -73.0444,
    comuna: 'Concepción',
    red: 'SINCA',
    region: 'Biobío',
    realtime: [{ code: 'PM25', info: { cols: [{ label: 'hora' }, { label: 'valor' }], rows: [{ c: [{ v: '08:00' }, { v: 18 }] }] } }],
  },
];

step('T3 táctil: tocar un dato sin ficha (colegio, calidad del aire) deja su globo; tocar el mapa vacío lo cierra', async () => {
  const tooltip = (page: Page) => page.locator('.leaflet-tooltip.map-tooltip-wrap');
  await withSession({ mobile: true }, async ({ page }) => {
    await page.route('https://sinca.mma.gob.cl/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SINCA_FIXTURE) }),
    );
    await goto(page, '/?lineas=&micros=off&aire=1');
    const station = page.locator('.aq-marker-wrap').first();
    await visible(station, 'air quality station');
    const box = await station.boundingBox();
    if (!box) fail('Air quality station has no box');
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await visible(tooltip(page), 'tooltip after tapping an air quality station');
    await wait(1_000);
    if (!(await tooltip(page).isVisible())) fail('The tooltip of a tapped air quality station closed by itself.');
    const text = (await tooltip(page).textContent()) ?? '';
    if (!text.includes('Estación de prueba')) fail(`Unexpected tooltip after tapping an air quality station: "${text}"`);
  });
  await withSession({ mobile: true, url: '/?lineas=&micros=off&educacion=1' }, async ({ page }) => {
    const tip = tooltip(page);
    await wait(1_500);
    const school = await linePoint(page, SCHOOL_COLOR.school);
    await page.touchscreen.tap(school.x, school.y);
    await visible(tip, 'tooltip after tapping a school');
    await wait(1_000);
    if (!(await tip.isVisible())) fail('The tooltip of a tapped school closed by itself.');
    const text = (await tip.textContent()) ?? '';
    if (!/Colegio|Jardín infantil|Liceo|Universidad/.test(text)) fail(`Unexpected tooltip after tapping a school: "${text}"`);

    // Un punto con 40 px vacíos alrededor en el canvas de vectores y sin interfaz encima.
    const empty = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.leaflet-overlay-pane canvas:not(.vehicle-canvas)');
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return null;
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const rect = canvas.getBoundingClientRect();
      const r = Math.ceil((40 * width) / rect.width);
      const clear = (cx: number, cy: number) => {
        for (let y = cy - r; y <= cy + r; y += 2) {
          for (let x = cx - r; x <= cx + r; x += 2) if (data[(y * width + x) * 4 + 3] !== 0) return false;
        }
        return true;
      };
      for (let y = r; y < height - r; y += r) {
        for (let x = r; x < width - r; x += r) {
          const px = rect.left + (x * rect.width) / width;
          const py = rect.top + (y * rect.height) / height;
          if (document.elementFromPoint(px, py) === canvas && clear(x, y)) return { x: px, y: py };
        }
      }
      return null;
    });
    if (!empty) fail('No empty spot on the map to tap');
    await page.touchscreen.tap(empty.x, empty.y);
    await gone(tip, 'tooltip after tapping an empty spot of the map');
  });
});

// ── Accesibilidad ───────────────────────────────────────────────────────────

async function waitForTitle(page: Page, test: (title: string) => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  let title = await page.title();
  while (!test(title) && Date.now() < deadline) {
    await wait(100);
    title = await page.title();
  }
  if (!test(title)) fail(`${label}; document.title is "${title}"`);
}

step('A1 movimiento reducido: la ficha entra sin animación', () =>
  withSession({}, async ({ page }) => {
    // Segundos de animation-duration de la ficha recién abierta.
    const duration = async () => {
      await goto(page, '/?stop=gtfs-stop-37477');
      const section = surface(page).locator('section').first();
      await visible(section, 'stop sheet');
      return section.evaluate((el) => {
        const value = getComputedStyle(el).animationDuration;
        return value.endsWith('ms') ? parseFloat(value) / 1000 : parseFloat(value);
      });
    };
    const normal = await duration();
    if (!(normal >= 0.1)) fail(`The sheet has no entry animation to reduce (${normal} s).`);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await duration();
    if (reduced > 0.00001) fail(`With reduced motion the sheet still animates for ${reduced * 1000} ms (max 0.01 ms).`);
  }),
);

step('A2 título del documento: el paradero, la línea o el panel a la vista; el base sin ficha', () =>
  withSession({ url: '/' }, async ({ page }) => {
    await waitForTitle(page, (t) => t === BASE_TITLE, 'Expected the base title with no surface');
    const stopName = GTFS_STOPS.find((stop) => stop.id === 'gtfs-stop-37477')?.name ?? fail('No GTFS stop 37477');
    await goto(page, '/?stop=gtfs-stop-37477');
    await waitForTitle(page, (t) => t === `${stopName} · ${BASE_TITLE}`, `Expected the title to start with "${stopName}"`);
    await page.evaluate(() => history.back());
    await noSurface(page, 'Back closes the stop');
    await waitForTitle(page, (t) => t === BASE_TITLE, 'Expected the base title after Back');
    // El nombre de la línea llega con el chunk diferido de micros; en el título va con lo que es.
    await goto(page, '/?route=30QE');
    await waitForTitle(page, (t) => t === `Recorrido 30Q/E · ${BASE_TITLE}`, 'Expected the route in the title');
    await goto(page, '/?route=L1');
    await waitForTitle(page, (t) => t === `Biotrén L1 · ${BASE_TITLE}`, 'Expected the Biotrén line in the title');
    await goto(page, '/?panel=planificador');
    await waitForTitle(page, (t) => t === `Planificador · ${BASE_TITLE}`, 'Expected the panel in the title');
  }),
);

step('A3 avisos del mapa: una sola región viva, siempre montada, que se vacía y se vuelve a llenar', () =>
  withSession({ url: '/', geolocation: 'denied' }, async ({ page }) => {
    const live = page.locator('[role="status"][aria-live="polite"]');
    await visible(page.locator(DATA.microsControl), 'map overlay');
    if ((await live.count()) !== 1) fail(`Expected one polite status region before any notice, found ${await live.count()}.`);
    const handle = await live.elementHandle();
    if (!handle) fail('No live region handle.');
    if (!(await handle.evaluate((el) => el.hasAttribute('data-map-live') && el.textContent === ''))) {
      fail('The polite status region is not the empty MapHints one.');
    }
    const says = (text: RegExp | '', what: string) =>
      page
        .waitForFunction(
          ([el, source, flags]) =>
            el.isConnected &&
            el === document.querySelector('[role="status"][aria-live="polite"]') &&
            (source === '' ? el.textContent === '' : new RegExp(source, flags).test(el.textContent ?? '')),
          [handle, text === '' ? '' : text.source, text === '' ? '' : text.flags] as const,
          { timeout: 5_000 },
        )
        .catch(async () => fail(`${what}: the live region says "${await handle.evaluate((el) => el.textContent)}".`));
    await page.getByRole('button', { name: UI.myLocation }).click();
    await visible(page.locator('[data-map-notice]').filter({ hasText: /No hay permiso/ }), 'notice chip');
    await says(/No hay permiso para usar tu ubicación/, 'The notice did not go through the same live region node');
    if ((await live.count()) !== 1) fail(`Expected one polite status region with a notice, found ${await live.count()}.`);
    if ((await page.locator('[data-map-notice][role="status"]').count()) > 0) fail('The notice chip is a live region of its own.');
    // Otro intento con el aviso todavía a la vista: el mismo texto se anuncia de nuevo ahora
    // (la región se vacía y vuelve a llenarse con otro nodo), sin dejar un segundo aviso en cola.
    const first = await handle.evaluateHandle((el) => el.firstElementChild);
    await handle.evaluate((el) => {
      const seen: string[] = [];
      new MutationObserver(() => seen.push(el.textContent ?? '')).observe(el, { childList: true, subtree: true, characterData: true });
      (el as HTMLElement & { seen?: string[] }).seen = seen;
    });
    await page.getByRole('button', { name: UI.myLocation }).click();
    await page
      .waitForFunction(
        ([el, before]) => !!el.firstElementChild && el.firstElementChild !== before && /No hay permiso/.test(el.textContent ?? ''),
        [handle, first] as const,
        { timeout: 5_000 },
      )
      .catch(() => fail('A second notice with the same text, while the first was open, did not put a new node in the live region.'));
    const seen = await handle.evaluate((el) => (el as HTMLElement & { seen?: string[] }).seen ?? []);
    if (!seen.includes('')) fail(`The live region was not emptied before the repeated text: ${JSON.stringify(seen)}.`);
    if ((await page.locator('[data-map-notice]').count()) !== 1) fail('The repeated notice left more than one notice chip.');
    await page.locator('[data-map-notice]').getByRole('button', { name: 'Cerrar aviso' }).click();
    await wait(500);
    if ((await page.locator('[data-map-notice]').count()) > 0) fail('A copy of the same notice was still queued after closing it.');
    await says('', 'Closing the notice did not empty the live region');
    // Elegir un punto del planificador se anuncia por la misma región; el chip no es una región propia.
    await tool(page, 'Planificador').click();
    await page.getByRole('button', { name: UI.pickOrigin }).click();
    await visible(page.locator('[data-map-hint="pick"]'), 'pick banner');
    await says(/Toca el mapa para elegir el origen/, 'The pick banner was not announced');
    if ((await page.locator('[data-map-hint="pick"][role="status"], [data-map-hint="pick"] [role="status"]').count()) > 0) {
      fail('The pick banner is a live region of its own.');
    }
    if ((await live.count()) !== 1) fail(`Expected one polite status region while picking, found ${await live.count()}.`);
    await page.locator('[data-map-hint="pick"]').getByRole('button', { name: UI.cancel }).click();
    await gone(page.locator('[data-map-hint="pick"]'), 'pick cancelled');
    await says('', 'Cancelling the pick did not empty the live region');
  }),
);

step('A4 enlaces externos: «Código abierto» al pie de la barra (no en la cabecera) y OSM de la terminal y del centro de atracción son enlaces a otra pestaña', () =>
  withSession({ url: '/?terminal=osm-way-135488014' }, async ({ page }) => {
    if ((await page.getByRole('banner').getByRole('link', { name: /GitHub/ }).count()) > 0) fail('The header still links to GitHub (it lives at the foot of the sidebar).');
    for (const [path, link, href, label] of [
      [null, page.getByRole('complementary', { name: UI.sidebar }).getByRole('link', { name: /^Código abierto/ }), /^https:\/\/github\.com\//, 'Código abierto'],
      [null, surface(page).getByRole('link', { name: /Ver en OSM/ }), /^https:\/\/www\.openstreetmap\.org\/way\/135488014$/, 'terminal OSM'],
      ['/?poi=osm-way-264669448', surface(page).getByRole('link', { name: /Ver en OSM/ }), /^https:\/\/www\.openstreetmap\.org\/way\/264669448$/, 'POI OSM'],
    ] as const) {
      if (path) await goto(page, path);
      await visible(link, `${label} link`);
      const attrs = await link.evaluate((el) => ({
        href: el.getAttribute('href') ?? '',
        target: el.getAttribute('target'),
        rel: el.getAttribute('rel') ?? '',
        name: el.textContent ?? '',
      }));
      if (!href.test(attrs.href) || attrs.target !== '_blank' || !/noopener/.test(attrs.rel)) {
        fail(`${label} link is not an external link to a new tab: ${JSON.stringify(attrs)}`);
      }
      if (!/\(abre en otra pestaña\)/.test(attrs.name)) fail(`${label} link does not say it opens another tab: "${attrs.name}"`);
    }
  }),
);

step('A5 al cerrar el buscador sin elegir, el foco vuelve al botón de la cabecera (Escape, fondo y ×)', async () => {
  const backToButton = async (page: Page, how: string) => {
    await gone(page.getByPlaceholder(UI.searchPlaceholder), `palette closed (${how})`);
    await page
      .waitForFunction((selector) => document.activeElement?.matches(selector) === true, DATA.searchButton, {
        timeout: 5_000,
      })
      .catch(async () => {
        const active = await page.evaluate(() => {
          const el = document.activeElement;
          return el ? `${el.tagName} ${el.getAttribute('aria-label') ?? ''}`.trim() : 'none';
        });
        fail(`After closing the palette (${how}) focus is on ${active}, not the search button.`);
      });
  };
  await withSession({ url: '/' }, async ({ page }) => {
    await openPalette(page);
    await page.keyboard.press('Escape');
    await backToButton(page, 'Escape');
    await openPalette(page);
    await page.mouse.click(12, 888);
    await backToButton(page, 'backdrop');
    // Al elegir, la ficha que se abre se queda con el foco.
    await pickFromPalette(page, '30', /30Q\/E/);
    await surfaceWith(page, /30Q\/E/, 'route picked from the palette');
    await wait(400);
    const onButton = await page.evaluate((selector) => document.activeElement?.matches(selector) === true, DATA.searchButton);
    if (onButton) fail('Picking a result sent focus back to the search button instead of the sheet.');
  });
  await withSession({ mobile: true, url: '/' }, async ({ page }) => {
    await openPalette(page);
    await page.getByRole('button', { name: UI.searchClose }).click();
    await backToButton(page, '×');
  });
});

step('A6 riel del mapa: «Centrar Gran Concepción» y «Mostrar mi ubicación» con íconos distintos', () =>
  withSession({ url: '/' }, async ({ page }) => {
    const iconOf = (name: string) =>
      page.getByRole('button', { name, exact: true }).locator('svg').first().getAttribute('class');
    const recenter = (await iconOf('Centrar Gran Concepción')) ?? '';
    const locate = (await iconOf('Mostrar mi ubicación')) ?? '';
    const lucide = (cls: string) => cls.split(/\s+/).find((c) => c.startsWith('lucide-')) ?? '';
    if (!lucide(recenter) || lucide(recenter) === lucide(locate) || /crosshair|locate/.test(lucide(recenter))) {
      fail(`Recenter (${lucide(recenter)}) and my location (${lucide(locate)}) look alike.`);
    }
  }),
);

step('A7 teclado: el primer Tab ofrece «Saltar al mapa» y el siguiente cae en los controles del mapa, no en la barra lateral', () =>
  withSession({ url: '/' }, async ({ page }) => {
    await visible(page.locator(DATA.microsControl).first(), 'micros control');
    await page.locator('body').focus();
    await page.keyboard.press('Tab');
    const first = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    if (first !== 'Saltar al mapa') fail(`First Tab lands on «${first}», not on the skip link.`);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    const inMain = await page.evaluate(() => !!document.activeElement?.closest('main') && !document.activeElement.closest('aside'));
    if (!inMain) fail('After the skip link, Tab does not land inside the map.');
  }),
);

step('U1 táctil: tras tocar un terminal o un lugar, el dedo encima no deja el marcador agrandado', () =>
  withSession({ mobile: true, url: '/?terminales=1&pois=1' }, async ({ page }) => {
    for (const [selector, param, label] of [
      ['.terminal-marker', 'terminal', 'terminal'],
      ['.poi-marker', 'poi', 'place'],
    ] as const) {
      const markers = page.locator(`.leaflet-marker-pane ${selector}`);
      await visible(markers.first(), `${label} markers`);
      // Uno en el medio del mapa, lejos de la cabecera, los controles y la hoja,
      // y que no tape otro marcador (hay terminales a 100 m uno de otro).
      const inView = () =>
        markers.evaluateAll((els) =>
          els.findIndex((el) => {
            const r = el.getBoundingClientRect();
            const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
            return (
              r.top > 140 &&
              r.bottom < innerHeight * 0.4 &&
              r.left > 60 &&
              r.right < innerWidth - 70 &&
              !!top &&
              el.contains(top)
            );
          }),
        );
      let index = await inView();
      // Los terminales dependen de OSM (63 Rengo Lientur, el del centro, se borró
      // en dic-2026): si ninguno cae en la franja, se corre el mapa con el teclado
      // de Leaflet (80 px por tecla) hasta que alguno suba a ella.
      for (let press = 0; index < 0 && press < 4; press++) {
        await page.locator('.leaflet-container').first().focus();
        await page.keyboard.press('ArrowDown');
        await wait(400);
        index = await inView();
      }
      if (index < 0) fail(`No ${label} marker in the middle of the map.`);
      await markers.nth(index).tap();
      await waitForUrl(page, (u) => u.searchParams.has(param), `tapping a ${label} opens its sheet`);
      await page.goBack();
      await noSurface(page, `Back closes the ${label}`);
      // El dedo queda sobre el marcador, como en T1: sin puntero fino el :hover no lo agranda.
      index = await inView();
      if (index < 0) fail(`No ${label} marker in the middle of the map after Back.`);
      const marker = markers.nth(index);
      await marker.hover();
      await wait(300);
      const transform = await marker.evaluate((el) => getComputedStyle(el).transform);
      if (transform !== 'none') fail(`A ${label} marker under the finger is scaled on a touch screen: ${transform}.`);
    }
    // Los :hover de todos los marcadores van con la misma consulta, también los
    // que no se tocan arriba: calidad del aire (pide SINCA) y los pines
    // interurbanos (fuera de la vista inicial).
    const rules = await page.evaluate(() => {
      const hover = /\.(terminal-marker|poi-marker|aq-marker|interurban-pin|stop-marker):hover/;
      const found: string[] = [];
      const loose: string[] = [];
      const walk = (list: CSSRuleList, media: string | null) => {
        for (const rule of Array.from(list)) {
          if (rule instanceof CSSMediaRule) walk(rule.cssRules, rule.conditionText);
          else if (rule instanceof CSSStyleRule && hover.test(rule.selectorText)) {
            found.push(rule.selectorText);
            if (!media || !/hover:\s*hover/.test(media) || !/pointer:\s*fine/.test(media)) loose.push(`${rule.selectorText} @ ${media ?? 'no media query'}`);
          }
        }
      };
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          walk(sheet.cssRules, null);
        } catch {
          // Hoja de otro origen: no se puede leer (si fuera index.css, falta su :hover y falla abajo).
        }
      }
      return { found, loose };
    });
    const missing = ['terminal-marker', 'poi-marker', 'aq-marker', 'interurban-pin'].filter((name) => !rules.found.some((s) => s.includes(`.${name}:hover`)));
    if (missing.length > 0) fail(`No :hover rule found for ${missing.join(', ')}: ${rules.found.join(' | ')}.`);
    if (rules.loose.length > 0) fail(`Marker :hover rules outside (hover: hover) and (pointer: fine): ${rules.loose.join(' | ')}.`);
  }),
);

step('U2 la leyenda del mapa queda sobre la atribución de 280 px a escritorio', async () => {
  for (const options of [
    { mobile: true, viewport: { width: 280, height: 653 } },
    { mobile: true, viewport: { width: 320, height: 640 } },
    { mobile: true },
    {},
  ] satisfies OpenOptions[]) {
    await withSession({ ...options, url: '/' }, async ({ page }) => {
      const legend = '[aria-label="Leyenda del mapa"]';
      await visible(page.locator(legend), 'map legend');
      await wait(300);
      const covered = await attributionCovered(page, legend);
      if (covered) fail(`The map legend covers the attribution at ${page.viewportSize()?.width} px: ${covered}.`);
    });
  }
});

step('U3 barra lateral: el final de la lista se marca (data-at-end) al llegar abajo', () =>
  withSession({ url: '/' }, async ({ page }) => {
    const area = page.getByRole('complementary', { name: UI.sidebar }).locator('.scroll-fade-y');
    await visible(area, 'sidebar list');
    await page
      .waitForFunction(() => document.querySelector('aside[aria-label="Recorridos"] .scroll-fade-y')?.getAttribute('data-at-end') === 'false', null, {
        timeout: 5_000,
      })
      .catch(async () => fail(`The long sidebar list is not marked data-at-end="false": ${await area.getAttribute('data-at-end')}.`));
    await area.locator('[data-radix-scroll-area-viewport]').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await page
      .waitForFunction(() => document.querySelector('aside[aria-label="Recorridos"] .scroll-fade-y')?.getAttribute('data-at-end') === 'true', null, {
        timeout: 5_000,
      })
      .catch(() => fail('At the end of the sidebar list the area is not marked data-at-end="true".'));
  }),
);

step('U4 Cerca de ti solo con micros con GPS: filas con hora sin «sin GPS» y que caben en la tarjeta (móvil)', () =>
  withSession({ mobile: true, url: '/', geolocation: PLAZA, live: 'onlyGps' }, async ({ page }) => {
    await page.getByRole('button', { name: UI.myLocation }).click();
    const live = page.locator('[data-nearby-card] [data-next-live="live"]');
    await visible(live.locator('[data-realtime="gps"]').first(), 'arrivals with GPS in "Cerca de ti"');
    const state = await live.evaluate((el) => {
      const card = el.closest('[data-nearby-card]')!.getBoundingClientRect();
      return {
        estimate: el.querySelector('[data-realtime="estimate"]') != null,
        text: el.textContent ?? '',
        outside: [...el.querySelectorAll('[data-realtime]')].filter((row) => row.getBoundingClientRect().right > card.right + 0.5).length,
      };
    });
    if (state.estimate) fail('The onlyGps fixture still shows an estimate without GPS.');
    if (state.text.includes('sin GPS')) fail(`With only GPS arrivals "Cerca de ti" still says «sin GPS»: ${state.text}`);
    if (state.outside > 0) fail(`${state.outside} arrival rows overflow the "Cerca de ti" card.`);
  }),
);

/**
 * Lo tocable de menos de 44 × 44 px en un teléfono: el control mismo o su zona
 * invisible (::after de index.css, que no cuenta si el control recorta lo que
 * sobresale). Fuera: los enlaces dentro de un párrafo, la atribución y las
 * marcas del mapa, y lo que está bajo la línea de flotación.
 */
function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const SEL =
      'input:not([type=hidden]), select, textarea, button, a[href], [role=button], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=option], [role=menuitem], summary, label:has(> input)';
    return [...document.querySelectorAll<HTMLElement>(SEL)].flatMap((el) => {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return [];
      if (el.closest('.leaflet-pane, .leaflet-control-attribution, .sr-only, [aria-hidden="true"], [inert], p')) return [];
      if (el.parentElement?.closest(SEL)) return [];
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return [];
      const cs = getComputedStyle(el);
      let [w, h] = [r.width, r.height];
      const after = getComputedStyle(el, '::after');
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible' && after.content !== 'none' && after.position === 'absolute') {
        w = Math.max(w, parseFloat(after.width) || 0);
        h = Math.max(h, parseFloat(after.height) || 0);
      }
      if (w >= 43.5 && h >= 43.5) return [];
      const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
      return [`${el.tagName.toLowerCase()} «${name}» ${Math.round(w)}×${Math.round(h)}`];
    });
  });
}

/**
 * Espera a que terminen las animaciones de entrada en curso: lo que abre con
 * zoom mide menos mientras crece (el campo del buscador, 41,8 px y recién al
 * final 44). Las que no terminan nunca, como un indicador que gira, no se
 * esperan, y ninguna más de 2 s.
 */
function animationsDone(page: Page): Promise<void> {
  return page.evaluate(async () => {
    const running = document
      .getAnimations()
      .filter((a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)));
    await Promise.race([
      Promise.all(running.map((a) => a.finished.catch(() => undefined))),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  });
}

step('U7 táctil: todo lo que se toca mide 44 × 44 px o más en el teléfono (barra, buscador, fichas, planificador y capas)', async () => {
  const found: string[] = [];
  const check = async (page: Page, where: string) => {
    await animationsDone(page);
    for (const target of await smallTargets(page)) found.push(`${where}: ${target}`);
  };
  await withSession({ mobile: true, url: '/' }, async ({ page }) => {
    await page.getByRole('button', { name: UI.sidebarToggle }).tap();
    await visible(page.getByRole('complementary', { name: UI.sidebar }), 'sidebar on the phone');
    await check(page, 'barra');
  });
  await withSession({ mobile: true, url: '/' }, async ({ page }) => {
    const input = await openPalette(page);
    await input.fill('30');
    await visible(page.locator('[cmdk-item]').first(), 'palette results for "30"');
    await check(page, 'buscador');
  });
  await withSession({ mobile: true, url: '/?stop=gtfs-stop-37477' }, async ({ page }) => {
    await visible(surface(page).first(), 'stop sheet');
    await page.getByRole('button', { name: UI.expandPanel }).tap().catch(() => {});
    await wait(600);
    await check(page, 'paradero');
  });
  for (const tab of ['', '&tab=recorrido', '&tab=horarios']) {
    await withSession({ mobile: true, url: `/?route=30QE${tab}` }, async ({ page }) => {
      await visible(surface(page).first(), `route sheet ${tab || 'info'}`);
      await page.getByRole('button', { name: UI.expandPanel }).tap().catch(() => {});
      await wait(600);
      await check(page, `línea${tab}`);
    });
  }
  await withSession({ mobile: true, url: '/?panel=planificador&a=-36.82700,-73.03900&b=-36.78260,-73.10290' }, async ({ page }) => {
    await visible(page.locator('section[aria-label="Recorridos que sirven"]').first(), 'planner results');
    await check(page, 'planificador');
  });
  await withSession({ mobile: true, url: '/' }, async ({ page }) => {
    await page.getByRole('button', { name: new RegExp(`^${UI.layers}`) }).first().tap();
    await wait(800);
    await check(page, 'capas');
  });
  if (found.length > 0) fail(`Touch targets under 44 px on the phone:\n${found.join('\n')}`);
});

step('U8 ficha única: hasta tres acciones iguales en una fila (la línea, dos junto al título), wiki y OSM junto a la ×, «Sobre estos datos» al pie y cabecera que se encoge al bajar', () =>
  withSession({ mobile: true, url: '/' }, async ({ page }) => {
    for (const [what, path, count, about] of [
      ['paradero', '/?stop=gtfs-stop-37477', 3, false],
      ['línea', '/?route=201', 2, true],
      ['lugar', '/?poi=osm-way-264669448', 3, false],
      ['terminal', '/?terminal=osm-way-135488014', 3, false],
      ['corredor', '/?corredor=concepcion-florida', 1, true],
      ['bus rural', `/?rural=${RURAL.code}`, 1, true],
      ['proyecto', `/?proyecto=${FUTURE_PROJECT.id}`, 1, true],
    ] as const) {
      await goto(page, path);
      const sheet = surface(page).first();
      const actions = sheet.locator('[data-sheet-actions]');
      await visible(actions, `${what}: action row`);
      const row = await actions.evaluate((el) =>
        [...el.children].map((child) => {
          const box = child.getBoundingClientRect();
          const label = child.querySelector<HTMLElement>('.truncate');
          return {
            name: (child.getAttribute('aria-label') ?? child.textContent ?? '').trim(),
            tag: child.tagName.toLowerCase(),
            top: Math.round(box.top),
            width: Math.round(box.width),
            height: Math.round(box.height),
            cut: label ? label.scrollWidth > label.clientWidth + 1 : false,
          };
        }),
      );
      if (row.length !== count) fail(`${what}: expected ${count} actions, got ${row.length} (${row.map((b) => b.name).join(', ')}).`);
      if (row.length > 3) fail(`${what}: more than three actions.`);
      if (new Set(row.map((b) => b.top)).size > 1) fail(`${what}: the actions wrap to a second row.`);
      // Las de una línea van junto al título: «Agregar» con su texto y «Centrar» con su ícono, del mismo alto.
      const sizes = row.map((b) => (what === 'línea' ? `${b.height}` : `${b.width}x${b.height}`));
      if (new Set(sizes).size > 1) fail(`${what}: the actions are not the same size (${row.map((b) => `${b.width}x${b.height}`).join(', ')}).`);
      const cut = row.filter((b) => b.cut).map((b) => b.name);
      if (cut.length > 0) fail(`${what}: cut action labels at 390 px: ${cut.join(', ')}.`);
      // Lo que no es una acción del viaje (wiki, OSM, reportar) va junto a la «×», nunca en la fila.
      const links = row.filter((b) => b.tag === 'a').map((b) => b.name);
      if (links.length > 0) fail(`${what}: links in the action row: ${links.join(', ')}.`);
      if (about) {
        const fold = sheet.locator('[data-about-data]').first();
        await visible(fold.locator('summary').filter({ hasText: 'Sobre estos datos' }), `${what}: «Sobre estos datos» fold`);
        if (await fold.evaluate((el) => (el as HTMLDetailsElement).open)) fail(`${what}: «Sobre estos datos» opens unfolded.`);
      }
    }

    // Al bajar por la ficha la cabecera deja el eyebrow y el título; arriba del todo vuelven la descripción y las acciones.
    await goto(page, '/?stop=gtfs-stop-37477');
    const sheet = surface(page).first();
    const collapsible = sheet.locator('[data-sheet-collapsible]');
    await visible(collapsible, 'stop sheet header');
    const scrollTo = (top: number) =>
      sheet.evaluate((el, y) => {
        const viewport = [...el.querySelectorAll<HTMLElement>('[data-radix-scroll-area-viewport]')]
          .filter((v) => v.checkVisibility())
          .sort((a, b) => b.clientHeight - a.clientHeight)[0];
        if (viewport) viewport.scrollTop = y;
      }, top);
    await scrollTo(200);
    await page
      .locator('[data-sheet-collapsible][data-compact="true"][inert]')
      .waitFor({ timeout: 5_000 })
      .catch(() => fail('The sheet header did not shrink after scrolling 200 px on the phone.'));
    await scrollTo(0);
    await page
      .locator('[data-sheet-collapsible][data-compact="false"]')
      .waitFor({ timeout: 5_000 })
      .catch(() => fail('The sheet header did not open again back at the top.'));
    await visible(sheet.locator('[data-sheet-actions]'), 'the actions back at the top');
  }).then(() =>
    // A 320 px cada botón mide lo que su texto: los tres del paradero y del lugar caben enteros en una fila.
    withSession({ mobile: true, viewport: { width: 320, height: 568 }, url: '/' }, async ({ page }) => {
      for (const path of ['/?stop=gtfs-stop-37477', '/?poi=osm-way-264669448']) {
        await goto(page, path);
        const actions = surface(page).first().locator('[data-sheet-actions]');
        await visible(actions, `action row at 320 px (${path})`);
        const bad = await actions.evaluate((el) => {
          const tops = new Set([...el.children].map((c) => Math.round(c.getBoundingClientRect().top)));
          const cut = [...el.querySelectorAll<HTMLElement>('.truncate')].filter((t) => t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent);
          return [...(tops.size > 1 ? ['two rows'] : []), ...cut.map((c) => `cut «${c}»`)];
        });
        if (bad.length > 0) fail(`Action row at 320 px (${path}): ${bad.join(', ')}.`);
      }
    }),
  ),
);

step('U9 herramientas y barra: a la vista solo el planificador y la tarjeta, el resto en «Más herramientas»; «N en el mapa» sin insignias repetidas, que filtra la lista', async () => {
  await withSession({ url: `/?${BIOTREN_AND_INTERURBANS}` }, async ({ page }) => {
    for (const name of PINNED_TOOLS) await visible(page.getByRole('button', { name, exact: true }).last(), `${name} in the map column`);
    for (const name of ['Operadores', 'Calidad de datos', 'Descargar datos', 'Fondo de pantalla']) {
      if ((await page.getByRole('button', { name, exact: true }).count()) > 0) fail(`${name} is still a button in the map column.`);
    }
    await page.getByRole('button', { name: 'Más herramientas' }).click();
    const items = await page.getByRole('menu', { name: 'Más herramientas' }).getByRole('menuitemradio').allInnerTexts();
    if (items.join('|') !== 'Operadores|Calidad de datos|Descargar datos|Fondo de pantalla') fail(`«Más herramientas» lists ${items.join(', ')}.`);
    await page.keyboard.press('Escape');

    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    const onMap = sidebar.locator('section[aria-label="En el mapa"]');
    const counter = onMap.getByRole('button', { name: '9 en el mapa' });
    await visible(counter, '«9 en el mapa»');
    // Las líneas dibujadas salen una sola vez: en su fila, con la casilla marcada.
    if ((await sidebar.getByRole('button', { name: /^Quitar .+ del mapa$/ }).count()) > 0) fail('The sidebar still repeats the drawn lines as removable badges.');
    if ((await counter.getAttribute('aria-pressed')) !== 'false') fail('«9 en el mapa» starts pressed.');
    await counter.click();
    const rows = sidebar.getByRole('checkbox', { name: /^Ver .+ en el mapa$/ });
    await page.waitForFunction(() => document.querySelectorAll('aside [role="checkbox"][aria-label^="Ver "]').length === 9, null, { timeout: 5_000 })
      .catch(async () => fail(`«9 en el mapa» pressed lists ${await rows.count()} rows, not the 9 drawn lines.`));
    if ((await rows.evaluateAll((els) => els.filter((el) => el.getAttribute('aria-checked') !== 'true').length)) > 0) fail('A row in «solo las del mapa» is not checked.');
    // Sacar una deja el foco en el renglón, no en <body>.
    await sidebar.getByRole('checkbox', { name: 'Ver 302 en el mapa' }).click();
    await visible(onMap.getByRole('button', { name: '8 en el mapa' }), '«8 en el mapa» after unchecking one');
    const focused = await page.evaluate(() => document.activeElement?.closest('section')?.getAttribute('aria-label') ?? document.activeElement?.tagName);
    if (focused !== 'En el mapa') fail(`Unchecking a drawn line left focus on ${focused}.`);
    await onMap.getByRole('button', { name: 'Quitar todo' }).click();
    await waitForUrl(page, (u) => !u.searchParams.has('lineas'), '«Quitar todo» drops lineas=');
    // Sin líneas no queda renglón ni una nota que explique la casilla; el foco pasa a la lista
    // (no cae en <body> ni va al buscador, que en el teléfono abriría el teclado).
    await onMap.waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => fail('The empty «En el mapa» section is still showing.'));
    if (/Ninguna línea|Marca la casilla/.test(await sidebar.innerText())) fail('The sidebar still explains the checkboxes with no lines on the map.');
    const afterClear = await page.evaluate(() => {
      const el = document.activeElement;
      return el?.closest('aside') && el.tagName !== 'INPUT' ? 'list' : (el?.tagName ?? 'none');
    });
    if (afterClear !== 'list') fail(`«Quitar todo» left focus on ${afterClear}.`);
  });
  // En el teléfono la columna deja libre la ficha: solo el planificador; la tarjeta, primera del menú.
  await withSession({ mobile: true, url: '/' }, async ({ page }) => {
    await visible(page.getByRole('button', { name: 'Planificador', exact: true }).last(), 'Planificador in the phone map column');
    if (await page.getByRole('button', { name: 'Tarjeta BusApp', exact: true }).isVisible().catch(() => false)) fail('Tarjeta BusApp takes a rail button on the phone.');
    await page.getByRole('button', { name: 'Más herramientas' }).click();
    const items = await page.getByRole('menu', { name: 'Más herramientas' }).getByRole('menuitemradio').allInnerTexts();
    if (items.join('|') !== 'Tarjeta BusApp|Operadores|Calidad de datos|Descargar datos|Fondo de pantalla') fail(`Phone «Más herramientas» lists ${items.join(', ')}.`);
  });
  // En la barra del teléfono, junto a insignias con nombre, «a Mirador del Pacífico» y «P. Valdivia ↔
  // Consultorio Sta. Sabina» pasan a otro renglón: sin «…».
  await withSession({ mobile: true, url: '/?lineas=02C,30QE,24F,60Z' }, async ({ page }) => {
    await page.getByRole('button', { name: 'Mostrar u ocultar barra lateral' }).click();
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    await sidebar.locator('section[aria-label="En el mapa"]').getByRole('button', { name: /^\d+ en el mapa$/ }).click();
    await visible(sidebar.getByText(/Mirador del Pacífico/).first(), 'one-way 02C row in «solo las del mapa»');
    const clipped = await sidebar.locator('li > button').evaluateAll((buttons) =>
      buttons.flatMap((b) => [...b.querySelectorAll<HTMLElement>('div.text-cuerpo')])
        .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
        .map((el) => el.innerText.replace(/\s+/g, ' ')));
    if (clipped.length > 0) fail(`Sidebar row titles cut on the phone: ${clipped.join(' | ')}`);
  });
});

/** Textos cortados con «…» o con renglones de más (line-clamp) dentro de `scope`: lo que mide la revisión de pantallas. */
async function clippedTexts(scope: Locator): Promise<string[]> {
  return scope.evaluateAll((roots) =>
    roots.flatMap((root) =>
      [root, ...root.querySelectorAll<HTMLElement>('*')]
        .filter((el) => {
          const cs = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          if (cs.display === 'none' || cs.visibility === 'hidden' || box.width === 0 || box.height === 0) return false;
          if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) return true;
          return !!cs.webkitLineClamp && cs.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 2;
        })
        .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)),
    ),
  );
}

async function noClippedText(scope: Locator, label: string): Promise<void> {
  // Lo que se desliza (la barra, la hoja) se mide quieto: a medio entrar todo parece cortado.
  let last = '';
  for (let i = 0; i < 20; i++) {
    const box = JSON.stringify(await scope.first().boundingBox());
    if (box === last) break;
    last = box;
    await wait(150);
  }
  const cut = await clippedTexts(scope);
  if (cut.length > 0) fail(`${label}: texts cut with «…» → ${cut.slice(0, 6).join(' | ')}`);
}

step('U13 el dato primero: con la hoja a media altura en el teléfono, al menos cuatro décimas son contenido', () =>
  withSession({ mobile: true, url: '/' }, async ({ page }) => {
    const short: string[] = [];
    for (const [what, path] of [
      ['línea', '/?route=30QE'],
      ['línea con su corredor', '/?route=201'],
      ['paradero', '/?stop=gtfs-stop-37477'],
      ['estación', '/?stop=osm-4593412639'],
      ['lugar', '/?poi=osm-way-264669448'],
      ['terminal', '/?terminal=osm-way-135488014'],
      ['corredor', '/?corredor=concepcion-florida'],
      ['bus rural', `/?rural=${RURAL.code}`],
      ['proyecto', `/?proyecto=${FUTURE_PROJECT.id}`],
    ] as const) {
      await goto(page, path);
      await visible(surface(page).first().locator('[data-sheet-actions]'), `${what}: sheet`);
      await wait(450);
      const sizes = await surface(page).first().evaluate((el) => {
        const sheet = el.getBoundingClientRect();
        const bottom = Math.min(sheet.bottom, innerHeight);
        const area = [...el.querySelectorAll<HTMLElement>('[data-radix-scroll-area-viewport]')].filter((v) => v.checkVisibility())[0]?.getBoundingClientRect();
        return { snap: el.getAttribute('data-snap'), sheet: bottom - sheet.top, content: area ? Math.min(area.bottom, bottom) - area.top : 0 };
      });
      if (sizes.snap !== 'half') fail(`${what}: the sheet opens at ${sizes.snap}, not at half height.`);
      const share = sizes.content / sizes.sheet;
      if (share < 0.4) short.push(`${what} ${Math.round(share * 100)} %`);
    }
    if (short.length > 0) fail(`Sheets that open at half height with less than 40 % of content: ${short.join(', ')}.`);
  }),
);

step('U15 asomada en el teléfono: bajo el título, el dato de ahora (la línea, si anda; el paradero, su próxima micro)', () =>
  withSession({ mobile: true, viewport: { width: 390, height: 664 }, url: '/' }, async ({ page }) => {
    const peekSheet = async (what: string) => {
      const sheet = surface(page).first();
      await visible(sheet, `${what}: sheet`);
      const handle = page.getByRole('button', { name: /Expandir panel|Reducir panel/ }).first();
      const box = await handle.boundingBox();
      if (!box) fail(`${what}: no handle`);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 160, { steps: 8 });
      await page.mouse.up();
      await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'peek', null, { timeout: 5_000 }).catch(() =>
        fail(`${what}: the sheet did not go down to peek`),
      );
      return sheet;
    };
    // Línea: lo mismo que «Ahora» en Info, en un renglón.
    await goto(page, '/?route=30QE');
    let sheet = await peekSheet('línea');
    const summary = sheet.locator('[data-sheet-summary]');
    await visible(summary.locator('[data-route-now]'), 'line peek: now status');
    const text = (await summary.innerText()).replace(/\s+/g, ' ').trim();
    if (!/(En servicio|Últimos viajes|Sin servicio)/.test(text)) fail(`Line peek summary says «${text}».`);
    // Un renglón: con el título y la manija, la asomada no pasa de lo que pide el pulgar.
    const height = await sheet.evaluate((el) => el.getBoundingClientRect().height);
    if (height > 150) fail(`Line peek is ${Math.round(height)} px tall (expected ≤ 150).`);
    // Paradero: la próxima micro en vivo, del fixture de llegadas.
    await goto(page, '/?stop=gtfs-stop-37477');
    sheet = await peekSheet('paradero');
    await visible(sheet.locator('[data-sheet-summary] [data-next-live="live"] [data-realtime]'), 'stop peek: next live arrival');
    const rows = await sheet.locator('[data-sheet-summary] [data-realtime]').count();
    if (rows !== 1) fail(`Stop peek shows ${rows} arrivals (expected 1).`);
    // A media altura el renglón no va: el contenido ya lo dice.
    await page.getByRole('button', { name: 'Expandir panel' }).first().click();
    await page.waitForFunction(() => document.querySelector('[data-surface]')?.getAttribute('data-snap') === 'half');
    if ((await page.locator('[data-sheet-summary]').count()) > 0) fail('The peek summary stays at half height.');
  }),
);

step('U14 cabeceras: la línea abierta muestra sus dos puntas con nombre, enteras y sin tapar los botones; con un paradero de muchas líneas, ninguna', async () => {
  for (const mobile of [true, false]) {
    await withSession({ mobile, url: '/' }, async ({ page }) => {
      for (const [path, names] of [
        ['/?route=201', ['Santa Juana', 'Concepción']],
        ['/?route=30QE&dir=1&tab=recorrido', ['Higueras', 'Penco Chico']],
        ['/?route=L1', ['Hualqui', 'Mercado Talcahuano']],
      ] as const) {
        await goto(page, path);
        for (const name of names) await visible(page.locator(`[data-line-end="${name}"] .line-end-name`), `${path}: end «${name}»`);
        await wait(900);
        const found = await page.locator('[data-line-end]').count();
        if (found !== names.length) fail(`${path}: ${found} ends on the map, expected ${names.length}.`);
        const covered = await page.evaluate(() => {
          const box = (el: Element) => el.getBoundingClientRect();
          const labels = [...document.querySelectorAll('.line-end-name')];
          const over = [...document.querySelectorAll('[data-surface], [data-map-rail], [data-map-overlay="top-left"]')].map(box);
          const cross = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          return labels.flatMap((label, i) => {
            const at = box(label);
            const out = at.left < 0 || at.right > innerWidth;
            return out || over.some((o) => cross(at, o)) || labels.slice(i + 1).some((other) => cross(at, box(other))) ? [label.textContent] : [];
          });
        });
        if (covered.length > 0) fail(`${path} (${mobile ? 'phone' : 'desktop'}): the name of an end is covered or cut: ${covered.join(', ')}.`);
      }
      await goto(page, '/?stop=gtfs-stop-37477');
      await visible(surface(page).first(), 'stop sheet');
      await wait(600);
      if ((await page.locator('[data-line-end]').count()) > 0) fail('A stop with many lines names the ends of its lines.');
    });
  }
});

step('U10 teléfono de 320 px y tableta: nada cortado con «…», insignias sin nombre en el teléfono chico y la barra plegada en tableta con una ficha abierta', async () => {
  // iPhone SE (1.ª generación) y los Android más angostos: 320 px.
  const small = { mobile: true, viewport: { width: 320, height: 568 } } as const;
  await withSession({ ...small, url: '/' }, async ({ page }) => {
    await noClippedText(page.getByRole('banner'), 'Header at 320 px');
    await page.getByRole('button', { name: UI.sidebarToggle }).click();
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    await visible(sidebar.getByRole('checkbox').first(), 'sidebar rows at 320 px');
    await noClippedText(sidebar, 'Sidebar at 320 px');
    const named = await sidebar.locator('[data-line-name]').evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== 'none').length);
    if (named > 0) fail(`${named} badges keep the line name under 360 px.`);
    const outside = await sidebar.evaluate((el) => {
      const edge = el.getBoundingClientRect().right;
      return [...el.querySelectorAll<HTMLElement>('a, button')].filter((a) => a.getBoundingClientRect().width > 0 && a.getBoundingClientRect().right > edge + 1).map((a) => a.innerText.trim());
    });
    if (outside.length > 0) fail(`Sidebar links past its edge at 320 px: ${outside.join(', ')}`);
  });
  await withSession({ ...small, url: '/' }, async ({ page }) => {
    const input = await openPalette(page);
    await input.fill('30');
    await visible(page.getByRole('option').first(), 'palette results at 320 px');
    await noClippedText(page.getByRole('dialog'), 'Search at 320 px');
  });
  await withSession({ ...small, url: '/?stop=gtfs-stop-37477', live: 'withBuses' }, async ({ page }) => {
    await page.getByRole('button', { name: UI.expandPanel }).click().catch(() => {});
    // Una sola ficha: llegadas en vivo, «Más tarde» (con lo plegado abierto) y el programa por hora.
    await visible(surface(page).locator('[data-live-state="live"]'), 'live arrivals at 320 px', 15_000);
    await visible(surface(page).locator('section[aria-label="Programa por hora"] ol li'), 'timetable at 320 px', 15_000);
    const fold = surface(page).locator('[data-later-lines][aria-expanded="false"]');
    if (await fold.count()) await fold.first().click();
    await noClippedText(surface(page), 'Stop sheet at 320 px');
  });
  for (const url of ['/?route=201', '/?route=30QE', '/?poi=osm-way-113312181']) {
    await withSession({ ...small, url }, async ({ page }) => {
      await visible(surface(page), `sheet ${url} at 320 px`);
      await page.getByRole('button', { name: UI.expandPanel }).click().catch(() => {});
      await wait(600);
      await noClippedText(surface(page), `Sheet ${url} at 320 px`);
      // Ninguna insignia queda tapada por el borde de lo que la contiene (la de la cabecera, junto a cinco íconos).
      const cutBadges = await surface(page).locator('[data-livery]').evaluateAll((badges) =>
        badges
          .filter((badge) => {
            const box = badge.getBoundingClientRect();
            for (let el = badge.parentElement; el; el = el.parentElement) {
              if (getComputedStyle(el).overflowX === 'visible') continue;
              const clip = el.getBoundingClientRect();
              return box.right > clip.right + 1 || box.left < clip.left - 1;
            }
            return false;
          })
          .map((badge) => (badge.textContent ?? '').trim()),
      );
      if (cutBadges.length > 0) fail(`Sheet ${url} at 320 px: badges cut by their container → ${cutBadges.join(', ')}`);
    });
  }

  // Tableta (768 a 1023 px): la barra se pliega al abrir una ficha y vuelve al cerrarla.
  await withSession({ device: devices['iPad Mini'], url: '/' }, async ({ page }) => {
    const sidebar = page.getByRole('complementary', { name: UI.sidebar });
    // Plegada sale del árbol accesible (aria-hidden): se mira el elemento por su atributo.
    const aside = page.locator(`aside[aria-label="${UI.sidebar}"]`);
    const sidebarOpen = () => aside.evaluate((el) => el.dataset.state === 'open' && el.getBoundingClientRect().width > 100);
    const until = async (open: boolean, label: string) => {
      const deadline = Date.now() + 5_000;
      while ((await sidebarOpen()) !== open) {
        if (Date.now() > deadline) fail(label);
        await wait(150);
      }
    };
    await until(true, 'The tablet starts with the sidebar folded.');
    await sidebar.locator('li > button').filter({ hasText: 'Santa Juana' }).first().click();
    await surfaceWith(page, /Concepción\s↔ Santa Juana/, 'route sheet on the tablet');
    await until(false, 'The sidebar stays open next to the sheet on the tablet.');
    const actions = await surface(page).locator('[data-sheet-actions] > *').evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().top))).size);
    if (actions > 1) fail('The sheet actions break into two rows on the tablet.');
    // Abierta a mano, se queda junto a la ficha.
    await page.getByRole('button', { name: UI.sidebarToggle }).click();
    await until(true, 'The sidebar toggle does not open the sidebar over a sheet on the tablet.');
    await visible(surface(page), 'the sheet stays open with the sidebar');
    await page.getByRole('button', { name: UI.close }).first().click();
    await noSurface(page, 'closed sheet on the tablet');
    await until(true, 'The sidebar does not stay after closing the sheet.');
    // Plegada por la ficha, vuelve sola al cerrarla.
    await sidebar.locator('li > button').filter({ hasText: 'Santa Juana' }).first().click();
    await until(false, 'The sidebar stays open after picking another route on the tablet.');
    await page.getByRole('button', { name: UI.close }).first().click();
    await noSurface(page, 'closed sheet on the tablet');
    await until(true, 'The sidebar does not come back after closing the sheet on the tablet.');
  });
});

step('U6 ficha de lugar: primero los paraderos cerca y después los recorridos; Salud, Educación y las terminales tienen ficha', async () => {
  await withSession({ url: '/?poi=osm-way-113312181' }, async ({ page }) => {
    const sheet = surface(page).first();
    const stops = sheet.locator(DATA.placeStops);
    const routes = sheet.locator(DATA.placeRoutes);
    await visible(stops.getByRole('button').first(), 'nearby stop rows in the place sheet');
    await visible(routes.getByRole('button').first(), 'route rows in the place sheet');
    const order = await sheet.evaluate((el, [stopsSel, routesSel]) => {
      const s = el.querySelector(stopsSel);
      const r = el.querySelector(routesSel);
      return s && r ? s.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
    }, [DATA.placeStops, DATA.placeRoutes] as const);
    if (!order) fail('«Paraderos cerca» must come before «Recorridos que paran cerca».');
    const firstStop = (await stops.getByRole('button').first().innerText()).replace(/\s+/g, ' ');
    if (!/\d+ min a pie/.test(firstStop)) fail(`Nearby stop row without walking time: ${firstStop}`);
    await stops.getByRole('button').first().click();
    await visible(page.locator('[data-surface]').getByText('Paradero', { exact: true }).first(), 'a nearby stop opens its stop sheet');
  });
  // Por enlace, sin la capa: carga el dato, dibuja su pin y la ficha dice qué es. El toque al punto de
  // la capa lo prueban los casos «colegio» y «salud» de smoke:touch.
  await withSession({ url: '/?poi=minsal-118319' }, async ({ page }) => {
    await surfaceWith(page, /Centro de Salud Familiar San Pedro de La Costa/, 'health place sheet from a link');
    await surfaceWith(page, /Salud · CESFAM/, 'health place eyebrow');
    await visible(surface(page).first().locator(DATA.placeStops).getByRole('button').first(), 'nearby stops of a health place');
    const pin = page.locator(DATA.selectedPlace);
    await visible(pin, 'selected place pin on the map');
    await page.keyboard.press('Escape');
    await gone(pin, 'pin of the closed place sheet');
  });
  // La terminal es como un lugar: sus paraderos y recorridos cerca, con la insignia «como en la micro».
  await withSession({ url: '/?terminal=osm-way-135488014' }, async ({ page }) => {
    const sheet = surface(page).first();
    await surfaceWith(page, /Estación Intermodal Concepción/, 'terminal sheet from a link');
    await visible(sheet.locator(DATA.placeStops).getByRole('button').first(), 'nearby stops of a terminal');
    await visible(sheet.locator(DATA.placeRoutes).locator('[data-livery]').first(), 'route badges near a terminal');
    const raw = await sheet.innerText();
    if (/OSM ID|-?\d{2}\.\d{5}, -?\d{2}\.\d{5}/.test(raw)) fail(`The terminal sheet still shows the OSM ID or coordinates: ${raw.slice(0, 200)}`);
    const firstRoute = sheet.locator(DATA.placeRoutes).getByRole('button').first();
    const code = (await firstRoute.locator('[data-livery] > span').first().innerText()).trim();
    await firstRoute.click();
    await surfaceWith(page, new RegExp(code.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')), `a nearby route (${code}) opens its route sheet`);
  });
});

step('U5 recorridos contados igual en Calidad de datos y Descargar datos; la bienvenida, sin cifras ni instrucciones; teclas del buscador con nombre', async () => {
  const counts: string[] = [];
  const countIn = async (scope: Locator, label: string) => {
    await visible(scope.getByText(/\d+\sde\smicro\sy\s\d+\sdel\sBiotrén/).first(), `route count in ${label}`);
    counts.push(`${label}: ${(await scope.getByText(/\d+\sde\smicro\sy\s\d+\sdel\sBiotrén/).first().textContent())?.match(/\d+\sde\smicro\sy\s\d+\sdel\sBiotrén/)?.[0]}`);
  };
  await withSession({ welcome: true, url: '/' }, async ({ page }) => {
    // La bienvenida dice qué es el visor en un renglón y ofrece buscar y las puertas del mapa vacío: nada más, y una sola vez.
    const welcome = page.getByRole('region', { name: UI.welcome });
    await visible(welcome.getByRole('button', { name: 'Paraderos', exact: true }), 'welcome card');
    if ((await page.locator('[data-start-tiles]').count()) !== 1) fail('The start tiles show twice with the welcome card open.');
    const text = (await welcome.innerText()).replace(/\s+/g, ' ');
    if (/\d|Toca |Arriba |Atrás /.test(text.replace(/Ctrl K|⌘ K/, ''))) fail(`The welcome card explains the interface or gives figures: ${text}`);
    if ((await welcome.getByRole('button').count()) !== 5) fail('The welcome card should have the search, three doors (the sidebar is open) and the close button.');
    await page.getByRole('button', { name: UI.search, exact: true }).click();
    const hints = page.locator('[data-key-hint]');
    await visible(hints.first(), 'palette key hints');
    const spoken = await hints.evaluateAll((els) =>
      els.map((el) => ({
        sr: el.querySelector('.sr-only')?.textContent ?? '',
        hidden: !!el.querySelector('kbd')?.closest('[aria-hidden="true"]'),
      })),
    );
    const names = spoken.map((h) => h.sr).join(' | ');
    if (names !== 'Flechas arriba y abajo para navegar | Enter para abrir | Escape para cerrar' || spoken.some((h) => !h.hidden)) {
      fail(`Palette key hints read as: ${JSON.stringify(spoken)}.`);
    }
  });
  await withSession({ url: '/?panel=calidad' }, async ({ page }) => countIn(surface(page), 'Calidad de datos'));
  // A 280 px la casilla de Calidad mide unos 53 px: el desglose se parte sin salirse de ella.
  await withSession({ mobile: true, viewport: { width: 280, height: 653 }, url: '/?panel=calidad' }, async ({ page }) => {
    const detail = surface(page).locator('[data-stat-detail]');
    await visible(detail, 'route count in Calidad de datos at 280 px');
    const size = await detail.first().evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    if (size.scroll > size.client) fail(`At 280 px the route count spills out of its tile: ${size.scroll} px in ${size.client} px.`);
  });
  await withSession({ url: '/?panel=exportar' }, async ({ page }) => countIn(surface(page), 'Descargar datos'));
  const numbers = new Set(counts.map((c) => c.split(': ')[1]));
  if (numbers.size !== 1 || counts.length !== 2) fail(`Route counts differ: ${counts.join(' · ')}.`);
});

// ── Corrida ─────────────────────────────────────────────────────────────────

const passed: string[] = [];
try {
  await server.ready();
  browser = await launchBrowser();
  for (const [index, [name, run]] of steps.entries()) {
    if (index % SHARDS !== SHARD - 1) continue;
    if (ONLY.length > 0 && !ONLY.some((prefix) => name.startsWith(prefix))) continue;
    const started = Date.now();
    try {
      await run();
    } catch (err) {
      throw new Error(`[${name}] ${err instanceof Error ? err.message : String(err)}`, { cause: err });
    }
    passed.push(name);
    console.log(`ok  ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  }
  console.log(`Browser smoke OK: ${passed.length} steps (navigation N1–N16, GPS G1–G6, G12, G13, G15 and G16–G18, location L1–L2, card C1–C3, recharge R1–R2, payment M1–M2, mobile sheet H1–H3, map credits H4, accessibility A1–A7, future F1–F2, rural RU1, traffic TR1, speeds V1, touch T1 and T3, type T2, stop P1–P6, route sheet D1–D19, polish U1–U10, services S1–S27 (S14d festivo, S24 línea sin frecuencia, S25 y S26 frecuencia medida, S27 primera y última medidas), wiki W1–W3, favorites FV1, mobile).`);
} catch (err) {
  console.error(server.output().trim());
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.stop();
}
