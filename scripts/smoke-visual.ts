// Capturas deterministas del visor y del wiki: 26 estados, cada uno a 320 × 568
// (el teléfono más angosto), 390 × 664 (teléfono táctil), iPad Mini (768 ×
// 1024) y 1280 × 800, en claro y oscuro (208 PNG). El reloj queda
// fijo un lunes a las 08:30 de Chile, la ubicación en la Plaza de la
// Independencia, /api/* y el mapa base van por los fixtures del arnés y
// cualquier consulta a /api que no conocen hace fallar la corrida.
//
// En cada captura corre axe. Las fallas que ya estaban quedan en
// scripts/smoke-visual.axe-baseline.json: una falla nueva hace fallar la
// corrida; una que desaparece solo se avisa (actualizar la base con
// --update-axe-baseline).
//
// Comparar dos corridas (por ejemplo antes y después de un cambio sin
// diferencia visual): las diferencias de cada captura en % de píxeles.
//
//   npm run smoke:visual                                  # .cache/smoke-visual/latest
//   SMOKE_VISUAL_OUT=.cache/smoke-visual/antes npm run smoke:visual
//   npm run smoke:visual -- --compare .cache/smoke-visual/antes .cache/smoke-visual/latest [--max-diff 0.1]
//   SMOKE_VISUAL_ONLY=30qe,201 npm run smoke:visual

import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { devices, type Browser, type Page } from 'playwright';
import { gotoApp, launchBrowser, openSession, startDevServer, wait, type OpenOptions, type Session } from './lib/smoke-harness.ts';
import { DATA, UI } from './lib/ui-contract.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASELINE = path.join(ROOT, 'scripts/smoke-visual.axe-baseline.json');
const args = process.argv.slice(2);

// ── Comparar dos corridas ───────────────────────────────────────────────────

async function compare(browser: Browser, dirA: string, dirB: string, maxDiff: number | null): Promise<number> {
  const page = await browser.newPage();
  const names = readdirSync(dirA).filter((f) => f.endsWith('.png')).sort();
  let worst = 0;
  let failed = 0;
  for (const name of names) {
    const other = path.join(dirB, name);
    if (!existsSync(other)) {
      console.log(`--   ${name}: falta en ${dirB}`);
      failed++;
      continue;
    }
    const toUrl = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
    const result = await page.evaluate(
      async ([x, y]) => {
        const load = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
          });
        const [ia, ib] = await Promise.all([load(x), load(y)]);
        if (ia.width !== ib.width || ia.height !== ib.height) return { size: `${ia.width}×${ia.height} vs ${ib.width}×${ib.height}`, diff: 100 };
        const pixels = (img: HTMLImageElement) => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, img.width, img.height).data;
        };
        const da = pixels(ia);
        const db = pixels(ib);
        let changed = 0;
        for (let i = 0; i < da.length; i += 4) {
          // Tolerancia chica: el suavizado de bordes varía en un par de niveles.
          if (Math.abs(da[i] - db[i]) > 8 || Math.abs(da[i + 1] - db[i + 1]) > 8 || Math.abs(da[i + 2] - db[i + 2]) > 8) changed++;
        }
        return { size: null, diff: (changed / (da.length / 4)) * 100 };
      },
      [toUrl(path.join(dirA, name)), toUrl(other)] as const,
    );
    worst = Math.max(worst, result.diff);
    const over = maxDiff !== null && result.diff > maxDiff;
    if (over) failed++;
    if (result.diff > 0 || result.size) {
      console.log(`${over ? 'FAIL' : 'diff'} ${name}: ${result.size ? `tamaño ${result.size}` : `${result.diff.toFixed(3)} %`}`);
    }
  }
  console.log(`Compared ${names.length} captures; worst ${worst.toFixed(3)} %${failed ? `; ${failed} over the limit or missing` : ''}.`);
  return failed > 0 ? 1 : 0;
}

// ── Capturas ────────────────────────────────────────────────────────────────

interface State {
  id: string;
  url: string;
  options?: OpenOptions;
  /** Prepara la pantalla y espera lo que la captura necesita ver. */
  ready(page: Page): Promise<void>;
}

const PLAZA = { latitude: -36.8268, longitude: -73.0497 };

const surfaceReady = (pattern: RegExp) => async (page: Page) => {
  await page.waitForFunction(
    ({ source, flags }) =>
      [...document.querySelectorAll<HTMLElement>('[data-surface]')].some((el) => new RegExp(source, flags).test(el.innerText)),
    { source: pattern.source, flags: pattern.flags },
    { timeout: 15_000 },
  );
};

const STATES: State[] = [
  { id: 'inicio', url: '/', ready: (page) => page.locator(DATA.microsControl).first().waitFor() },
  { id: 'bienvenida', url: '/', options: { welcome: true }, ready: (page) => page.getByRole('region', { name: UI.welcome }).waitFor() },
  { id: '30qe-info', url: '/?route=30QE', ready: surfaceReady(/30Q\/E/) },
  { id: '30qe-recorrido', url: '/?route=30QE&tab=recorrido', ready: surfaceReady(/Paraderos|paraderos/) },
  { id: '30qe-horarios', url: '/?route=30QE&tab=horarios', ready: surfaceReady(/cada 5 min/) },
  { id: '201-horarios', url: '/?route=201&tab=horarios', ready: surfaceReady(/kupos\.cl/) },
  { id: 'l2-horarios', url: '/?route=L2&tab=horarios', ready: surfaceReady(/EFE/) },
  {
    // Una sola ficha: debajo de las llegadas en vivo, «Más tarde» y el programa por hora.
    id: 'paradero-mas-tarde',
    url: '/?stop=gtfs-stop-37477',
    async ready(page) {
      await page.locator('[data-live-state="live"]').first().waitFor({ timeout: 15_000 });
      await page.locator('section[aria-label="Programa por hora"] ol li').first().waitFor({ timeout: 15_000 });
      await page.locator(DATA.stopLines).first().scrollIntoViewIfNeeded();
    },
  },
  {
    id: 'paradero-en-vivo',
    url: '/?stop=gtfs-stop-37477',
    ready: (page) => page.locator('[data-live-state="live"]').first().waitFor({ timeout: 15_000 }),
  },
  {
    id: 'cerca-de-ti',
    url: '/',
    options: { geolocation: PLAZA },
    async ready(page) {
      await page.getByRole('button', { name: UI.myLocation }).click();
      await page.locator(DATA.nearbyCard).first().waitFor({ timeout: 15_000 });
      // El mapa vuela hasta la ubicación: se espera a que termine.
      await wait(1_500);
    },
  },
  {
    id: 'capas',
    url: '/',
    async ready(page) {
      await page.getByRole('button', { name: UI.layers }).click();
      await page.getByRole('dialog', { name: UI.layers }).waitFor();
    },
  },
  { id: 'gps', url: '/?lineas=24MF,30QE,201', ready: (page) => page.locator(DATA.gpsStatus).first().waitFor({ timeout: 15_000 }).catch(() => page.locator(DATA.microsControl).first().waitFor()) },
  { id: 'planificador', url: '/?panel=planificador', ready: surfaceReady(/Planificador/) },
  {
    // Talcahuano a la UdeC: opciones con y sin cambios, barra de tiempo, etiquetas y los selectores.
    id: 'planificador-viaje',
    url: '/?panel=planificador&a=-36.72400,-73.11700&b=-36.82970,-73.03670',
    options: { travelTimes: 'fixtures' },
    ready: (page) => page.locator(DATA.plannerBar).first().waitFor({ timeout: 15_000 }),
  },
  {
    // La más rápida abierta: su paso a paso y el viaje dibujado en el mapa.
    id: 'planificador-pase',
    url: '/?panel=planificador&a=-36.72400,-73.11700&b=-36.82970,-73.03670',
    options: { travelTimes: 'fixtures' },
    async ready(page) {
      await page.locator(DATA.plannerBar).first().waitFor({ timeout: 15_000 });
      await page.locator('[data-planner-journey]').first().getByRole('button').first().click();
      await page.locator(DATA.plannerStep).first().waitFor();
    },
  },
  {
    // «Llegar a las 09:00»: el día y la hora, y a qué hora salir con cada opción.
    id: 'planificador-llegar',
    url: '/?panel=planificador&a=-36.72400,-73.11700&b=-36.82970,-73.03670',
    options: { travelTimes: 'fixtures' },
    async ready(page) {
      await page.locator(DATA.plannerBar).first().waitFor({ timeout: 15_000 });
      await page.getByRole('combobox', { name: 'Cuándo' }).selectOption({ label: 'Llegar a las' });
      await page.locator(DATA.plannerWhenTime).fill('09:00');
      await page.locator('[data-planner-journey]').first().getByText(/sal a las/).waitFor();
      await page.locator(DATA.plannerWhen).scrollIntoViewIfNeeded();
    },
  },
  {
    // «Ahora» en vivo: la 30Q anunciada a 4 min en la primera opción, con sus minutos corregidos y su pase abierto.
    id: 'planificador-en-vivo',
    url: '/?panel=planificador&a=-36.82854,-73.05890&b=-36.79191,-73.06989',
    options: { travelTimes: 'fixtures', live: 'withBuses', appError: 'fixtures' },
    async ready(page) {
      const row = page.locator('[data-planner-journey]').filter({ has: page.locator(DATA.plannerLive) }).first();
      await row.waitFor({ timeout: 15_000 });
      await row.locator('button').first().click();
      await page.locator(DATA.plannerPassLive).first().waitFor();
      await row.scrollIntoViewIfNeeded();
    },
  },
  {
    // Escribir A: lugares, paraderos y esquinas a la vez («Colo Colo con…»).
    id: 'planificador-buscar',
    url: '/?panel=planificador',
    async ready(page) {
      await page.locator(DATA.plannerPointSearch('a')).first().click();
      await page.locator(DATA.pointSearchInput).fill('colo colo');
      await page.locator(DATA.pointHit('corner')).first().waitFor({ timeout: 15_000 });
    },
  },
  { id: 'tarjeta', url: '/?panel=tarjeta', ready: surfaceReady(/Tarjeta BusApp/) },
  { id: 'fondo', url: '/?panel=fondo', ready: surfaceReady(/Fondo de pantalla/) },
  { id: 'bus-rural', url: '/?lineas=&micros=off&rurales=1&rural=CTR0402', ready: surfaceReady(/Bus rural subsidiado/) },
  { id: 'wiki-indice', url: '/wiki', ready: (page) => page.locator('main h1').first().waitFor() },
  { id: 'wiki-biotren', url: '/wiki/biotren', ready: (page) => page.locator('main h1').first().waitFor() },
  { id: 'wiki-rurales', url: '/wiki/servicios-rurales-subsidiados', ready: (page) => page.locator('main h1').first().waitFor() },
  { id: 'wiki-categoria', url: '/wiki/categoria:urbanos', ready: (page) => page.locator('main h1').first().waitFor() },
  {
    // El índice en el último artículo: en el teléfono y la tableta, abierto en su panel; en el computador, el
    // acoplado, con la última categoría abierta y el artículo a la vista.
    id: 'wiki-indice-abierto',
    url: '/wiki/contacto',
    async ready(page) {
      await page.locator('main h1').first().waitFor();
      const button = page.getByRole('banner').getByRole('button', { name: UI.wikiIndex, exact: true });
      if ((await button.getAttribute('aria-haspopup')) === 'dialog') await button.click();
      await page.getByRole('navigation', { name: UI.wikiIndex }).locator('a[aria-current="page"]').waitFor();
    },
  },
];

const VIEWPORTS: Array<[string, OpenOptions]> = [
  ['320', { mobile: true, viewport: { width: 320, height: 568 } }],
  ['390', { mobile: true, viewport: { width: 390, height: 664 } }],
  ['768', { device: devices['iPad Mini'] }],
  ['1280', { viewport: { width: 1280, height: 800 } }],
];
const THEMES = ['claro', 'oscuro'] as const;

interface AxeFinding {
  rule: string;
  capture: string;
  target: string;
}

async function capture(): Promise<void> {
  const only = (process.env.SMOKE_VISUAL_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const out = path.resolve(process.env.SMOKE_VISUAL_OUT ?? path.join(ROOT, '.cache/smoke-visual/latest'));
  mkdirSync(out, { recursive: true });
  const server = startDevServer(Number(process.env.SMOKE_PORT ?? 5176));
  let browser: Browser | null = null;
  const findings: AxeFinding[] = [];
  let shots = 0;
  try {
    await server.ready();
    browser = await launchBrowser();
    for (const state of STATES) {
      if (only.length > 0 && !only.some((prefix) => state.id.startsWith(prefix))) continue;
      for (const [vp, vpOptions] of VIEWPORTS) {
        for (const theme of THEMES) {
          const name = `${state.id}-${vp}-${theme}`;
          const session = await openSession(browser, server.baseUrl, {
            ...vpOptions,
            ...state.options,
            frozenClock: true,
            reducedMotion: true,
            colorScheme: theme === 'claro' ? 'light' : 'dark',
          });
          try {
            await shoot(session, server.baseUrl, state, name, out, findings);
            shots++;
          } catch (err) {
            throw new Error(`[${name}] ${err instanceof Error ? err.message : String(err)}`, { cause: err });
          } finally {
            await session.close();
          }
        }
      }
    }
    writeFileSync(path.join(out, 'axe.json'), `${JSON.stringify(findings, null, 2)}\n`);
    checkAxe(findings, only.length === 0);
    console.log(`Visual smoke OK: ${shots} captures in ${path.relative(ROOT, out) || out}.`);
  } catch (err) {
    console.error(server.output().trim());
    console.error(err);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.stop();
  }
}

async function shoot(session: Session, baseUrl: string, state: State, name: string, out: string, findings: AxeFinding[]): Promise<void> {
  const { page } = session;
  if (state.url.startsWith('/wiki')) await page.goto(`${baseUrl}${state.url}`, { waitUntil: 'load' });
  else await gotoApp(page, baseUrl, state.url);
  await state.ready(page);
  await page.evaluate(() => document.fonts.ready);
  // Lo que queda por pintar (canvas del mapa, transiciones ya sin movimiento).
  await wait(400);
  await page.screenshot({ path: path.join(out, `${name}.png`), animations: 'disabled', caret: 'hide' });

  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  for (const violation of result.violations) {
    for (const node of violation.nodes) findings.push({ rule: violation.id, capture: name, target: node.target.join(' ') });
  }
  if (session.unexpected.length > 0) throw new Error(`Unexpected /api requests: ${session.unexpected.join(', ')}`);
  const errors = session.errors.filter((e) => !/Failed to load resource: the server responded with a status of (502|503)/.test(e));
  if (errors.length > 0) throw new Error(`Console errors:\n${errors.join('\n')}`);
}

function findingKey(f: AxeFinding): string {
  return `${f.rule} · ${f.capture} · ${f.target}`;
}

function checkAxe(findings: AxeFinding[], complete: boolean): void {
  const current = [...new Set(findings.map(findingKey))].sort();
  if (args.includes('--update-axe-baseline')) {
    if (!complete) throw new Error('--update-axe-baseline needs a complete run (without SMOKE_VISUAL_ONLY).');
    writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
    console.log(`axe baseline updated: ${current.length} known findings.`);
    return;
  }
  const baseline = new Set<string>(existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : []);
  const fresh = current.filter((key) => !baseline.has(key));
  if (complete) {
    const gone = [...baseline].filter((key) => !current.includes(key));
    if (gone.length > 0) console.log(`axe: ${gone.length} known findings are gone; run with --update-axe-baseline to lower the baseline.`);
  }
  if (fresh.length > 0) throw new Error(`New axe findings:\n${fresh.join('\n')}`);
  console.log(`axe: ${current.length} findings, all in the baseline.`);
}

// ── Corrida ─────────────────────────────────────────────────────────────────

if (args[0] === '--compare') {
  const [, a, b] = args;
  const maxIndex = args.indexOf('--max-diff');
  const maxDiff = maxIndex >= 0 ? Number(args[maxIndex + 1]) : null;
  if (!a || !b) throw new Error('Usage: --compare <dirA> <dirB> [--max-diff <percent>]');
  const browser = await launchBrowser();
  try {
    process.exitCode = await compare(browser, path.resolve(a), path.resolve(b), maxDiff);
  } finally {
    await browser.close();
  }
} else {
  await capture();
}
