import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { paintShareCard, SHARE_MIN_TEXT } from '@/brand/share-card';
import { routeShareCard } from '@/components/route-detail/route-share-card';
import { routePillCode } from '@/lib/route-labels';
import type { Route } from '@/types/transport';

const NOW = new Date('2026-12-05T15:00:00-03:00');

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
  (globalThis as { Path2D?: unknown }).Path2D ??= class {};
});

function routeOf(code: string): Route {
  const match = routes.findRoute(code);
  if (!match) throw new Error(`no existe ${code}`);
  return match.route;
}

/** Contexto 2D de mentira que anota los textos con su cuerpo. */
function fakeCtx() {
  const texts: Array<{ text: string; size: number }> = [];
  const state: Record<string, unknown> = { font: '10px sans-serif' };
  const size = () => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 0);
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop === 'fillText') return (text: string) => texts.push({ text, size: size() });
      if (prop === 'measureText') return (text: string) => ({ width: text.length * size() * 0.55 });
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

describe('routeShareCard', () => {
  it('micro urbana: insignia del visor, dos sentidos, trazado, tarifa y fuente del GTFS', () => {
    const route = routeOf('30QE');
    const card = routeShareCard(route, NOW);
    expect(card.line.code).toBe(routePillCode(route));
    expect(card.directions).toHaveLength(2);
    expect(card.path?.length).toBeGreaterThan(1);
    expect(card.ends?.[0]).toBeTruthy();
    expect(card.facts.map((f) => f.label)).toEqual(['Tarifa adulto', 'Paraderos', 'Largo']);
    expect(card.facts[0].value).toBe('$580');
    expect(card.source).toMatch(/^GTFS oficial de la DTPR, programa del \d{2}-\d{2}-\d{4}; tarifa urbana vigente desde el 23-02-2025\.$/);
    expect(card.link).toBe('conce.patagua.dev/?route=30QE');
  });

  it('Biotrén: estaciones y la fuente de EFE', () => {
    const card = routeShareCard(routeOf('L1'), NOW);
    expect(card.facts.some((f) => f.label === 'Estaciones')).toBe(true);
    expect(card.source).toContain('EFE');
  });

  it('la 201 cita su tarifa licitada', () => {
    expect(routeShareCard(routeOf('201'), NOW).source).toContain('ELC0007');
  });

  it('sin tarifa única no inventa una', () => {
    const lota = routes.ROUTES.find((r) => r.network === 'Interurbano Lota');
    expect(lota).toBeDefined();
    const card = routeShareCard(lota as Route, NOW);
    expect(card.facts.some((f) => f.label === 'Tarifa adulto')).toBe(false);
    expect(card.source).not.toContain('tarifa');
  });

  it('toda línea se dibuja con marca, fuente y nada bajo 34 px', () => {
    for (const route of routes.ROUTES) {
      const { ctx, texts } = fakeCtx();
      paintShareCard(ctx, routeShareCard(route, NOW));
      expect(texts.some((t) => t.text.startsWith('Fuente: ')), route.code).toBe(true);
      expect(Math.min(...texts.map((t) => t.size)), route.code).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
    }
  });
});
