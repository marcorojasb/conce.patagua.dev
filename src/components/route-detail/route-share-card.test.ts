import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { paintLinkPreview, paintShareCard, SHARE_MAP_COLORS, SHARE_MIN_TEXT } from '@/brand/share-card';
import { SHARE_GEOGRAPHY } from '@/data/share-geography.generated';
import { BASEMAP_PALETTE } from '@/lib/basemap-style';
import { routeLinkAliases, routeLinkPreview, routeShareCard } from '@/components/route-detail/route-share-card';
import { routeCodeKey, routePillCode } from '@/lib/route-labels';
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
    // Los extremos se rotulan como los letreros: de dónde sale y adónde va el sentido dibujado.
    expect(card.ends).toEqual([card.directions[1].headsign, card.directions[0].headsign]);
    expect(card.facts.map((f) => f.label)).toEqual(['Tarifa adulto', 'Paraderos', 'Largo']);
    expect(card.facts[0].value).toBe('$580');
    expect(card.source).toMatch(/^GTFS de Transapp del \d{1,2} [a-z]{3} \d{4}; tarifa urbana del 23 feb 2025\.$/);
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

  it('con el mapa, toda línea cabe en la geografía, y la fuente lo cita entera', () => {
    for (const route of routes.ROUTES) {
      for (const format of ['feed', 'historia'] as const) {
        const { ctx, texts } = fakeCtx();
        const layout = paintShareCard(ctx, { ...routeShareCard(route, NOW), geography: SHARE_GEOGRAPHY }, format);
        expect(layout.map?.geography, `${route.code} ${format}`).toBe(true);
        const footer = texts.slice(texts.findIndex((t) => t.text.startsWith('Fuente: '))).slice(0, 2).map((t) => t.text).join(' ');
        expect(footer, `${route.code} ${format}`).toMatch(/mapa © OpenStreetMap\.$/);
      }
    }
  });
});

describe('vista previa del enlace de un recorrido', () => {
  it('título, descripción con sentidos y cifras, y texto alternativo', () => {
    const preview = routeLinkPreview(routeOf('30QE'), NOW);
    expect(preview.key).toBe('30QE');
    expect(preview.title).toBe(`Línea ${routePillCode(routeOf('30QE'))} Ruta Las Playas · ${preview.card.name}`);
    expect(preview.description).toMatch(/^30[QE] hacia [^;]+; 30[QE] hacia .+\. Tarifa adulto: \$580 · Paraderos: \d+ · Largo: [\d,]+ km\. /);
    expect(preview.alt).toContain(preview.title);
    // La imagen no dibuja la tarifa: la fuente cita solo el trazado.
    expect(preview.card.source).toMatch(/^GTFS de Transapp del \d{1,2} [a-z]{3} \d{4}\.$/);
    expect(routeLinkPreview(routeOf('L1'), NOW).title).toMatch(/^Biotrén L1 · /);
    expect(routeLinkPreview(routeOf('L1'), NOW).description).toMatch(/^Hacia .+ y hacia .+\. /);
  });

  it('toda línea: clave única, mapa dentro de la geografía, fuente entera y nada bajo 34 px', () => {
    const keys = new Set<string>();
    for (const route of routes.ROUTES) {
      const preview = routeLinkPreview(route, NOW);
      expect(keys.has(preview.key), route.code).toBe(false);
      keys.add(preview.key);
      const { ctx, texts } = fakeCtx();
      const layout = paintLinkPreview(ctx, { ...preview.card, geography: SHARE_GEOGRAPHY });
      expect(layout.map?.geography, route.code).toBe(true);
      const footer = texts.slice(texts.findIndex((t) => t.text.startsWith('Fuente: '))).slice(0, 2).map((t) => t.text).join(' ');
      expect(footer, route.code).toMatch(/mapa © OpenStreetMap\.$/);
      expect(Math.min(...texts.map((t) => t.size)), route.code).toBeGreaterThanOrEqual(SHARE_MIN_TEXT);
    }
  });

  it('cada alias lleva al mismo recorrido que findRoute', () => {
    const aliases = routeLinkAliases(routes.ROUTES);
    for (const [ref, key] of Object.entries(aliases)) {
      const match = routes.findRoute(ref);
      expect(match && routeCodeKey(match.route.code), ref).toBe(key);
    }
    expect(aliases['201AU']).toBeUndefined();
    expect(aliases[routeCodeKey('201-AU')]).toBe('201');
    expect(aliases['30Q']).toBe('30QE');
  });
});

describe('colores del mapa de la pieza', () => {
  it('son los del mapa base claro', () => {
    const light = BASEMAP_PALETTE.light;
    expect(SHARE_MAP_COLORS).toEqual({
      land: light.land,
      water: light.water,
      waterLabel: light.waterLabel,
      boundary: light.boundary,
      place: light.place,
      suburb: light.suburb,
    });
  });
});
