import { describe, expect, it } from 'vitest';
import { paintLineSample, paintStopSymbol, paintTrail, paraderoMarkerStyle, stopMarkerStyle, trailDotDiameter } from '@/components/map/map-paint';
import { asCtx, RecordingContext } from '@/components/map/recording-context.fixtures';
import { stopStyleForZoom } from '@/components/map/route-network-diff';
import { MAP_THEME } from '@/lib/map-theme';
import type { Theme } from '@/types/transport';

const THEMES: Theme[] = ['light', 'dark'];

describe('paradas', () => {
  it('relleno del tema y aro del color de la línea; sin línea, gris neutro', () => {
    for (const theme of THEMES) {
      const style = stopMarkerStyle({ lineColor: '#123456', theme, zoom: 15 });
      expect(style).toEqual({
        radius: 5,
        weight: 2,
        color: '#123456',
        fillColor: MAP_THEME[theme].stopFill,
        fillOpacity: 1,
        opacity: 1,
      });
      expect(stopMarkerStyle({ lineColor: null, theme, zoom: 15 }).color).toBe(MAP_THEME[theme].neutralStop);
    }
  });

  it('atenuada al 0,25 y estación con aro grueso', () => {
    const dim = stopMarkerStyle({ lineColor: '#123456', theme: 'light', zoom: 14, dim: true });
    expect(dim.opacity).toBe(0.25);
    expect(dim.fillOpacity).toBe(0.25);
    expect(stopMarkerStyle({ lineColor: '#123456', theme: 'dark', zoom: 13, station: true })).toMatchObject(
      stopStyleForZoom(13, true),
    );
  });

  it('paradero GTFS: punto gris chico; el elegido, relleno de selección con aro del fondo', () => {
    expect(paraderoMarkerStyle({ selected: false, dim: false, theme: 'light' })).toEqual({
      radius: 3,
      weight: 1,
      color: '#64748b',
      fillColor: '#ffffff',
      fillOpacity: 0.86,
      opacity: 0.9,
    });
    expect(paraderoMarkerStyle({ selected: true, dim: true, theme: 'dark' })).toEqual({
      radius: 6,
      weight: 3,
      color: MAP_THEME.dark.stopFill,
      fillColor: MAP_THEME.dark.selection,
      fillOpacity: 1,
      opacity: 1,
    });
    // La parada de la red a zoom 14 tapa al paradero gris de abajo (sin aro doble).
    const stop = stopStyleForZoom(14);
    const paradero = paraderoMarkerStyle({ selected: false, dim: false, theme: 'light' });
    expect(stop.radius - stop.weight / 2).toBeGreaterThanOrEqual(paradero.radius);
  });

  it('paintStopSymbol pinta como L.CircleMarker: relleno y luego aro', () => {
    const r = new RecordingContext();
    paintStopSymbol(asCtx(r), 10, 10, { lineColor: '#abcdef', theme: 'dark', zoom: 15, station: true });
    expect(r.ops.map((o) => [o.op, o.style])).toEqual([
      ['fill', MAP_THEME.dark.stopFill],
      ['stroke', '#abcdef'],
    ]);
    expect(r.ops[1].width).toBe(3);
    expect(r.ops[0].shapes[0].args.slice(0, 3)).toEqual([10, 10, 7]);
  });
});

describe('muestra de línea', () => {
  it('borde del tema y línea con los anchos y opacidades del trazado', () => {
    for (const theme of THEMES) {
      const r = new RecordingContext();
      paintLineSample(asCtx(r), 4, 16, 4, { lineColor: '#0860ab', theme });
      expect(r.ops).toMatchObject([
        { op: 'stroke', style: MAP_THEME[theme].casing, width: 7, alpha: MAP_THEME[theme].casingAlpha },
        { op: 'stroke', style: '#0860ab', width: 4, alpha: 0.82, dash: [] },
      ]);
    }
  });

  it('sin borde: una sola línea, con su punteado y ancho', () => {
    const r = new RecordingContext();
    paintLineSample(asCtx(r), 4, 16, 4, { lineColor: '#57534e', theme: 'light', casing: false, dash: '4 4', weight: 2.5 });
    expect(r.ops).toMatchObject([{ op: 'stroke', style: '#57534e', width: 2.5, alpha: 1, dash: [4, 4] }]);
  });
});

describe('estela', () => {
  it('guiones del color del filo con borde del color de la línea, más gruesos cuanto más grande la micro', () => {
    const r = new RecordingContext();
    let traced = 0;
    paintTrail(asCtx(r), () => (traced += 1), 4, { dash: '#ffffff', ring: '#0860ab' });
    expect(traced).toBe(1);
    expect(r.ops).toMatchObject([
      { op: 'stroke', style: '#0860ab', width: 7 },
      { op: 'stroke', style: '#ffffff', width: 4 },
    ]);
    // El mismo corte en los dos trazos: el borde rodea cada guion.
    expect(r.ops[0].dash).toEqual(r.ops[1].dash);
    expect(trailDotDiameter(28)).toBeGreaterThan(trailDotDiameter(22));
    expect(trailDotDiameter(10)).toBe(2.5);
  });
});
