import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '@/data/biotren.generated';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import { MAP_BOTTOM, MAP_PANELS, MAP_SIZE, MAP_TOP } from '@/data/network-map-layout';
import { NETWORK_MAP } from '@/data/network-map.generated';
import { NETWORK_MAP_CENTRO_STREETS, NETWORK_MAP_ROADS } from '@/data/network-map-roads.generated';
import { SHARE_GEOGRAPHY } from '@/data/share-geography.generated';
import { networkMapParts } from '@/lib/network-map-parts';
import { BRAND_COLORS } from './isotipo';
import { NETWORK_MAP_FILES, networkMapFiles, networkMapScene, networkMapSvg, type MapBox, type NetworkMapSources } from './network-map';
import { WORDMARK_CONCE } from './wordmark';

const timesIn = (svg: string, color: string) => svg.toLowerCase().split(color.toLowerCase()).length - 1;

const sources: NetworkMapSources = { data: NETWORK_MAP, geography: SHARE_GEOGRAPHY, roads: NETWORK_MAP_ROADS, centroStreets: NETWORK_MAP_CENTRO_STREETS };
const svg = networkMapSvg(sources);
const scene = networkMapScene(sources);

describe('plano de la red sobre la ciudad: datos', () => {
  // Juntar los trazados de cada corredor toma unos segundos.
  it('el generado es lo que sale hoy del GTFS (si no: npm run map:build)', { timeout: 120_000 }, () => {
    const parts = networkMapParts(GTFS_BUS_ROUTES.map((r) => ({ code: r.ref, network: r.network, directions: r.directions ?? [] })));
    expect(NETWORK_MAP.urbanRoutes).toBe(parts.urbanRoutes);
    expect(NETWORK_MAP.tubes).toEqual(parts.tubes);
    expect(NETWORK_MAP.interurban).toEqual(parts.interurban);
    expect(NETWORK_MAP.centro).toEqual(parts.centro);
    expect(NETWORK_MAP.biotren.L1.map((s) => s.name)).toEqual([...BIOTREN_L1_STOPS].reverse().map((s) => s.name));
    expect(NETWORK_MAP.biotren.L2.map((s) => s.name)).toEqual([...BIOTREN_L2_STOPS].reverse().map((s) => s.name));
  });

  it('public/plano tiene el SVG de los datos de hoy (si no: npm run map:build)', () => {
    const file = readFileSync(join(process.cwd(), 'public', NETWORK_MAP_FILES.svg), 'utf8');
    expect(file).toBe(svg + '\n');
  });

  it('y también el oscuro', () => {
    const file = readFileSync(join(process.cwd(), 'public', networkMapFiles('dark').svg), 'utf8');
    expect(file).toBe(networkMapSvg(sources, 'dark') + '\n');
  });
});

describe('plano de la red sobre la ciudad: dibujo', () => {
  it('ningún texto bajo 16 puntos (se lee impreso en A1)', () => {
    const sizes = [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(50);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(16);
  });

  it('el oscuro es el mismo dibujo sobre tinta, con la insignia de fondo oscuro', () => {
    const dark = networkMapSvg(sources, 'dark');
    expect(dark).toContain(`<rect width="${MAP_SIZE.width}" height="${MAP_SIZE.height}" fill="${BRAND_COLORS.tinta}"/>`);
    expect(svg).toContain(`<rect width="${MAP_SIZE.width}" height="${MAP_SIZE.height}" fill="${BRAND_COLORS.papel}"/>`);
    // Mismos trazos y rótulos: solo cambian los colores.
    const shapes = (s: string) => s.replace(/(fill|stroke)="[^"]*"/g, '').replace(/<path fill="[^"]*"/g, '<path');
    expect(shapes(dark).length).toBe(shapes(svg).length);
    expect(networkMapScene(sources, 'dark')).toEqual(scene);
    expect(timesIn(dark, BRAND_COLORS.turquesa)).toBe(1);
    expect(timesIn(dark, BRAND_COLORS.turquesaPapel)).toBe(0);
  });

  it('lleva la marca, la fuente y el turquesa solo en la insignia', () => {
    expect(svg).toContain(WORDMARK_CONCE.d);
    expect(svg).toContain('Visor ciudadano');
    expect(svg).toContain('Fuente: GTFS de la app Transapp (copia del ');
    expect(timesIn(svg, BRAND_COLORS.turquesaPapel)).toBe(1);
    expect(timesIn(svg, BRAND_COLORS.turquesa)).toBe(0);
  });

  it('el mapa queda entre el título y el pie', () => {
    for (const s of scene.strokes) {
      if (s.what.endsWith('(centro)')) continue;
      for (const [x, y] of s.points) {
        expect(y, s.what).toBeGreaterThan(MAP_TOP - 40);
        expect(y, s.what).toBeLessThan(MAP_BOTTOM + 40);
        expect(x, s.what).toBeGreaterThan(-40);
        expect(x, s.what).toBeLessThan(MAP_SIZE.width + 40);
      }
    }
  });

  // Un punto de aire entre un rótulo y lo demás. Cada prueba junta todos los choques y los muestra de una vez.
  const PAD = 1;
  const overlaps = (a: MapBox, b: MapBox) => a.x0 < b.x1 + PAD && b.x0 < a.x1 + PAD && a.y0 < b.y1 + PAD && b.y0 < a.y1 + PAD;
  const inset = scene.labels.find((l) => l.text === 'recuadro')!;
  const inside = (l: MapBox) => l.x0 >= inset.x0 && l.x1 <= inset.x1 && l.y0 >= inset.y0 && l.y1 <= inset.y1;
  const labels = scene.labels.filter((l) => l.text !== 'recuadro');
  const show = (text: string) => `«${text.replace(/\n/g, ' ')}»`;

  it('los rótulos no se pisan entre sí ni pisan el recuadro del centro', () => {
    const problems: string[] = [];
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const [a, b] = [labels[i], labels[j]];
        if (a.text !== b.text && overlaps(a, b)) problems.push(`${show(a.text)} pisa ${show(b.text)}`);
      }
      if (!inside(labels[i]) && overlaps(labels[i], inset)) problems.push(`${show(labels[i].text)} pisa el recuadro`);
    }
    expect(problems).toEqual([]);
  });

  // Lo del recuadro se recorta en su marco: lo que queda afuera no se ve.
  const visible = (what: string, [x, y]: readonly [number, number]) => !what.endsWith('(centro)') || (x >= inset.x0 && x <= inset.x1 && y >= inset.y0 && y <= inset.y1);
  const near = (b: MapBox, [x, y]: readonly [number, number], r: number) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1)) < r;
  /** Puntos cada 2 de los trazos que cumplen `keep`, con su radio. */
  const samples = (keep: (what: string) => boolean) =>
    scene.strokes.filter((s) => keep(s.what)).flatMap((s) =>
      s.points.flatMap((b, i) => {
        if (i === 0) return [];
        const a = s.points[i - 1];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
        return Array.from({ length: n + 1 }, (_, k) => ({ what: s.what, r: s.width / 2, at: [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] as [number, number] })).filter((p) => visible(s.what, p.at));
      }),
    );
  const hitsOf = (l: MapBox, pts: ReturnType<typeof samples>) => [...new Set(pts.filter((p) => near(l, p.at, p.r)).map((p) => p.what))];

  it('los rótulos no tapan un disco (lugar o estación) ni el nombre de una calle', () => {
    const problems: string[] = [];
    const streets = samples((w) => w.startsWith('calle '));
    for (const l of labels) {
      for (const d of scene.discs) {
        // El rótulo de un lugar puede tocar su propio disco.
        if (l.text.replace(/\n/g, ' ').toLowerCase().includes(d.what.replace(/ \(centro\)$/, '').toLowerCase())) continue;
        if (near(l, d.at, d.r)) problems.push(`${show(l.text)} tapa el disco de ${d.what}`);
      }
      for (const what of hitsOf(l, streets)) problems.push(`${show(l.text)} pisa el nombre de ${what}`);
    }
    expect(problems).toEqual([]);
  });

  it('los rótulos no pisan el Biotrén ni los interurbanos', () => {
    const problems: string[] = [];
    const lines = samples((w) => w.startsWith('Biotrén') || w.startsWith('interurbano'));
    for (const l of labels) for (const what of hitsOf(l, lines)) problems.push(`${show(l.text)} pisa ${what}`);
    expect(problems).toEqual([]);
  });

  it('los nombres de calle no pisan el Biotrén, los interurbanos ni una estación', () => {
    // Van sobre la calle o, si por ahí va una línea, a su lado.
    const problems: string[] = [];
    const lines = samples((w) => w.startsWith('Biotrén') || w.startsWith('interurbano'));
    for (const street of samples((w) => w.startsWith('calle '))) {
      for (const p of lines) if (Math.hypot(street.at[0] - p.at[0], street.at[1] - p.at[1]) < street.r * 0.9 + p.r) problems.push(`${street.what} pisa ${p.what}`);
      for (const d of scene.discs) if (Math.hypot(street.at[0] - d.at[0], street.at[1] - d.at[1]) < street.r * 0.9 + d.r) problems.push(`${street.what} tapa el disco de ${d.what}`);
    }
    expect([...new Set(problems)]).toEqual([]);
  });

  it('las tarjetas del margen van en una columna, una debajo de la otra y dentro del mapa', () => {
    const panels = [...scene.panels].sort((a, b) => a.box.y0 - b.box.y0);
    expect(panels.map((p) => p.what)).toEqual(['leyenda', 'centro', 'puentes']);
    for (const [i, p] of panels.entries()) {
      expect([p.box.x0, p.box.x1], p.what).toEqual([MAP_PANELS.x0, MAP_PANELS.x1]);
      expect(p.box.y0, p.what).toBeGreaterThanOrEqual(MAP_TOP);
      expect(p.box.y1, p.what).toBeLessThanOrEqual(MAP_BOTTOM);
      if (i > 0) expect(p.box.y0 - panels[i - 1].box.y1, `aire entre ${panels[i - 1].what} y ${p.what}`).toBeGreaterThanOrEqual(MAP_PANELS.gap);
    }
  });

  it('lo que lleva cada tarjeta no se sale de ella ni se pisa (textos medidos, insignias y muestras)', () => {
    const problems: string[] = [];
    const tight = (a: MapBox, b: MapBox) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    for (const { what, box, items } of scene.panels) {
      expect(items.length, what).toBeGreaterThan(0);
      for (const it of items) {
        if (it.x0 < box.x0 + MAP_PANELS.pad - 4 || it.x1 > box.x1 - MAP_PANELS.pad + 4 || it.y0 < box.y0 || it.y1 > box.y1) problems.push(`${show(it.text)} se sale de ${what}`);
      }
      items.forEach((a, i) => {
        for (const b of items.slice(i + 1)) if (a.text !== b.text && tight(a, b)) problems.push(`${show(a.text)} pisa ${show(b.text)} en ${what}`);
      });
    }
    expect(problems).toEqual([]);
  });

  it('la leyenda dice adónde va cada línea del Biotrén y cada red interurbana, entera', () => {
    const legend = scene.panels.find((p) => p.what === 'leyenda')!;
    const said = legend.items.map((i) => i.text.replace(/\n/g, ' ')).join(' | ');
    expect(said).toContain(`${NETWORK_MAP.biotren.L1[0].name} a ${NETWORK_MAP.biotren.L1.at(-1)!.name}`);
    expect(said).toContain(`${NETWORK_MAP.biotren.L2[0].name} a ${NETWORK_MAP.biotren.L2.at(-1)!.name}`);
    for (const net of NETWORK_MAP.interurban) for (const code of net.codes) expect(said, code).toContain(code);
  });
});
