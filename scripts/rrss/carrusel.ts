// El carrusel de un rato de un día para redes (src/brand/day-carousel.ts):
// cuatro láminas de publicación 4:5 con el rato junto al mismo rato de otro
// día (la portada con el mapa a la hora con más micros, los dos días en mapas
// a la hora en que más se apartan, las micros en la calle y la velocidad de
// cada hora), en PNG y JPEG, más los textos para X e Instagram y el texto
// alternativo de cada lámina (src/lib/day-compare.ts). Nada se publica.
//
// La entrada son los recorridos de los dos ratos (DayTracks,
// src/lib/day-tracks.ts), a las mismas horas de Chile: los arma el
// recolector con scripts/day-tracks.ts, en su repositorio, que es privado,
// desde su archivo o una copia de su base; no van a este repo.
//
// Cada lámina con mapa se dibuja dos veces: primero sin mapa base, para saber
// dónde quedan sus recuadros, y después con el mapa base de ese tamaño, la red
// del día encima y las micros. Los dos mapas de la segunda lámina tienen el
// mismo encuadre (el que cubre las micros de los dos días), así se comparan.
//
// Uso:
//   env -u TRANSAPP_PHONE_ID node --experimental-strip-types scripts/rrss/carrusel.ts --entrada <recorridos.json> --comparar <recorridos del otro día.json> [--salida <carpeta>] [--titulo «…»]

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createServer } from 'vite';
import type * as DayCarouselModule from '../../src/brand/day-carousel.ts';
import type * as DayVideoModule from '../../src/brand/day-video.ts';
import type * as GeographyModule from '../../src/data/share-geography.generated.ts';
import type * as BasemapStyleModule from '../../src/lib/basemap-style.ts';
import type * as DayCompareModule from '../../src/lib/day-compare.ts';
import type * as DayStoryModule from '../../src/lib/day-story.ts';
import type * as DayTracksModule from '../../src/lib/day-tracks.ts';
import type * as ServiceNoticesModule from '../../src/lib/service-notices.ts';
import type * as SocialPostsModule from '../../src/lib/social-posts.ts';
import { fitShareMap, shareMapProjector, type ShareMapView } from '../../src/brand/share-map.ts';
import { openBasemapCamera } from './basemap.ts';
import { registerFonts, ROOT } from './fabrica.ts';

const { values: args } = parseArgs({
  options: {
    entrada: { type: 'string' },
    comparar: { type: 'string' },
    salida: { type: 'string', default: join(ROOT, 'rrss-salida', 'carrusel') },
    titulo: { type: 'string' },
  },
});
if (!args.entrada) throw new Error('Falta --entrada <recorridos.json>');
if (!args.comparar) throw new Error('Falta --comparar <recorridos.json>: el otro día, a las mismas horas');

/** Lo que se deja fuera de cada lado al encuadrar un mapa (las micros más apartadas), como el video de lejos. */
const MAP_TRIM = 0.05;
/** Margen entre lo encuadrado y el borde del recuadro, en px. */
const MAP_PADDING = 24;
/** Margen de los nombres de lugares con el borde del recuadro, en px. */
const LABEL_MARGIN = 16;

const out = resolve(args.salida!);
mkdirSync(out, { recursive: true });
registerFonts();
const vite = await createServer({
  root: ROOT,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const carousel = (await vite.ssrLoadModule('/src/brand/day-carousel.ts')) as typeof DayCarouselModule;
const video = (await vite.ssrLoadModule('/src/brand/day-video.ts')) as typeof DayVideoModule;
const tracks = (await vite.ssrLoadModule('/src/lib/day-tracks.ts')) as typeof DayTracksModule;
const compare = (await vite.ssrLoadModule('/src/lib/day-compare.ts')) as typeof DayCompareModule;
const story = (await vite.ssrLoadModule('/src/lib/day-story.ts')) as typeof DayStoryModule;
const { GPS_SOURCE, VISOR_SITE } = (await vite.ssrLoadModule('/src/lib/social-posts.ts')) as typeof SocialPostsModule;
const { basemapStyle } = (await vite.ssrLoadModule('/src/lib/basemap-style.ts')) as typeof BasemapStyleModule;
const { SHARE_GEOGRAPHY } = (await vite.ssrLoadModule('/src/data/share-geography.generated.ts')) as typeof GeographyModule;
const { clockLabel } = (await vite.ssrLoadModule('/src/lib/service-notices.ts')) as typeof ServiceNoticesModule;

type Player = DayTracksModule.DayPlayer;
type Slide = DayCarouselModule.DayCarouselSlide;
type Rect = { x: number; y: number; w: number; h: number };
type Ctx = CanvasRenderingContext2D;

const load = (path: string): Player => tracks.dayPlayer(tracks.parseDayTracks(JSON.parse(readFileSync(resolve(path), 'utf8'))));
const a = load(args.entrada);
const b = load(args.comparar);
const cmp = compare.compareDays(a, b);
const texts = compare.dayCarouselTexts(cmp, args.titulo);
const span = (cmp.to - cmp.from) / 1000;
const clock = (t: number): string => clockLabel(cmp.from + t * 1000);

const W = carousel.DAY_CAROUSEL_WIDTH;
const H = carousel.DAY_CAROUSEL_HEIGHT;
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d') as unknown as Ctx;

/** El encuadre de un recuadro para unas posiciones: el mismo zoom y densidad que el video. */
const viewFor = (positions: ReadonlyArray<[number, number]>, rect: Rect): ShareMapView =>
  fitShareMap(video.positionsBox(positions, MAP_TRIM), rect.w, rect.h, {
    pixelRatio: video.DAY_VIDEO_MAP_PIXEL_RATIO,
    padding: MAP_PADDING,
    minZoom: 8,
    maxZoom: 14,
  });

/** El fondo del mapa base con un encuadre (sin rótulos: los nombres los pone la lámina). */
async function basemap(view: ShareMapView): Promise<CanvasImageSource> {
  const camera = await openBasemapCamera(basemapStyle('light'), { width: view.width, height: view.height, pixelRatio: view.pixelRatio });
  try {
    return (await loadImage(await camera.render(view.center, view.zoom))) as unknown as CanvasImageSource;
  } finally {
    await camera.close();
  }
}

/** El mapa base de un recuadro con la red de los servicios que anduvieron ese rato encima. */
function mapBase(player: Player, view: ShareMapView, image: CanvasImageSource, rect: Rect, network?: string): CanvasImageSource {
  const base = createCanvas(rect.w, rect.h);
  const baseCtx = base.getContext('2d') as unknown as Ctx;
  baseCtx.drawImage(image, 0, 0, rect.w, rect.h);
  const project = shareMapProjector(view);
  const services = [...new Set(player.data.tracks.map((track) => track.service))];
  video.paintDayVideoNetwork(
    baseCtx,
    services.map((key) => player.walkers.get(key)!.points.map((p) => project(p))),
    network,
  );
  return base as unknown as CanvasImageSource;
}

/** Las micros de un día a los `t` segundos, con su rastro, en px del recuadro. */
function mapDots(player: Player, t: number, view: ShareMapView): DayVideoModule.DayVideoDot[] {
  const project = shareMapProjector(view);
  return player.at(t).map((m) => {
    const [x, y] = project(player.position(m));
    return { x, y, trail: player.trail(m, t).map((p) => project(p)) };
  });
}

/** Los nombres de lugares de un recuadro, donde no tapen las micros `dots`. */
function mapLabels(view: ShareMapView, rect: Rect, dots: ReadonlyArray<DayVideoModule.DayVideoDot>): DayVideoModule.DayVideoLabel[] {
  return video.placeMapLabels(
    ctx,
    SHARE_GEOGRAPHY.places,
    shareMapProjector(view),
    { left: LABEL_MARGIN, top: LABEL_MARGIN, right: rect.w - LABEL_MARGIN, bottom: rect.h - LABEL_MARGIN },
    { avoid: dots.map((d) => [d.x, d.y] as const) },
  );
}

const positionsAt = (player: Player, t: number): Array<[number, number]> => player.at(t).map((m) => player.position(m));
const common = { source: GPS_SOURCE, link: VISOR_SITE };
const [aName, bName] = texts.street.legend;

// 1. La portada: lo más que hubo en la calle y el mapa a esa hora.
const coverDraft: DayCarouselModule.DayCarouselCover = {
  kind: 'portada',
  ...common,
  kicker: texts.cover.kicker,
  title: texts.cover.title,
  micros: cmp.a.peak.micros,
  caption: texts.cover.caption,
};
const [coverRect] = carousel.paintDayCarouselSlide(ctx, coverDraft).maps;
const coverView = viewFor(positionsAt(a, cmp.a.peak.t), coverRect);
const coverDots = mapDots(a, cmp.a.peak.t, coverView);
const cover: Slide = {
  ...coverDraft,
  map: { base: mapBase(a, coverView, await basemap(coverView), coverRect), dots: coverDots, labels: mapLabels(coverView, coverRect, coverDots) },
};

// 2. Los dos días a la hora en que más se apartan, con el mismo encuadre.
const { widest } = cmp;
const mapsDraft: DayCarouselModule.DayCarouselMaps = {
  kind: 'mapas',
  ...common,
  kicker: texts.maps.kicker,
  title: texts.maps.title,
  days: [
    { label: texts.maps.labels[0], micros: widest.a },
    { label: texts.maps.labels[1], micros: widest.b },
  ],
};
const pairRects = carousel.paintDayCarouselSlide(ctx, mapsDraft).maps;
const pairView = viewFor([...positionsAt(a, widest.t), ...positionsAt(b, widest.t)], pairRects[0]);
const pairImage = await basemap(pairView);
const pairDots = [mapDots(a, widest.t, pairView), mapDots(b, widest.t, pairView)] as const;
// Los mismos nombres en los dos mapas, donde no tapen las micros de ninguno de los dos días.
const pairLabels = mapLabels(pairView, pairRects[0], [...pairDots[0], ...pairDots[1]]);
const maps: Slide = {
  ...mapsDraft,
  days: [
    { ...mapsDraft.days[0], map: { base: mapBase(a, pairView, pairImage, pairRects[0]), dots: pairDots[0], labels: pairLabels } },
    {
      ...mapsDraft.days[1],
      map: { base: mapBase(b, pairView, pairImage, pairRects[1], carousel.DAY_CAROUSEL_COLORS.otherNetwork), dots: pairDots[1], labels: pairLabels },
    },
  ],
};

// 3. Las micros en la calle de todo el rato, con las horas enteras rotuladas.
const ticks: Array<{ t: number; label: string }> = [];
for (let at = Math.ceil(cmp.from / 3_600_000) * 3_600_000; at <= cmp.to; at += 3_600_000) ticks.push({ t: (at - cmp.from) / 1000, label: clockLabel(at) });
const street: Slide = {
  kind: 'calle',
  ...common,
  kicker: texts.street.kicker,
  title: texts.street.title,
  legend: texts.street.legend,
  series: cmp.street,
  ticks,
  phrase: texts.street.phrase,
};

// 4. La velocidad de cada hora, con la cifra en la hora que dice la frase.
const speed: Slide = {
  kind: 'velocidad',
  ...common,
  kicker: texts.speed.kicker,
  title: texts.speed.title,
  legend: texts.speed.legend,
  hours: cmp.speed.map((h) => ({ label: clock(h.t), a: h.a, b: h.b })),
  marked: cmp.speedWidest ? cmp.speed.findIndex((h) => h.t === cmp.speedWidest!.t) : undefined,
  phrase: texts.speed.phrase,
};

const slides = [cover, maps, street, speed];
const alts = [texts.cover.alt, texts.maps.alt, texts.street.alt, texts.speed.alt];
for (const [i, slide] of slides.entries()) {
  carousel.paintDayCarouselSlide(ctx, slide);
  writeFileSync(join(out, `lamina-${i + 1}.png`), await canvas.encode('png'));
  writeFileSync(join(out, `lamina-${i + 1}.jpg`), await canvas.encode('jpeg', 92));
}

// Los textos y el resumen.
writeFileSync(
  join(out, 'textos.json'),
  `${JSON.stringify(
    {
      title: texts.title,
      x: texts.x,
      instagram: texts.instagram,
      laminas: slides.map((slide, i) => ({ archivo: `lamina-${i + 1}.jpg`, titulo: slide.title, alt: alts[i] })),
    },
    null,
    2,
  )}\n`,
);
const kmh = (v: number | null) => (v == null ? '' : v.toFixed(1).replace('.', ','));
writeFileSync(
  join(out, 'resumen.md'),
  [
    `# ${texts.title}: ${story.dayLabel(cmp.a.day)} junto al ${story.dayLabel(cmp.b.day).toLowerCase()}, ${clock(0)}–${clock(span)}`,
    '',
    `${aName}: ${story.count(cmp.a.distinct)} micros distintas; lo más, ${story.count(cmp.a.peak.micros)} a las ${clock(cmp.a.peak.t)}.`,
    `${bName}: ${story.count(cmp.b.distinct)} micros distintas; lo más, ${story.count(cmp.b.peak.micros)} a las ${clock(cmp.b.peak.t)}.`,
    `Donde más se apartan: a las ${clock(widest.t)}, ${story.count(widest.a)} y ${story.count(widest.b)}.`,
    `Encuadre de la portada: zoom ${coverView.zoom.toFixed(2)}; de los dos mapas: zoom ${pairView.zoom.toFixed(2)}.`,
    '',
    `| Hora | ${aName} | ${bName} |`,
    '| --- | --- | --- |',
    ...cmp.street.filter((p) => p.t % 900 === 0).map((p) => `| ${clock(p.t)} | ${p.a} | ${p.b} |`),
    '',
    `| Hora | ${aName} (km/h) | ${bName} (km/h) |`,
    '| --- | --- | --- |',
    ...cmp.speed.map((h) => `| ${clock(h.t)}–${clock(h.t + 3600)} | ${kmh(h.a)} | ${kmh(h.b)} |`),
    '',
  ].join('\n'),
);
console.log(`Listo en ${out}: 4 láminas; ${aName} junto al ${bName.toLowerCase()}, ${clock(0)}–${clock(span)}.`);
await vite.close();
