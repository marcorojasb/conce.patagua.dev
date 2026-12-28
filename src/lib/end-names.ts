// De qué lado del punto va el nombre de cada cabecera en el mapa. Puro, para
// poder probarlo sin Leaflet: todo en px del mapa (map/line-ends-layer.tsx).

export type EndSide = 'right' | 'left' | 'top' | 'bottom';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Point {
  x: number;
  y: number;
}

export interface EndPoint {
  at: Point;
  /** La línea en la pantalla, desde el punto hacia adentro, lo que alcance a tapar una placa (`REACH`). */
  line: readonly Point[];
  /** Ancho de la placa del nombre. */
  width: number;
}

/** Del centro del punto al borde de la placa (index.css, .line-end-name), y el alto de esta. */
const GAP = 16;
const HEIGHT = 24;
/** Lo que puede acercarse a la ficha o a los botones antes que ponerse encima de su propia línea. */
const SLACK = 10;
/** A qué distancia del punto se mira hacia dónde sigue la línea. */
const INWARD = 48;
/** Hasta dónde puede llegar una placa, y con eso cuánta línea hace falta mirar. */
export const REACH = 200;
/** Largo de línea que una placa puede rozar sin que cuente como taparla. */
const GRAZE = 6;

const SIDES: Record<EndSide, readonly [x: number, y: number]> = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] };

function nameBox({ at, width }: EndPoint, side: EndSide): Box {
  const [x, y] = SIDES[side];
  const cx = at.x + x * (GAP + width / 2);
  const cy = at.y + y * (GAP + HEIGHT / 2);
  return { left: cx - width / 2, right: cx + width / 2, top: cy - HEIGHT / 2, bottom: cy + HEIGHT / 2 };
}

/** Px de la línea que quedan bajo la placa. */
function covers(box: Box, line: readonly Point[]): number {
  let covered = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(length / 4));
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      if (x > box.left && x < box.right && y > box.top && y < box.bottom) covered += length / steps;
    }
  }
  return covered;
}

const inside = (box: Box, area: Box) => box.left >= area.left && box.right <= area.right && box.top >= area.top && box.bottom <= area.bottom;
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * El lado de cada nombre: el más opuesto a la línea donde cabe entero, no toca
 * a los anteriores y no tapa su propia línea ni sus micros. Si no queda ninguno
 * así, puede arrimarse a la ficha o a los botones; después, el que menos línea
 * tape, y si en ninguno cabe, el más opuesto.
 */
export function placeEndNames(ends: readonly EndPoint[], area: Box): EndSide[] {
  const placed: Box[] = [];
  const near: Box = { left: area.left - SLACK, top: area.top - SLACK, right: area.right + SLACK, bottom: area.bottom + SLACK };
  return ends.map((end) => {
    const inward = end.line.find((p) => Math.hypot(p.x - end.at.x, p.y - end.at.y) >= INWARD) ?? end.line[end.line.length - 1] ?? end.at;
    const away = ([x, y]: readonly [number, number]) => x * (end.at.x - inward.x) + y * (end.at.y - inward.y);
    const sides = (Object.keys(SIDES) as EndSide[])
      .sort((a, b) => away(SIDES[b]) - away(SIDES[a]))
      .map((side) => {
        const box = nameBox(end, side);
        return { side, box, covered: covers(box, end.line), clear: !placed.some((other) => overlap(box, other)) };
      });
    const fits = (room: Box) => sides.filter(({ box, clear }) => clear && inside(box, room));
    const beside = ({ covered }: { covered: number }) => covered <= GRAZE;
    const chosen =
      fits(area).find(beside) ?? fits(near).find(beside) ?? fits(near).sort((a, b) => a.covered - b.covered)[0] ?? sides[0];
    placed.push(chosen.box);
    return chosen.side;
  });
}
