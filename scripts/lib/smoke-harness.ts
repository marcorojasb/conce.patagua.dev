// Arnés común de los smokes con navegador (smoke-services-browser.ts y
// smoke-visual.ts): levanta `vite` sin TRANSAPP_PHONE_ID y abre contextos con
// todo /api/* interceptado por los fixtures de src/realtime/*.fixtures.ts y el
// mapa base sin salir a internet. Una consulta a /api que no está en los
// fixtures queda en `unexpected` y el paso falla: ninguna corrida consulta la
// fuente en vivo real.

import { spawn } from 'node:child_process';
import { chromium, devices, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { stopInfoFixtures } from '../../src/realtime/live-arrivals.fixtures.ts';
import { routeVehiclesFixtures } from '../../src/realtime/route-vehicles.fixtures.ts';
import { SPEED_SEGMENTS_FIXTURE, speedsFixture, speedsWithTacosFixture } from '../../src/lib/bus-speeds.fixtures.ts';
import { gpsDetoursFixture, gpsPartialDetoursFixture, withHabit } from '../../src/realtime/gps-detours.fixtures.ts';
import { gpsFeriaDetoursFixture } from '../../src/realtime/gps-detours-feria.fixtures.ts';
import { gpsPodaDetoursFixture, officialNoticesFixture, xNoticesFixture } from '../../src/realtime/official-notices.fixtures.ts';
import { emptyGpsAlerts, gpsAlertsFixture } from '../../src/realtime/gps-alerts.fixtures.ts';
import { anomaliesFixture, emptyAnomalies, outageAnomaliesFixture, replayAnomaliesFixture } from '../../src/realtime/anomalies.fixtures.ts';
import { appErrorFixture, emptyAppError } from '../../src/realtime/app-error.fixtures.ts';
import { bypassedStopsFixture, emptyBypassedStops } from '../../src/realtime/bypassed-stops.fixtures.ts';
import { gpsFleetFixture } from '../../src/realtime/gps-fleet.fixtures.ts';
import { emptyTravelTimes, travelTimesFixture } from '../../src/realtime/travel-times.fixtures.ts';
import { emptyFrequency, frequencyFixture } from '../../src/realtime/frequency.fixtures.ts';
import { routeBasemap } from './basemap-fixture.ts';

export const MORNING = '2026-05-18T08:30:00-04:00';

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ── Servidor ────────────────────────────────────────────────────────────────

export interface DevServer {
  baseUrl: string;
  /** Lo que escribió vite, para mostrarlo si algo falla. */
  output(): string;
  ready(): Promise<void>;
  stop(): void;
}

export function startDevServer(port: number): DevServer {
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    // Grupo de procesos propio: `npm run dev` lanza vite como nieto, y matar
    // solo a npm deja vite vivo con las tuberías abiertas (el smoke no termina).
    // TRANSAPP_PHONE_ID vacío pisa el del entorno y el de un .env.local: la
    // intermediaria queda sin configurar y nunca consulta la fuente real, aunque
    // una consulta se escape de page.route.
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      env: { ...process.env, TRANSAPP_PHONE_ID: '' },
    },
  );
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += String(chunk);
  });
  child.stderr.on('data', (chunk) => {
    output += String(chunk);
  });
  return {
    baseUrl,
    output: () => output,
    async ready() {
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        try {
          const res = await fetch(baseUrl);
          if (res.ok) return;
        } catch {
          // Vite is still starting.
        }
        await wait(300);
      }
      throw new Error(`Dev server did not answer at ${baseUrl}`);
    },
    stop() {
      if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGTERM');
      else child.kill('SIGTERM');
    },
  };
}

export async function launchBrowser(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    return chromium.launch({ headless: true });
  }
}

// ── Sesiones con /api interceptado ──────────────────────────────────────────

export type VehiclesMode = 'fixtures' | 'empty' | 'unconfigured';
/**
 * La foto de toda la red del recolector (/api/network-vehicles): vacía por
 * omisión (el recolector no consultó nada: el visor pide todo en tandas, como
 * sin ella), con los sentidos de ejemplo que traen respuesta buena
 * (route-vehicles.fixtures.ts) o caída (502).
 */
export type NetworkMode = 'empty' | 'fixtures' | 'down';

// RENDERER (0x1F01) y UNMASKED_RENDERER_WEBGL (0x9246): el nombre de quien dibuja el WebGL.
const GRAPHICS_CARD_SCRIPT = `(() => {
  const get = WebGL2RenderingContext.prototype.getParameter;
  WebGL2RenderingContext.prototype.getParameter = function (name) {
    return name === 0x1f01 || name === 0x9246 ? 'Tarjeta de prueba' : get.call(this, name);
  };
})();`;

export interface OpenOptions {
  url?: string;
  mobile?: boolean;
  /** Equipo a emular (descriptor de Playwright u otro): manda sobre `mobile` y `viewport`. */
  device?: BrowserContextOptions;
  viewport?: { width: number; height: number };
  clock?: string;
  /** El reloj no avanza (capturas comparables entre corridas). */
  frozenClock?: boolean;
  /**
   * El WebGL del Chromium de pruebas es por software y ahí las capas de área
   * van en su respaldo; con esto se anuncia como una tarjeta gráfica y se
   * dibujan dentro del mapa base, como en un equipo corriente.
   */
  graphicsCard?: boolean;
  /** Tema del sistema; sin elección guardada, el visor lo sigue. */
  colorScheme?: 'light' | 'dark';
  reducedMotion?: boolean;
  /** Deja la tarjeta de bienvenida como en una primera visita. */
  welcome?: boolean;
  vehicles?: VehiclesMode;
  network?: NetworkMode;
  /** Sin el reloj fijo: el paso instala el reloj de Playwright. */
  playwrightClock?: boolean;
  /** Posición simulada con el permiso concedido, o el permiso negado. */
  geolocation?: { latitude: number; longitude: number } | 'denied';
  /** /api/card-balance: consulta de saldo activada (responde un saldo fijo) o apagada (503). */
  cardBalance?: 'on' | 'off';
  /**
   * Respuesta de /api/stop-arrivals: `withBuses` (con GPS, estimadas y en
   * cabecera), solo con GPS, sin micros o `bypassed` (la 401 y la 411, que van
   * por otra calle en San Martín esq. Serrano, y una 11F).
   */
  live?: 'withBuses' | 'onlyGps' | 'empty' | 'bypassed';
  /**
   * /api/speeds y /api/speed-segments: cinco tramos de ejemplo, esos más los
   * tacos de anomaliesFixture a su velocidad (`taco`) o el recolector sin
   * conectar (503).
   */
  speeds?: 'fixtures' | 'taco' | 'unconfigured';
  /**
   * /api/detours: sin desvíos (por omisión), los de ejemplo de
   * src/realtime/gps-detours.fixtures.ts o, de ellos, solo el que se repite
   * otros días a la misma hora: sin lo normal por hora (repeating) o con él,
   * lo de siempre a esta hora (habitual). `partial`: los dos reales del
   * 11-12-2026 con cuántas de sus últimas micros pasaron, uno que sigue y en
   * el que pasan unas 2 de cada 10 (Juan Antonio Ríos) y uno que terminó (La
   * Reconquista). `ferias`: la lista real del domingo 13-12-2026 a las 11:00
   * (src/realtime/gps-detours-feria.fixtures.ts), con cuatro tramos junto a
   * ferias libres de ese día; va con `clock: FERIA_SUNDAY`. `poda`: la lista
   * real del sábado 12-12-2026 a las 12:00 (src/realtime/official-notices.fixtures.ts),
   * con dos tramos por la poda de Abdón Cifuentes; va con `clock: PODA_SATURDAY`
   * y `officialNotices: 'fixtures'`.
   */
  detours?: 'empty' | 'fixtures' | 'repeating' | 'habitual' | 'partial' | 'ferias' | 'poda';
  /**
   * /api/official-notices: sin avisos (por omisión), la poda de Abdón
   * Cifuentes del sábado 12-12-2026 o los de X (`x`: el incendio de
   * Chiguayante del lunes 21-12-2026, con `clock: INCENDIO_MONDAY`, y un
   * choque junto al taco de 21 de Mayo de `anomalies: 'fixtures'`), de
   * src/realtime/official-notices.fixtures.ts.
   */
  officialNotices?: 'empty' | 'fixtures' | 'x';
  /** /api/fleet: sin cuenta (por omisión) o la de src/realtime/gps-fleet.fixtures.ts. */
  fleet?: 'empty' | 'fixtures';
  /** /api/gps-alerts: sin ronda reciente (por omisión) o la de src/realtime/gps-alerts.fixtures.ts. */
  gpsAlerts?: 'empty' | 'fixtures';
  /**
   * /api/anomalies: sin evaluación reciente (por omisión), los tacos y líneas
   * de src/realtime/anomalies.fixtures.ts, la fuente sin GPS o la punta de la
   * tarde real del viernes 11-12-2026 (replay: 10 trechos a la vez).
   */
  anomalies?: 'empty' | 'fixtures' | 'outage' | 'replay';
  /** /api/bypassed-stops: sin lista (por omisión) o la de src/realtime/bypassed-stops.fixtures.ts. */
  bypassed?: 'empty' | 'fixtures';
  /** /api/app-error: sin medición (por omisión; el planificador usa el error fijo por plazo) o la de src/realtime/app-error.fixtures.ts. */
  appError?: 'empty' | 'fixtures';
  /** /api/travel-times: sin medición (por omisión) o los de src/realtime/travel-times.fixtures.ts. */
  travelTimes?: 'empty' | 'fixtures';
  /**
   * /api/frequency: sin medición (por omisión; las fichas muestran el programa)
   * o la de src/realtime/frequency.fixtures.ts.
   */
  frequency?: 'empty' | 'fixtures';
}

export interface Session {
  page: Page;
  liveStops: string[];
  vehicleQueries: string[][];
  /** Cuántas veces se pidió la foto de toda la red (/api/network-vehicles). */
  networkQueries: number;
  /** Cuerpos de los POST a /api/card-balance. */
  cardBalanceBodies: string[];
  /** Query de cada /api/traffic-tile (responde una tesela vacía). */
  trafficTiles: string[];
  /** Ruta de cada consulta a /api/speeds o /api/speed-segments. */
  speedQueries: string[];
  unexpected: string[];
  errors: string[];
  setLiveUp(up: boolean): void;
  close(): Promise<void>;
}

// Reloj fijo que avanza (o no): el visor calcula horarios y antigüedades con Date.
export function clockScript(iso: string, frozen = false): string {
  return `(() => {
    const fixedNow = new Date(${JSON.stringify(iso)}).valueOf();
    const start = performance.now();
    const elapsed = () => (${frozen ? '0' : 'performance.now() - start'});
    const RealDate = Date;
    class MockDate extends RealDate {
      constructor(...args) { if (args.length === 0) super(fixedNow + elapsed()); else super(...args); }
      static now() { return fixedNow + elapsed(); }
    }
    globalThis.Date = MockDate;
  })();`;
}

export const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

export async function openSession(browser: Browser, baseUrl: string, options: OpenOptions = {}): Promise<Session> {
  // Teléfono: el iPhone 13, o con `viewport` uno más angosto (360 × 740).
  const contextOptions: BrowserContextOptions = options.device
    ? { ...options.device }
    : options.mobile
      ? { ...devices['iPhone 13'], ...(options.viewport ? { viewport: options.viewport, screen: options.viewport } : {}) }
      : { viewport: options.viewport ?? { width: 1440, height: 900 } };
  delete (contextOptions as { defaultBrowserType?: string }).defaultBrowserType;
  // Firefox no emula teléfonos (isMobile): queda el tamaño, el toque y el agente.
  if (browser.browserType().name() === 'firefox') delete contextOptions.isMobile;
  const geo = options.geolocation;
  const context = await browser.newContext({
    ...contextOptions,
    acceptDownloads: true,
    ...(options.colorScheme ? { colorScheme: options.colorScheme } : {}),
    ...(options.reducedMotion ? { reducedMotion: 'reduce' as const } : {}),
    ...(geo && geo !== 'denied' ? { geolocation: { ...geo, accuracy: 20 }, permissions: ['geolocation'] } : {}),
  });
  const page = await context.newPage();
  const clock = options.clock ?? MORNING;
  const nowMs = new Date(clock).valueOf();
  const liveFixtures = stopInfoFixtures(nowMs / 1000);
  const vehicleFixtures = routeVehiclesFixtures(nowMs);
  const session: Session = {
    page,
    liveStops: [],
    vehicleQueries: [],
    networkQueries: 0,
    cardBalanceBodies: [],
    trafficTiles: [],
    speedQueries: [],
    unexpected: [],
    errors: [],
    setLiveUp: (up) => {
      liveUp = up;
    },
    close: () => context.close(),
  };
  let liveUp = true;

  // Mapa base sin salir a internet: teselas vectoriales vacías (o una imagen vacía en el respaldo).
  await routeBasemap(page, TRANSPARENT_PNG);
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/stop-arrivals') {
      session.liveStops.push(url.searchParams.get('stop') ?? '');
      return route.fulfill(
        liveUp
          ? {
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ fetchedAt: nowMs, data: liveFixtures[options.live ?? 'withBuses'] }),
            }
          : { status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'upstream' }) },
      );
    }
    if (url.pathname === '/api/route-vehicles') {
      const pairs = (url.searchParams.get('services') ?? '').split(',').filter(Boolean);
      session.vehicleQueries.push(pairs);
      const mode = options.vehicles ?? 'fixtures';
      if (mode === 'unconfigured') {
        return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unconfigured' }) });
      }
      const body =
        mode === 'empty'
          ? {
              fetchedAt: nowMs,
              services: Object.fromEntries(pairs.map((p) => [p, { status: 'ok', fetchedAt: nowMs - 5_000, vehicles: [] }])),
            }
          : vehicleFixtures.responseFor(pairs);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/network-vehicles') {
      session.networkQueries += 1;
      const mode = options.network ?? 'empty';
      if (mode === 'down') {
        return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'upstream' }) });
      }
      const services =
        mode === 'fixtures' ? Object.fromEntries(Object.entries(vehicleFixtures.services).filter(([, service]) => service.status === 'ok')) : {};
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fetchedAt: nowMs, services }) });
    }
    if (url.pathname === '/api/card-balance') {
      const on = options.cardBalance === 'on';
      if (route.request().method() === 'GET') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ enabled: on }) });
      }
      session.cardBalanceBodies.push(route.request().postData() ?? '');
      return route.fulfill(
        on
          ? { status: 200, contentType: 'application/json', body: JSON.stringify({ balance: 3_420 }) }
          : { status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'disabled' }) },
      );
    }
    if (url.pathname === '/api/traffic-tile') {
      session.trafficTiles.push(url.search);
      return route.fulfill({ status: 200, contentType: 'application/vnd.mapbox-vector-tile', body: Buffer.alloc(0) });
    }
    if (url.pathname === '/api/speeds' || url.pathname === '/api/speed-segments') {
      session.speedQueries.push(url.pathname);
      if (options.speeds === 'unconfigured') {
        return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unconfigured' }) });
      }
      const speeds = options.speeds === 'taco' ? speedsWithTacosFixture(nowMs, anomaliesFixture(nowMs).tacos) : speedsFixture(nowMs);
      const body = url.pathname === '/api/speeds' ? speeds : SPEED_SEGMENTS_FIXTURE;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/detours') {
      const fixture = gpsDetoursFixture(nowMs);
      let body: unknown = { network: 'fixture', generatedAt: new Date(nowMs).toISOString(), sections: [], detours: [] };
      if (options.detours === 'fixtures') body = fixture;
      if (options.detours === 'partial') body = gpsPartialDetoursFixture(nowMs);
      // Las horas son las del domingo 13-12-2026: van con `clock: FERIA_SUNDAY`.
      if (options.detours === 'ferias') body = gpsFeriaDetoursFixture();
      // Las del sábado 12-12-2026: van con `clock: PODA_SATURDAY`.
      if (options.detours === 'poda') body = gpsPodaDetoursFixture();
      if (options.detours === 'repeating' || options.detours === 'habitual') {
        const sections = (options.detours === 'habitual' ? withHabit(fixture) : fixture).sections.filter((s) => s.repeats?.length);
        const detours = sections.flatMap((s) => s.lines.map(({ route, directionId, stops, micros, since, lastJump }) => ({ route, directionId, stops, micros, since, lastJump })));
        body = { ...fixture, sections, detours };
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/official-notices') {
      const body =
        options.officialNotices === 'fixtures'
          ? officialNoticesFixture()
          : options.officialNotices === 'x'
            ? xNoticesFixture(nowMs)
            : { fetchedAt: null, xFetchedAt: null, notices: [] };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/fleet') {
      const body =
        options.fleet === 'fixtures'
          ? gpsFleetFixture(nowMs)
          : { network: 'fixture', generatedAt: null, days: 14, vehicles: 0, universal: 0, electric: null, lines: [], routes: {} };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/gps-alerts') {
      const body = options.gpsAlerts === 'fixtures' ? gpsAlertsFixture(nowMs) : emptyGpsAlerts();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/anomalies') {
      const body =
        options.anomalies === 'fixtures'
          ? anomaliesFixture(nowMs)
          : options.anomalies === 'replay'
            ? replayAnomaliesFixture(nowMs)
            : options.anomalies === 'outage'
              ? outageAnomaliesFixture(nowMs)
              : emptyAnomalies();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/bypassed-stops') {
      const body = options.bypassed === 'fixtures' ? bypassedStopsFixture(nowMs) : emptyBypassedStops();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/app-error') {
      const body = options.appError === 'fixtures' ? appErrorFixture(nowMs) : emptyAppError();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/travel-times') {
      const day = url.searchParams.get('day');
      if (day !== '0' && day !== '1' && day !== '2') {
        session.unexpected.push(url.pathname + url.search);
        return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"bad_day"}' });
      }
      const dayType = Number(day) as 0 | 1 | 2;
      const body = options.travelTimes === 'fixtures' ? travelTimesFixture(nowMs, dayType) : emptyTravelTimes(dayType);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (url.pathname === '/api/frequency') {
      const day = url.searchParams.get('day');
      if (day !== '0' && day !== '1' && day !== '2') {
        session.unexpected.push(url.pathname + url.search);
        return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"bad_day"}' });
      }
      const dayType = Number(day) as 0 | 1 | 2;
      const body = options.frequency === 'fixtures' ? frequencyFixture(nowMs, dayType) : emptyFrequency(dayType);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    session.unexpected.push(url.pathname + url.search);
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' });
  });
  const init = [
    options.playwrightClock ? '' : clockScript(clock, options.frozenClock),
    options.welcome ? '' : "try { localStorage.setItem('conce.welcome', 'hidden'); } catch {}",
    options.graphicsCard ? GRAPHICS_CARD_SCRIPT : '',
  ].join('\n');
  if (init.trim()) await page.addInitScript({ content: init });
  if (options.playwrightClock) await page.clock.install({ time: nowMs });
  page.on('console', (msg) => {
    if (msg.type() === 'error') session.errors.push(msg.text());
  });
  page.on('pageerror', (err) => session.errors.push(err.message));
  trackRequests(page);
  // Una entrada previa en el historial: un Atrás que saca del visor se nota.
  await page.goto('about:blank');
  if (options.url !== undefined) await gotoApp(page, baseUrl, options.url);
  return session;
}

/** Consultas de cada página que todavía no terminan y las que fallaron (para decir qué pasó). */
const requestLog = new WeakMap<Page, { pending: Map<string, number>; failed: string[] }>();

function trackRequests(page: Page): void {
  const log = { pending: new Map<string, number>(), failed: [] as string[] };
  requestLog.set(page, log);
  page.on('request', (r) => log.pending.set(r.url(), Date.now()));
  page.on('requestfinished', (r) => log.pending.delete(r.url()));
  page.on('requestfailed', (r) => {
    log.pending.delete(r.url());
    log.failed.push(`${r.url()} (${r.failure()?.errorText ?? 'falló'})`);
  });
}

export async function gotoApp(page: Page, baseUrl: string, path: string): Promise<void> {
  await page.goto(`${baseUrl}${path}`, { waitUntil: 'load' });
  try {
    await page.locator('.leaflet-container').waitFor({ timeout: 20_000 });
  } catch (err) {
    // Lo que sirve para saber por qué: el estado del documento y lo que sigue esperando.
    const asked = Date.now();
    const doc = await page
      .evaluate(() => {
        const maps = [...document.querySelectorAll('.leaflet-container')].map((el) => {
          const r = el.getBoundingClientRect();
          return `${Math.round(r.width)}×${Math.round(r.height)} ${getComputedStyle(el).visibility}`;
        });
        const main = document.querySelector('main')?.getBoundingClientRect();
        const root = (document.getElementById('root')?.textContent ?? '').trim().slice(0, 60);
        return `${document.readyState}, mapa: ${maps.length ? maps.join(' / ') : 'no está'}, <main> ${main ? `${Math.round(main.width)}×${Math.round(main.height)}` : 'no está'}, #root «${root}»`;
      })
      .then((d) => `${d}, respondió en ${Date.now() - asked} ms`)
      .catch(() => 'sin respuesta');
    const now = Date.now();
    const log = requestLog.get(page);
    const waiting = [...(log?.pending ?? new Map<string, number>()).entries()]
      .map(([url, at]) => `${url.replace(baseUrl, '')} (${Math.round((now - at) / 1000)} s)`)
      .slice(0, 6);
    const failed = (log?.failed ?? []).map((f) => f.replace(baseUrl, '')).slice(-4);
    const why = `documento ${doc}; consultas sin terminar: ${waiting.length ? waiting.join(', ') : 'ninguna'}; fallidas: ${failed.length ? failed.join(', ') : 'ninguna'}`;
    throw new Error(`el visor no dibujó el mapa en 20 s (${why})`, { cause: err });
  }
}
