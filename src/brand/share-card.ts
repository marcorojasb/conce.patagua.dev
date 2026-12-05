// Piezas para compartir en redes (manual: /wiki/sistema-grafico-piezas): la
// pieza de una línea y el aviso, dibujadas en un lienzo de 1080 px de ancho
// con la marca, la letra y los colores del visor. Lo que toda pieza cumple, y
// prueba share-card.test.ts: el logotipo y «Visor ciudadano · no oficial»
// arriba, la fuente abajo (sin fuente no se dibuja), y ningún texto bajo
// 34 px, unos 11 px cuando un teléfono la muestra a 360 px de ancho. El texto
// que no cabe se corta con «…»; nunca se achica.
//
// Sin datos GTFS: quien llama pasa el código, el color de la insignia
// (pillRouteColor en claro) y el trazado.

import { readableTextOn } from '../lib/utils.ts';
import { BRAND_COLORS } from './isotipo.ts';
import { isotipoParts, logotipoLayout } from './logo.ts';
import { PICTOGRAM_GRID, PICTOGRAM_STROKE, PICTOGRAMS, type PictogramId } from './pictograms.ts';
import { WORDMARK_CONCE } from './wordmark.ts';

export type ShareFormat = 'feed' | 'historia';

export const SHARE_WIDTH = 1080;

/** Alto y margen seguro de cada formato. Las historias tapan arriba (la cuenta) y abajo (responder). */
export const SHARE_FORMATS: Record<ShareFormat, { height: number; label: string; top: number; bottom: number }> = {
  feed: { height: 1350, label: 'Publicación 4:5', top: 72, bottom: 72 },
  historia: { height: 1920, label: 'Historia 9:16', top: 250, bottom: 320 },
};

/** Texto más chico de una pieza, en px del lienzo de 1080. */
export const SHARE_MIN_TEXT = 34;
export const SHARE_DISCLAIMER = 'Visor ciudadano · no oficial';
/** Filas de insignias en un aviso; el resto se cuenta en «+N». */
const MAX_BADGE_ROWS = 2;

export interface ShareLine {
  code: string;
  /** Fondo de la insignia: el color de la píldora del visor en tema claro. */
  color: string;
}

export interface LineShareCard {
  kind: 'linea';
  line: ShareLine;
  /** Nombre del recorrido («Hualpén – Lirquén»). */
  name: string;
  /** Un renglón por sentido: código de la variante y destino. */
  directions: Array<{ code: string; headsign: string }>;
  /** Trazado de un sentido, [lat, lng]. */
  path?: ReadonlyArray<readonly [number, number]>;
  /** Nombres del primer y del último paradero de ese trazado. */
  ends?: readonly [string, string];
  /** Hasta tres cifras. */
  facts: Array<{ label: string; value: string }>;
  link: string;
  /** De dónde sale cada dato (se antepone «Fuente:»). */
  source: string;
}

export interface NoticeShareCard {
  kind: 'aviso';
  /** Fecha del aviso para leer («5 dic 2026»). */
  date: string;
  lines: ShareLine[];
  title: string;
  /** Párrafos separados por saltos de línea. */
  body: string;
  /** Desde y hasta cuándo, en palabras. */
  when?: string;
  link?: string;
  source: string;
}

export type ShareCard = LineShareCard | NoticeShareCard;

const W = SHARE_WIDTH;
const PAD = 72;
const SANS = 'Inter, ui-sans-serif, system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const INK = BRAND_COLORS.tinta;
const PAPER = BRAND_COLORS.papel;
const MUTED = BRAND_COLORS.dominio;
/** zinc 100 y 200: fondo de cifras y trazado, y la raya sobre la fuente. */
const PANEL = '#f4f4f5';
const RULE = '#e4e4e7';

type Ctx = CanvasRenderingContext2D;

function setFont(ctx: Ctx, size: number, weight: number, family = SANS): void {
  ctx.font = `${weight} ${size}px ${family}`;
}

function ellipsize(measure: (s: string) => number, text: string, maxWidth: number): string {
  if (measure(text) <= maxWidth) return text;
  let s = text;
  while (s.length > 0 && measure(`${s}…`) > maxWidth) s = s.slice(0, -1).trimEnd();
  return `${s}…`;
}

/** Corta `text` en renglones de `maxWidth` como mucho; si sobran, el último termina en «…». */
export function wrapLines(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] {
  if (maxLines < 1) return [];
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      const next = current ? `${current} ${word}` : word;
      if (!current || measure(next) <= maxWidth) current = next;
      else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = ellipsize(measure, `${kept[maxLines - 1]} ${lines[maxLines]}`, maxWidth);
    if (!kept[maxLines - 1].endsWith('…')) kept[maxLines - 1] += '…';
    return kept.map((l) => ellipsize(measure, l, maxWidth));
  }
  return lines.map((l) => ellipsize(measure, l, maxWidth));
}

function fillLines(ctx: Ctx, lines: string[], x: number, y: number, lineHeight: number): number {
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  return lines.length * lineHeight;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Logotipo corto a color sobre papel, `height` px de alto. Devuelve el ancho. */
function paintLogotipo(ctx: Ctx, x: number, y: number, height: number): number {
  const l = logotipoLayout({ tone: 'color', domain: false });
  const k = height / l.height;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.translate(0, -l.top);
  ctx.save();
  ctx.translate(l.iso.x, l.iso.y);
  ctx.scale(l.iso.scale, l.iso.scale);
  for (const part of isotipoParts('color', l.negative)) {
    ctx.fillStyle = part.fill;
    ctx.fill(new Path2D(part.d));
  }
  ctx.restore();
  ctx.translate(l.textX, 0);
  ctx.fillStyle = l.ink;
  ctx.fill(new Path2D(WORDMARK_CONCE.d));
  ctx.restore();
  return l.width * k;
}

function paintPictogram(ctx: Ctx, id: PictogramId, x: number, y: number, size: number, color: string): void {
  const p = PICTOGRAMS[id];
  const k = size / PICTOGRAM_GRID;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  if (p.fill) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(p.fill), 'evenodd');
  }
  if (p.stroke) {
    ctx.strokeStyle = color;
    ctx.lineWidth = PICTOGRAM_STROKE;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(p.stroke));
  }
  ctx.restore();
}

/** Insignia de línea: código en mono sobre su color, texto blanco o negro según el fondo. Devuelve el ancho. */
function paintBadge(ctx: Ctx, line: ShareLine, x: number, y: number, height: number, size: number): number {
  setFont(ctx, size, 500, MONO);
  const padX = Math.round(height * 0.28);
  const width = Math.max(ctx.measureText(line.code).width + padX * 2, height * 1.6);
  ctx.fillStyle = line.color;
  roundRect(ctx, x, y, width, height, Math.round(height * 0.2));
  ctx.fill();
  ctx.fillStyle = readableTextOn(line.color);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line.code, x + width / 2, y + height / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  return width;
}

/** Logotipo a la izquierda y «Visor ciudadano · no oficial» a la derecha. Devuelve dónde termina. */
function paintHeader(ctx: Ctx, top: number): number {
  const h = 64;
  paintLogotipo(ctx, PAD, top, h);
  setFont(ctx, SHARE_MIN_TEXT, 500);
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(SHARE_DISCLAIMER, W - PAD, top + h / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  return top + h;
}

/** Raya, enlace y fuente, pegados al margen de abajo. Devuelve dónde empieza la raya. */
function paintFooter(ctx: Ctx, bottom: number, link: string | undefined, source: string): number {
  const measure = (s: string) => ctx.measureText(s).width;
  setFont(ctx, SHARE_MIN_TEXT, 400);
  const sourceLines = wrapLines(measure, `Fuente: ${source.trim()}`, W - PAD * 2, 2);
  const sourceLh = 46;
  let y = bottom - sourceLines.length * sourceLh;
  ctx.fillStyle = MUTED;
  fillLines(ctx, sourceLines, PAD, y, sourceLh);
  if (link) {
    setFont(ctx, 38, 600);
    y -= 56;
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(measure, link, W - PAD * 2), PAD, y);
  }
  y -= 32;
  ctx.fillStyle = RULE;
  ctx.fillRect(PAD, y - 2, W - PAD * 2, 2);
  return y - 2;
}

/** Cifras en columna, las que quepan en `maxH`: rótulo en gris y valor debajo. */
function paintFacts(ctx: Ctx, facts: LineShareCard['facts'], x: number, y: number, width: number, maxH: number): void {
  const measure = (s: string) => ctx.measureText(s).width;
  let h = 0;
  for (const fact of facts.slice(0, 3)) {
    if (h + 46 + 54 > maxH) break;
    setFont(ctx, SHARE_MIN_TEXT, 400);
    ctx.fillStyle = MUTED;
    ctx.fillText(ellipsize(measure, fact.label, width), x, y + h);
    setFont(ctx, 42, 600);
    ctx.fillStyle = INK;
    ctx.fillText(ellipsize(measure, fact.value, width), x, y + h + 46);
    h += 46 + 54 + 28;
  }
}

/** Trazado esquemático dentro de la caja, con los nombres de los extremos. */
function paintTrace(
  ctx: Ctx,
  path: ReadonlyArray<readonly [number, number]>,
  ends: readonly [string, string] | undefined,
  color: string,
  box: { x: number; y: number; w: number; h: number },
): void {
  ctx.fillStyle = PANEL;
  roundRect(ctx, box.x, box.y, box.w, box.h, 24);
  ctx.fill();
  const lat0 = (path.reduce((s, p) => s + p[0], 0) / path.length) * (Math.PI / 180);
  const pts = path.map(([lat, lng]) => [lng * Math.cos(lat0), -lat] as const);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const inner = { x: box.x + 48, y: box.y + 64, w: box.w - 96, h: box.h - 128 };
  const k = Math.min(inner.w / (maxX - minX || 1), inner.h / (maxY - minY || 1));
  const ox = inner.x + (inner.w - (maxX - minX) * k) / 2;
  const oy = inner.y + (inner.h - (maxY - minY) * k) / 2;
  const at = ([x, y]: readonly [number, number]) => [ox + (x - minX) * k, oy + (y - minY) * k] as const;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [stroke, width] of [
    [PAPER, 22],
    [color, 12],
  ] as const) {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(...at(p)) : ctx.lineTo(...at(p))));
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  const measure = (s: string) => ctx.measureText(s).width;
  // Puntos del trazado en pantalla cada ~8 px: los nombres buscan dónde no lo tapan.
  const screen: Array<readonly [number, number]> = [];
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = at(pts[i]);
    if (i > 0) {
      const [x0, y0] = at(pts[i - 1]);
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
      for (let k = 1; k < steps; k++) screen.push([x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps]);
    }
    screen.push([x1, y1]);
  }
  const endPoints = [at(pts[0]), at(pts[pts.length - 1])] as const;
  for (const [x, y] of endPoints) {
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  if (!ends) return;
  // Nombres de los extremos: se prueban ocho lugares para cada uno, entero o
  // cortado, y gana la pareja que menos tapa el trazado, los puntos y el otro
  // nombre. Si un nombre igual taparía la línea, no se pone (el punto queda).
  setFont(ctx, SHARE_MIN_TEXT, 600);
  const h = SHARE_MIN_TEXT;
  type Spot = { x: number; y: number; w: number; label: string; cost: number; cut: boolean };
  const options = endPoints.map(([x, y], i): Spot[] => {
    const name = ends[i];
    if (!name) return [];
    // El nombre entero (hasta el ancho de la caja) o cortado a 60 %, si así tapa menos.
    const labels = [...new Set([ellipsize(measure, name, box.w - 40), ellipsize(measure, name, box.w * 0.6)])];
    const above = y - 26 - h;
    const below = y + 26;
    const spots = labels.flatMap((label) => {
      const w = measure(label);
      const clampX = (lx: number) => Math.min(Math.max(lx, box.x + 16), box.x + box.w - 16 - w);
      const clampY = (ly: number) => Math.min(Math.max(ly, box.y + 12), box.y + box.h - 12 - h);
      return [
        [x - w / 2, above],
        [x - 20, above],
        [x + 20 - w, above],
        [x - w / 2, below],
        [x - 20, below],
        [x + 20 - w, below],
        [x + 26, y - h / 2],
        [x - 26 - w, y - h / 2],
      ].map(([lx, ly]) => ({ x: clampX(lx), y: clampY(ly), w, label, cost: 0, cut: label !== labels[0] }));
    });
    for (const spot of spots) {
      const covers = (px: number, py: number, pad: number) =>
        px >= spot.x - pad && px <= spot.x + spot.w + pad && py >= spot.y - pad && py <= spot.y + h + pad;
      spot.cost =
        screen.filter(([px, py]) => covers(px, py, 10)).length + endPoints.filter(([px, py]) => covers(px, py, 16)).length * 50;
    }
    return spots;
  });
  const clash = (a: Spot, b: Spot) => a.x < b.x + b.w + 12 && b.x < a.x + a.w + 12 && a.y < b.y + h + 6 && b.y < a.y + h + 6;
  let best: Array<Spot | null> = [null, null];
  let bestCost = Infinity;
  for (const a of options[0].length ? options[0] : [null]) {
    for (const b of options[1].length ? options[1] : [null]) {
      const cut = (a?.cut ? 2 : 0) + (b?.cut ? 2 : 0);
      const cost = (a?.cost ?? 0) + (b?.cost ?? 0) + cut + (a && b && clash(a, b) ? 1000 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = [a, b];
      }
    }
  }
  for (const spot of best) {
    if (!spot || spot.cost > 3) continue;
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PANEL;
    ctx.strokeText(spot.label, spot.x, spot.y);
    ctx.fillStyle = INK;
    ctx.fillText(spot.label, spot.x, spot.y);
  }
}

function paintLineBody(ctx: Ctx, card: LineShareCard, top: number, bottom: number): void {
  const measure = (s: string) => ctx.measureText(s).width;
  const inner = W - PAD * 2 - 88;
  // Bloque de la línea: el código grande y, a su derecha, el nombre del recorrido.
  setFont(ctx, 120, 500, MONO);
  const code = ellipsize(measure, card.line.code, inner * 0.55);
  const codeW = measure(code);
  setFont(ctx, 48, 600);
  const nameLines = wrapLines(measure, card.name, inner - codeW - 40, 2);
  const blockH = 44 + 120 + 44;
  ctx.fillStyle = card.line.color;
  roundRect(ctx, PAD, top, W - PAD * 2, blockH, 24);
  ctx.fill();
  ctx.fillStyle = readableTextOn(card.line.color);
  setFont(ctx, 120, 500, MONO);
  ctx.fillText(code, PAD + 44, top + 44);
  setFont(ctx, 48, 600);
  fillLines(ctx, nameLines, PAD + 44 + codeW + 40, top + blockH / 2 - (nameLines.length * 58) / 2 + 4, 58);

  let y = top + blockH + 36;
  for (const d of card.directions.slice(0, 2)) {
    const bw = paintBadge(ctx, { code: d.code, color: card.line.color }, PAD, y, 64, 38);
    setFont(ctx, 44, 600);
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.fillText(ellipsize(measure, `hacia ${d.headsign}`, W - PAD * 2 - bw - 24), PAD + bw + 24, y + 32);
    ctx.textBaseline = 'top';
    y += 64 + 16;
  }

  // Trazado a la izquierda y cifras a la derecha; sin trazado, las cifras usan todo el ancho.
  const areaTop = y + 24;
  const areaH = bottom - 40 - areaTop;
  const traceW = 520;
  const hasTrace = card.path !== undefined && card.path.length > 1 && areaH >= 240;
  const factsX = hasTrace ? PAD + traceW + 40 : PAD;
  const factsTop = areaTop + (hasTrace ? 20 : 0);
  paintFacts(ctx, card.facts, factsX, factsTop, W - PAD - factsX, bottom - 40 - factsTop);
  if (hasTrace && card.path) paintTrace(ctx, card.path, card.ends, card.line.color, { x: PAD, y: areaTop, w: traceW, h: areaH });
}

function paintNoticeBody(ctx: Ctx, card: NoticeShareCard, top: number, bottom: number): void {
  const measure = (s: string) => ctx.measureText(s).width;
  setFont(ctx, 36, 600);
  ctx.fillStyle = MUTED;
  ctx.fillText(ellipsize(measure, `Aviso · ${card.date}`, W - PAD * 2), PAD, top);
  let y = top + 36 + 36;

  // Líneas afectadas: dos filas de insignias como mucho; las que no caben van en «+N».
  if (card.lines.length > 0) {
    const rowH = 80 + 16;
    setFont(ctx, 52, 500, MONO);
    const badgeW = (code: string) => Math.max(measure(code) + 44, 128);
    const placed: Array<{ line: ShareLine; x: number; row: number }> = [];
    let x = PAD;
    let row = 0;
    for (const line of card.lines) {
      const w = badgeW(line.code);
      if (x > PAD && x + w > W - PAD) {
        row += 1;
        x = PAD;
      }
      if (row >= MAX_BADGE_ROWS) break;
      placed.push({ line, x, row });
      x += w + 16;
    }
    let rest = card.lines.length - placed.length;
    if (rest > 0) {
      const endOf = (p: (typeof placed)[number]) => p.x + badgeW(p.line.code) + 16;
      let last = placed.at(-1);
      while (last && last.row === MAX_BADGE_ROWS - 1 && endOf(last) + badgeW(`+${rest + 1}`) > W - PAD) {
        placed.pop();
        rest += 1;
        last = placed.at(-1);
      }
      const moreX = last && last.row === MAX_BADGE_ROWS - 1 ? endOf(last) : PAD;
      placed.push({ line: { code: `+${rest}`, color: PANEL }, x: moreX, row: MAX_BADGE_ROWS - 1 });
    }
    for (const p of placed) paintBadge(ctx, p.line, p.x, y + p.row * rowH, 80, 52);
    y += (Math.max(...placed.map((p) => p.row)) + 1) * rowH + 24;
  }

  setFont(ctx, 76, 700);
  ctx.fillStyle = INK;
  y += fillLines(ctx, wrapLines(measure, card.title, W - PAD * 2, 4), PAD, y, 88) + 32;

  let whenTop = bottom - 40;
  if (card.when?.trim()) {
    setFont(ctx, 40, 600);
    const whenLines = wrapLines(measure, card.when.trim(), W - PAD * 2 - 72, 2);
    whenTop -= whenLines.length * 52;
    paintPictogram(ctx, 'horario', PAD, whenTop + 2, 48, INK);
    ctx.fillStyle = INK;
    fillLines(ctx, whenLines, PAD + 72, whenTop + 4, 52);
    whenTop -= 40;
  }

  // Cuerpo: párrafos con aire entre ellos; si uno no cabe, el anterior termina en «…».
  setFont(ctx, 42, 400);
  ctx.fillStyle = INK;
  const blocks: string[][] = [];
  let avail = whenTop - y;
  for (const paragraph of card.body.split('\n').map((p) => p.trim()).filter(Boolean)) {
    const max = Math.floor(avail / 58);
    if (max < 1) {
      const last = blocks.at(-1);
      if (last && !last[last.length - 1].endsWith('…')) last[last.length - 1] = ellipsize(measure, `${last[last.length - 1]}…`, W - PAD * 2);
      break;
    }
    const lines = wrapLines(measure, paragraph, W - PAD * 2, max);
    blocks.push(lines);
    avail -= lines.length * 58 + 18;
  }
  for (const lines of blocks) y += fillLines(ctx, lines, PAD, y, 58) + 18;
}

export function shareCardSize(format: ShareFormat): { width: number; height: number } {
  return { width: W, height: SHARE_FORMATS[format].height };
}

/** Dibuja la pieza en un lienzo de shareCardSize(format). Sin fuente no hay pieza. */
export function paintShareCard(ctx: Ctx, card: ShareCard, format: ShareFormat = 'feed'): void {
  if (!card.source.trim()) throw new Error('Una pieza para compartir siempre lleva su fuente.');
  const { height, top, bottom } = SHARE_FORMATS[format];
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, height);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const contentTop = paintHeader(ctx, top) + 56;
  const footerTop = paintFooter(ctx, height - bottom, card.link, card.source);
  if (card.kind === 'linea') paintLineBody(ctx, card, contentTop, footerTop);
  else paintNoticeBody(ctx, card, contentTop, footerTop);
  ctx.restore();
}

/** Texto alternativo para pegar al publicar la imagen. */
export function shareCardAlt(card: ShareCard): string {
  const parts: string[] = [];
  if (card.kind === 'linea') {
    parts.push(`Línea ${card.line.code}, ${card.name}.`);
    if (card.directions.length) parts.push(`${card.directions.map((d) => `${d.code} hacia ${d.headsign}`).join('; ')}.`);
    for (const f of card.facts.slice(0, 3)) parts.push(`${f.label}: ${f.value}.`);
  } else {
    const codes = card.lines.map((l) => l.code).join(', ');
    parts.push(`Aviso del ${card.date}${codes ? ` para ${card.lines.length > 1 ? 'las líneas' : 'la línea'} ${codes}` : ''}: ${card.title}.`);
    if (card.body.trim()) parts.push(card.body.trim().replace(/\s*\n\s*/g, ' '));
    if (card.when?.trim()) parts.push(`${card.when.trim()}.`);
  }
  parts.push(`Fuente: ${card.source.trim()}.`, `conce.patagua.dev, ${SHARE_DISCLAIMER.replace(' · ', ', ')}.`);
  return parts.join(' ').replace(/\.\./g, '.');
}

/** Espera a que estén las letras que usa la pieza (el lienzo no las pide solo). */
export async function loadShareFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all(
    ['400 42px Inter', '500 34px Inter', '600 44px Inter', '700 76px Inter', '500 52px "JetBrains Mono"'].map((f) =>
      document.fonts.load(f).catch(() => []),
    ),
  );
}

/** Lienzo con la pieza dibujada, a tamaño real. */
export async function renderShareCard(card: ShareCard, format: ShareFormat = 'feed'): Promise<HTMLCanvasElement> {
  await loadShareFonts();
  const { width, height } = shareCardSize(format);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Sin lienzo 2D');
  paintShareCard(ctx, card, format);
  return canvas;
}

export function shareCardFileName(card: ShareCard, format: ShareFormat): string {
  const slug = (card.kind === 'linea' ? `linea-${card.line.code}` : `aviso-${card.title}`)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `conce-${slug}-${format}.png`;
}
