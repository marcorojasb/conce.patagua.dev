import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { stopShareCard } from '@/components/stop-share-card';
import type { Route, StopWithRoutes } from '@/types/transport';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

function stopOf(id: string): { stop: StopWithRoutes; lines: Route[] } {
  const stop = routes.STOPS.find((s) => s.id === id);
  if (!stop) throw new Error(`no existe ${id}`);
  return { stop, lines: stop.routes.map((r) => routes.ROUTES_BY_ID.get(r)).filter((r): r is Route => !!r) };
}

describe('stopShareCard', () => {
  it('paradero del GTFS: código, enlace a la ficha, fuente y una fila por sentido con su letrero', () => {
    const { stop, lines } = stopOf('gtfs-stop-42233');
    const card = stopShareCard(stop, lines, false);
    expect(card.code).toBe('42233');
    expect(card.link).toBe('conce.patagua.dev/?stop=gtfs-stop-42233');
    expect(card.source).toMatch(/^GTFS de Transapp del /);
    expect(card.lines.length).toBeGreaterThanOrEqual(lines.length);
    for (const l of card.lines) {
      expect(l.code).toMatch(/^[0-9A-Z]+$/);
      expect(l.destination || l.ends).toBeTruthy();
    }
    const codes = card.lines.filter((l) => !l.ends).map((l) => l.code);
    expect(codes).toEqual([...codes].sort(new Intl.Collator('es', { numeric: true }).compare));
  });

  it('estación del Biotrén: sin código y con el nombre de la línea', () => {
    const { stop, lines } = stopOf('osm-4455930417');
    const card = stopShareCard(stop, lines, true);
    expect(card.station).toBe(true);
    expect(card.code).toBeUndefined();
    expect(card.lines.map((l) => l.code)).toContain('L1');
    expect(card.source).toContain('EFE');
  });

  it('nada de acceso universal ni eléctricas: el programa no lo sabe', () => {
    const { stop, lines } = stopOf('gtfs-stop-37506');
    const text = JSON.stringify(stopShareCard(stop, lines, false)).toLowerCase();
    expect(text).not.toMatch(/accesib|eléctric|electric|\bau\b/);
  });
});
