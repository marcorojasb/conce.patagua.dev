// Matriz de toques del mapa: cada elemento tocable, con otras capas encima, en
// Chromium, WebKit y Firefox, en teléfono, tablet y escritorio, con toques
// simples, repetidos, con la ficha minimizada, sobre el globo, viniendo del
// globo de otra cosa, doble, con el dedo corrido, arrastre y mantener, más el
// mouse en escritorio (pasar, clic, salir del elemento y del mapa).
//
// Busca los errores de este tipo:
// - un globo que aparece y se va solo (menos de un segundo), o que se va al
//   tocar otra vez lo mismo;
// - un toque que se roba otra cosa (abre la ficha de algo distinto al globo
//   que muestra, o un tramo que abre un recorrido);
// - una ficha que se cierra o cambia sola.
//
// Los toques se simulan dentro de la página (scripts/lib/touch-input.ts) con la
// secuencia de iPhone (y su regla de "pasar por encima") o de Android, iguales
// en los tres motores; en Chromium además con el toque nativo (CDP). Todo
// /api/* con fixtures, nunca la fuente real.
//
//   npm run smoke:touch                 # matriz para CI (los tres motores)
//   npm run smoke:touch -- --full       # matriz completa (más equipos, capas, tema oscuro)
//   npm run smoke:touch -- --only=micro --browsers=webkit --devices=iphone
//   npm run smoke:touch -- --live       # suma la espera de un refresco en vivo (35 s)

import { writeFileSync, mkdirSync } from 'node:fs';
import type { Browser, Page } from 'playwright';
import { HEALTH_COLOR, MAP_THEME, RECHARGE_COLOR, RURAL_COLOR, SCHOOL_COLOR, SPEED_COLOR } from '../src/lib/map-theme.ts';
import { gotoApp, openSession, startDevServer, wait, type Session } from './lib/smoke-harness.ts';
import { MAP_PROBE_SCRIPT, probe, type Globe, type Selection, type Sheet, type Target, type TargetSpec } from './lib/map-probe.ts';
import { DOUBLE_TAP_MS, TOUCH_INPUT_SCRIPT, type TapOptions } from './lib/touch-input.ts';
import { DEVICES, launch, tap, type Ctx, type DeviceCase, type Engine } from './lib/touch-devices.ts';

// ── Argumentos ──────────────────────────────────────────────────────────────

const args = new Map(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? '1'] as const;
  }),
);
const FULL = args.has('full');
const LIVE = args.has('live');
const ONLY = (args.get('only') ?? '').split(',').filter(Boolean);
const BROWSERS = (args.get('browsers') ?? 'chromium,webkit,firefox').split(',');
const DEVICE_FILTER = (args.get('devices') ?? '').split(',').filter(Boolean);
const CONTEXT_FILTER = (args.get('contexts') ?? '').split(',').filter(Boolean);
const WORKERS = Number(args.get('workers') ?? 3);
const PORT = Number(args.get('port') ?? 5296);
const REPORT = args.get('report') ?? '.cache/smoke-touch/report.md';
/**
 * Lo que puede tardar la primera ficha de un caso en verse tras el toque: es
 * un chunk aparte y, con Vite en desarrollo recién partido, el primer caso lo
 * pide antes de que esté transformado. En el contenedor, 0,6 a 0,9 s en frío y
 * 0,35 s ya caliente (15-12-2026, WebKit en iPhone); en el CI la del primer
 * caso pasó una vez de 1,5 s (la selección ya estaba, la ficha llegó para el
 * segundo toque). El globo se sigue mirando en 0,1, 0,7 y 1,5 s.
 */
const FIRST_SHEET_MS = 8_000;

// ── Elementos ───────────────────────────────────────────────────────────────

const lower = (xs: readonly string[]) => xs.map((x) => x.toLowerCase());
const SPEEDS = lower([...SPEED_COLOR.light, ...SPEED_COLOR.dark]);
const CYCLEWAYS = lower([MAP_THEME.light.cycleway, MAP_THEME.dark.cycleway]);
const SCHOOLS = lower(Object.values(SCHOOL_COLOR));
const RURALS = lower(Object.values(RURAL_COLOR));
/** Líneas con micros en los fixtures (con GPS y estimadas), la 201 incluida. */
const LINES = 'lineas=30QE,24MF,401,421,L1,302,gtfs-route-949';

type Expect = 'globe' | 'sheet';
interface ElementCase {
  name: string;
  /** Parámetros de la capa del elemento (contexto "solo"). */
  layer: string;
  spec: TargetSpec;
  expect: Expect;
  /** El globo del toque debe decir esto ("primaria | secundaria"). */
  globe: RegExp;
  /** En CI. */
  ci: boolean;
}

const ELEMENTS: ElementCase[] = [
  { name: 'micro de la 201 (GPS)', layer: 'lineas=gtfs-route-949', spec: { pick: 'vehicle', zoom: 15, routeId: 'gtfs-route-949' }, expect: 'sheet', globe: /^201 /, ci: true },
  // Un solo mapa: GPS donde lo hay y estimadas donde no. La 24MF trae GPS en
  // los datos de ejemplo; la 302 no lo trae nunca y va estimada.
  { name: 'micro (GPS)', layer: 'lineas=24MF', spec: { pick: 'vehicle', zoom: 15 }, expect: 'sheet', globe: /GPS/, ci: true },
  { name: 'micro (estimada)', layer: 'lineas=302', spec: { pick: 'vehicle', zoom: 15 }, expect: 'sheet', globe: /Estimada según el programa/, ci: true },
  { name: 'tramo de velocidad', layer: 'lineas=&micros=off&velocidad=1', spec: { pick: 'line', zoom: 15, colors: SPEEDS }, expect: 'globe', globe: /km\/h/, ci: true },
  { name: 'tramo de velocidad (zoom 13)', layer: 'lineas=&micros=off&velocidad=1', spec: { pick: 'line', zoom: 13, colors: SPEEDS }, expect: 'globe', globe: /km\/h/, ci: false },
  { name: 'trazado de recorrido', layer: 'lineas=30QE&micros=off', spec: { pick: 'line', zoom: 13, notColors: [...SPEEDS, ...CYCLEWAYS], dashed: false }, expect: 'sheet', globe: /Recorrido · ver la ficha/, ci: true },
  { name: 'parada de recorrido', layer: 'lineas=30QE&micros=off', spec: { pick: 'circle', zoom: 17 }, expect: 'sheet', globe: /Paradero · ver llegadas/, ci: true },
  { name: 'paradero', layer: 'lineas=&micros=off&paraderos=1', spec: { pick: 'circle', zoom: 17 }, expect: 'sheet', globe: /Paradero · ver llegadas/, ci: true },
  { name: 'colegio', layer: 'lineas=&micros=off&educacion=1', spec: { pick: 'circle', zoom: 16, colors: SCHOOLS }, expect: 'sheet', globe: /ver paraderos cerca/, ci: true },
  { name: 'salud', layer: 'lineas=&micros=off&salud=1', spec: { pick: 'circle', zoom: 16, colors: lower([HEALTH_COLOR]) }, expect: 'sheet', globe: /ver paraderos cerca/, ci: false },
  { name: 'ciclovía', layer: 'lineas=&micros=off&ciclovias=1', spec: { pick: 'line', zoom: 16, colors: CYCLEWAYS }, expect: 'globe', globe: /./, ci: false },
  { name: 'área verde', layer: 'lineas=&micros=off&verdes=1', spec: { pick: 'point', zoom: 16, at: [-36.83408, -73.0511] }, expect: 'globe', globe: /Parque|Plaza|Jardín|Bosque|Reserva| ha/, ci: true },
  { name: 'punto de recarga', layer: 'lineas=&micros=off&recarga=1', spec: { pick: 'circle', zoom: 17, colors: lower([RECHARGE_COLOR]) }, expect: 'globe', globe: /^Recarga BusApp/, ci: false },
  { name: 'centro BusApp', layer: 'lineas=&micros=off&recarga=1', spec: { pick: 'marker', zoom: 16, iconClass: 'poi-marker-wrap' }, expect: 'globe', globe: /· BusApp/, ci: false },
  { name: 'calidad del aire', layer: 'lineas=&micros=off&aire=1', spec: { pick: 'marker', zoom: 15, iconClass: 'aq-marker-wrap' }, expect: 'globe', globe: /Buena|Regular|Alerta|Preemergencia|Emergencia|Sin dato/, ci: true },
  { name: 'terminal', layer: 'lineas=&micros=off&terminales=1', spec: { pick: 'marker', zoom: 15, iconClass: 'terminal-marker-wrap' }, expect: 'sheet', globe: /Terminal · ver detalles/, ci: true },
  { name: 'lugar (POI)', layer: 'lineas=&micros=off&pois=1', spec: { pick: 'marker', zoom: 16, iconClass: 'poi-marker-wrap' }, expect: 'sheet', globe: /ver cómo llegar/, ci: false },
  { name: 'corredor interurbano', layer: 'lineas=&micros=off&corredores=1', spec: { pick: 'marker', zoom: 13, iconClass: 'interurban-pin-wrap' }, expect: 'sheet', globe: /ver el corredor/, ci: false },
  // Al sur de Santa Juana: lejos de las micros de los contextos (la 302 de Lota pasa por donde el CTR0402).
  { name: 'bus rural', layer: 'lineas=&micros=off&rurales=1', spec: { pick: 'line', zoom: 13, colors: RURALS, dashed: true, near: [-37.3, -72.93] }, expect: 'sheet', globe: /Bus rural .*ver la ficha/, ci: false },
  { name: 'proyecto futuro', layer: 'lineas=&micros=off&futuros=1', spec: { pick: 'line', zoom: 14, dashed: true, notColors: RURALS }, expect: 'sheet', globe: /Proyecto|ver la ficha/, ci: true },
  { name: 'pin del planificador', layer: 'lineas=&micros=off&a=-36.82700,-73.05000', spec: { pick: 'marker', zoom: 15, iconClass: 'planner-pin-wrap' }, expect: 'sheet', globe: /Ver el planificador/, ci: false },
];

/** Capas encima: "solo" el elemento, la situación del reporte (líneas, micros GPS y velocidad) o todo prendido. */
const CONTEXTS = [
  { id: 'solo', extra: '' },
  { id: 'velocidad', extra: `${LINES}&velocidad=1` },
  { id: 'todo', extra: `${LINES}&velocidad=1&paraderos=1&educacion=1&ciclovias=1&verdes=1&recarga=1&aire=1&terminales=1&pois=1&corredores=1&rurales=1&futuros=1` },
] as const;

function urlFor(el: ElementCase, ctx: (typeof CONTEXTS)[number]): string {
  // Paraderos viene encendida al abrir: «solo» la apaga, salvo que sea el elemento.
  if (ctx.id === 'solo') return `/?${el.layer}${new URLSearchParams(el.layer).has('paraderos') ? '' : '&paraderos=0'}`;
  // Las capas del elemento ganan sobre las del contexto (mismo parámetro: el último).
  const params = new URLSearchParams(ctx.extra);
  for (const [k, v] of new URLSearchParams(el.layer)) {
    if (k === 'lineas' && v === '') continue;
    if (k === 'micros' && v === 'off') continue;
    params.set(k, v);
  }
  return `/?${params.toString().replace(/%2C/g, ',')}`;
}

// ── Lo que se espera de un globo y una selección ────────────────────────────

const SELECTION_KEYS = ['route', 'stop', 'paradero', 'terminal', 'poi', 'corredor', 'proyecto', 'rural', 'panel'] as const;

function selectionOf(sel: Selection): string {
  return SELECTION_KEYS.filter((k) => sel[k] !== undefined)
    .map((k) => `${k}=${sel[k]}`)
    .join('&');
}

/** Lo que el globo dice que se tocó; lo que debe quedar elegido (null: nada nuevo). */
function expectedSelection(g: Globe): { key: (typeof SELECTION_KEYS)[number]; check: (sel: Selection, sheet: Sheet | null) => boolean } | null {
  const primary = g.primary ?? '';
  const secondary = g.secondary ?? '';
  const code = (primary.split(/[ ·]/)[0] ?? '').replace(/\/.*/, '');
  const digits = code.match(/^\d+/)?.[0] ?? code;
  const routeMatches = (sel: Selection) => (sel.route ?? '').toUpperCase().startsWith(digits.toUpperCase());
  if (secondary === 'Recorrido · ver la ficha' || g.source === 'vehicle') return { key: 'route', check: (sel) => routeMatches(sel) };
  const titled = (sheet: Sheet | null) => sheet?.title === primary;
  if (secondary === 'Paradero · ver llegadas') return { key: 'stop', check: (sel, sheet) => (sel.stop ?? sel.paradero) !== undefined && titled(sheet) };
  if (secondary === 'Terminal · ver detalles') return { key: 'terminal', check: (sel) => sel.terminal !== undefined };
  if (secondary.endsWith('· ver cómo llegar')) return { key: 'poi', check: (sel) => sel.poi !== undefined };
  // Salud y Educación: la misma ficha de lugar, con el nombre del establecimiento.
  if (secondary.endsWith('· ver paraderos cerca')) return { key: 'poi', check: (sel, sheet) => sel.poi !== undefined && titled(sheet) };
  if (secondary.endsWith('· ver el corredor')) return { key: 'corredor', check: (sel) => sel.corredor !== undefined };
  if (secondary.startsWith('Proyecto ·')) return { key: 'proyecto', check: (sel) => sel.proyecto !== undefined };
  if (secondary.startsWith('Bus rural ')) return { key: 'rural', check: (sel) => sel.rural !== undefined };
  if (secondary === 'Ver el planificador') return { key: 'panel', check: (sel) => sel.panel !== undefined };
  return null;
}


// ── Un caso ─────────────────────────────────────────────────────────────────

/** Lo que se iba a tocar queda bajo la ficha aunque se mueva el mapa. */
class Covered extends Error {
  readonly by: string;
  constructor(by: string) {
    super(`tapado por ${by}`);
    this.by = by;
  }
}

interface CaseResult {
  /** La ficha tapó el mapa antes de terminar (tablet vertical). */
  covered?: boolean;
  device: string;
  engine: Engine;
  context: string;
  element: string;
  theme: string;
  steps: string[];
  failures: string[];
  skipped?: string;
  ms: number;
}

async function runCase(browser: Browser, base: string, device: DeviceCase, el: ElementCase, ctxId: (typeof CONTEXTS)[number]['id'], theme: 'light' | 'dark'): Promise<CaseResult> {
  const started = Date.now();
  const ctxDef = CONTEXTS.find((c) => c.id === ctxId)!;
  const result: CaseResult = { device: device.label, engine: device.engine, context: ctxId, element: el.name, theme, steps: [], failures: [], ms: 0 };
  const fail = (step: string, msg: string) => result.failures.push(`${step}: ${msg}`);
  const session: Session = await openSession(browser, base, { device: device.context, colorScheme: theme });
  const { page } = session;
  const c: Ctx = { page, device };
  try {
    await page.addInitScript({ content: TOUCH_INPUT_SCRIPT });
    await page.addInitScript({ content: MAP_PROBE_SCRIPT });
    await page.route('https://sinca.mma.gob.cl/**', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SINCA_FIXTURE) }),
    );
    await gotoApp(page, base, urlFor(el, ctxDef));
    await wait(3000);
    const initError = await probe(page, 'init');
    if (initError) throw new Error(initError);
    let target = await probe(page, 'findTarget', el.spec);
    if (!target) {
      result.skipped = 'no se encontró el elemento en pantalla';
      return result;
    }
    const isVehicle = el.spec.pick === 'vehicle';
    const pointNow = async (): Promise<{ x: number; y: number }> => {
      if (isVehicle && target!.vehicleId) return (await probe(page, 'vehiclePoint', target!.vehicleId)) ?? target!;
      return probe(page, 'pointFor', target!.lat, target!.lng);
    };
    // Tras un toque con la ficha abierta el visor corre el mapa para dejar a la
    // vista lo tocado (keep-in-view.ts), a veces más de un segundo después en
    // un equipo lento: se apunta cuando terminó, como la persona que espera a
    // que el mapa se quede quieto. Si no, el mapa se corría bajo el dedo y el
    // toque caía en otra cosa (un paradero bajo la micro).
    const untilStill = async () => {
      const moving = await probe(page, 'quiet');
      if (moving) throw new Error(`el mapa no se quedó quieto en 8 s: ${moving}`);
    };
    // Si la ficha abierta lo tapa (la tablet la pone a un lado, sobre el mapa),
    // se mueve el mapa como lo haría la persona: tocar la ficha no es tocarlo.
    // Sin `settle` no se espera (el segundo toque de un doble toque).
    const here = async ({ settle = true } = {}): Promise<{ x: number; y: number }> => {
      if (settle) await untilStill();
      const p0 = await pointNow();
      const top = await probe(page, 'topAt', p0.x, p0.y);
      if (top === 'mapa' || top === 'globo') return p0;
      if (isVehicle) target = (await probe(page, 'findTarget', el.spec)) ?? target!;
      else await probe(page, 'centerOn', target!.lat, target!.lng, el.spec.zoom);
      result.steps.push(`(lo tapaba ${top === 'ficha' ? 'la ficha' : top}: se movió el mapa)`);
      const p1 = await pointNow();
      const still = await probe(page, 'topAt', p1.x, p1.y);
      if (still !== 'mapa' && still !== 'globo') throw new Covered(still);
      return p1;
    };
    const strict = ctxId === 'solo';
    let identity: Globe | null = null;
    let since = 0;
    const doTap = async (x: number, y: number, opts: TapOptions = {}) => {
      since = await probe(page, 'now');
      return tap(c, x, y, opts);
    };

    // Mira el globo en 100, 700 y 1500 ms; con `expectVisible`, siempre el mismo.
    const watch = async (step: string, expectVisible: boolean, beforeSel: Selection) => {
      const seen: Globe[] = [];
      for (const ms of [100, 700, 1500]) {
        await wait(ms === 100 ? 100 : ms === 700 ? 600 : 800);
        seen.push(await probe(page, 'globe'));
      }
      const sel = await probe(page, 'selection');
      const sheet = await probe(page, 'sheet');
      const desc = seen.map((g) => (g.visible ? `«${g.primary}»` : 'sin globo')).join(' → ');
      result.steps.push(`${step}: ${desc} · ficha ${sheet ? `«${sheet.title}» (${sheet.snap})` : 'no'} · ${selectionOf(sel) || 'sin selección'}`);
      if (expectVisible) {
        const lost = seen.findIndex((g) => !g.visible);
        if (lost >= 0) {
          const who = (await probe(page, 'hides', since)).map((h) => h.stack).join(' || ');
          fail(step, `el globo se fue solo (${['0,1', '0,7', '1,5'][lost]} s): ${desc}${who ? ` · lo cerró: ${who}` : ' · nunca se abrió'}`);
        }
        // El texto de una micro cambia con cada reporte (edad del GPS): cuenta la línea y la patente.
        const identityOf = (g: Globe) =>
          g.source === 'vehicle' ? `micro ${g.primary} ${g.secondary?.match(/patente (\S+)/i)?.[1] ?? ''}` : g.primary;
        const texts = new Set(seen.filter((g) => g.visible).map(identityOf));
        if (texts.size > 1) fail(step, `el globo cambió solo: ${desc}`);
      }
      const last = seen[seen.length - 1];
      if (expectVisible && last.visible) {
        const expected = expectedSelection(last);
        if (expected) {
          if (!expected.check(sel, sheet)) fail(step, `el globo es «${last.primary} | ${last.secondary}» pero quedó ${selectionOf(sel) || 'sin selección'} y ficha ${sheet ? `«${sheet.title}»` : 'ninguna'}`);
        } else if (selectionOf(sel) !== selectionOf(beforeSel)) {
          fail(step, `un dato sin ficha («${last.primary}») cambió la selección: ${selectionOf(beforeSel) || '—'} → ${selectionOf(sel)}`);
        }
      }
      return { seen, sel, sheet, last };
    };

    if (device.input === 'mouse') {
      // Escritorio: pasar, clic, otro clic, salir.
      let p = await here();
      await page.mouse.move(p.x, p.y, { steps: 4 });
      await wait(250);
      const hover = await probe(page, 'globe');
      result.steps.push(`pasar: ${hover.visible ? `«${hover.primary}»` : 'sin globo'}`);
      if (!hover.visible) fail('pasar', 'pasar el mouse no abre el globo');
      else if (strict && !el.globe.test(`${hover.primary} | ${hover.secondary}`)) fail('pasar', `el globo no es del elemento: «${hover.primary} | ${hover.secondary}»`);
      let before = await probe(page, 'selection');
      p = await here();
      since = await probe(page, 'now');
      await page.mouse.click(p.x, p.y);
      await watch('clic', true, before);
      before = await probe(page, 'selection');
      p = await here();
      since = await probe(page, 'now');
      await page.mouse.click(p.x, p.y);
      const again = await watch('otro clic', true, before);
      if (strict && selectionOf(again.sel) !== selectionOf(before)) fail('otro clic', `cambió la selección: ${selectionOf(before)} → ${selectionOf(again.sel)}`);
      await untilStill();
      const empty = await probe(page, 'emptyPoint');
      if (empty) {
        await page.mouse.move(empty.x, empty.y, { steps: 6 });
        await wait(300);
        const out = await probe(page, 'globe');
        result.steps.push(`salir: ${out.visible ? `«${out.primary}»` : 'sin globo'}`);
        if (out.visible) fail('salir', `el globo quedó pegado al salir con el mouse: «${out.primary}»`);
      }
      // Salir del mapa hacia la cabecera o un panel, desde encima del elemento.
      const outside = await probe(page, 'outsidePoint');
      if (outside) {
        p = await here();
        await page.mouse.move(p.x, p.y, { steps: 4 });
        await wait(250);
        const over = await probe(page, 'globe');
        if (over.visible) {
          await page.mouse.move(outside.x, outside.y, { steps: 3 });
          await wait(300);
          const left = await probe(page, 'globe');
          result.steps.push(`salir del mapa: ${left.visible ? `«${left.primary}»` : 'sin globo'}`);
          if (left.visible) fail('salir del mapa', `el globo quedó pegado al irse el mouse del mapa: «${left.primary}»`);
        }
      }
      return result;
    }

    // ── Teléfono y tablet ──
    // 1. Un toque.
    let before = await probe(page, 'selection');
    let p = await here();
    let r = await doTap(p.x, p.y);
    if (!r.clicked) fail('toque', `no hubo clic (${r.reason})`);
    const first = await watch('toque', true, before);
    identity = first.last.visible ? first.last : null;
    if (identity && strict && !el.globe.test(`${identity.primary} | ${identity.secondary}`)) {
      fail('toque', `el globo no es del elemento tocado: «${identity.primary} | ${identity.secondary}»`);
    }
    if (strict && el.expect === 'sheet' && !first.sheet) {
      // La ficha puede venir todavía en camino (su chunk, la primera vez): se espera, sin volver a tocar.
      const t0 = Date.now();
      let late: unknown = null;
      while (!late && Date.now() - t0 < FIRST_SHEET_MS) {
        await wait(100);
        late = await probe(page, 'sheet');
      }
      if (late) result.steps.push(`(la ficha llegó ${((Date.now() - t0) / 1000 + 1.5).toFixed(1)} s después del toque)`);
      else fail('toque', 'no se abrió la ficha');
    }
    if (strict && el.expect === 'globe' && first.sheet) fail('toque', `se abrió una ficha («${first.sheet.title}») en un dato sin ficha`);

    // 2. Otra vez lo mismo (la ficha ya abierta).
    before = await probe(page, 'selection');
    p = await here();
    r = await doTap(p.x, p.y);
    const second = await watch('segundo toque', true, before);
    // Con capas encima, la ficha abierta puede traer algo nuevo bajo el dedo
    // (las micros que llegan a un paradero): vale si el globo y lo elegido
    // coinciden, lo que ya mira watch.
    if (strict && selectionOf(second.sel) !== selectionOf(before)) fail('segundo toque', `cambió la selección: ${selectionOf(before)} → ${selectionOf(second.sel)}`);
    if (strict && identity && second.last.visible && second.last.primary !== identity.primary && !isVehicle) {
      fail('segundo toque', `el globo cambió: «${identity.primary}» → «${second.last.primary}»`);
    }

    // 3. Ficha minimizada y otro toque (el caso del reporte).
    if (device.sheet && second.sheet) {
      const handle = page.locator('[data-surface] button[aria-label="Expandir panel"], [data-surface] button[aria-label="Reducir panel"]').first();
      const box = await handle.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 160, { steps: 8 });
        await page.mouse.up();
        await wait(500);
        const sheet = await probe(page, 'sheet');
        if (sheet?.snap !== 'peek') {
          result.steps.push(`minimizar: la ficha quedó en ${sheet?.snap ?? 'ninguna'}`);
        } else {
          before = await probe(page, 'selection');
          p = await here();
          r = await doTap(p.x, p.y);
          const third = await watch('toque con la ficha minimizada', true, before);
          const same = selectionOf(third.sel) === selectionOf(before);
          if (same && third.sheet?.snap !== 'peek') fail('toque con la ficha minimizada', `la ficha pasó a ${third.sheet?.snap ?? 'cerrada'}`);
        }
      }
    }

    // 4. Tocar el globo: repite el toque de lo que señala; el globo se queda.
    await untilStill();
    const g = await probe(page, 'globe');
    if (g.visible && g.x !== undefined && g.y !== undefined) {
      before = await probe(page, 'selection');
      r = await doTap(g.x, g.y);
      const onGlobe = await watch('toque sobre el globo', true, before);
      if (!g.tappable) fail('toque sobre el globo', 'el globo no recibe el toque (lo atraviesa)');
      if (el.expect === 'sheet' && strict && !onGlobe.sheet) fail('toque sobre el globo', 'no quedó la ficha');
    }

    // 5. Tocar un lugar vacío: el globo se cierra y la ficha sigue.
    await untilStill();
    const empty = await probe(page, 'emptyPoint');
    const sheetBefore = await probe(page, 'sheet');
    if (empty) {
      r = await doTap(empty.x, empty.y);
      await wait(400);
      const gone = await probe(page, 'globe');
      const sheetAfter = await probe(page, 'sheet');
      result.steps.push(`toque en vacío: ${gone.visible ? `«${gone.primary}»` : 'sin globo'} · ficha ${sheetAfter ? sheetAfter.title : 'no'}`);
      if (gone.visible) fail('toque en vacío', `el globo no se cerró: «${gone.primary}»`);
      if (sheetBefore && !sheetAfter) fail('toque en vacío', 'la ficha se cerró');
    } else {
      result.steps.push('toque en vacío: no hay un lugar vacío en pantalla');
    }

    // 5b. Con capas encima, viniendo del globo de otra cosa (una micro, o un
    // tramo si lo tocado es una micro): queda el globo de lo tocado.
    if (ctxId !== 'solo') {
      const step = `toque viniendo del globo de ${isVehicle ? 'un tramo' : 'una micro'}`;
      const donorSpec: TargetSpec = isVehicle
        ? { pick: 'line', zoom: el.spec.zoom, colors: SPEEDS }
        : { pick: 'vehicle', zoom: el.spec.zoom, awayFrom: [target.lat, target.lng] };
      const donor = await probe(page, 'findTarget', donorSpec);
      if (donor) {
        await doTap(donor.x, donor.y);
        await wait(600);
        const donorGlobe = await probe(page, 'globe');
        // Se vuelve a buscar: lo elegido pudo cambiar lo que se dibuja (las paradas de otra línea).
        const again = isVehicle ? { ...el.spec, awayFrom: [donor.lat, donor.lng] as [number, number] } : { ...el.spec, near: [target.lat, target.lng] as [number, number] };
        target = (await probe(page, 'findTarget', again)) ?? target;
        before = await probe(page, 'selection');
        p = await here();
        // El globo de antes (o la ficha) tapa lo que se iba a tocar: tocarlo es tocar eso.
        const top = await probe(page, 'topAt', p.x, p.y);
        if (top !== 'mapa') {
          result.steps.push(`${step}: lo tapa ${top === 'globo' ? 'el globo' : top}, no se toca`);
        } else {
          await doTap(p.x, p.y);
          const cross = await watch(step, true, before);
          // Salvo que esa misma micro esté ahora bajo el dedo.
          const donorNow = donor.vehicleId ? await probe(page, 'vehiclePoint', donor.vehicleId) : null;
          const donorHere = donorNow !== null && Math.hypot(donorNow.x - p.x, donorNow.y - p.y) < 30;
          if (donorGlobe.visible && cross.last.visible && !donorHere && cross.last.primary === donorGlobe.primary && cross.last.secondary === donorGlobe.secondary) {
            fail(step, `quedó el globo de lo tocado antes: «${donorGlobe.primary}»`);
          }
        }
      } else {
        result.steps.push(`toque viniendo de otro globo: no hay ${isVehicle ? 'tramo' : 'micro'} en pantalla`);
      }
      // Lo de antes pudo cambiar lo que se dibuja (otra línea elegida): se vuelve a buscar.
      target = (await probe(page, 'findTarget', el.spec)) ?? target;
    }

    // 6. Dedo que se corre 3 + 3 px: sigue siendo un toque.
    before = await probe(page, 'selection');
    p = await here();
    r = await doTap(p.x, p.y, { to: [p.x + 3, p.y + 3] });
    await watch('toque con el dedo corrido 6 px', true, before);

    // 7. Arrastre de 40 px: mueve el mapa, no toca nada.
    const centerBefore = await probe(page, 'center');
    before = await probe(page, 'selection');
    const globeBefore = await probe(page, 'globe');
    p = await here();
    r = await doTap(p.x, p.y, { to: [p.x - 40, p.y] });
    await wait(700);
    const centerAfter = await probe(page, 'center');
    const selAfterDrag = await probe(page, 'selection');
    const globeAfterDrag = await probe(page, 'globe');
    result.steps.push(`arrastre 40 px: ${globeAfterDrag.visible ? `«${globeAfterDrag.primary}»` : 'sin globo'} · ${selectionOf(selAfterDrag) || 'sin selección'}`);
    if (selectionOf(selAfterDrag) !== selectionOf(before)) fail('arrastre', `un arrastre cambió la selección: ${selectionOf(before)} → ${selectionOf(selAfterDrag)}`);
    if (globeBefore.visible && !globeAfterDrag.visible) fail('arrastre', 'un arrastre cerró el globo');
    if (device.input !== 'ios' && device.input !== 'android' && centerBefore.lng === centerAfter.lng) {
      result.steps.push('arrastre: el mapa no se movió');
    }
    // 7b. Arrastre que empieza sobre el globo (toque nativo): mueve el mapa como
    // en cualquier otro lugar, sin tocar lo que señala.
    if (device.input === 'native') {
      await untilStill();
      const onGlobe = await probe(page, 'globe');
      const onTop = onGlobe.visible && onGlobe.x !== undefined && onGlobe.y !== undefined ? await probe(page, 'topAt', onGlobe.x, onGlobe.y) : null;
      // Si un control de la app tapa el globo (la barra de arriba, las
      // leyendas sobre la ficha), ahí se arrastraría el control, no el globo.
      if (onTop && onTop !== 'globo') result.steps.push(`arrastre desde el globo: no se prueba, el globo no está a la vista (${onTop})`);
      else if (onTop && onGlobe.x !== undefined && onGlobe.y !== undefined) {
        const c0 = await probe(page, 'center');
        before = await probe(page, 'selection');
        await doTap(onGlobe.x, onGlobe.y, { to: [onGlobe.x - 60, onGlobe.y] });
        await wait(700);
        const c1 = await probe(page, 'center');
        const sel = await probe(page, 'selection');
        result.steps.push(`arrastre desde el globo: ${c0.lng === c1.lng ? 'el mapa no se movió' : 'el mapa se movió'} · ${selectionOf(sel) || 'sin selección'}`);
        if (c0.lng === c1.lng) fail('arrastre desde el globo', 'un arrastre que empieza sobre el globo no mueve el mapa');
        if (selectionOf(sel) !== selectionOf(before)) fail('arrastre desde el globo', `cambió la selección: ${selectionOf(before)} → ${selectionOf(sel)}`);
      }
    }

    // Vuelve el elemento al centro.
    if (!isVehicle) await probe(page, 'centerOn', target.lat, target.lng, el.spec.zoom);
    else target = (await probe(page, 'findTarget', el.spec)) ?? target;

    // 8. Doble toque. Con la ficha abierta, un toque corre el mapa para dejar a
    // la vista el globo (keep-in-view.ts). Si esa corrida empieza entre los dos
    // toques, el segundo cae donde lo tocado ya no está y cierra el globo, como
    // todo toque en un lugar vacío: pasaba en un equipo lento, donde el segundo
    // toque llega cuando el mapa ya se corrió. Por eso antes va un toque suelto
    // y se espera a que el mapa quede quieto: el doble toque parte con el globo
    // a la vista y nada se mueve entre sus dos toques.
    p = await here();
    await doTap(p.x, p.y);
    // Ese toque va aparte: más cerca del que sigue que DOUBLE_TAP_MS, el
    // navegador los junta en un doble toque, el mapa empieza su zoom y el toque
    // siguiente cae en medio de la animación, donde una micro no se encuentra
    // bajo el dedo y el globo se cierra. Con la pausa, además, el clic ya anotó
    // su corrida pendiente y `here` espera a que termine.
    await wait(DOUBLE_TAP_MS * 2);
    before = await probe(page, 'selection');
    p = await here();
    await doTap(p.x, p.y);
    await wait(90);
    p = await here({ settle: false });
    await doTap(p.x, p.y);
    await wait(500);
    const dbl = await probe(page, 'globe');
    const selDbl = await probe(page, 'selection');
    result.steps.push(`doble toque: ${dbl.visible ? `«${dbl.primary}»` : 'sin globo'} · ${selectionOf(selDbl) || 'sin selección'}`);
    if (!dbl.visible) fail('doble toque', 'tras un doble toque no queda globo');
    else {
      const expected = expectedSelection(dbl);
      const sheetDbl = await probe(page, 'sheet');
      if (expected && !expected.check(selDbl, sheetDbl)) fail('doble toque', `globo «${dbl.primary}» con ${selectionOf(selDbl)}`);
    }

    // 8b. Tres toques seguidos: el tercero cae mientras se anima el zoom del
    // doble toque, cuando lo dibujado no está donde Leaflet lo busca. No
    // encontraba la micro bajo el dedo y el mapa cerraba el globo.
    if (!isVehicle) await probe(page, 'centerOn', target.lat, target.lng, el.spec.zoom);
    p = await here();
    await doTap(p.x, p.y);
    await wait(DOUBLE_TAP_MS * 2);
    p = await here();
    await doTap(p.x, p.y);
    await wait(90);
    p = await here({ settle: false });
    await doTap(p.x, p.y);
    await wait(90);
    p = await here({ settle: false });
    await doTap(p.x, p.y);
    await wait(500);
    const triple = await probe(page, 'globe');
    result.steps.push(`tres toques: ${triple.visible ? `«${triple.primary}»` : 'sin globo'}`);
    if (!triple.visible) fail('tres toques', 'un toque durante el zoom del doble toque cerró el globo');

    // 9. Mantener el dedo 700 ms: no es un toque.
    if (!isVehicle) await probe(page, 'centerOn', target.lat, target.lng, el.spec.zoom);
    before = await probe(page, 'selection');
    const globeBeforeHold = await probe(page, 'globe');
    p = await here();
    await doTap(p.x, p.y, { holdMs: 700 });
    await wait(400);
    const selHold = await probe(page, 'selection');
    const globeHold = await probe(page, 'globe');
    result.steps.push(`mantener: ${globeHold.visible ? `«${globeHold.primary}»` : 'sin globo'} · ${selectionOf(selHold) || 'sin selección'}`);
    if (globeBeforeHold.visible && !globeHold.visible) fail('mantener', 'mantener el dedo cerró el globo');

    // 10. Con --live: un refresco en vivo (GPS cada 30 s) no cierra el globo ni la ficha.
    if (LIVE && (isVehicle || el.name.startsWith('tramo'))) {
      p = await here();
      before = await probe(page, 'selection');
      await doTap(p.x, p.y);
      await wait(800);
      const g0 = await probe(page, 'globe');
      const s0 = await probe(page, 'sheet');
      await wait(35_000);
      const g1 = await probe(page, 'globe');
      const s1 = await probe(page, 'sheet');
      result.steps.push(`35 s después: ${g1.visible ? `«${g1.primary}»` : 'sin globo'} · ficha ${s1 ? s1.title : 'no'}`);
      if (g0.visible && !g1.visible) fail('refresco en vivo', 'el globo se fue con un refresco');
      if (s0 && !s1) fail('refresco en vivo', 'la ficha se cerró con un refresco');
      if (isVehicle && g1.visible && target.vehicleId) {
        const vp = await probe(page, 'vehiclePoint', target.vehicleId);
        if (vp && g1.x !== undefined && Math.abs(vp.x - g1.x) > 40) fail('refresco en vivo', `el globo quedó lejos de su micro (${Math.round(Math.abs(vp.x - g1.x))} px)`);
      }
    }
    if (session.errors.length) fail('consola', session.errors.slice(0, 3).join(' | '));
    if (session.unexpected.length) fail('api', `consultas sin fixture: ${session.unexpected.slice(0, 3).join(', ')}`);
  } catch (err) {
    if (err instanceof Covered) {
      result.steps.push(`la ${err.by === 'ficha' ? 'ficha' : err.by} tapa casi todo el mapa: no quedan lugares donde tocar, se termina aquí`);
      result.covered = true;
    } else {
      fail('error', err instanceof Error ? err.message.split('\n')[0] : String(err));
      if (session.errors.length) fail('consola', session.errors.slice(0, 3).join(' | '));
    }
  } finally {
    result.ms = Date.now() - started;
    await session.close();
  }
  return result;
}

const SINCA_FIXTURE = [
  {
    nombre: 'Estación de prueba',
    key: 'test1',
    latitud: -36.827,
    longitud: -73.05,
    comuna: 'Concepción',
    red: 'SINCA',
    region: 'Biobío',
    realtime: [
      {
        code: 'PM25',
        name: 'PM2,5',
        info: { cols: [{ label: 'h' }, { label: 'v' }], rows: [{ c: [{ v: '2026-05-18 08:00' }, { v: 18 }] }] },
      },
    ],
  },
];

// ── Matriz ──────────────────────────────────────────────────────────────────

interface Job {
  device: DeviceCase;
  el: ElementCase;
  ctx: (typeof CONTEXTS)[number]['id'];
  theme: 'light' | 'dark';
}

function plan(): Job[] {
  const jobs: Job[] = [];
  for (const device of DEVICES) {
    if (!BROWSERS.includes(device.engine)) continue;
    if (DEVICE_FILTER.length && !DEVICE_FILTER.includes(device.id)) continue;
    if (!FULL && !device.primary) continue;
    for (const el of ELEMENTS) {
      if (ONLY.length && !ONLY.some((o) => el.name.includes(o))) continue;
      if (!FULL && !el.ci && !ONLY.length) continue;
      for (const ctx of CONTEXTS) {
        if (CONTEXT_FILTER.length && !CONTEXT_FILTER.includes(ctx.id)) continue;
        // Capas encima: en los equipos principales; en CI solo la del reporte.
        if (ctx.id !== 'solo' && !device.primary) continue;
        if (!FULL && ctx.id === 'todo') continue;
        jobs.push({ device, el, ctx: ctx.id, theme: 'light' });
      }
      // Tema oscuro: iPhone con Safari y escritorio con Chrome.
      if (FULL && ((device.engine === 'webkit' && device.id === 'iphone') || (device.engine === 'chromium' && device.id === 'desktop'))) {
        jobs.push({ device, el, ctx: 'velocidad', theme: 'dark' });
      }
    }
  }
  return jobs;
}

async function main() {
  const external = args.get('base');
  const server = external ? null : startDevServer(PORT);
  const base = external ?? server!.baseUrl;
  try {
    if (server) await server.ready();
    const jobs = plan();
    const engines = [...new Set(jobs.map((j) => j.device.engine))];
    const browsers = new Map<Engine, Browser>();
    for (const engine of engines) {
      const b = await launch(engine);
      if (b) browsers.set(engine, b);
      else if (args.has('require-all')) throw new Error(`Falta el navegador ${engine} (npx playwright install --with-deps ${engine})`);
    }
    console.log(`Matriz de toques: ${jobs.length} casos en ${[...browsers.keys()].join(', ')}`);
    const results: CaseResult[] = [];
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        const browser = browsers.get(job.device.engine);
        if (!browser) continue;
        const res = await runCase(browser, base, job.device, job.el, job.ctx, job.theme);
        results.push(res);
        const tag = res.skipped ? 'skip' : res.failures.length ? 'FAIL' : res.covered ? 'ok* ' : 'ok  ';
        console.log(`${tag} ${res.device} · ${res.context}${res.theme === 'dark' ? ' · oscuro' : ''} · ${res.element} (${(res.ms / 1000).toFixed(1)} s)`);
        for (const f of res.failures) console.log(`       ${f}`);
        if (res.skipped) console.log(`       ${res.skipped}`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, worker));
    for (const b of browsers.values()) await b.close();
    writeReport(results);
    const failed = results.filter((r) => r.failures.length);
    const skipped = results.filter((r) => r.skipped);
    if (failed.length) {
      console.error(`\nMatriz de toques: ${failed.length} de ${results.length} casos con fallas (informe en ${REPORT}).`);
      process.exitCode = 1;
    } else {
      console.log(`\nMatriz de toques OK: ${results.length - skipped.length} casos, ${skipped.length} sin elemento en pantalla (informe en ${REPORT}).`);
    }
    // Un elemento de CI que no aparece es una falla: la prueba dejaría de probar.
    const missing = skipped.filter((r) => ELEMENTS.find((e) => e.name === r.element)?.ci);
    if (missing.length && !FULL) {
      console.error(`Elementos de CI sin encontrar: ${missing.map((m) => `${m.element} (${m.device}, ${m.context})`).join('; ')}`);
      process.exitCode = 1;
    }
  } finally {
    server?.stop();
  }
}

function writeReport(results: CaseResult[]) {
  const dir = REPORT.split('/').slice(0, -1).join('/');
  if (dir) mkdirSync(dir, { recursive: true });
  const lines = ['# Matriz de toques', '', `${results.length} casos · ${new Date().toISOString()}`, ''];
  lines.push('| Equipo | Capas | Tema | Elemento | Resultado |', '| --- | --- | --- | --- | --- |');
  for (const r of results) {
    const out = r.skipped
      ? `sin elemento (${r.skipped})`
      : r.failures.length
        ? `**${r.failures.length} falla(s)**: ${r.failures.join('; ')}`
        : r.covered
          ? 'OK hasta que la ficha tapó el mapa'
          : 'OK';
    lines.push(`| ${r.device} | ${r.context} | ${r.theme === 'dark' ? 'oscuro' : 'claro'} | ${r.element} | ${out.replace(/\|/g, '\\|')} |`);
  }
  lines.push('', '## Pasos', '');
  for (const r of results) {
    lines.push(`### ${r.device} · ${r.context} · ${r.theme} · ${r.element}`, '');
    for (const s of r.steps) lines.push(`- ${s}`);
    lines.push('');
  }
  writeFileSync(REPORT, lines.join('\n'));
}

await main();
