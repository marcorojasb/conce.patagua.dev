// La pieza de un paradero (share-card.ts): las reglas de toda pieza, las tres
// formas de poner las líneas según cuántas son y un QR que se lee.

import { beforeAll, describe, expect, it } from 'vitest';
import decodeQR from 'qr/decode.js';
import { BRAND_COLORS } from './isotipo';
import {
  paintShareCard,
  SHARE_FORMATS,
  SHARE_MIN_TEXT,
  SHARE_TAGLINE,
  SHARE_WIDTH,
  shareCardAlt,
  shareCardFileName,
  shareQrModules,
  type ShareFormat,
  type StopShareCard,
} from './share-card';

beforeAll(() => {
  (globalThis as { Path2D?: unknown }).Path2D ??= class {};
});

interface Drawn {
  text: string;
  size: number;
  x: number;
  y: number;
  w: number;
}

/** Contexto 2D de mentira: anota textos (midiendo 0,55 em por letra) y los rectángulos en tinta. */
function fakeCtx() {
  const texts: Drawn[] = [];
  const inkRects: Array<[number, number, number, number]> = [];
  const state: Record<string, unknown> = { font: '10px sans-serif', fillStyle: '#000', textAlign: 'left' };
  const size = () => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 0);
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === 'fillText')
        return (text: string, x: number, y: number) => {
          const w = text.length * size() * 0.55;
          // x es donde empieza el texto, sea cual sea la alineación.
          const left = target.textAlign === 'right' ? x - w : target.textAlign === 'center' ? x - w / 2 : x;
          texts.push({ text, size: size(), x: left, y, w });
        };
      if (prop === 'measureText') return (text: string) => ({ width: text.length * size() * 0.55 });
      if (prop === 'fillRect')
        return (x: number, y: number, w: number, h: number) => {
          if (target.fillStyle === BRAND_COLORS.tinta) inkRects.push([x, y, w, h]);
        };
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, inkRects };
}

const line = (i: number) => ({ code: `${10 + i}A`, color: i % 2 ? '#6d28d9' : '#0f766e', destination: `Destino de ejemplo ${i}` });

const STOP: StopShareCard = {
  kind: 'paradero',
  code: '37506',
  name: 'Calle de ejemplo esq. Otra calle de ejemplo',
  lines: [line(0), line(1), { code: '30B', color: '#b45309', ends: true }],
  link: 'conce.patagua.dev/?stop=37506',
  source: 'datos de ejemplo',
};
const MANY = (n: number): StopShareCard => ({ ...STOP, lines: Array.from({ length: n }, (_, i) => line(i)) });

const CASES: Array<[string, StopShareCard, ShareFormat]> = [
  ['pocas líneas, publicación', STOP, 'feed'],
  ['pocas líneas, historia', STOP, 'historia'],
  ['doce líneas, publicación', MANY(12), 'feed'],
  ['doce líneas, historia', MANY(12), 'historia'],
  ['cincuenta líneas, publicación', MANY(50), 'feed'],
  ['cincuenta líneas, historia', MANY(50), 'historia'],
];

describe('pieza de un paradero', () => {
  it.each(CASES)('%s: marca, fuente, nada bajo 34 px, dentro del margen y nada sobre el QR', (_name, card, format) => {
    const { ctx, texts } = fakeCtx();
    const layout = paintShareCard(ctx, card, format);
    const { height, top, bottom } = SHARE_FORMATS[format];
    expect(texts.map((t) => t.text)).toContain(SHARE_TAGLINE);
    expect(texts.some((t) => t.text === `Fuente: ${card.source}.`)).toBe(true);
    const qr = layout.qr;
    expect(qr).toBeDefined();
    if (!qr) return;
    // Cuatro módulos de papel alrededor del QR: ningún texto entra ahí.
    const quiet = (qr.size / qr.modules) * 4;
    for (const t of texts) {
      expect(t.size, t.text).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
      expect(t.y, t.text).toBeGreaterThanOrEqual(top);
      expect(t.y, t.text).toBeLessThanOrEqual(height - bottom);
      expect(t.x + t.w, t.text).toBeLessThanOrEqual(SHARE_WIDTH - 72 + 1);
      const besideQr = t.y < qr.y + qr.size + quiet && t.y + t.size > qr.y - quiet;
      if (besideQr) expect(t.x + t.w, t.text).toBeLessThanOrEqual(qr.x - quiet);
    }
    expect(qr.y).toBeGreaterThanOrEqual(top);
    expect(qr.x + qr.size).toBeLessThanOrEqual(SHARE_WIDTH - 72);
  });

  it('el QR dibujado se lee y lleva a la ficha', () => {
    const { ctx, inkRects } = fakeCtx();
    const { qr } = paintShareCard(ctx, STOP, 'feed');
    if (!qr) throw new Error('sin QR');
    const unit = qr.size / qr.modules;
    // De vuelta a una imagen: 4 px por módulo y 4 módulos de margen blanco.
    const px = 4;
    const side = (qr.modules + 8) * px;
    const data = new Uint8ClampedArray(side * side * 4).fill(255);
    for (const [x, y, w, h] of inkRects) {
      if (x < qr.x || y < qr.y || x >= qr.x + qr.size || y >= qr.y + qr.size) continue;
      const c0 = Math.round((x - qr.x) / unit);
      const r = Math.round((y - qr.y) / unit);
      expect(h).toBe(unit);
      for (let c = c0; c < c0 + Math.round(w / unit); c++) {
        for (let dy = 0; dy < px; dy++) {
          for (let dx = 0; dx < px; dx++) {
            const i = (((r + 4) * px + dy) * side + (c + 4) * px + dx) * 4;
            data[i] = data[i + 1] = data[i + 2] = 0;
          }
        }
      }
    }
    expect(decodeQR({ width: side, height: side, data })).toBe(`https://${STOP.link}`);
  });

  it('módulos enteros y un QR de al menos 220 px en el lienzo', () => {
    // El enlace más largo (una estación) y el corto de un paradero.
    for (const link of ['conce.patagua.dev/?stop=osm-4455930417', 'conce.patagua.dev/?stop=37506']) {
      const { qr } = paintShareCard(fakeCtx().ctx, { ...STOP, link });
      expect(qr && Number.isInteger(qr.size / qr.modules)).toBe(true);
      expect(qr?.size).toBeGreaterThanOrEqual(220);
      expect(shareQrModules(`https://${link}`)).toHaveLength(qr?.modules ?? 0);
    }
  });

  it('pocas líneas: una por renglón, con su destino o «termina aquí»', () => {
    const { ctx, texts } = fakeCtx();
    expect(paintShareCard(ctx, STOP).stopLines).toEqual({ mode: 'rows', shown: 3 });
    const names = texts.map((t) => t.text);
    expect(names).toContain('Destino de ejemplo 1');
    expect(names).toContain('termina aquí');
  });

  it('más líneas: dos columnas con destino y luego solo insignias, con «+N» para las que no caben', () => {
    expect(paintShareCard(fakeCtx().ctx, MANY(12), 'historia').stopLines).toEqual({ mode: 'columns', shown: 12 });
    const { ctx, texts } = fakeCtx();
    const { stopLines } = paintShareCard(ctx, MANY(80), 'feed');
    expect(stopLines?.mode).toBe('badges');
    const more = texts.find((t) => /^\+\d+$/.test(t.text));
    expect(Number(more?.text.slice(1)) + (stopLines?.shown ?? 0)).toBe(80);
    expect(texts.some((t) => t.text.startsWith('Destino'))).toBe(false);
  });

  it('una estación del Biotrén lo dice, sin código', () => {
    const { ctx, texts } = fakeCtx();
    paintShareCard(ctx, { ...STOP, station: true, code: undefined, lines: [{ code: 'L1', color: '#0369a1', name: 'Hualqui ↔ Mercado' }] });
    const names = texts.map((t) => t.text);
    expect(names).toContain('Estación Biotrén');
    expect(names).toContain('Líneas que pasan');
    expect(names).toContain('Hualqui ↔ Mercado');
    expect(names.join(' ')).toContain('próximos trenes');
  });
});

describe('texto alternativo y nombre de archivo del paradero', () => {
  it('dice qué paradero es, qué pasa por ahí y adónde lleva el QR', () => {
    const alt = shareCardAlt(STOP);
    expect(alt).toContain('Paradero 37506, Calle de ejemplo esq. Otra calle de ejemplo.');
    expect(alt).toContain('Recorridos que pasan: 10A a Destino de ejemplo 0; 11A a Destino de ejemplo 1; 30B termina aquí.');
    expect(alt).toContain('Código QR a conce.patagua.dev/?stop=37506.');
    expect(alt).toContain('Fuente: datos de ejemplo.');
    // Con muchas líneas, solo los códigos.
    expect(shareCardAlt(MANY(20))).toContain('Recorridos que pasan: 10A, 11A, 12A');
  });

  it('nombre de archivo con el código, o el nombre de la estación', () => {
    expect(shareCardFileName(STOP, 'feed')).toBe('conce-paradero-37506-feed.png');
    expect(shareCardFileName({ ...STOP, station: true, code: undefined, name: 'Concepción' }, 'historia')).toBe(
      'conce-estacion-concepcion-historia.png',
    );
  });
});
