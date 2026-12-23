import { describe, expect, it } from 'vitest';
import {
  paintLineSample,
  paintRechargePoint,
  paintStopSymbol,
  paintTrail,
  paraderoMarkerStyle,
  rechargePointHalf,
  rechargePointStyle,
  stopMarkerStyle,
  trailDotDiameter,
} from '@/components/map/map-paint';
import { asCtx, RecordingContext } from '@/components/map/recording-context.fixtures';
import { stopStyleForZoom } from '@/components/map/route-network-diff';
import { MAP_THEME, RECHARGE_COLOR } from '@/lib/map-theme';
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
      color: '#71717a',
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

describe('comercio de Recarga BusApp', () => {
  it('un cuadrado con el mismo borde neutro: verde lleno si vende la tarjeta, verde claro si solo la recarga', () => {
    for (const theme of THEMES) {
      const sells = rechargePointStyle(true, theme, 16);
      const only = rechargePointStyle(false, theme, 16);
      expect(sells.fillColor).toBe(RECHARGE_COLOR);
      expect(only.fillColor).not.toBe(RECHARGE_COLOR);
      expect(only.fillColor).not.toBe(MAP_THEME[theme].stopFill);
      // La diferencia está en el relleno, no en el tamaño ni el borde (que no es el aro de color de una parada).
      expect(sells.color).toBe(MAP_THEME[theme].sample);
      expect(only.color).toBe(sells.color);
      expect(only.radius).toBe(sells.radius);
    }
  });

  it('crece con el zoom sin saltos y a nivel de calle el toque con el dedo alcanza 24 px o más', () => {
    const zooms = [10, 12, 12.5, 13, 14, 15, 15.75, 16, 18];
    const halves = zooms.map(rechargePointHalf);
    expect(halves).toEqual([...halves].sort((a, b) => a - b));
    expect(rechargePointHalf(10)).toBe(rechargePointHalf(12));
    // Un cuarto de zoom (un cuadro de pellizco) cambia el tamaño a lo más medio píxel.
    for (let z = 11; z < 17; z += 0.25) expect(rechargePointHalf(z + 0.25) - rechargePointHalf(z)).toBeLessThanOrEqual(0.5);
    const style = rechargePointStyle(true, 'light', 16);
    // canvas-hit.ts: medio ancho del borde más 8 px de tolerancia con el dedo.
    expect(2 * (style.radius + style.weight / 2 + 8)).toBeGreaterThanOrEqual(24);
    expect(2 * rechargePointHalf(18)).toBeLessThanOrEqual(14);
  });

  it('se pinta como un cuadrado de esquinas redondeadas, no como un círculo', () => {
    const r = new RecordingContext();
    paintRechargePoint(asCtx(r), 10, 10, rechargePointStyle(true, 'light', 16));
    expect(r.ops.map((o) => o.op)).toEqual(['fill', 'stroke']);
    expect(r.ops[0].shapes.map((s) => s.kind)).toEqual(['line', 'arcTo', 'arcTo', 'arcTo', 'arcTo']);
  });
});
