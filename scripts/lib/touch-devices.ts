// Equipos, motores y toques de las matrices de toques (smoke-touch.ts y
// smoke-touch-ui.ts): el mismo equipo y el mismo toque en las dos.

import { chromium, devices, firefox, webkit, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { wait } from './smoke-harness.ts';
import type { TapOptions, TapResult } from './touch-input.ts';

// ── Equipos ─────────────────────────────────────────────────────────────────

export type Engine = 'chromium' | 'webkit' | 'firefox';
export type Input = 'ios' | 'android' | 'native' | 'mouse';

export interface DeviceCase {
  id: string;
  label: string;
  engine: Engine;
  input: Input;
  context: BrowserContextOptions;
  /** Hoja inferior (teléfono angosto): se puede minimizar. */
  sheet: boolean;
  primary: boolean;
}

const FIREFOX_ANDROID: BrowserContextOptions = {
  viewport: { width: 412, height: 839 },
  screen: { width: 412, height: 915 },
  deviceScaleFactor: 2.6,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
};
const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
const LANDSCAPE: BrowserContextOptions = {
  ...devices['iPhone 13 landscape'],
};

export const DEVICES: DeviceCase[] = [
  { id: 'iphone', label: 'iPhone 13 · Safari', engine: 'webkit', input: 'ios', context: devices['iPhone 13'], sheet: true, primary: true },
  { id: 'iphone-se', label: 'iPhone SE · Safari', engine: 'webkit', input: 'ios', context: devices['iPhone SE'], sheet: true, primary: false },
  { id: 'ipad', label: 'iPad Mini · Safari', engine: 'webkit', input: 'ios', context: devices['iPad Mini'], sheet: false, primary: false },
  { id: 'landscape', label: 'iPhone 13 apaisado · Safari', engine: 'webkit', input: 'ios', context: LANDSCAPE, sheet: false, primary: false },
  { id: 'desktop', label: 'Escritorio · Safari', engine: 'webkit', input: 'mouse', context: DESKTOP, sheet: false, primary: true },
  { id: 'iphone', label: 'iPhone 13 · Chrome (iOS)', engine: 'chromium', input: 'ios', context: devices['iPhone 13'], sheet: true, primary: true },
  { id: 'android', label: 'Pixel 7 · Chrome', engine: 'chromium', input: 'native', context: devices['Pixel 7'], sheet: true, primary: true },
  { id: 'desktop', label: 'Escritorio · Chrome', engine: 'chromium', input: 'mouse', context: DESKTOP, sheet: false, primary: true },
  { id: 'android', label: 'Android · Firefox', engine: 'firefox', input: 'android', context: FIREFOX_ANDROID, sheet: true, primary: true },
  { id: 'desktop', label: 'Escritorio · Firefox', engine: 'firefox', input: 'mouse', context: DESKTOP, sheet: false, primary: true },
];

// ── Toques ──────────────────────────────────────────────────────────────────

export interface Ctx {
  page: Page;
  device: DeviceCase;
}

async function cdpTouch(page: Page, x: number, y: number, opts: TapOptions): Promise<TapResult> {
  const cdp = await page.context().newCDPSession(page);
  const [tx, ty] = opts.to ?? [x, y];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 8, radiusY: 8, id: 1 }] });
  const steps = Math.max(1, Math.round(Math.hypot(tx - x, ty - y) / 4));
  for (let i = 1; i <= steps && (tx !== x || ty !== y); i++) {
    await wait(16);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + ((tx - x) * i) / steps, y: y + ((ty - y) * i) / steps, radiusX: 8, radiusY: 8, id: 1 }],
    });
  }
  await wait(opts.holdMs ?? 60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  return { clicked: true, reason: 'native' };
}

export async function tap(c: Ctx, x: number, y: number, opts: TapOptions = {}): Promise<TapResult> {
  if (c.device.input === 'mouse') {
    await c.page.mouse.move(x, y, { steps: 3 });
    await c.page.mouse.click(x, y);
    return { clicked: true, reason: 'mouse' };
  }
  if (c.device.input === 'native') return cdpTouch(c.page, x, y, opts);
  return c.page.evaluate(([px, py, o]) => (window as never as { __touch: { tap: (x: number, y: number, o: TapOptions) => Promise<TapResult> } }).__touch.tap(px, py, o), [
    x,
    y,
    { ...opts, os: c.device.input === 'ios' ? 'ios' : 'android' },
  ] as const);
}

export async function launch(engine: Engine): Promise<Browser | null> {
  try {
    if (engine === 'chromium') return await chromium.launch({ headless: true });
    if (engine === 'webkit') return await webkit.launch({ headless: true });
    return await firefox.launch({ headless: true });
  } catch (err) {
    console.error(`No se pudo abrir ${engine}: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
    return null;
  }
}

