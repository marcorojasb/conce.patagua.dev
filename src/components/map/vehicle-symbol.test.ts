import { describe, expect, it } from 'vitest';
import { BRAND_COLORS } from '@/brand/isotipo';
import { asCtx, RecordingContext } from '@/components/map/recording-context.fixtures';
import {
  accessBadgeOrigin,
  BADGE_CONTOUR,
  CODE_MIN_DIAMETER,
  electricBadgeOrigin,
  MINI_DIAMETER,
  paintVehicleSymbol,
  PICTOGRAM_MIN_DIAMETER,
  staleFill,
  traceDrop,
  vehicleDiameterForZoom,
  vehicleSpriteHalf,
  vehicleSymbolRadius,
  type VehicleSymbolOptions,
} from '@/components/map/vehicle-symbol';
import { MAP_THEME } from '@/lib/map-theme';
import { pillRouteColor } from '@/lib/route-colors';
import type { Theme } from '@/types/transport';

const THEMES: Theme[] = ['light', 'dark'];
const DIAMETERS = [MINI_DIAMETER, 14, 18, 22, 28];
const INK = pillRouteColor('#0071ca', 'light');

function paint(o: Partial<VehicleSymbolOptions> & Pick<VehicleSymbolOptions, 'kind'>): RecordingContext {
  const ctx = new RecordingContext();
  paintVehicleSymbol(asCtx(ctx), 20, 20, { stale: false, ink: INK, diameter: 22, bucket: 4, theme: 'light', ...o });
  return ctx;
}

const fills = (r: RecordingContext) => r.ops.filter((o) => o.op === 'fill').map((o) => o.style);
const texts = (r: RecordingContext) => r.ops.filter((o) => o.op === 'fillText');

describe('tamaños', () => {
  it('crece al acercarse: sola de lejos, con el medio a zoom 14 y con el código desde 15', () => {
    expect([10, 12, 13, 14, 15, 19].map(vehicleDiameterForZoom)).toEqual([14, 14, 18, 22, 28, 28]);
    expect(vehicleDiameterForZoom(13)).toBeLessThan(PICTOGRAM_MIN_DIAMETER);
    expect(vehicleDiameterForZoom(14)).toBeGreaterThanOrEqual(PICTOGRAM_MIN_DIAMETER);
    expect(vehicleDiameterForZoom(14)).toBeLessThan(CODE_MIN_DIAMETER);
    expect(vehicleDiameterForZoom(15)).toBeGreaterThanOrEqual(CODE_MIN_DIAMETER);
    expect(MINI_DIAMETER).toBeLessThan(vehicleDiameterForZoom(12));
  });

  it('el sprite contiene la gota con su punta y su contorno', () => {
    for (const d of DIAMETERS) {
      const r = new RecordingContext();
      traceDrop(asCtx(r), 0, 0, d / 2, 4);
      r.stroke();
      const tip = r.ops[0].shapes.find((s) => s.kind === 'arcTo')!;
      expect(vehicleSpriteHalf(d)).toBeGreaterThanOrEqual(Math.hypot(tip.args[0], tip.args[1]) + 0.75);
      expect(vehicleSpriteHalf(d)).toBeGreaterThanOrEqual(vehicleSymbolRadius(d));
    }
  });
});

describe('la punta', () => {
  const tipOf = (bucket: number | null) => {
    const r = new RecordingContext();
    traceDrop(asCtx(r), 50, 50, 10, bucket);
    r.fill();
    return r.ops[0].shapes.find((s) => s.kind === 'arcTo')?.args.slice(0, 2) ?? null;
  };

  it('dice hacia dónde va: al norte con el rumbo 0, al este con el 4 y al sur con el 8', () => {
    const [north, east, south] = [0, 4, 8].map((b) => tipOf(b)!);
    expect(north[0]).toBeCloseTo(50, 6);
    expect(north[1]).toBeLessThan(40);
    expect(east[0]).toBeGreaterThan(60);
    expect(east[1]).toBeCloseTo(50, 6);
    expect(south[1]).toBeGreaterThan(60);
  });

  it('sin rumbo no hay punta: un disco', () => {
    expect(tipOf(null)).toBeNull();
  });
});

describe('estados: se distinguen sin color', () => {
  it('con GPS: llena del color de su insignia, con su filo y ninguna marca', () => {
    for (const theme of THEMES) {
      const ink = pillRouteColor('#0071ca', theme);
      const edge = theme === 'dark' ? BRAND_COLORS.tinta : BRAND_COLORS.papel;
      const r = paint({ kind: 'gps', theme, ink, diameter: 18 });
      expect(fills(r)).toEqual([edge, ink]);
      expect(r.ops[0]).toMatchObject({ op: 'stroke', style: BADGE_CONTOUR });
    }
  });

  it('estimada: hueca, la superficie del tema dentro de un borde de su color', () => {
    for (const theme of THEMES) {
      const r = paint({ kind: 'estimate', theme, diameter: 18 });
      expect(fills(r).slice(1)).toEqual([INK, MAP_THEME[theme].surface]);
      const [outer, inner] = r.ops.filter((o) => o.op === 'fill').slice(1).map((o) => o.shapes.find((s) => s.kind === 'arc')!.args[2]);
      // El borde se ve también en la más chica.
      expect(outer - inner).toBeGreaterThanOrEqual(1.25);
    }
  });

  it('GPS viejo: desteñida y opaca, con un punto ámbar', () => {
    for (const theme of THEMES) {
      const r = paint({ kind: 'gps', stale: true, theme, diameter: 18 });
      expect(fills(r)).toContain(staleFill(INK, theme));
      expect(fills(r).at(-1)).toBe(MAP_THEME[theme].stale);
      expect(r.ops.every((o) => o.alpha === 1)).toBe(true);
      expect(fills(paint({ kind: 'gps', theme }))).not.toContain(MAP_THEME[theme].stale);
      // Una estimada no tiene dato viejo.
      expect(fills(paint({ kind: 'estimate', stale: true, theme }))).not.toContain(MAP_THEME[theme].stale);
    }
  });
});

describe('el código', () => {
  it('va adentro desde Ø26, al centro y con la letra de la insignia; más chica, no', () => {
    const [text] = texts(paint({ kind: 'gps', diameter: 28, code: '30E' }));
    expect(text).toMatchObject({ text: '30E', style: BRAND_COLORS.papel });
    expect(text.font).toContain('"Roboto Condensed"');
    expect(texts(paint({ kind: 'gps', diameter: 22, code: '30E' }))).toEqual([]);
  });

  it('hueca o desteñida, va del color de la línea', () => {
    expect(texts(paint({ kind: 'estimate', diameter: 28, code: '30E' }))[0].style).toBe(INK);
    expect(texts(paint({ kind: 'gps', stale: true, diameter: 28, code: '30E' }))[0].style).toBe(INK);
  });
});

describe('acceso universal y eléctrica', () => {
  it('van en la esquina de arriba, al lado contrario de la punta', () => {
    for (const d of DIAMETERS) {
      const right = accessBadgeOrigin(0, 0, d, 12);
      expect(right.x + right.size / 2).toBeGreaterThan(0);
      for (const northEast of [1, 2, 3]) {
        const left = accessBadgeOrigin(0, 0, d, northEast);
        expect(left.x + left.size / 2).toBeLessThan(0);
        expect(left.y).toBe(right.y);
      }
    }
  });

  it('el rayo va solo en esa esquina o, con el otro, encima y a 1 px', () => {
    for (const d of DIAMETERS) {
      for (const bucket of [null, 2, 9]) {
        const access = accessBadgeOrigin(0, 0, d, bucket);
        expect(electricBadgeOrigin(0, 0, d, false, bucket)).toEqual(access);
        const stacked = electricBadgeOrigin(0, 0, d, true, bucket);
        expect(stacked).toMatchObject({ x: access.x, size: access.size });
        expect(stacked.y + stacked.size + 1).toBe(access.y);
      }
    }
  });
});
