import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BIOBIO_BRIDGES } from '@/data/biobio-bridges';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '@/data/biotren.generated';
import { BIOTREN_L1_TRACK, BIOTREN_L2_TRACK } from '@/data/biotren-track.generated';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { BOTTOM, DIAGRAM_NODES, DIAGRAM_UNIT, TOP } from '@/data/network-diagram-layout';
import { DIAGRAM_SKELETON } from '@/data/network-diagram-skeleton.generated';
import { NETWORK_DIAGRAM } from '@/data/network-diagram.generated';
import { networkDiagramData } from '@/lib/network-diagram-data';
import { BRAND_COLORS } from './isotipo';
import { POSTER_THEMES } from './network-diagram-files';
import { DIAGRAM_MIN_TEXT, DIAGRAM_VIEWS, diagramFiles, networkDiagramScene, networkDiagramSvg, streetLabel, type DiagramBox, type DiagramView } from './network-diagram';
import { WORDMARK_CONCE } from './wordmark';

const timesIn = (svg: string, color: string) => svg.toLowerCase().split(color.toLowerCase()).length - 1;

const VIEWS = Object.keys(DIAGRAM_VIEWS) as DiagramView[];

describe('plano esquemático de la red: datos', () => {
  it('el generado es lo que sale hoy del GTFS sobre el esqueleto (si no: npm run diagram:build)', () => {
    const data = networkDiagramData({
      skeleton: DIAGRAM_SKELETON,
      routes: GTFS_BUS_ROUTES,
      places: DIAGRAM_NODES,
      biotren: { L1: { track: BIOTREN_L1_TRACK, stops: BIOTREN_L1_STOPS }, L2: { track: BIOTREN_L2_TRACK, stops: BIOTREN_L2_STOPS } },
      source: NETWORK_DIAGRAM.source,
    });
    expect(NETWORK_DIAGRAM).toEqual(data);
  });

  it('las dos líneas del Biotrén llevan todas sus estaciones, de Talcahuano y de Concepción', () => {
    expect(NETWORK_DIAGRAM.biotren.L1.stations.map((s) => s.name)).toEqual([...BIOTREN_L1_STOPS].reverse().map((s) => s.name));
    expect(NETWORK_DIAGRAM.biotren.L2.stations.map((s) => s.name)).toEqual([...BIOTREN_L2_STOPS].reverse().map((s) => s.name));
  });

  it('cada recorrido urbano queda en algún tramo del plano', () => {
    const urban = GTFS_BUS_ROUTES.filter((r) => !r.network?.startsWith('Interurbano')).map((r) => r.ref);
    const drawn = new Set(NETWORK_DIAGRAM.corridors.flatMap((c) => c.codes));
    expect(urban.filter((code) => !drawn.has(code))).toEqual([]);
  });

  it('cada red interurbana termina en un lugar clave', () => {
    for (const net of NETWORK_DIAGRAM.interurban) {
      expect(net.termini.length, net.network).toBeGreaterThan(0);
      expect(net.termini.flatMap((t) => t.codes).sort(), net.network).toEqual([...net.codes].sort());
    }
  });

  it.each(VIEWS.flatMap((view) => POSTER_THEMES.map((theme) => [view, theme] as const)))(
    'public/plano tiene el SVG de los datos de hoy: %s, %s (si no: npm run diagram:build)',
    (view, theme) => {
      const file = readFileSync(join(process.cwd(), 'public', diagramFiles(view, theme).svg), 'utf8');
      expect(file).toBe(networkDiagramSvg(NETWORK_DIAGRAM, view, theme) + '\n');
    },
  );
});

describe('esqueleto del plano (npm run diagram:layout)', () => {
  it('las calles y la vía son de una pieza', () => {
    const adj = new Map<number, number[]>();
    for (const e of DIAGRAM_SKELETON.edges) {
      if (e.kind !== 'road' && e.kind !== 'rail') continue;
      adj.set(e.a, [...(adj.get(e.a) ?? []), e.b]);
      adj.set(e.b, [...(adj.get(e.b) ?? []), e.a]);
    }
    const seen = new Set([adj.keys().next().value!]);
    const stack = [...seen];
    while (stack.length) for (const n of adj.get(stack.pop()!)!) if (!seen.has(n)) seen.add(n) && stack.push(n);
    expect(seen.size).toBe(adj.size);
  });

  it('cada lugar clave (salvo el centro, que es un área) es un nudo', () => {
    const missing = DIAGRAM_NODES.filter((n) => n.id !== 'centro' && DIAGRAM_SKELETON.places[n.id] === undefined).map((n) => n.id);
    expect(missing).toEqual([]);
  });

  it('cada tramo va por la grilla en 8 direcciones, de un nudo al otro', () => {
    for (const [i, e] of DIAGRAM_SKELETON.edges.entries()) {
      expect(e.path[0], `tramo ${i}`).toEqual(DIAGRAM_SKELETON.nodes[e.a]);
      expect(e.path[e.path.length - 1], `tramo ${i}`).toEqual(DIAGRAM_SKELETON.nodes[e.b]);
      for (let k = 1; k < e.path.length; k++) {
        const [dx, dy] = [e.path[k][0] - e.path[k - 1][0], e.path[k][1] - e.path[k - 1][1]];
        expect(dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy), `tramo ${i}, punto ${k}`).toBe(true);
      }
    }
  });
});

describe('nombres de calle', () => {
  it('sin «Avenida» ni «Calle», las autopistas cortas y los puentes sin nombre (los numera la clave)', () => {
    expect(streetLabel('Avenida Pedro de Valdivia')).toBe('Pedro de Valdivia');
    expect(streetLabel('Calle Postdam')).toBe('Postdam');
    expect(streetLabel('Autopista Concepción - Talcahuano')).toBe('Autopista');
    expect(streetLabel('Autopista Concepción - Cabrero')).toBe('Autopista a Cabrero');
    expect(streetLabel('Puente Llacolén')).toBeNull();
    expect(streetLabel('Ruta 160')).toBe('Ruta 160');
  });
});

describe('planos por medio de transporte: cada uno muestra solo lo suyo', () => {
  const whats = (view: DiagramView) => new Set(networkDiagramScene(NETWORK_DIAGRAM, view).strokes.map((s) => s.what.split(' ')[0]));
  it('Biotrén: las dos líneas, sin micros ni interurbanos', () => {
    const w = whats('biotren');
    expect(w.has('Biotrén')).toBe(true);
    for (const other of ['tramo', 'interurbano', 'combinación']) expect(w.has(other), other).toBe(false);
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

  // Las líneas guía, el borde del centro y las combinaciones (de un disco al otro, derecho) van como caen.
  const free = (what: string) => what === 'línea guía' || what === 'borde centro' || what.startsWith('combinación ');
  if (view !== 'biotren') {
    it('cada puente del Biobío lleva su número en el río', () => {
      const marks = scene.discs.filter((d) => d.what.startsWith('puente ')).map((d) => d.what);
      expect(marks.sort()).toEqual(BIOBIO_BRIDGES.map((b) => `puente ${b.name}`).sort());
    });
  }

  it('todos los trazos van a 0, 45 o 90 grados (salvo líneas guía, el borde del centro y las combinaciones)', () => {
    for (const stroke of scene.strokes.filter((s) => !free(s.what))) {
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

  it('ningún nombre de calle ni del agua (girados) pisa una línea, un tramo o un disco', () => {
    const near = (p: readonly number[], a: readonly number[], b: readonly number[]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    const hits: string[] = [];
    for (const label of scene.strokes.filter((s) => s.what.startsWith('rótulo '))) {
      // El cuerpo de la letra, sin los rasgos que suben y bajan.
      const half = label.width * 0.36;
      const [a, b] = label.points;
      const along = Array.from({ length: 21 }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / 20, a[1] + ((b[1] - a[1]) * k) / 20]);
      for (const stroke of scene.strokes) {
        if (stroke === label || stroke.what === 'línea guía') continue;
        const d = Math.min(...stroke.points.slice(1).flatMap((q, i) => along.map((p) => near(p, stroke.points[i], q))));
        if (d < half + stroke.width / 2) hits.push(`${label.what} / ${stroke.what}`);
      }
      for (const disc of scene.discs) if (Math.min(...along.map((p) => Math.hypot(p[0] - disc.at[0], p[1] - disc.at[1]))) < half + disc.r) hits.push(`${label.what} / ${disc.what}`);
    }
    expect(hits).toEqual([]);
  });

  it(`ningún texto bajo ${DIAGRAM_MIN_TEXT} puntos (11 px con el plano a 820 px de ancho)`, () => {
    const sizes = [...networkDiagramSvg(NETWORK_DIAGRAM, view).matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(30);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(DIAGRAM_MIN_TEXT);
  });

  it.each(POSTER_THEMES)('lleva la insignia a color, «Visor ciudadano» y la fuente, y el turquesa solo en la insignia (%s)', (theme) => {
    const svg = networkDiagramSvg(NETWORK_DIAGRAM, view, theme);
    expect(svg).toContain('Visor ciudadano');
    expect(svg).toContain(view === 'biotren' ? 'Fuente: estaciones y vía del Biotrén' : 'Fuente: GTFS de la app Transapp');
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
