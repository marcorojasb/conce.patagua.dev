// El video de un rato de un día para redes (src/brand/day-video.ts): las
// micros que vio el GPS moviéndose sobre el mapa base del visor, con el reloj,
// cuántas había en la calle y la curva del rato, en 1080 × 1920 a 30 cuadros
// por segundo (H.264 con ffmpeg), más su portada, un cuadro por hora para
// revisar y los textos para X e Instagram (src/lib/day-story.ts). Nada se
// publica.
//
// La entrada son los recorridos de ese rato (DayTracks, src/lib/day-tracks.ts):
// los arma el recolector con scripts/day-tracks.ts, en su repositorio, que es
// privado, desde su archivo o una copia de su base; no van a este repo.
//
// La cámara empieza con la red entera, se acerca al centro mientras se llenan
// las calles y vuelve a alejarse al final (dayVideoCameras y
// DAY_VIDEO_CAMERA); en esos tramos el mapa base se pide cuadro por cuadro.
// Los nombres de los lugares van donde no tapan las micros (placeMapLabels),
// elegidos una vez para todo el video.
//
// Uso:
//   env -u TRANSAPP_PHONE_ID node --experimental-strip-types scripts/rrss/video.ts --entrada <recorridos.json> [--salida <carpeta>] [--titulo «…»] [--segundos 22] [--sin-video]
//
// --sin-video deja la portada y los cuadros, sin armar el video.

import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createServer } from 'vite';
import type * as DayVideoModule from '../../src/brand/day-video.ts';
import type * as GeographyModule from '../../src/data/share-geography.generated.ts';
import type * as BasemapStyleModule from '../../src/lib/basemap-style.ts';
import type * as DayStoryModule from '../../src/lib/day-story.ts';
import type * as DayTracksModule from '../../src/lib/day-tracks.ts';
import type * as ServiceNoticesModule from '../../src/lib/service-notices.ts';
import type * as SocialPostsModule from '../../src/lib/social-posts.ts';
import { shareMapProjector, type ShareMapView } from '../../src/brand/share-map.ts';
import { openBasemapCamera } from './basemap.ts';
import { registerFonts, ROOT } from './fabrica.ts';

const { values: args } = parseArgs({
  options: {
    entrada: { type: 'string' },
    salida: { type: 'string', default: join(ROOT, 'rrss-salida', 'video') },
    titulo: { type: 'string' },
    segundos: { type: 'string', default: '22' },
    'sin-video': { type: 'boolean', default: false },
  },
});
if (!args.entrada) throw new Error('Falta --entrada <recorridos.json>');

const FPS = 30;
/** Cuánto se queda quieto el primer cuadro (para leer el título) y el último (para leer el resumen), en segundos. */
const HOLD_START_S = 1;
const HOLD_END_S = 3;
/** Cada cuánto se toman las posiciones de las micros para los encuadres, en segundos. */
const CAMERA_STEP_S = 15 * 60;

const out = resolve(args.salida!);
mkdirSync(join(out, 'cuadros'), { recursive: true });
registerFonts();
const vite = await createServer({
  root: ROOT,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const video = (await vite.ssrLoadModule('/src/brand/day-video.ts')) as typeof DayVideoModule;
const tracks = (await vite.ssrLoadModule('/src/lib/day-tracks.ts')) as typeof DayTracksModule;
const story = (await vite.ssrLoadModule('/src/lib/day-story.ts')) as typeof DayStoryModule;
const { GPS_SOURCE, VISOR_SITE } = (await vite.ssrLoadModule('/src/lib/social-posts.ts')) as typeof SocialPostsModule;
const { basemapStyle } = (await vite.ssrLoadModule('/src/lib/basemap-style.ts')) as typeof BasemapStyleModule;
const { SHARE_GEOGRAPHY } = (await vite.ssrLoadModule('/src/data/share-geography.generated.ts')) as typeof GeographyModule;
const { clockLabel } = (await vite.ssrLoadModule('/src/lib/service-notices.ts')) as typeof ServiceNoticesModule;

const data = tracks.parseDayTracks(JSON.parse(readFileSync(resolve(args.entrada), 'utf8')));
const player = tracks.dayPlayer(data);
const span = (data.to - data.from) / 1000;
const series = tracks.microsSeries(player, tracks.DAY_SERIES_STEP_S);
const distinct = tracks.distinctMicros(data);
const { scenes, closing } = story.dayStory(series, data.from, distinct);
const peak = series.reduce((a, b) => (b.micros > a.micros ? b : a), series[0]);
const clock = (t: number): string => clockLabel(data.from + t * 1000);
const title = args.titulo ?? story.dayTitle(data.day, data.dayType, data.from, data.to);
const day = story.dayLabel(data.day);
// Las horas enteras del rato: un cuadro de cada una para revisar.
const hourMarks: number[] = [];
for (let at = Math.ceil(data.from / 3_600_000) * 3_600_000; at <= data.to; at += 3_600_000) hourMarks.push((at - data.from) / 1000);

// Los encuadres: lo que cubren las micros cada 15 min.
const positions: Array<[number, number]> = [];
for (let t = 0; t <= span; t += CAMERA_STEP_S) for (const m of player.at(t)) positions.push(player.position(m));
const layout = video.dayVideoLayout();
const W = video.DAY_VIDEO_WIDTH;
const H = video.DAY_VIDEO_HEIGHT;
const { far, near, focus } = video.dayVideoCameras(positions, layout);
writeFileSync(join(out, 'camara.json'), `${JSON.stringify({ far, near, focus }, null, 2)}\n`);
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
// Dónde va el nombre de cada lugar, elegido una vez con la cámara de lejos y
// las micros de todo el rato: no tapa por donde andan y no salta de un cuadro
// a otro.
const farProject = shareMapProjector(far);
const labelSpots = new Map(
  video
    .placeDayVideoLabels(ctx, SHARE_GEOGRAPHY.places, farProject, layout, { avoid: positions.map((p) => farProject(p)) })
    .map((label) => [label.text, label.spot] as const),
);

const camera = await openBasemapCamera(basemapStyle('light'), { width: far.width, height: far.height, pixelRatio: far.pixelRatio });
const servicesUsed = [...new Set(data.tracks.map((t) => t.service))];
const baseCanvas = createCanvas(W, H);
const baseCtx = baseCanvas.getContext('2d') as unknown as CanvasRenderingContext2D;
let baseKey = '';

/** El fondo con la cámara `view`: el mapa base (se pide solo si la cámara cambió) y la red encima. */
async function backdropFor(view: ShareMapView) {
  const key = `${view.zoom.toFixed(5)}|${view.center[0].toFixed(6)}|${view.center[1].toFixed(6)}`;
  if (key !== baseKey) {
    const jpeg = await camera.render(view.center, view.zoom);
    baseCtx.drawImage((await loadImage(jpeg)) as unknown as CanvasImageSource, 0, 0, W, H);
    const project = shareMapProjector(view);
    video.paintDayVideoNetwork(
      baseCtx,
      servicesUsed.map((key) => player.walkers.get(key)!.points.map((p) => project(p))),
    );
    baseKey = key;
  }
  return { base: baseCanvas as unknown as CanvasImageSource };
}

/** El cuadro a los `t` segundos del rato, con la cámara de esa parte del rato y la frase de su escena (o la que se pida). */
async function paintAt(t: number, phrase = story.sceneAt(scenes, t)) {
  const closeness = video.dayVideoCloseness(t / span);
  const view = video.blendViews(far, near, closeness);
  const project = shareMapProjector(view);
  const micros = player.at(t);
  const dots = micros.map((m) => {
    const [x, y] = project(player.position(m));
    return { x, y, trail: player.trail(m, t).map((p) => project(p)) };
  });
  const labels = video.placeDayVideoLabels(ctx, SHARE_GEOGRAPHY.places, project, layout, { spots: labelSpots });
  const dotSide = video.DAY_VIDEO_DOT.side + (video.DAY_VIDEO_DOT.maxSide - video.DAY_VIDEO_DOT.side) * closeness;
  video.paintDayVideoFrame(
    ctx,
    { title, day, clock: clock(t), micros: micros.length, phrase, series, now: t, dots, dotSide, labels, source: GPS_SOURCE, link: VISOR_SITE },
    await backdropFor(view),
    layout,
  );
}

// Un cuadro por hora entera, para revisar, y la portada en lo más alto de la curva.
for (const t of hourMarks) {
  await paintAt(t);
  writeFileSync(join(out, 'cuadros', `${clock(t).replace(':', '-')}.png`), await canvas.encode('png'));
}
await paintAt(peak.t, closing);
writeFileSync(join(out, 'portada.png'), await canvas.encode('png'));
writeFileSync(join(out, 'portada.jpg'), await canvas.encode('jpeg', 92));

const seconds = Math.max(8, Math.min(40, Number(args.segundos) || 22));
const moving = Math.round(seconds * FPS);
const total = Math.round(HOLD_START_S * FPS) + moving + Math.round(HOLD_END_S * FPS);
if (!args['sin-video']) {
  const ffmpeg = spawn(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'video.mp4')],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const done = new Promise<void>((ok, fail) => ffmpeg.on('close', (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg terminó con ${code}`)))));
  const write = (buffer: Buffer) => new Promise<void>((ok) => (ffmpeg.stdin.write(buffer) ? ok() : ffmpeg.stdin.once('drain', () => ok())));
  const started = Date.now();
  for (let f = 0; f < total; f++) {
    const k = Math.min(Math.max(f - HOLD_START_S * FPS, 0), moving - 1) / (moving - 1);
    await paintAt(k * span, f >= total - HOLD_END_S * FPS ? closing : undefined);
    // El lienzo es opaco: sus píxeles premultiplicados son los mismos RGBA.
    await write(canvas.data());
    if (f % 150 === 0) console.log(`cuadro ${f} de ${total} (${Math.round((Date.now() - started) / 1000)} s)`);
  }
  ffmpeg.stdin.end();
  await done;
}
await camera.close();

// Los textos y el resumen.
const texts = story.dayVideoTexts({ title, day: data.day, from: data.from, to: data.to, story: { scenes, closing } });
writeFileSync(join(out, 'textos.json'), `${JSON.stringify({ title, ...texts, scenes, closing }, null, 2)}\n`);
const cycles = new Map((data.cycles ?? []).map((c) => [c.at, c.vehicles] as const));
writeFileSync(
  join(out, 'resumen.md'),
  [
    `# ${title}: ${day}, ${clock(0)}–${clock(span)}`,
    '',
    `${story.count(distinct)} micros distintas, ${story.count(data.tracks.length)} recorridos, ${Object.keys(data.services).length} servicios. Lo más: ${story.count(peak.micros)} a las ${clock(peak.t)}.`,
    `Video: ${seconds} s de movimiento (${total} cuadros a ${FPS} por segundo con el primero y el último quietos), ${Math.round(span / (moving - 1))} s del día por cuadro.`,
    `Encuadres: de lejos, zoom ${far.zoom.toFixed(2)} con centro ${far.center[1].toFixed(4)}, ${far.center[0].toFixed(4)}; de cerca, zoom ${near.zoom.toFixed(2)} con centro ${near.center[1].toFixed(4)}, ${near.center[0].toFixed(4)}.`,
    '',
    '| Hora | En la calle | Del ciclo de 15 min (recolector) |',
    '| --- | --- | --- |',
    ...series.filter((p) => p.t % 900 === 0).map((p) => `| ${clock(p.t)} | ${p.micros} | ${cycles.get(data.from + p.t * 1000) ?? ''} |`),
    '',
  ].join('\n'),
);
console.log(`Listo en ${out}: ${total} cuadros, lo más ${peak.micros} micros a las ${clock(peak.t)}.`);
await vite.close();
