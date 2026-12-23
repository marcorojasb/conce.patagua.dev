// Matriz de toques fuera del mapa: capas, buscador con el teclado abierto,
// fichas (pestañas, manija, rotación, Atrás y Adelante, sin conexión, segundo
// plano), una ficha que no carga y la micro elegida, que no debe quedar bajo su
// ficha. Busca lo mismo que smoke-touch.ts: algo que se abre y se cierra solo,
// o un toque que cae en otra cosa. Mismos equipos y
// toques (scripts/lib/touch-devices.ts), /api/* con fixtures.
//
//   npm run smoke:touch-ui                  # equipos principales de los tres motores
//   npm run smoke:touch-ui -- --full        # más equipos y la espera sin conexión (35 s)

import { mkdirSync, writeFileSync } from 'node:fs';
import type { Browser, Locator } from 'playwright';
import { gotoApp, openSession, startDevServer, wait, type OpenOptions, type Session } from './lib/smoke-harness.ts';
import { MAP_PROBE_SCRIPT, probe } from './lib/map-probe.ts';
import { TOUCH_INPUT_SCRIPT } from './lib/touch-input.ts';
import { DEVICES, launch, tap, type Ctx, type DeviceCase, type Engine } from './lib/touch-devices.ts';
import { DATA, UI, UI_DIALOG } from './lib/ui-contract.ts';

const args = new Map(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? '1'] as const;
  }),
);
const FULL = args.has('full');
const ONLY = (args.get('only') ?? '').split(',').filter(Boolean);
const BROWSERS = (args.get('browsers') ?? 'chromium,webkit,firefox').split(',');
const DEVICE_FILTER = (args.get('devices') ?? '').split(',').filter(Boolean);
const WORKERS = Number(args.get('workers') ?? 3);
const PORT = Number(args.get('port') ?? 5297);
const REPORT = args.get('report') ?? '.cache/smoke-touch/report-ui.md';

interface Run {
  c: Ctx;
  session: Session;
  base: string;
  steps: string[];
  fail: (msg: string) => void;
}

async function tapOn(run: Run, locator: Locator): Promise<void> {
  // En pantallas bajas (iPhone SE, apaisado) la lista de capas se desplaza:
  // la persona la desliza antes de tocar.
  await locator.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  const box = await locator.boundingBox();
  const view = run.c.page.viewportSize();
  if (!box) throw new Error('el elemento no está en pantalla');
  if (view && (box.y + box.height / 2 > view.height || box.x + box.width / 2 > view.width)) throw new Error('el elemento queda fuera de la pantalla');
  await tap(run.c, box.x + box.width / 2, box.y + box.height / 2);
}

/**
 * Lo que puede tardar en verse una ficha al cargar su URL: con Vite en
 * desarrollo la página vuelve a pedir todos sus módulos, además del chunk de
 * la ficha. La de recorrido en un Pixel 7 con Chromium (10-12-2026): 0,5 s
 * sola y hasta 1,9 s con tres casos a la vez en cuatro núcleos; en el CI pasó
 * una vez de 3 s.
 */
const AFTER_NAVIGATION_MS = 10_000;

/** Aparece (hasta `appearMs`: 3 s, un chunk que se carga) y sigue visible 0,1, 0,7 y 1,5 s después. */
async function stays(run: Run, locator: Locator, what: string, appearMs = 3000): Promise<boolean> {
  const shown = await locator
    .first()
    .waitFor({ state: 'visible', timeout: appearMs })
    .then(() => true)
    .catch(() => false);
  if (!shown) {
    run.fail(`${what} no se abrió`);
    return false;
  }
  for (const [ms, label] of [
    [100, '0,1'],
    [600, '0,7'],
    [800, '1,5'],
  ] as const) {
    await wait(ms);
    if (!(await locator.isVisible().catch(() => false))) {
      run.fail(`${what} se cerró solo (${label} s)`);
      return false;
    }
  }
  return true;
}

const sheet = (run: Run) => run.c.page.locator(DATA.surface).first();
const param = (run: Run, key: string) => new URL(run.c.page.url()).searchParams.get(key);

/** Abre el buscador con `query` escrito y sus resultados a la vista. */
async function openSearch(run: Run, query: string): Promise<boolean> {
  const { page } = run.c;
  await tapOn(run, page.locator(DATA.searchButton).first());
  const input = page.getByPlaceholder(UI.searchPlaceholder);
  if (!(await stays(run, input, 'el buscador'))) return false;
  await input.focus();
  await page.keyboard.type(query, { delay: 30 });
  await wait(500);
  if (await page.getByRole('option').first().isVisible().catch(() => false)) return true;
  run.fail(`el buscador no muestra resultados para «${query}»`);
  return false;
}

async function openRouteFromSearch(run: Run, query: string): Promise<boolean> {
  if (!(await openSearch(run, query))) return false;
  await tapOn(run, run.c.page.getByRole('option').first());
  await wait(800);
  return sheet(run).isVisible();
}

// ── Cajas con la medida de antes ────────────────────────────────────────────
// Lo que cambia de ancho o de vecinos (la barra al abrirse, el teléfono al
// girar, la hoja al asomarse, una hora que llega) se vuelve a medir. Safari
// dejaba las filas de la barra del alto que tuvieron angostas: 21.255 px de
// lista en vez de 2.991, con una sola fila a la vista (22-12-2026).

/** Las cajas que no miden lo mismo que recién hechas: «22X/E San Pedro… 270×450 → 270×53 px». */
async function staleRows(run: Run, area: Locator, screen: string, what = 'li'): Promise<void> {
  const r = await area.first().evaluate((root: HTMLElement, selector) => {
    const rows = [...root.querySelectorAll<HTMLElement>(selector)].filter((row) => !row.closest('svg'));
    const sizes = () =>
      rows.map((row) => {
        const { width, height } = row.getBoundingClientRect();
        return [Math.round(width), Math.round(height)];
      });
    const now = sizes();
    const { display } = root.style;
    root.style.display = 'none';
    void root.offsetHeight;
    root.style.display = display;
    const fresh = sizes();
    return {
      rows: rows.length,
      stale: rows.flatMap((row, i) =>
        now[i].some((px, side) => Math.abs(px - fresh[i][side]) > 1) ? [`«${(row.textContent ?? '').trim().slice(0, 24)}» ${now[i].join('×')} → ${fresh[i].join('×')} px`] : [],
      ),
    };
  }, what);
  run.steps.push(`${screen}: ${r.rows} cajas`);
  if (r.rows === 0) run.fail(`${screen}: no hay cajas que medir`);
  if (r.stale.length > 0) run.fail(`${screen}: ${r.stale.length} de ${r.rows} cajas con la medida de antes (${r.stale.slice(0, 3).join(', ')})`);
}

/**
 * Las tres formas de armar una caja que Safari 26 no vuelve a medir (probadas
 * de a una, 23-12-2026): un alto mínimo en el hijo de una grilla, al cambiar de
 * ancho; una fila que toma las columnas de su lista pero no su fila, al cambiar
 * el texto de otra fila; y lo que va al lado de un flotante, al cambiar este de
 * alto. En los otros navegadores se ven bien: por eso se busca la forma y no
 * solo el efecto.
 */
async function unmeasured(run: Run, screen: string): Promise<void> {
  const found = await run.c.page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('#root *, [role="dialog"] *')) {
      if (el.closest('.leaflet-container, svg') || !el.parentElement || el.getClientRects().length === 0) continue;
      const own = getComputedStyle(el);
      const parent = getComputedStyle(el.parentElement);
      const label = `«${(el.textContent ?? '').trim().slice(0, 24)}» (${el.tagName.toLowerCase()}.${el.className.toString().split(' ').slice(0, 4).join('.')})`;
      const placed = own.position !== 'absolute' && own.position !== 'fixed';
      if (parent.display.endsWith('grid') && placed && !['auto', '0px', '0%'].includes(own.minHeight)) out.push(`${label}: min-height ${own.minHeight} dentro de una grilla`);
      if (own.gridTemplateColumns.startsWith('subgrid') && !own.gridTemplateRows.startsWith('subgrid')) out.push(`${label}: toma las columnas de su lista pero no su fila`);
      if (own.float !== 'none') out.push(`${label}: flotante`);
    }
    return [...new Set(out)];
  });
  if (found.length > 0) run.fail(`${screen}: Safari no volverá a medir ${found.length} cajas: ${found.slice(0, 4).join('; ')}`);
}

/**
 * Los renglones que se montan unos sobre otros, también en lo que queda bajo
 * el borde de la hoja: con las filas de la lista (grid-rows-subgrid), un piso
 * de más sin su row-span-* cae encima de la insignia (23-12-2026).
 */
async function stackedTexts(run: Run, area: Locator, screen: string): Promise<void> {
  const r = await area.first().evaluate((root: HTMLElement) => {
    const lines: { text: string; box: DOMRect; parent: Element }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const text = (node.textContent ?? '').trim();
      if (!parent || !text || parent.closest('.sr-only, svg, select, [aria-hidden="true"]')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) if (box.width > 1) lines.push({ text: text.slice(0, 24), box, parent });
    }
    // Lo pegado arriba (títulos, cabeceras) pasa por encima de la lista a propósito.
    const pinned = (el: Element) => {
      for (let n: Element | null = el; n && n !== root; n = n.parentElement) if (['sticky', 'absolute', 'fixed'].includes(getComputedStyle(n).position)) return n;
      return null;
    };
    const over = lines.flatMap((a, i) =>
      lines.slice(i + 1).flatMap((b) => {
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        return across > 3 && down > 5 && a.parent !== b.parent && pinned(a.parent) === pinned(b.parent) ? [`«${a.text}» con «${b.text}»`] : [];
      }),
    );
    return { lines: lines.length, over };
  });
  run.steps.push(`${screen}: ${r.lines} renglones`);
  if (r.over.length > 0) run.fail(`${screen}: ${r.over.length} textos encimados (${r.over.slice(0, 3).join(', ')})`);
}

/**
 * Los enlaces y botones de `area` que a la vista son uno y al toque otro: la
 * zona de 44 px (index.css) de una fila baja tapa parte de la de encima. Se
 * prueban tres alturas de cada uno, hasta 5 s mientras la barra se abre (ver
 * edgeFades).
 */
async function missedTaps(run: Run, area: Locator, screen: string): Promise<void> {
  const r = await area.first().evaluate(async (root: HTMLElement) => {
    const name = (el: Element) => `«${(el.textContent ?? '').trim().slice(0, 24)}»`;
    const read = () => {
      const controls = [...root.querySelectorAll<HTMLElement>('a, button')].filter((el) => el.getClientRects().length > 0);
      const missed = controls.flatMap((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const clip = (el.closest('[data-radix-scroll-area-viewport]') ?? document.documentElement).getBoundingClientRect();
        for (const share of [0.2, 0.5, 0.8]) {
          const at = y + height * share;
          if (at < clip.top || at > clip.bottom) continue;
          const hit = document.elementFromPoint(x + width / 2, at)?.closest('a, button');
          if (hit && hit !== el && root.contains(hit)) return [`${name(el)} → ${name(hit)}`];
        }
        return [];
      });
      return { controls: controls.length, missed };
    };
    const until = performance.now() + 5000;
    while (read().missed.length > 0 && performance.now() < until) await new Promise((done) => setTimeout(done, 50));
    return read();
  });
  run.steps.push(`${screen}: ${r.controls} que tocar`);
  if (r.controls === 0) run.fail(`${screen}: no hay nada que tocar`);
  if (r.missed.length > 0) run.fail(`${screen}: ${r.missed.length} toques caen en otro (${r.missed.slice(0, 4).join(', ')})`);
}

/**
 * Lo que se difumina arriba y abajo de un área que se desplaza, cuando llega a
 * `expected` o tras 5 s. Son varios cuadros (el desplazamiento, la marca y la
 * transición), y el WebKit sin pantalla de una máquina cargada da uno cada
 * ~0,4 s: hasta 1,5 s medidos con cinco páginas a la vez (22-12-2026).
 */
const edgeFades = (area: Locator, expected: string) =>
  area.first().evaluate(async (el, want) => {
    const read = () => {
      const s = getComputedStyle(el);
      return `${s.getPropertyValue('--scroll-fade-top').trim()} ${s.getPropertyValue('--scroll-fade-bottom').trim()}`;
    };
    const until = performance.now() + 5000;
    while (read() !== want && performance.now() < until) await new Promise((done) => setTimeout(done, 50));
    return read();
  }, expected);

// ── Zoom que Safari del iPhone hace solo ────────────────────────────────────
// Safari (y todo navegador del iPhone, que usa WebKit) amplía la página al
// enfocar un campo con letra menor a 16 px y la deja ampliada al salir; un
// doble toque rápido sobre un botón también la amplía. El WebKit de las pruebas
// no hace ese zoom (lo hace la capa de iOS), así que se mide lo que lo dispara:
// la letra del campo enfocado y el touch-action de cada control.

/** Campos que abren el teclado (o el selector de fecha) al tocarlos. */
const TEXT_FIELDS =
  'input:not([type=range],[type=checkbox],[type=radio],[type=button],[type=submit],[type=reset],[type=color],[type=file],[type=image],[type=hidden]), textarea, select, [contenteditable=""], [contenteditable="true"]';
/** Controles que se tocan: sin touch-action, dos toques seguidos amplían la página. */
const CONTROLS =
  'button, a[href], summary, label, [role="button"], [role="tab"], [role="switch"], [role="option"], [role="checkbox"], [role="radio"], [role^="menuitem"]';
const IOS_MIN_FONT_PX = 16;

/** Enfoca el campo y falla si Safari del iPhone ampliaría la página. */
async function focusWithoutZoom(run: Run, field: Locator, screen: string): Promise<void> {
  await field.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
  await field.focus();
  await wait(250);
  await checkFocusedField(run, screen);
}

async function checkFocusedField(run: Run, screen: string): Promise<void> {
  const r = await run.c.page.evaluate(() => {
    const el = document.activeElement as HTMLInputElement | null;
    const label =
      el?.getAttribute('aria-label') ||
      (el && 'labels' in el && el.labels?.[0]?.textContent?.trim()) ||
      el?.getAttribute('placeholder') ||
      el?.getAttribute('type') ||
      el?.tagName.toLowerCase() ||
      '¿?';
    return { label, font: el ? parseFloat(getComputedStyle(el).fontSize) : 0, scale: window.visualViewport?.scale ?? 1, field: !!el?.matches('input, textarea, select, [contenteditable]') };
  });
  run.steps.push(`${screen} «${r.label}» ${r.font} px`);
  if (!r.field) run.fail(`${screen}: el foco no quedó en el campo («${r.label}»)`);
  else if (r.font < IOS_MIN_FONT_PX) run.fail(`${screen} «${r.label}»: letra de ${r.font} px al enfocarlo; el iPhone amplía la página bajo ${IOS_MIN_FONT_PX} px`);
  if (r.scale > 1.01) run.fail(`${screen} «${r.label}»: la página quedó ampliada (escala ${r.scale.toFixed(2)})`);
}

/** Cada campo a la vista, uno por uno; y que dos toques sobre un control o un texto no amplíen. */
async function checkScreen(run: Run, screen: string): Promise<void> {
  const { page } = run.c;
  const fields = page.locator(TEXT_FIELDS).filter({ visible: true });
  const count = await fields.count();
  for (let i = 0; i < count; i++) await focusWithoutZoom(run, fields.nth(i), screen);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const loose = await page.evaluate((selector) => {
    // Cada control, y lo que hay bajo una grilla de puntos de toda la pantalla
    // (el texto de una ficha, el fondo de un panel): dos toques ahí también amplían.
    const targets = new Set<Element>([...document.querySelectorAll(selector)].filter((el) => el.getClientRects().length));
    for (let x = 0.1; x < 1; x += 0.2) for (let y = 0.05; y < 1; y += 0.1) {
      const el = document.elementFromPoint(innerWidth * x, innerHeight * y);
      if (el) targets.add(el);
    }
    const out: string[] = [];
    for (const el of targets) {
      // El mapa maneja sus propios toques (touch-action: none en su contenedor).
      if (el.closest('.leaflet-container')) continue;
      let guarded = false;
      // touch-action vale hasta el contenedor con desplazamiento más cercano.
      for (let n: Element | null = el; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.touchAction !== 'auto') {
          guarded = true;
          break;
        }
        if (/auto|scroll/.test(`${s.overflowX} ${s.overflowY}`)) break;
      }
      if (!guarded) out.push(el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 30) || el.tagName.toLowerCase());
    }
    return out;
  }, CONTROLS);
  run.steps.push(`${screen}: ${count} campos, ${loose.length} lugares sin touch-action`);
  if (loose.length) run.fail(`${screen}: ${loose.length} lugares que amplían la página con dos toques seguidos (${loose.slice(0, 4).map((l) => `«${l}»`).join(', ')}…)`);
}

/**
 * Al abrir el teclado Safari del iPhone deja el documento desplazable y lo
 * corre para mostrar el campo; a veces queda corrido al cerrarlo, con la
 * cabecera cortada. Aquí se simula con un relleno y se exige que al salir del
 * campo vuelva a su lugar.
 */
async function checkScrollAfterKeyboard(run: Run, field: Locator, screen: string): Promise<void> {
  await field.focus();
  const r = await run.c.page.evaluate(async () => {
    const filler = document.createElement('div');
    filler.style.cssText = 'height:2000px;width:1px';
    document.body.append(filler);
    window.scrollTo(0, 150);
    const moved = window.scrollY;
    (document.activeElement as HTMLElement | null)?.blur();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const after = window.scrollY;
    filler.remove();
    window.scrollTo(0, 0);
    return { moved, after };
  });
  run.steps.push(`${screen}: teclado ${r.moved} px → ${r.after} px al salir`);
  if (!r.moved) run.fail(`${screen}: no se pudo simular la página corrida por el teclado`);
  else if (r.after) run.fail(`${screen}: al cerrar el teclado la página quedó corrida ${r.after} px`);
}

interface Scenario {
  name: string;
  url: string;
  /** Datos de ejemplo de la sesión que no van por omisión (minutos del planificador). */
  session?: Pick<OpenOptions, 'travelTimes'>;
  /** Solo con hoja inferior (teléfono angosto), solo con toque o solo en el iPhone o iPad. */
  needs?: 'sheet' | 'touch' | 'ios';
  full?: boolean;
  run: (run: Run) => Promise<void>;
}

const SCENARIOS: Scenario[] = [
  {
    name: 'capas: el panel se queda abierto y el interruptor no lo cierra',
    url: '/?lineas=30QE',
    run: async (run) => {
      const { page } = run.c;
      await tapOn(run, page.getByRole('button', { name: UI.layers }));
      const dialog = page.getByRole('dialog', { name: UI.layers });
      if (!(await stays(run, dialog, 'el panel de capas'))) return;
      await tapOn(run, page.getByRole('switch', { name: UI.layerSpeeds }));
      await wait(700);
      run.steps.push(`velocidad=${param(run, 'velocidad')}`);
      if (param(run, 'velocidad') !== '1') run.fail('el interruptor de Velocidad no prendió la capa');
      await stays(run, dialog, 'el panel de capas tras el interruptor');
    },
  },
  {
    name: 'buscador con el teclado abierto: sigue abierto y abre la ficha',
    url: '/?lineas=gtfs-route-949',
    run: async (run) => {
      const { page } = run.c;
      await tapOn(run, page.locator(DATA.searchButton).first());
      const input = page.getByPlaceholder(UI.searchPlaceholder);
      if (!(await stays(run, input, 'el buscador'))) return;
      // El teclado del teléfono achica la ventana visible.
      const size = page.viewportSize()!;
      if (run.c.device.input !== 'mouse') await page.setViewportSize({ width: size.width, height: Math.round(size.height * 0.55) });
      await wait(600);
      if (!(await input.isVisible())) run.fail('el buscador se cerró al abrirse el teclado');
      await input.focus();
      await page.keyboard.type('201', { delay: 30 });
      await wait(500);
      const option = page.getByRole('option').first();
      if (!(await option.isVisible().catch(() => false))) {
        run.fail('sin resultados para «201»');
        return;
      }
      await tapOn(run, option);
      if (run.c.device.input !== 'mouse') await page.setViewportSize(size);
      await wait(400);
      if (await stays(run, sheet(run), 'la ficha elegida en el buscador')) run.steps.push(`ficha «${await sheet(run).getAttribute('data-surface')}»`);
    },
  },
  {
    // Tocar un campo con letra menor a 16 px, o dos veces seguidas un botón (la
    // «x» de una ficha o del buscador) o un texto, deja la página ampliada en el
    // iPhone; cerrar el teclado puede dejarla corrida.
    name: 'iPhone: ni los campos ni los botones amplían la página',
    url: '/',
    needs: 'ios',
    run: async (run) => {
      const { page } = run.c;
      const viewport = (await page.locator('meta[name="viewport"]').getAttribute('content')) ?? '';
      run.steps.push(`viewport «${viewport}»`);
      if (!/width=device-width/.test(viewport)) run.fail(`el viewport no dice width=device-width («${viewport}»)`);
      // Quitar el zoom con los dedos no es arreglo: deja sin zoom a quien lo necesita.
      const maxScale = /maximum-scale\s*=\s*([\d.]+)/.exec(viewport);
      if (/user-scalable\s*=\s*(no|0)/.test(viewport) || (maxScale && Number(maxScale[1]) <= 1)) run.fail(`el viewport quita el zoom con los dedos («${viewport}»)`);
      await checkScreen(run, 'mapa');

      await tapOn(run, page.locator(DATA.searchButton).first());
      const search = page.getByPlaceholder(UI.searchPlaceholder);
      if (await stays(run, search, 'el buscador')) {
        await checkScreen(run, 'buscador');
        await checkScrollAfterKeyboard(run, search, 'buscador');
      }
      await page.keyboard.press('Escape');
      await wait(500);

      // La «x» del buscador de la barra lateral devuelve el foco al campo.
      const sidebarSearch = page.getByRole('textbox', { name: /Buscar recorrido por/ });
      if (!(await sidebarSearch.isVisible().catch(() => false))) await tapOn(run, page.getByRole('button', { name: UI.sidebarToggle }));
      if (await stays(run, sidebarSearch, 'el buscador de la barra lateral')) {
        await checkScreen(run, 'barra lateral');
        await sidebarSearch.fill('30');
        await tapOn(run, page.getByRole('button', { name: 'Borrar búsqueda' }));
        await wait(250);
        await checkFocusedField(run, 'barra lateral tras la «x»');
      }

      for (const [url, screen] of [
        ['/?route=30QE&lineas=30QE', 'ficha de recorrido'],
        ['/?panel=tarjeta', 'tarjeta BusApp'],
        ['/?panel=fondo', 'fondo de pantalla'],
      ] as const) {
        await gotoApp(page, run.base, url);
        await stays(run, sheet(run), screen, AFTER_NAVIGATION_MS);
        await checkScreen(run, screen);
        // El campo de la tarjeta queda abajo, donde se abre el teclado.
        if (url === '/?panel=tarjeta') await checkScrollAfterKeyboard(run, page.getByLabel('Número de la tarjeta'), screen);
      }

      await page.goto(`${run.base}/wiki/editor-de-avisos`);
      const form = page.locator('form').filter({ has: page.locator('textarea') });
      if (await stays(run, form, 'el editor de avisos')) await checkScreen(run, 'editor de avisos');
    },
  },
  {
    name: 'barra de recorridos: cada fila mide lo suyo y el borde se difumina donde sigue la lista',
    url: '/?route=30QE&tab=recorrido',
    run: async (run) => {
      const { page } = run.c;
      const search = page.getByRole('textbox', { name: /Buscar recorrido por/ });
      if (!(await search.isVisible().catch(() => false))) await tapOn(run, page.getByRole('button', { name: UI.sidebarToggle }));
      if (!(await stays(run, search, 'la barra'))) return;
      const area = page.locator(`aside[aria-label="${UI.sidebar}"] .scroll-fade-y`);
      await staleRows(run, area, 'barra recién abierta');
      const viewport = area.locator('[data-radix-scroll-area-viewport]');
      for (const [where, share, expected] of [
        ['arriba', 0, '0px 20px'],
        ['al medio', 0.5, '20px 20px'],
        ['al final', 1, '20px 0px'],
      ] as const) {
        await viewport.evaluate((el, at) => el.scrollTo({ top: (el.scrollHeight - el.clientHeight) * at }), share);
        const fades = await edgeFades(area, expected);
        if (fades !== expected) run.fail(`barra ${where}: los bordes se difuminan ${fades}, no ${expected}`);
      }
      if (run.c.device.input === 'mouse') return;
      // Girar el teléfono y volver: la barra y las fichas pasan por otro ancho.
      const size = page.viewportSize()!;
      const turn = async () => {
        await page.setViewportSize({ width: size.height, height: size.width });
        await wait(400);
        await page.setViewportSize(size);
        await wait(400);
      };
      await turn();
      if (await search.isVisible().catch(() => false)) await staleRows(run, area, 'barra tras girar');
      // Acostado en un teléfono grande la barra y la ficha son las del computador, pero se usan con el
      // dedo: «Planificador» abría Contacto, y la parte baja de un paradero, el siguiente.
      await page.setViewportSize({ width: 852, height: 393 });
      await wait(1000);
      if (!(await search.isVisible().catch(() => false))) await tapOn(run, page.getByRole('button', { name: UI.sidebarToggle }));
      if (!(await stays(run, search, 'la barra con el teléfono acostado'))) return;
      await missedTaps(run, page.locator(`aside[aria-label="${UI.sidebar}"] [data-sidebar-footer]`), 'pie de la barra con el teléfono acostado');
      await missedTaps(run, sheet(run), 'paraderos del recorrido con el teléfono acostado');
      await page.setViewportSize(size);
      await wait(400);
      await gotoApp(page, run.base, '/?stop=gtfs-stop-37477');
      if (!(await stays(run, sheet(run), 'la ficha del paradero', AFTER_NAVIGATION_MS))) return;
      await turn();
      await staleRows(run, sheet(run), 'ficha del paradero tras girar');
    },
  },
  {
    // Como la barra en blanco (22-12-2026), en el resto del visor: el título de
    // la línea quedaba angosto después de asomar la hoja, los accesos del
    // inicio se montaban al girar y las filas del paradero, al cambiar una hora.
    name: 'cada caja se vuelve a medir: la hoja al asomarse, las filas al cambiar una hora',
    url: '/',
    run: async (run) => {
      const { page } = run.c;
      if (!(await stays(run, page.locator('[data-start-tiles]').first(), 'los accesos del inicio', AFTER_NAVIGATION_MS))) return;
      await unmeasured(run, 'inicio');

      await gotoApp(page, run.base, '/?route=10A&tab=horarios');
      if (!(await stays(run, sheet(run), 'la ficha de la 10A', AFTER_NAVIGATION_MS))) return;
      await unmeasured(run, 'horarios de la 10A');
      await stackedTexts(run, sheet(run), 'horarios de la 10A');
      if (run.c.device.sheet) {
        const heading = sheet(run).getByRole('heading', { level: 2 }).first();
        const drag = async (dy: number, snap: string) => {
          const box = (await heading.boundingBox())!;
          await tap(run.c, box.x + 40, box.y + 8, { to: [box.x + 40, box.y + 8 + dy] });
          await wait(600);
          const now = await sheet(run).getAttribute('data-snap');
          if (now !== snap) run.fail(`la hoja arrastrada quedó en «${now}», no en «${snap}»`);
        };
        await drag(300, 'peek');
        await drag(-300, 'half');
        await staleRows(run, sheet(run), 'cabecera tras asomar la hoja', 'h2, [data-sheet-eyebrow], [role="dialog"] > div:first-child');
      }

      await gotoApp(page, run.base, '/?stop=gtfs-stop-37477');
      if (!(await stays(run, sheet(run), 'la ficha del paradero', AFTER_NAVIGATION_MS))) return;
      const later = sheet(run).locator('button[aria-expanded="false"]', { hasText: 'Más tarde' });
      if (await later.count()) await later.first().click();
      await unmeasured(run, 'ficha del paradero');
      await stackedTexts(run, sheet(run), 'ficha del paradero');
      // Una hora más larga corre las columnas de toda la lista.
      const changed = await sheet(run).evaluate((root) => {
        let n = 0;
        for (const list of root.querySelectorAll('ul')) {
          const row = list.querySelector(':scope > li:nth-child(2)');
          const cell = (row?.querySelector(':scope > button') ?? row)?.lastElementChild;
          const time = cell && document.createTreeWalker(cell, NodeFilter.SHOW_TEXT).nextNode();
          if (!time) continue;
          time.textContent = 'llegando ahora mismo';
          n += 1;
        }
        return n;
      });
      if (changed === 0) run.fail('ninguna lista del paradero tiene una hora que cambiar');
      await staleRows(run, sheet(run), 'filas del paradero al cambiar una hora');

      await gotoApp(page, run.base, '/?panel=planificador&a=-36.82854,-73.05890&b=-36.79191,-73.06989');
      if (!(await stays(run, page.locator('[data-planner-journey]').first(), 'las opciones del planificador', AFTER_NAVIGATION_MS))) return;
      await unmeasured(run, 'planificador');
      await stackedTexts(run, page.locator('[data-planner-journey]').first().locator('xpath=ancestor::ul[1]'), 'opciones del planificador');
      await gotoApp(page, run.base, '/?panel=fondo');
      if (!(await stays(run, sheet(run), 'el fondo de pantalla', AFTER_NAVIGATION_MS))) return;
      await unmeasured(run, 'fondo de pantalla');
      if (!(await openSearch(run, '30'))) return;
      await unmeasured(run, 'buscador');
      await stackedTexts(run, page.getByRole('listbox').first(), 'resultados del buscador');
    },
  },
  {
    // «Totalmente desalineado» (8-12-2026): la estrella medía 44 px y Compartir
    // 40, y el grupo quedaba bajo el eyebrow. Todos del mismo tamaño, en una
    // línea y centrados en la primera línea de la cabecera (el texto del
    // eyebrow o la insignia de la línea), sin tapar el título.
    name: 'ficha: íconos de la cabecera parejos y a la altura del eyebrow',
    url: '/?stop=gtfs-stop-37477',
    run: async (run) => {
      const { page } = run.c;
      for (const [url, screen] of [
        ['/?stop=gtfs-stop-37477', 'ficha de paradero'],
        ['/?route=30QE&lineas=30QE', 'ficha de recorrido'],
      ] as const) {
        if (url !== '/?stop=gtfs-stop-37477') await gotoApp(page, run.base, url);
        if (!(await stays(run, sheet(run), screen, AFTER_NAVIGATION_MS))) continue;
        const m = await sheet(run).evaluate((surface) => {
          const tools = surface.querySelector('[data-sheet-tools]');
          const title = surface.querySelector('h2');
          const eyebrow = surface.querySelector('[data-sheet-eyebrow]')?.firstElementChild;
          if (!tools || !title || !eyebrow) return null;
          const center = (r: DOMRect) => r.y + r.height / 2;
          const buttons = [...tools.querySelectorAll('button, a')]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0);
          const glyphs = [...tools.querySelectorAll('svg')].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
          return {
            sizes: buttons.map((r) => `${Math.round(r.width)}×${Math.round(r.height)}`),
            centers: buttons.map(center),
            line: center(eyebrow.getBoundingClientRect()),
            glyphBottom: Math.max(...glyphs.map((r) => r.bottom)),
            titleTop: title.getBoundingClientRect().top,
          };
        });
        if (!m) {
          run.fail(`${screen}: no encontré los íconos, el eyebrow o el título`);
          continue;
        }
        run.steps.push(`${screen}: ${m.sizes.join(' ')} · centros ${m.centers.map((c) => c.toFixed(1)).join('/')} · eyebrow ${m.line.toFixed(1)}`);
        if (new Set(m.sizes).size > 1) run.fail(`${screen}: los íconos de la cabecera no miden lo mismo (${m.sizes.join(', ')})`);
        if (Math.max(...m.centers) - Math.min(...m.centers) > 1) run.fail(`${screen}: los íconos de la cabecera no quedan en una línea`);
        const off = Math.max(...m.centers.map((c) => Math.abs(c - m.line)));
        if (off > 1.5) run.fail(`${screen}: los íconos quedan ${off.toFixed(1)} px fuera de la línea del eyebrow`);
        if (m.glyphBottom > m.titleTop) run.fail(`${screen}: un ícono de la cabecera pisa el título`);
      }
    },
  },
  {
    name: 'ficha: pestañas y manija sin que el toque pase al mapa',
    url: '/?route=30QE&lineas=30QE',
    run: async (run) => {
      const { page } = run.c;
      if (!(await stays(run, sheet(run), 'la ficha', AFTER_NAVIGATION_MS))) return;
      await tapOn(run, page.getByRole('tab', { name: UI.tabRoute }));
      await wait(700);
      run.steps.push(`tab=${param(run, 'tab')}`);
      if (param(run, 'tab') !== 'recorrido') run.fail('la pestaña Recorrido no se eligió');
      if (await page.locator('.leaflet-tooltip.map-tooltip-wrap').isVisible().catch(() => false)) run.fail('el toque en la pestaña abrió un globo del mapa');
      await stays(run, sheet(run), 'la ficha tras la pestaña');
      if (run.c.device.sheet) {
        // Una pestaña que quedaría bajo el borde de la media altura sube la
        // hoja entera; la manija se llama según la altura en que quedó.
        const before = await sheet(run).getAttribute('data-snap');
        const panelPx = await page.locator('[data-surface] [role="tabpanel"][data-state="active"]').evaluate((el) => el.getBoundingClientRect().height);
        run.steps.push(`pestaña: hoja ${before}, ${Math.round(panelPx)} px de pestaña`);
        if (before !== 'full' && panelPx < 160) run.fail(`la pestaña quedó bajo el borde de la hoja (${Math.round(panelPx)} px a la vista)`);
        const handle = page.getByRole('button', { name: new RegExp(`^(${UI.expandPanel}|${UI.collapsePanel})$`) });
        await tapOn(run, handle);
        await wait(600);
        const after = await sheet(run).getAttribute('data-snap');
        run.steps.push(`manija: ${before} → ${after}`);
        if (before === after) run.fail('tocar la manija no cambió la altura');
        // Arrastre corto del dedo (menos de 40 px): ni cambia de altura ni cuenta
        // como toque. Con el mouse sí es un clic (bajar y soltar sobre el botón).
        const box = await handle.boundingBox();
        if (box && run.c.device.input !== 'mouse') {
          const x = box.x + box.width / 2;
          const y = box.y + box.height / 2;
          await tap(run.c, x, y, { to: [x, y + 20] });
          await wait(500);
          const short = await sheet(run).getAttribute('data-snap');
          run.steps.push(`arrastre corto: ${after} → ${short}`);
          if (short !== after) run.fail(`un arrastre de 20 px cambió la altura (${after} → ${short})`);
        }
      }
    },
  },
  {
    // La micro tocada queda donde se abre la ficha (abajo en el teléfono, a la
    // derecha con el panel): el mapa se corre para que ella y su globo queden
    // en lo que la ficha deja libre, también al minimizarla y volver a abrirla.
    name: 'micro elegida: ella y su globo quedan a la vista junto a la ficha',
    url: '/?lineas=gtfs-route-949',
    run: async (run) => {
      const { page } = run.c;
      const initError = await probe(page, 'init');
      if (initError) throw new Error(initError);
      const target = await probe(page, 'findTarget', { pick: 'vehicle', zoom: 15 });
      if (!target?.vehicleId) {
        run.fail('no hay una micro en pantalla');
        return;
      }
      const id = target.vehicleId;
      const bottomSheet = page.viewportSize()!.width < 640;
      const check = async (when: string, needGlobe: boolean) => {
        const seen = await probe(page, 'inView', id);
        run.steps.push(`${when}: micro ${seen.vehicle ?? 'a la vista'} · globo ${seen.globeVisible ? (seen.globe ?? 'a la vista') : 'no'}`);
        if (seen.vehicle) run.fail(`${when}: la micro quedó tapada por ${seen.vehicle}`);
        if (seen.globeVisible && seen.globe) run.fail(`${when}: el globo quedó tapado por ${seen.globe}`);
        else if (needGlobe && !seen.globeVisible) run.fail(`${when}: no quedó el globo de la micro`);
      };
      await probe(page, 'placeAt', target.lat, target.lng, 15, bottomSheet ? 0.5 : 0.86, bottomSheet ? 0.86 : 0.55);
      const p = await probe(page, 'vehiclePoint', id);
      if (!p) {
        run.fail('la micro no se dibuja donde se dejó');
        return;
      }
      await tap(run.c, p.x, p.y);
      if (!(await stays(run, sheet(run), 'la ficha de la micro'))) return;
      await wait(800);
      // En el iPad vertical la barra lateral y el panel dejan unos 60 px de mapa:
      // no hay dónde correrla.
      const room = await page.evaluate(() => {
        const c = document.querySelector('.leaflet-container')!.getBoundingClientRect();
        const f = document.querySelector('[data-surface]')!.getBoundingClientRect();
        return Math.max(f.left - c.left, c.right - f.right, f.top - c.top, c.bottom - f.bottom);
      });
      if (room < 120) {
        run.steps.push(`sin mapa libre junto a la ficha (${Math.round(room)} px)`);
        return;
      }
      // Con el mouse el globo se va al salir de la micro (el puntero queda sobre el panel).
      const touch = run.c.device.input !== 'mouse';
      await check(`ficha ${(await sheet(run).getAttribute('data-snap')) ?? ''}`, touch);
      if (!run.c.device.sheet || !bottomSheet) return;
      // Minimizada, y la micro abajo: a la vista mientras la ficha está asomada.
      const handle = page.getByRole('button', { name: UI.expandPanel });
      const box = await handle.boundingBox();
      if (!box) return;
      await tap(run.c, box.x + box.width / 2, box.y + box.height / 2, { to: [box.x + box.width / 2, box.y + box.height / 2 + 120] });
      await wait(900);
      const snap = await sheet(run).getAttribute('data-snap');
      if (snap !== 'peek') {
        run.steps.push(`minimizar: quedó ${snap}`);
        return;
      }
      const at = await probe(page, 'vehiclePoint', id);
      const sheetTop = (await sheet(run).boundingBox())?.y ?? 0;
      if (at && sheetTop > 0) {
        const container = await page.locator('.leaflet-container').boundingBox();
        if (container) {
          const fy = (sheetTop - 40 - container.y) / container.height;
          const center = await probe(page, 'center');
          const ll = await page.evaluate(([x, y]) => {
            const m = (window as never as { __map: { containerPointToLatLng(p: [number, number]): { lat: number; lng: number } } }).__map;
            const r = document.querySelector('.leaflet-container')!.getBoundingClientRect();
            return m.containerPointToLatLng([x - r.left, y - r.top]);
          }, [at.x, at.y] as const);
          await probe(page, 'placeAt', ll.lat, ll.lng, center.zoom, 0.5, fy);
        }
      }
      await check('ficha minimizada, micro justo arriba', touch);
      // Volver a abrirla tapa esa parte del mapa: el mapa se corre otra vez.
      await tapOn(run, page.getByRole('button', { name: UI.expandPanel }));
      await wait(1300);
      await check(`ficha ${(await sheet(run).getAttribute('data-snap')) ?? ''} otra vez`, touch);
    },
  },
  {
    // El planificador se usa con el dedo, en una hoja que también se arrastra:
    // abrir una opción, cambiar «Cuándo», abrir «Sobre estos datos» e invertir
    // A y B no pueden cerrar la hoja ni caer en el mapa, y la hora no amplía
    // la página en el iPhone.
    name: 'planificador: opción, cuándo, «Sobre estos datos» e invertir con el dedo',
    url: '/?panel=planificador&a=-36.82854,-73.05890&b=-36.79191,-73.06989',
    session: { travelTimes: 'fixtures' },
    run: async (run) => {
      const { page } = run.c;
      const planner = page.getByRole('dialog', { name: UI_DIALOG.planner });
      if (!(await stays(run, planner, 'el planificador', AFTER_NAVIGATION_MS))) return;
      const row = planner.locator('[data-planner-journey]').first();
      if (!(await row.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false))) {
        run.fail('el planificador no muestra opciones de la Plaza a Perú norte');
        return;
      }
      await tapOn(run, row.locator('button').first());
      if (await stays(run, planner.locator(DATA.plannerPass), 'el pase de la opción')) {
        const drawn = await page.locator(DATA.plannerJourneyMap).count();
        run.steps.push(`pase abierto, viaje en el mapa: ${drawn > 0 ? 'sí' : 'no'}`);
        if (!drawn) run.fail('la opción abierta no se dibujó en el mapa');
      }

      // La lista la abre el sistema: se elige la opción, sin tocarla.
      const when = planner.getByRole('combobox', { name: 'Cuándo' });
      await when.selectOption({ label: 'Salir a las' });
      const time = planner.locator(DATA.plannerWhenTime);
      if (await stays(run, time, 'la hora de «Salir a las»')) {
        if (run.c.device.input === 'ios') await focusWithoutZoom(run, time, 'hora del planificador');
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      }
      await when.selectOption({ label: 'Salir ahora' });
      await wait(400);

      const about = planner.locator(DATA.plannerAbout);
      await tapOn(run, about.locator('summary'));
      await wait(400);
      const open = await about.evaluate((el) => (el as HTMLDetailsElement).open).catch(() => false);
      run.steps.push(`«Sobre estos datos» ${open ? 'abierto' : 'cerrado'}`);
      if (!open) run.fail('el toque en «Sobre estos datos» no lo abrió');
      else await stays(run, about.locator(DATA.plannerArticle), 'el enlace al artículo en «Sobre estos datos»');
      if (!(await planner.isVisible())) run.fail('el planificador se cerró al abrir «Sobre estos datos»');

      const before = `${param(run, 'a')}|${param(run, 'b')}`;
      await tapOn(run, planner.getByRole('button', { name: 'Invertir origen y destino' }));
      await wait(500);
      const after = `${param(run, 'a')}|${param(run, 'b')}`;
      run.steps.push(`invertir: ${before === after ? 'igual' : 'A y B cambiados'}`);
      const [a0, b0] = before.split('|');
      if (after !== `${b0}|${a0}`) run.fail(`Invertir no cambió A y B (${before} → ${after})`);
      await stays(run, planner, 'el planificador tras invertir');
    },
  },
  {
    name: 'ficha al girar el teléfono',
    url: '/?route=30QE&lineas=30QE',
    needs: 'touch',
    run: async (run) => {
      const { page } = run.c;
      if (!(await stays(run, sheet(run), 'la ficha', AFTER_NAVIGATION_MS))) return;
      const size = page.viewportSize()!;
      await page.setViewportSize({ width: size.height, height: size.width });
      await wait(900);
      run.steps.push(`apaisado: ficha ${await sheet(run).isVisible()} · route=${param(run, 'route')}`);
      if (!(await sheet(run).isVisible()) || param(run, 'route') !== '30QE') run.fail('la ficha se cerró al girar');
      await page.setViewportSize(size);
      await wait(900);
      if (!(await sheet(run).isVisible())) run.fail('la ficha se cerró al volver a vertical');
    },
  },
  {
    name: 'Atrás y Adelante',
    url: '/?lineas=gtfs-route-949',
    run: async (run) => {
      const { page } = run.c;
      if (!(await openRouteFromSearch(run, '201'))) return;
      await page.goBack();
      await wait(800);
      const closed = !(await sheet(run).isVisible().catch(() => false));
      run.steps.push(`Atrás: ficha ${closed ? 'cerrada' : 'abierta'} · ${new URL(page.url()).search}`);
      if (!closed) run.fail('Atrás no cerró la ficha');
      await page.goForward();
      await wait(800);
      if (!(await sheet(run).isVisible().catch(() => false))) run.fail('Adelante no volvió a abrir la ficha');
      else await stays(run, sheet(run), 'la ficha tras Adelante');
    },
  },
  {
    name: 'segundo plano: la ficha sigue al volver',
    url: '/?route=201&lineas=gtfs-route-949',
    run: async (run) => {
      const { page } = run.c;
      if (!(await stays(run, sheet(run), 'la ficha', AFTER_NAVIGATION_MS))) return;
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('pagehide'));
      });
      await wait(3000);
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('pageshow'));
        window.dispatchEvent(new Event('focus'));
      });
      await stays(run, sheet(run), 'la ficha al volver del segundo plano');
    },
  },
  {
    name: 'sin conexión 35 s con la ficha y las micros en vivo',
    url: '/?route=201&lineas=gtfs-route-949',
    full: true,
    run: async (run) => {
      const { page } = run.c;
      if (!(await stays(run, sheet(run), 'la ficha', AFTER_NAVIGATION_MS))) return;
      run.session.setLiveUp(false);
      const offlineFrom = run.session.errors.length;
      await page.context().setOffline(true);
      await wait(35_000);
      const open = await sheet(run).isVisible().catch(() => false);
      run.steps.push(`sin conexión: ficha ${open ? 'abierta' : 'cerrada'}`);
      if (!open) run.fail('la ficha se cerró sin conexión');
      await page.context().setOffline(false);
      run.session.setLiveUp(true);
      await wait(1500);
      // Sin conexión cada motor anota en la consola las cargas que fallan
      // (WebKit: «internal error»); los demás errores siguen contando.
      const offline = run.session.errors.splice(offlineFrom);
      run.session.errors.push(...offline.filter((e) => !/^Failed to load resource/.test(e)));
      if (!(await sheet(run).isVisible().catch(() => false))) run.fail('la ficha se cerró al volver la conexión');
    },
  },
  {
    name: 'una ficha que no carga se cierra avisando',
    url: '/?lineas=gtfs-route-949',
    run: async (run) => {
      const { page } = run.c;
      await page.route(/route-detail-sheet/, (r) => r.abort('failed'));
      await tapOn(run, page.locator(DATA.searchButton).first());
      const input = page.getByPlaceholder(UI.searchPlaceholder);
      if (!(await stays(run, input, 'el buscador'))) return;
      await input.focus();
      await page.keyboard.type('201', { delay: 30 });
      await wait(500);
      const option = page.getByRole('option').first();
      if (!(await option.isVisible().catch(() => false))) {
        run.fail('sin resultados para «201»');
        return;
      }
      await tapOn(run, option);
      await page.locator('[data-map-notice]').first().waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
      const notice = page.locator('[data-map-notice]');
      const text = (await notice.textContent().catch(() => '')) ?? '';
      run.steps.push(`aviso: «${text.trim()}» · ficha ${await sheet(run).isVisible().catch(() => false)}`);
      if (!/No se pudo abrir/.test(text)) run.fail('la ficha que no cargó se cerró sin aviso');
      // Las otras sesiones no deben arrastrar el error a la consola de la prueba.
      run.session.errors.length = 0;
    },
  },
];

interface Result {
  device: string;
  scenario: string;
  steps: string[];
  failures: string[];
  ms: number;
}

async function runScenario(browser: Browser, base: string, device: DeviceCase, scenario: Scenario): Promise<Result> {
  const started = Date.now();
  const result: Result = { device: device.label, scenario: scenario.name, steps: [], failures: [], ms: 0 };
  const session = await openSession(browser, base, { device: device.context, ...scenario.session });
  const run: Run = { c: { page: session.page, device }, session, base, steps: result.steps, fail: (m) => result.failures.push(m) };
  try {
    await session.page.addInitScript({ content: TOUCH_INPUT_SCRIPT });
    await session.page.addInitScript({ content: MAP_PROBE_SCRIPT });
    await gotoApp(session.page, base, scenario.url);
    await wait(2500);
    await scenario.run(run);
    const errors = session.errors.filter((e) => !/Failed to fetch dynamically imported module|route-detail-sheet|net::ERR_FAILED|Internet connection|network connection|NetworkError/i.test(e));
    if (errors.length) result.failures.push(`consola: ${errors.slice(0, 3).join(' | ')}`);
    if (session.unexpected.length) result.failures.push(`consultas sin fixture: ${session.unexpected.slice(0, 3).join(', ')}`);
  } catch (err) {
    result.failures.push(`error: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
  } finally {
    result.ms = Date.now() - started;
    await session.close();
  }
  return result;
}

async function main() {
  const external = args.get('base');
  const server = external ? null : startDevServer(PORT);
  const base = external ?? server!.baseUrl;
  try {
    if (server) await server.ready();
    const jobs: Array<{ device: DeviceCase; scenario: Scenario }> = [];
    for (const device of DEVICES) {
      if (!BROWSERS.includes(device.engine)) continue;
      if (DEVICE_FILTER.length && !DEVICE_FILTER.includes(device.id)) continue;
      if (!FULL && !device.primary) continue;
      for (const scenario of SCENARIOS) {
        if (ONLY.length && !ONLY.some((o) => scenario.name.includes(o))) continue;
        if (scenario.full && !FULL) continue;
        if (scenario.needs === 'touch' && device.input === 'mouse') continue;
        if (scenario.needs === 'ios' && device.input !== 'ios') continue;
        if (scenario.needs === 'sheet' && !device.sheet) continue;
        jobs.push({ device, scenario });
      }
    }
    const browsers = new Map<Engine, Browser>();
    for (const engine of new Set(jobs.map((j) => j.device.engine))) {
      const b = await launch(engine);
      if (b) browsers.set(engine, b);
      else if (args.has('require-all')) throw new Error(`Falta el navegador ${engine}`);
    }
    console.log(`Toques fuera del mapa: ${jobs.length} casos en ${[...browsers.keys()].join(', ')}`);
    const results: Result[] = [];
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(WORKERS, jobs.length) }, async () => {
        while (next < jobs.length) {
          const job = jobs[next++];
          const browser = browsers.get(job.device.engine);
          if (!browser) continue;
          const res = await runScenario(browser, base, job.device, job.scenario);
          results.push(res);
          console.log(`${res.failures.length ? 'FAIL' : 'ok  '} ${res.device} · ${res.scenario} (${(res.ms / 1000).toFixed(1)} s)`);
          for (const f of res.failures) console.log(`       ${f}`);
        }
      }),
    );
    for (const b of browsers.values()) await b.close();
    const dir = REPORT.split('/').slice(0, -1).join('/');
    if (dir) mkdirSync(dir, { recursive: true });
    const lines = ['# Toques fuera del mapa', '', '| Equipo | Caso | Resultado |', '| --- | --- | --- |'];
    for (const r of results) lines.push(`| ${r.device} | ${r.scenario} | ${r.failures.length ? `**${r.failures.join('; ')}**` : 'OK'} |`);
    lines.push('', '## Pasos', '');
    for (const r of results) lines.push(`- ${r.device} · ${r.scenario}: ${r.steps.join(' · ') || '—'}`);
    writeFileSync(REPORT, lines.join('\n'));
    const failed = results.filter((r) => r.failures.length);
    if (failed.length) {
      console.error(`\nToques fuera del mapa: ${failed.length} de ${results.length} casos con fallas (informe en ${REPORT}).`);
      process.exitCode = 1;
    } else {
      console.log(`\nToques fuera del mapa OK: ${results.length} casos (informe en ${REPORT}).`);
    }
  } finally {
    server?.stop();
  }
}

await main();
