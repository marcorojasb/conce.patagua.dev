// Largo de los textos de la pantalla (AGENTS.md, «Mostrar antes que escribir»;
// manual, Redacción): recorre el visor y el wiki en un teléfono con /api/* por
// los fixtures del arnés y mide cada bloque de texto que se ve, ya armado (una
// frase hecha de varias piezas cuenta entera). Un bloque que pasa del tope de
// su zona (scripts/lib/text-budget.ts) hace fallar la corrida, salvo los que ya
// estaban en scripts/smoke-texts.baseline.json, que solo pueden achicarse: uno
// que creció también falla, y uno que se arregló se avisa para sacarlo de la
// base con --update-baseline (que nunca suma uno nuevo).
//
//   npm run smoke:texts
//   SMOKE_TEXTS_ONLY=avisos,wiki-ferias npm run smoke:texts
//   npm run smoke:texts -- --update-baseline        # saca de la base lo que ya se arregló
//
// En cada pantalla mira además que ningún texto quede montado sobre otro y que
// nada la haga correrse de lado (scripts/lib/layout-checks.ts).
//
// Informe con todos los bloques que pasan del tope en .cache/smoke-texts/report.md.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { FERIA_SUNDAY } from '../src/realtime/gps-detours-feria.fixtures.ts';
import { PODA_SATURDAY } from '../src/realtime/official-notices.fixtures.ts';
import { slidesSideways, stackedTexts } from './lib/layout-checks.ts';
import { gotoApp, launchBrowser, openSession, startDevServer, wait, type OpenOptions } from './lib/smoke-harness.ts';
import { textExcess, textKey, TEXT_LIMITS, type TextZone } from './lib/text-budget.ts';
import { DATA, UI } from './lib/ui-contract.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const BASELINE = path.join(ROOT, 'scripts/smoke-texts.baseline.json');
const OUT = path.join(ROOT, '.cache/smoke-texts');
const args = process.argv.slice(2);

interface State {
  id: string;
  url: string;
  options?: OpenOptions;
  /** Lo que se espera ver antes de medir. */
  ready?(page: Page): Promise<void>;
}

const surfaceShows = (pattern: RegExp) => async (page: Page) => {
  await page.waitForFunction(
    ({ source, flags }) =>
      [...document.querySelectorAll<HTMLElement>('[data-surface]')].some((el) => new RegExp(source, flags).test(el.innerText)),
    { source: pattern.source, flags: pattern.flags },
    { timeout: 15_000 },
  );
};
const PLAZA = { latitude: -36.8268, longitude: -73.0497 };
const TRIP = '/?panel=planificador&a=-36.72400,-73.11700&b=-36.82970,-73.03670';
const TRIP_LIVE = '/?panel=planificador&a=-36.82854,-73.05890&b=-36.79191,-73.06989';
const FERIA: OpenOptions = { clock: FERIA_SUNDAY, detours: 'ferias' };
const PODA: OpenOptions = { clock: PODA_SATURDAY, detours: 'poda', officialNotices: 'fixtures' };
/** La poda sin desvíos del GPS: el corte avisado solo. */
const CORTE: OpenOptions = { clock: PODA_SATURDAY, officialNotices: 'fixtures' };

/** Abre la primera opción en vivo del viaje y aprieta «Ir». */
async function startGuide(page: Page): Promise<void> {
  const row = page.locator('[data-planner-journey]').filter({ has: page.locator(DATA.plannerLive) }).first();
  await row.waitFor({ timeout: 15_000 });
  await row.locator('button').first().click();
  await page.locator(DATA.plannerPass).getByRole('button', { name: 'Ir paso a paso', exact: true }).click();
  await page.locator(DATA.guideIsland).waitFor({ timeout: 15_000 });
}

/** Baja la hoja del teléfono hasta la asomada, arrastrando su manija. */
async function peekSheet(page: Page): Promise<void> {
  const box = await page.getByRole('button', { name: /Expandir panel|Reducir panel/ }).first().boundingBox();
  if (!box) throw new Error('sin manija de la hoja');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 160, { steps: 8 });
  await page.mouse.up();
  await page.locator('[data-surface][data-snap="peek"]').waitFor();
}

/**
 * Las pantallas que se miden: cada ficha y panel del visor con los estados que
 * más texto ponen (avisos de cada tipo, desvíos, tacos, en vivo) y cada artículo
 * del wiki. Una pantalla nueva se suma aquí.
 */
const STATES: State[] = [
  { id: 'inicio', url: '/', ready: (page) => page.locator(DATA.microsControl).first().waitFor() },
  {
    id: 'inicio-favoritos',
    url: '/',
    async ready(page) {
      await page.evaluate(() => localStorage.setItem('conce.favoritos', JSON.stringify({ lines: ['30QE', '201'], stops: ['gtfs-stop-37477'] })));
      await page.reload({ waitUntil: 'load' });
      await page.locator('[data-start-favorites]').waitFor();
    },
  },
  { id: 'bienvenida', url: '/', options: { welcome: true }, ready: (page) => page.getByRole('region', { name: UI.welcome }).waitFor() },
  {
    id: 'capas',
    url: '/',
    async ready(page) {
      await page.getByRole('button', { name: UI.layers }).click();
      await page.getByRole('dialog', { name: UI.layers }).waitFor();
    },
  },
  { id: 'mapa-gps', url: '/?lineas=24MF,30QE,201', options: { gpsAlerts: 'fixtures', anomalies: 'fixtures' } },
  { id: 'mapa-capas-con-leyenda', url: '/?lineas=30QE&velocidad=1&cobertura=1&ferias=1', options: { speeds: 'fixtures', clock: FERIA_SUNDAY } },
  { id: 'linea-30qe-info', url: '/?route=30QE', options: { frequency: 'fixtures', fleet: 'fixtures' }, ready: surfaceShows(/Sentidos/) },
  { id: 'linea-30qe-recorrido', url: '/?route=30QE&tab=recorrido', options: { frequency: 'fixtures', travelTimes: 'fixtures' }, ready: surfaceShows(/paraderos/) },
  { id: 'linea-30qe-horarios', url: '/?route=30QE&tab=horarios', options: { frequency: 'fixtures' }, ready: surfaceShows(/Horarios/) },
  { id: 'linea-30qe-desvio', url: '/?route=30QE', options: { detours: 'fixtures' }, ready: surfaceShows(/GPS/) },
  { id: 'linea-10an-feria', url: '/?route=10AN', options: FERIA, ready: surfaceShows(/feria/i) },
  { id: 'linea-24mf-taco', url: '/?route=24MF', options: { anomalies: 'fixtures' }, ready: surfaceShows(/Sentidos/) },
  { id: 'linea-corte', url: '/?route=43JT', options: CORTE, ready: surfaceShows(/Corte avisado/) },
  { id: 'linea-201-horarios', url: '/?route=201&tab=horarios', ready: surfaceShows(/kupos\.cl/) },
  { id: 'linea-l2-horarios', url: '/?route=L2&tab=horarios', ready: surfaceShows(/EFE/) },
  { id: 'linea-20nf-sin-frecuencia', url: '/?route=20NF', ready: surfaceShows(/Sentidos/) },
  { id: 'linea-401-flota', url: '/?route=401', options: { fleet: 'fixtures' }, ready: surfaceShows(/Flota/) },
  { id: 'paradero-en-vivo', url: '/?stop=gtfs-stop-37477', options: { live: 'withBuses' }, ready: (page) => page.locator('[data-live-state="live"]').first().waitFor({ timeout: 15_000 }) },
  {
    id: 'linea-30qe-asomada',
    url: '/?route=30QE',
    async ready(page) {
      await surfaceShows(/Sentidos/)(page);
      await peekSheet(page);
      await page.locator('[data-sheet-summary]').waitFor();
    },
  },
  {
    id: 'paradero-asomada',
    url: '/?stop=gtfs-stop-37477',
    options: { live: 'withBuses' },
    async ready(page) {
      await page.locator('[data-live-state="live"]').first().waitFor({ timeout: 15_000 });
      await peekSheet(page);
      await page.locator('[data-sheet-summary] [data-next-live="live"]').waitFor();
    },
  },
  { id: 'paradero-medido', url: '/?stop=gtfs-stop-37520', options: { frequency: 'fixtures' }, ready: surfaceShows(/Más tarde|Próximas pasadas/) },
  {
    id: 'paradero-buscar',
    url: '/?stop=gtfs-stop-37477',
    options: { live: 'withBuses' },
    async ready(page) {
      await page.locator('[data-stop-search]').click();
      await page.locator('[data-stop-search-field] input').fill('hualqui');
    },
  },
  { id: 'paradero-desvio-repite', url: '/?stop=gtfs-stop-39547', options: { detours: 'repeating' }, ready: surfaceShows(/GPS/) },
  { id: 'paradero-desvio-habitual', url: '/?stop=gtfs-stop-39547', options: { detours: 'habitual' }, ready: surfaceShows(/GPS/) },
  { id: 'paradero-otra-calle', url: '/?stop=gtfs-stop-42315', options: { bypassed: 'fixtures', live: 'bypassed' }, ready: surfaceShows(/otra calle/) },
  { id: 'paradero-feria', url: '/?stop=gtfs-stop-49137', options: FERIA, ready: surfaceShows(/feria/i) },
  { id: 'paradero-aviso-oficial', url: '/?stop=gtfs-stop-39537', options: PODA, ready: surfaceShows(/Aviso oficial/) },
  { id: 'paradero-corte', url: '/?stop=gtfs-stop-39537', options: CORTE, ready: surfaceShows(/Corte avisado/) },
  { id: 'estacion-biotren', url: '/?stop=osm-4593412639', ready: surfaceShows(/Biotrén|L1|L2/) },
  { id: 'avisos-desvios', url: '/?panel=avisos', options: { detours: 'fixtures' }, ready: surfaceShows(/GPS/) },
  { id: 'avisos-parciales', url: '/?panel=avisos', options: { detours: 'partial' }, ready: surfaceShows(/GPS/) },
  { id: 'avisos-ferias', url: '/?panel=avisos', options: FERIA, ready: surfaceShows(/feria/i) },
  { id: 'avisos-oficiales', url: '/?panel=avisos', options: PODA, ready: surfaceShows(/aviso oficial/i) },
  { id: 'avisos-cortes', url: '/?panel=avisos', options: CORTE, ready: surfaceShows(/Corte avisado/) },
  { id: 'avisos-tacos', url: '/?panel=avisos', options: { anomalies: 'replay' }, ready: surfaceShows(/taco/i) },
  { id: 'avisos-sin-gps', url: '/?panel=avisos', options: { anomalies: 'outage' }, ready: surfaceShows(/GPS/) },
  {
    id: 'cerca-de-ti',
    url: '/',
    options: { geolocation: PLAZA, live: 'withBuses' },
    async ready(page) {
      await page.getByRole('button', { name: UI.myLocation }).click();
      await page.locator(DATA.nearbyCard).first().waitFor({ timeout: 15_000 });
    },
  },
  { id: 'planificador', url: '/?panel=planificador', ready: surfaceShows(/Planificador/) },
  { id: 'planificador-viaje', url: TRIP, options: { travelTimes: 'fixtures' }, ready: (page) => page.locator(DATA.plannerBar).first().waitFor({ timeout: 15_000 }) },
  {
    id: 'planificador-pase',
    url: TRIP,
    options: { travelTimes: 'fixtures' },
    async ready(page) {
      await page.locator(DATA.plannerBar).first().waitFor({ timeout: 15_000 });
      await page.locator('[data-planner-journey]').first().getByRole('button').first().click();
      await page.locator(DATA.plannerStep).first().waitFor();
    },
  },
  {
    id: 'planificador-en-vivo',
    url: TRIP_LIVE,
    options: { travelTimes: 'fixtures', live: 'withBuses', appError: 'fixtures', anomalies: 'fixtures' },
    async ready(page) {
      const row = page.locator('[data-planner-journey]').filter({ has: page.locator(DATA.plannerLive) }).first();
      await row.waitFor({ timeout: 15_000 });
      await row.locator('button').first().click();
      await page.locator(DATA.plannerPassLive).first().waitFor();
    },
  },
  // «Ir» desde A, caminando a la subida (el planificador se cierra solo en el teléfono) y, con ›› a mano, arriba.
  {
    id: 'ir-camina',
    url: TRIP_LIVE,
    options: { travelTimes: 'fixtures', live: 'withBuses', appError: 'fixtures', geolocation: { latitude: -36.82854, longitude: -73.0589 } },
    async ready(page) {
      await startGuide(page);
      await page.locator(`${DATA.guideIsland}[data-guide-stage="walk"]`).waitFor({ timeout: 15_000 });
    },
  },
  {
    id: 'ir-arriba',
    url: TRIP_LIVE,
    options: { travelTimes: 'fixtures', live: 'withBuses', appError: 'fixtures', geolocation: { latitude: -36.82854, longitude: -73.0589 } },
    async ready(page) {
      await startGuide(page);
      const island = page.locator(DATA.guideIsland);
      await island.getByRole('button', { name: 'Etapa siguiente' }).click();
      await island.getByRole('button', { name: 'Etapa siguiente' }).click();
      await page.locator(`${DATA.guideIsland}[data-guide-stage="ride"]`).waitFor({ timeout: 15_000 });
    },
  },
  { id: 'tarjeta', url: '/?panel=tarjeta', ready: surfaceShows(/Tarjeta BusApp/) },
  { id: 'fondo', url: '/?panel=fondo', ready: surfaceShows(/Fondo de pantalla/) },
  { id: 'fuentes', url: '/?panel=fuentes', ready: surfaceShows(/Fuentes de datos/) },
  { id: 'calidad', url: '/?panel=calidad', ready: surfaceShows(/Calidad/) },
  { id: 'exportar', url: '/?panel=exportar', ready: surfaceShows(/Descargar|GeoJSON/) },
  { id: 'operadores', url: '/?panel=operadores', ready: surfaceShows(/Operadores/) },
  { id: 'terminal', url: '/?terminal=osm-way-135488014', ready: surfaceShows(/Terminal|terminal/) },
  { id: 'lugar-salud', url: '/?poi=minsal-118319', ready: surfaceShows(/Paraderos cerca/) },
  { id: 'lugar-campus', url: '/?poi=osm-way-113312181', ready: surfaceShows(/Paraderos cerca/) },
  { id: 'corredor', url: '/?lineas=&corredores=1&corredor=concepcion-florida', ready: surfaceShows(/Florida/) },
  { id: 'bus-rural', url: '/?lineas=&micros=off&rurales=1&rural=CTR0402', ready: surfaceShows(/Bus rural subsidiado/) },
  { id: 'tramo-futuro', url: '/?lineas=&micros=off&futuros=1&proyecto=biotren-extension-coronel-lota', ready: surfaceShows(/Coronel|Lota/) },
];

// Cada artículo del wiki, leído de su registro (sin cargar React).
const WIKI_SLUGS = [...readFileSync(path.join(ROOT, 'src/wiki/articles.ts'), 'utf8').matchAll(/slug: '([^']+)'/g)].map((m) => m[1]);
// Y las páginas que no son artículos: una categoría y «Cambios recientes» (src/wiki/wiki-pages.tsx).
for (const slug of ['', ...WIKI_SLUGS, 'categoria:urbanos', 'cambios-recientes']) {
  STATES.push({
    id: `wiki-${slug.replace(':', '-') || 'portada'}`,
    url: `/wiki${slug ? `/${slug}` : ''}`,
    ready: (page) => page.locator('main h1').first().waitFor(),
  });
}

interface Measured {
  text: string;
  zone: TextZone;
}

/**
 * Los bloques de texto que se ven: el texto de cada elemento de bloque con lo que tiene en línea, sin lo de sus
 * hijos de bloque. Antes abre todo lo plegado: lo que estaba plegado se mide como lectura.
 */
function measure(page: Page): Promise<Measured[]> {
  return page.evaluate(() => {
    const folded = [...document.querySelectorAll('details:not([open])')];
    for (const fold of folded) fold.setAttribute('open', '');
    const blocks = new Map<Element, Text[]>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const isBlock = (el: Element) => !/^(inline|contents)$/.test(getComputedStyle(el).display);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (!node.textContent?.trim()) continue;
      const parent = node.parentElement;
      // Lo que solo oye un lector de pantalla no es texto de la pantalla, ni los créditos del mapa, ni las
      // llamadas a una fuente del wiki («[3]»: un número que lleva a «Referencias», no palabras que leer).
      if (!parent || parent.closest('script,style,noscript,.sr-only,[aria-hidden="true"],.leaflet-control-attribution,.wiki-cite')) continue;
      let block: Element | null = parent;
      while (block && block !== document.body && !isBlock(block)) block = block.parentElement;
      if (!block) continue;
      blocks.set(block, [...(blocks.get(block) ?? []), node]);
    }
    const out: { text: string; zone: 'pantalla' | 'lectura' | 'wiki' }[] = [];
    for (const [block, nodes] of blocks) {
      if (!block.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const rect = block.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const text = nodes.map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
      // Lo de adentro de un plegado (no su rótulo, que se ve cerrado) y lo que se abre para leer.
      const inSummary = block.closest('summary') !== null;
      const reading = !inSummary && (folded.some((fold) => fold.contains(block)) || block.closest('[data-about-data],[data-reading]') !== null);
      // En el wiki, el artículo (o la portada) se lee; el índice y la cabecera se miden como pantalla.
      const wiki = location.pathname.startsWith('/wiki') && block.closest('main') !== null;
      const zone = wiki ? 'wiki' : reading ? 'lectura' : 'pantalla';
      out.push({ text, zone });
    }
    return out;
  });
}

interface Finding {
  key: string;
  state: string;
  zone: TextZone;
  words: number;
  sentences: number;
  text: string;
}

type Baseline = Record<string, number>;

async function run(): Promise<void> {
  const only = (process.env.SMOKE_TEXTS_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  mkdirSync(OUT, { recursive: true });
  const server = startDevServer(Number(process.env.SMOKE_PORT ?? 5178));
  const findings = new Map<string, Finding>();
  const layout: string[] = [];
  let measured = 0;
  let browser = null;
  try {
    await server.ready();
    browser = await launchBrowser();
    for (const state of STATES) {
      if (only.length > 0 && !only.some((prefix) => state.id.startsWith(prefix))) continue;
      const session = await openSession(browser, server.baseUrl, { mobile: true, frozenClock: true, reducedMotion: true, colorScheme: 'light', ...state.options });
      const { page } = session;
      try {
        if (state.url.startsWith('/wiki')) await page.goto(`${server.baseUrl}${state.url}`, { waitUntil: 'load' });
        else await gotoApp(page, server.baseUrl, state.url);
        await state.ready?.(page);
        // En el teléfono la ficha abre a medias: se expande para leerla entera.
        const expand = page.getByRole('button', { name: UI.expandPanel });
        if (await expand.count()) await expand.first().click();
        await page.evaluate(() => document.fonts.ready);
        await wait(300);
        for (const block of await measure(page)) {
          const excess = textExcess(block);
          if (!excess) continue;
          const key = textKey(state.id, block);
          const prev = findings.get(key);
          if (!prev || prev.words < excess.words) {
            findings.set(key, { key, state: state.id, zone: block.zone, words: excess.words, sentences: excess.sentences, text: block.text });
          }
        }
        // Con lo plegado ya abierto: nada montado sobre otro texto ni más ancho que el teléfono.
        for (const pair of await stackedTexts(page.locator('body'))) layout.push(`[${state.id}] textos encimados: ${pair}`);
        for (const slide of await slidesSideways(page)) layout.push(`[${state.id}] se corre de lado: ${slide}`);
        if (session.unexpected.length > 0) throw new Error(`Unexpected /api requests: ${session.unexpected.join(', ')}`);
        measured++;
      } catch (err) {
        throw new Error(`[${state.id}] ${err instanceof Error ? err.message : String(err)}`, { cause: err });
      } finally {
        await session.close();
      }
    }
    report([...findings.values()]);
    check([...findings.values()], only.length === 0);
    if (layout.length > 0) throw new Error(`Screens laid out wrong on a phone (scripts/lib/layout-checks.ts):\n${layout.join('\n')}`);
    console.log(`Text smoke OK: ${measured} screens measured.`);
  } catch (err) {
    console.error(server.output().trim());
    console.error(err);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.stop();
  }
}

function report(findings: Finding[]): void {
  const lines = [
    '# Textos que pasan del tope',
    '',
    `Topes: ${Object.entries(TEXT_LIMITS)
      .map(([zone, limit]) => `${zone} ${limit.words} palabras y ${limit.sentences} ${limit.sentences === 1 ? 'oración' : 'oraciones'}`)
      .join(' · ')}.`,
    '',
    '| Pantalla | Zona | Palabras | Oraciones | Texto |',
    '| --- | --- | ---: | ---: | --- |',
    ...findings
      .sort((a, b) => b.words - a.words)
      .map((f) => `| ${f.state} | ${f.zone} | ${f.words} | ${f.sentences} | ${f.text.replace(/\|/g, '\\|')} |`),
    '',
  ];
  writeFileSync(path.join(OUT, 'report.md'), lines.join('\n'));
  // Lo mismo en datos, con la clave de la base de cada uno.
  writeFileSync(path.join(OUT, 'findings.json'), `${JSON.stringify(findings, null, 2)}\n`);
}

function check(findings: Finding[], complete: boolean): void {
  const baseline: Baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
  const fresh = findings.filter((f) => !(f.key in baseline));
  const grown = findings.filter((f) => f.key in baseline && f.words > baseline[f.key]);
  const current = new Set(findings.map((f) => f.key));
  const fixed = Object.keys(baseline).filter((key) => !current.has(key));
  if (args.includes('--update-baseline')) {
    if (!complete) throw new Error('--update-baseline needs a complete run (without SMOKE_TEXTS_ONLY).');
    // Solo achica: lo que se arregló sale y lo que se acortó baja su tope; nunca entra uno nuevo.
    const next: Baseline = {};
    for (const f of findings.filter((f) => f.key in baseline).sort((a, b) => a.key.localeCompare(b.key))) next[f.key] = Math.min(baseline[f.key], f.words);
    writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`Text baseline: ${Object.keys(next).length} known long texts (${fixed.length} fixed and removed).`);
    return;
  }
  if (complete && fixed.length > 0) console.log(`Texts: ${fixed.length} long texts in the baseline are gone; run with --update-baseline to remove them.`);
  const problems = [
    ...fresh.map((f) => `new: [${f.state} · ${f.zone}] ${f.words} words, ${f.sentences} sentences (limit ${TEXT_LIMITS[f.zone].words} and ${TEXT_LIMITS[f.zone].sentences}): «${f.text}»`),
    ...grown.map((f) => `grew: [${f.state} · ${f.zone}] ${baseline[f.key]} → ${f.words} words: «${f.text}»`),
  ];
  if (problems.length > 0) {
    throw new Error(
      `Texts over the budget of «Mostrar antes que escribir» (AGENTS.md): show it with a badge, chip, pictogram or graphic, or move the explanation to «Sobre estos datos», Fuentes de datos or the wiki. Never add it to the baseline.\n${problems.join('\n')}`,
    );
  }
  console.log(`Texts: ${findings.length} over the budget, all in the baseline.`);
}

await run();
