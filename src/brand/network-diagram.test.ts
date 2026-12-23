import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '@/data/biotren.generated';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { BIOTREN_STATIONS, BOTTOM, DIAGRAM_NODES, DIAGRAM_UNIT, STREET_LABELS, TOP } from '@/data/network-diagram-layout';
import { NETWORK_DIAGRAM } from '@/data/network-diagram.generated';
import { diagramInterchanges, networkDiagramParts } from '@/lib/network-diagram-edges';
import { BRAND_COLORS } from './isotipo';
import { POSTER_THEMES } from './network-diagram-files';
import { DIAGRAM_MIN_TEXT, DIAGRAM_VIEWS, diagramFiles, networkDiagramScene, networkDiagramSvg, type DiagramBox, type DiagramView } from './network-diagram';
import { WORDMARK_CONCE } from './wordmark';

const timesIn = (svg: string, color: string) => svg.toLowerCase().split(color.toLowerCase()).length - 1;

const VIEWS = Object.keys(DIAGRAM_VIEWS) as DiagramView[];

describe('plano esquemático de la red: datos', () => {
  it('el generado es lo que sale hoy del GTFS (si no: npm run diagram:build)', () => {
    const routes = GTFS_BUS_ROUTES.map((r) => ({ code: r.ref, network: r.network, directions: r.directions ?? [] }));
    const parts = networkDiagramParts(routes, DIAGRAM_NODES, { center: 'centro' });
    const stations = [...BIOTREN_L1_STOPS, ...BIOTREN_L2_STOPS].map((s) => ({ name: s.name, at: [s.lat, s.lng] as const }));
    expect(NETWORK_DIAGRAM.corridors).toEqual(parts.corridors);
    expect(NETWORK_DIAGRAM.interurban).toEqual(parts.interurban);
    expect(NETWORK_DIAGRAM.interchanges).toEqual(diagramInterchanges(routes, DIAGRAM_NODES, stations));
    expect(NETWORK_DIAGRAM.urbanRoutes).toBe(parts.urbanRoutes);
    expect(NETWORK_DIAGRAM.biotren.L1).toEqual([...BIOTREN_L1_STOPS].reverse().map((s) => s.name));
    expect(NETWORK_DIAGRAM.biotren.L2).toEqual([...BIOTREN_L2_STOPS].reverse().map((s) => s.name));
  });

  it('todas las estaciones del Biotrén tienen lugar en el plano', () => {
    for (const name of [...NETWORK_DIAGRAM.biotren.L1, ...NETWORK_DIAGRAM.biotren.L2]) expect(BIOTREN_STATIONS[name], name).toBeDefined();
  });

  it.each(VIEWS.flatMap((view) => POSTER_THEMES.map((theme) => [view, theme] as const)))(
    'public/plano tiene el SVG de los datos de hoy: %s, %s (si no: npm run diagram:build)',
    (view, theme) => {
      const file = readFileSync(join(process.cwd(), 'public', diagramFiles(view, theme).svg), 'utf8');
      expect(file).toBe(networkDiagramSvg(NETWORK_DIAGRAM, view, theme) + '\n');
    },
  );
});

describe('planos por medio de transporte: cada uno muestra solo lo suyo', () => {
  const whats = (view: DiagramView) => new Set(networkDiagramScene(NETWORK_DIAGRAM, view).strokes.map((s) => s.what.split(' ')[0]));
  it('Biotrén: las dos líneas, sin micros ni interurbanos', () => {
    const w = whats('biotren');
    expect(w.has('Biotrén')).toBe(true);
    for (const other of ['tramo', 'interurbano', 'combinación', 'rótulo']) expect(w.has(other), other).toBe(false);
  });
  it('micros urbanas: los tramos, sin Biotrén ni interurbanos', () => {
    const w = whats('urbanos');
    expect(w.has('tramo')).toBe(true);
    for (const other of ['Biotrén', 'interurbano', 'combinación']) expect(w.has(other), other).toBe(false);
  });
  it('interurbanos: sus líneas, sin Biotrén ni micros urbanas', () => {
    const w = whats('interurbanos');
    expect(w.has('interurbano')).toBe(true);
    for (const other of ['Biotrén', 'tramo', 'combinación']) expect(w.has(other), other).toBe(false);
  });
});

describe.each(VIEWS)('plano esquemático (%s): dibujo', (view) => {
  const scene = networkDiagramScene(NETWORK_DIAGRAM, view);

  it('todos los trazos van a 0, 45 o 90 grados', () => {
    for (const stroke of scene.strokes) {
      for (let i = 1; i < stroke.points.length; i++) {
        const [dx, dy] = [stroke.points[i][0] - stroke.points[i - 1][0], stroke.points[i][1] - stroke.points[i - 1][1]];
        const octilinear = Math.abs(dx) < 0.01 || Math.abs(dy) < 0.01 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.01;
        expect(octilinear, `${stroke.what}, segmento ${i}: ${dx.toFixed(2)}, ${dy.toFixed(2)}`).toBe(true);
      }
    }
  });

  it('el mapa queda entre el título y el pie', () => {
    const [top, bottom] = [TOP * DIAGRAM_UNIT, BOTTOM * DIAGRAM_UNIT];
    for (const stroke of scene.strokes) for (const [, y] of stroke.points) expect(y, stroke.what).toBeGreaterThan(top);
    for (const stroke of scene.strokes) for (const [, y] of stroke.points) expect(y, stroke.what).toBeLessThan(bottom);
    for (const label of scene.labels) expect(label.y1, label.text).toBeLessThan(bottom);
    expect(scene.legendBottom).toBeLessThan(bottom);
  });

  // Dos puntos de aire entre un rótulo y lo demás.
  const PAD = 2;
  const overlaps = (a: DiagramBox, b: DiagramBox) => a.x0 < b.x1 + PAD && b.x0 < a.x1 + PAD && a.y0 < b.y1 + PAD && b.y0 < a.y1 + PAD;

  it('ningún rótulo pisa a otro', () => {
    const hits: string[] = [];
    scene.labels.forEach((a, i) => {
      for (const b of scene.labels.slice(i + 1)) if (a.text !== b.text && overlaps(a, b)) hits.push(`${a.text} / ${b.text}`);
    });
    expect(hits).toEqual([]);
  });

  it('ningún rótulo pisa una línea, un tramo ni un disco', () => {
    const hits: string[] = [];
    for (const label of scene.labels) {
      for (const stroke of scene.strokes) {
        const r = stroke.width / 2;
        const box = { ...label, x0: label.x0 - r, y0: label.y0 - r, x1: label.x1 + r, y1: label.y1 + r };
        for (let i = 1; i < stroke.points.length; i++) {
          const [p, q] = [stroke.points[i - 1], stroke.points[i]];
          const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2);
          const touches = Array.from({ length: steps + 1 }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / steps, p[1] + ((q[1] - p[1]) * k) / steps]).some(
            ([x, y]) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1,
          );
          if (touches) {
            hits.push(`${label.text} / ${stroke.what}`);
            break;
          }
        }
      }
      for (const disc of scene.discs) {
        const [x, y] = disc.at;
        if (x + disc.r > label.x0 && x - disc.r < label.x1 && y + disc.r > label.y0 && y - disc.r < label.y1) hits.push(`${label.text} / ${disc.what}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('ningún nombre de calle pisa otra línea, tramo o disco que el suyo', () => {
    // Distancia entre dos segmentos (0 si se cruzan).
    const near = (p: number[], a: number[], b: number[]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    const side = (o: number[], p: number[], q: number[]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
    const gap = (a: number[], b: number[], c: number[], d: number[]) =>
      side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0 ? 0 : Math.min(near(a, c, d), near(b, c, d), near(c, a, b), near(d, a, b));
    // Dos segmentos sobre la misma recta que se traslapan.
    const shareSegment = (a: number[], b: number[], c: number[], d: number[]) => {
      if (Math.abs(side(a, b, c)) > 0.01 || Math.abs(side(a, b, d)) > 0.01) return false;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len = dx * dx + dy * dy;
      const t = (p: number[]) => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len;
      return Math.max(t(c), t(d)) > 0.01 && Math.min(t(c), t(d)) < 0.99;
    };
    const hits: string[] = [];
    for (const { edge, text } of STREET_LABELS) {
      // Cada plano nombra solo las calles de lo que dibuja.
      const label = scene.strokes.find((s) => s.what === `rótulo ${text}`);
      if (view === 'red') expect(label, text).toBeDefined();
      if (!label) continue;
      const [a, b] = label.points;
      // Otro tramo que va por la misma calle (el mismo tubo) no cuenta.
      const own = scene.strokes.filter((s) => s.what === `tramo ${edge}`);
      const sameStreet = (stroke: (typeof scene.strokes)[number]) =>
        stroke.what.startsWith('tramo ') &&
        stroke.points.slice(1).some((q, i) => own.some((o) => o.points.slice(1).some((v, j) => shareSegment(stroke.points[i], q, o.points[j], v))));
      for (const stroke of scene.strokes) {
        if (stroke === label || stroke.what === `tramo ${edge}` || sameStreet(stroke)) continue;
        const d = Math.min(...stroke.points.slice(1).map((q, i) => gap(a, b, stroke.points[i], q)));
        if (d < (label.width + stroke.width) / 2 + PAD) hits.push(`${text} / ${stroke.what}`);
      }
      for (const disc of scene.discs) if (near(disc.at, a, b) < label.width / 2 + disc.r + PAD) hits.push(`${text} / ${disc.what}`);
    }
    expect(hits).toEqual([]);
  });

  it(`ningún texto bajo ${DIAGRAM_MIN_TEXT} puntos (11 px con el plano a 820 px de ancho)`, () => {
    const sizes = [...networkDiagramSvg(NETWORK_DIAGRAM, view).matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(50);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(DIAGRAM_MIN_TEXT);
  });

  it.each(POSTER_THEMES)('lleva la insignia a color, «Visor ciudadano» y la fuente, y el turquesa solo en la insignia (%s)', (theme) => {
    const svg = networkDiagramSvg(NETWORK_DIAGRAM, view, theme);
    expect(svg).toContain('Visor ciudadano');
    expect(svg).toContain(view === 'biotren' ? 'Fuente: estaciones del Biotrén' : 'Fuente: GTFS de la app Transapp');
    expect(svg).toContain('OpenStreetMap');
    expect(svg).toContain(WORDMARK_CONCE.d);
    // El bloque de la insignia es la única forma turquesa: la del fondo de cada tema, y la otra nunca.
    const [own, other] = theme === 'dark' ? [BRAND_COLORS.turquesa, BRAND_COLORS.turquesaPapel] : [BRAND_COLORS.turquesaPapel, BRAND_COLORS.turquesa];
    expect(timesIn(svg, own)).toBe(1);
    expect(timesIn(svg, other)).toBe(0);
  });

  it('el oscuro es el mismo dibujo que el de papel, con otros colores', () => {
    const shape = (svg: string) => svg.replace(/#[0-9a-f]{3,8}\b/gi, '#');
    expect(shape(networkDiagramSvg(NETWORK_DIAGRAM, view, 'dark'))).toBe(shape(networkDiagramSvg(NETWORK_DIAGRAM, view)));
  });
});
