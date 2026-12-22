// De qué lado del punto va el nombre de cada cabecera en el mapa. Puro, para
// poder probarlo sin Leaflet: todo en px del mapa (map/line-ends-layer.tsx).

export type EndSide = 'right' | 'left' | 'top' | 'bottom';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface EndPoint {
  at: { x: number; y: number };
  /** Un punto de la línea un trecho más adentro: el nombre va del lado contrario. */
  inward: { x: number; y: number };
  /** Ancho de la placa del nombre. */
  width: number;
}

/** Del centro del punto al borde de la placa (index.css, .line-end-name), y el alto de esta. */
const GAP = 14;
const HEIGHT = 24;

const SIDES: Record<EndSide, readonly [x: number, y: number]> = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] };

function nameBox({ at, width }: EndPoint, side: EndSide): Box {
  const [x, y] = SIDES[side];
  const cx = at.x + x * (GAP + width / 2);
  const cy = at.y + y * (GAP + HEIGHT / 2);
  return { left: cx - width / 2, right: cx + width / 2, top: cy - HEIGHT / 2, bottom: cy + HEIGHT / 2 };
}

const inside = (box: Box, area: Box) => box.left >= area.left && box.right <= area.right && box.top >= area.top && box.bottom <= area.bottom;
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** El lado de cada nombre: el más opuesto a la línea donde cabe entero y no toca a los anteriores; si en ninguno, el más opuesto. */
export function placeEndNames(ends: readonly EndPoint[], area: Box): EndSide[] {
  const placed: Box[] = [];
  return ends.map((end) => {
    const dx = end.at.x - end.inward.x;
    const dy = end.at.y - end.inward.y;
    const away = ([x, y]: readonly [number, number]) => x * dx + y * dy;
    const order = (Object.keys(SIDES) as EndSide[]).sort((a, b) => away(SIDES[b]) - away(SIDES[a]));
    const side = order.find((s) => inside(nameBox(end, s), area) && !placed.some((box) => overlap(nameBox(end, s), box))) ?? order[0];
    placed.push(nameBox(end, side));
    return side;
  });
}
