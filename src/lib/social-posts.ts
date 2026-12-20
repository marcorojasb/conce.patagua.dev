// Avisos para redes desde lo que ve el GPS: de un desvío del visor
// (GpsDetourSection, src/lib/gps-detours.ts) o de un taco fuera de lo común
// (Taco, src/lib/anomalies.ts) salen la pieza con su mapa de calles
// (src/brand/share-card.ts) y los textos para publicarla: el de X (hasta 280
// caracteres como los cuenta X, con el enlace a los avisos del visor al
// final), el de Instagram (sin enlace: ahí no se pueden tocar), el texto
// alternativo de la imagen y la respuesta para cuando termina. Dicen lo mismo
// que las fichas del visor, con sus palabras: lo mide el GPS de las micros,
// desde qué hora y, en un desvío, que puede no haber aviso oficial. Nada se
// publica solo: esto arma el borrador (scripts/rrss/), que se publica a mano o
// con un toque; ninguna de las dos cobra el enlace.
//
// Las calles (con src/lib/streets-along.ts: la de cada paradero, por dónde van
// en un desvío y las que cruzan las puntas de un taco) salen de las del mapa
// base que pasa quien arma la pieza (detourStreets, tacoStreets); sin ellas se
// cuentan los paraderos o se nombran las dos puntas.

import {
  shareCardAlt,
  type DetourShareCard,
  type DetourShareDrawing,
  type ShareLine,
  type SharePoint,
  type TacoShareCard,
  type TacoShareDrawing,
} from '@/brand/share-card';
import { tacoDrawings, tacoMicrosLabel, type Taco } from '@/lib/anomalies';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { cutBetween, detourDrawings, withoutOverlap } from '@/lib/detour-map';
import { distanceMeters } from '@/lib/geo';
import { clockLabel } from '@/lib/service-notices';
import { gpsAtLabel, gpsBackAt, gpsPassingTenths, gpsSinceLabel, routeChange, stopName, type GpsDetourSection } from '@/lib/gps-detours';
import { pillRouteColor } from '@/lib/route-colors';
import { directionName } from '@/lib/route-labels';
import { stopCorner } from '@/lib/stop-name';
import {
  pathMeters,
  sameStreetName,
  streetAt,
  streetNamed,
  streetRuns,
  streetsAlong,
  type NamedStreet,
  type StreetRun,
  type StreetStretch,
} from '@/lib/streets-along';
import { formatDistance } from '@/realtime/live-arrivals';
import type { LatLngTuple, Route } from '@/types/transport';

/** Lo más largo que acepta X, contado como lo cuenta X (xLength). */
export const X_MAX = 280;
/** Lo que cuenta X por un enlace, sea del largo que sea (lo acorta a t.co). */
export const X_LINK_LENGTH = 23;
/** Adónde lleva el texto de X: la ficha de avisos del visor, con el desvío y su mapa mientras dure. */
export const VISOR_NOTICES_URL = 'https://conce.patagua.dev/?panel=avisos';
/** La dirección que va en la imagen. */
export const VISOR_SITE = 'conce.patagua.dev';
/** Hasta cuántas líneas se nombran en la frase; con más, va «las micros de N líneas» y una fila con los códigos. */
const NAMED_LINES = 3;
/** Lo más largo del texto alternativo en X y en Instagram. */
export const ALT_MAX = 1000;
/** Cuánto del recorrido de siempre se dibuja antes y después del tramo. */
export const ROUTE_CONTEXT_M = 400;
/** Una calle de por dónde van se nombra si va por ella al menos esta parte y estos metros. */
const USED_STREET_SHARE = 0.2;
const USED_STREET_MIN_M = 80;

/** La fuente de un aviso del GPS, en la pieza. */
export const GPS_SOURCE = 'GPS de las micros';
const MAYBE_NO_NOTICE = 'Lo ve el GPS de las micros; puede no haber aviso oficial.';
export const MEASURED_BY_GPS = 'Lo mide el GPS de las micros.';

/** Las calles del desvío: la de cada paradero sin micros y por dónde van. */
export interface DetourStreets {
  /** La calle de cada paradero sin micros, en el orden del tramo (section.stopIds); null si no se sabe. */
  stops: ReadonlyArray<string | null>;
  /** Las calles por donde van, con los metros de cada una, en el orden en que las recorren. */
  used: readonly StreetStretch[];
  /** Los trozos del dibujo por cada calle, para rotular en el mapa las que se nombran: el tramo sin micros y por dónde van. */
  runs?: { skipped: readonly StreetRun[]; used: readonly StreetRun[] };
}

/** Una calle que nombra el aviso, con el trozo del dibujo donde va su nombre en el mapa. */
export interface StreetLabel {
  name: string;
  path: SharePoint[];
}

/** El borrador de un aviso: la pieza (sin el mapa base, que se pide con su cámara) y sus textos. */
export interface SocialPost<Card extends DetourShareCard | TacoShareCard = DetourShareCard | TacoShareCard> {
  card: Card;
  /** Para X: 280 caracteres o menos, con un solo enlace, el de los avisos del visor, al final. */
  x: string;
  instagram: string;
  /** Texto alternativo de la imagen: 1000 caracteres o menos. */
  alt: string;
  /** La respuesta en X cuando termina (las micros vuelven a pasar o el taco ya no se ve); null mientras sigue. */
  ended: string | null;
  /**
   * Las calles que nombra (la de los paraderos y por dónde van, o las que
   * cruzan las puntas del taco), cada una con su trozo más largo del dibujo:
   * el mapa las rotula ahí (scripts/rrss/).
   */
  labels: StreetLabel[];
}

/** Un enlace como los ve X: una dirección con http(s) o un dominio escrito (que X también enlaza). */
export const LOOKS_LIKE_LINK = /(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:cl|com|dev|org|net|app|io|gob)\b\S*/gi;

/**
 * Lo que cuenta X de un texto (twitter-text, configuración v3): cada enlace
 * vale X_LINK_LENGTH; del resto, 1 por cada carácter de U+0000 a U+10FF y de
 * unos signos de puntuación y 2 por los demás (emojis, flechas, «…»). Lo más
 * que acepta es X_MAX.
 */
export function xLength(text: string): number {
  let n = 0;
  const plain = text.normalize('NFC').replace(LOOKS_LIKE_LINK, () => {
    n += X_LINK_LENGTH;
    return '';
  });
  for (const ch of plain) {
    const c = ch.codePointAt(0)!;
    n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
  }
  return n;
}

/** «A, B y C». */
function listJoin(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Una calle una vez, con los metros de todas las veces, en el orden en que aparece primero (varios trazados seguidos). */
function byStreet(stretches: readonly StreetStretch[]): StreetStretch[] {
  const meters = new Map<string, number>();
  for (const s of stretches) meters.set(s.name, (meters.get(s.name) ?? 0) + s.meters);
  return [...meters].map(([name, m]) => ({ name, meters: m }));
}

/**
 * Las calles que nombran los paraderos sin micros, en el orden del tramo: las
 * menos (tres como mucho) que tienen dos tercios de ellos («Víctor Lamas y
 * Esmeralda»). Ninguna si así no alcanza.
 */
export function stopStreets(names: ReadonlyArray<string | null>): string[] {
  const counts = new Map<string, number>();
  for (const name of names) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  const need = Math.ceil((2 * names.length) / 3);
  // De más a menos paraderos; con los mismos, la que viene primero.
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const picked = new Set<string>();
  let sum = 0;
  for (const [name, count] of ranked.slice(0, 3)) {
    picked.add(name);
    sum += count;
    if (sum >= need) return [...counts.keys()].filter((n) => picked.has(n));
  }
  return [];
}

/** Las calles de por dónde van que se nombran, en el orden en que las recorren: tres como mucho. */
export function usedStreets(stretches: readonly StreetStretch[], meters: number): string[] {
  const kept = byStreet(stretches).filter((s) => s.meters >= Math.max(USED_STREET_MIN_M, meters * USED_STREET_SHARE));
  // Si sobran, se quedan las más largas, en su orden.
  const longest = new Set([...kept].sort((a, b) => b.meters - a.meters).slice(0, 3).map((s) => s.name));
  return kept.filter((s) => longest.has(s.name)).map((s) => s.name);
}

/** Cada sentido con su recorrido y las puntas del tramo que le tocan, como las dibuja el visor. */
function directionsOf(section: GpsDetourSection, routes: readonly Route[]) {
  const byId = new Map(routes.map((r) => [r.id, r] as const));
  return section.lines.flatMap((line) => {
    const route = byId.get(line.routeId);
    const direction = route?.directions?.find((d) => d.directionId === line.directionId);
    if (!route || !direction) return [];
    const byStop = new Map(direction.stops.map((s) => [s.id, s] as const));
    const own = line.stopIds.flatMap((id) => byStop.get(id) ?? []);
    const end = (id: string | null, fallback: (typeof own)[number] | undefined) => (id && byStop.get(id)) || fallback;
    const start = end(section.fromStopId, own[0]);
    const finish = end(section.toStopId, own[own.length - 1]);
    return start && finish ? [{ line, route, direction, start, finish }] : [];
  });
}

/** Distancia por el trazado hasta el punto del trazado más cercano a `p`. */
function along(path: readonly LatLngTuple[], p: LatLngTuple): number {
  let best = { d: Infinity, at: 0 };
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const length = distanceMeters([a[0], a[1]], [b[0], b[1]]);
    const k = Math.cos((a[0] * Math.PI) / 180);
    const vx = (b[1] - a[1]) * k;
    const vy = b[0] - a[0];
    const t = Math.max(0, Math.min(1, (((p[1] - a[1]) * k) * vx + (p[0] - a[0]) * vy) / (vx * vx + vy * vy || 1)));
    const q: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = distanceMeters([p[0], p[1]], q);
    if (d < best.d) best = { d, at: walked + length * t };
    walked += length;
  }
  return best.at;
}

/** El punto del trazado a `meters` de su inicio (en sus puntas si se pasa). */
function pointAt(path: readonly LatLngTuple[], meters: number): LatLngTuple {
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const length = distanceMeters([a[0], a[1]], [b[0], b[1]]);
    if (walked + length >= meters) {
      const t = length > 0 ? Math.max(0, (meters - walked) / length) : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    walked += length;
  }
  return path[path.length - 1];
}

/**
 * Lo que se dibuja del desvío, como en el mapa del visor (detourDrawings, con
 * la ficha de avisos), más el recorrido de siempre de cada sentido en
 * ROUTE_CONTEXT_M antes y después del tramo: de dónde vienen y adónde vuelven.
 */
export function detourShareDrawing(section: GpsDetourSection, routes: readonly Route[]): DetourShareDrawing {
  const [drawing] = detourDrawings(
    [
      {
        id: section.id,
        fromStopId: section.fromStopId,
        toStopId: section.toStopId,
        lines: section.lines.map((l) => ({ routeId: l.routeId, directionId: l.directionId, stopIds: l.stopIds, fromStopId: l.fromStopId, toStopId: l.toStopId })),
        paths: section.paths,
        // Uno que ya terminó se dibuja como mientras seguía.
        endedAt: null,
      },
    ],
    routes,
    { kind: 'all' },
  );
  const context: LatLngTuple[][] = [];
  for (const { direction, start, finish } of directionsOf(section, routes)) {
    const path = direction.path;
    if (path.length < 2) continue;
    const from = along(path, [start.lat, start.lng]);
    const to = along(path, [finish.lat, finish.lng]);
    if (from > 1) context.push(cutBetween(path, pointAt(path, Math.max(0, from - ROUTE_CONTEXT_M)), [start.lat, start.lng]));
    if (to < pathMeters(path.map(([lat, lng]) => [lat, lng])) - 1) context.push(cutBetween(path, [finish.lat, finish.lng], pointAt(path, to + ROUTE_CONTEXT_M)));
  }
  const point = (p: readonly number[]): SharePoint => [p[0], p[1]];
  return {
    route: withoutOverlap(context.filter((p) => p.length > 1)).map((p) => p.map(point)),
    skipped: (drawing?.skipped ?? []).map((p) => p.map(point)),
    streets: (drawing?.streets ?? []).map((p) => p.map(point)),
    stops: (drawing?.stops ?? []).map(point),
    ends: (drawing?.ends ?? []).map(point),
  };
}

/**
 * Las calles del desvío con las del mapa base (`streets`): la de cada
 * paradero sin micros, por el trazado de una de sus líneas, y las de por
 * dónde van.
 */
export function detourStreets(section: GpsDetourSection, routes: readonly Route[], streets: readonly NamedStreet[]): DetourStreets {
  const directions = directionsOf(section, routes);
  const stops = section.stopIds.map((id) => {
    for (const { direction } of directions) {
      const stop = direction.stops.find((s) => s.id === id);
      if (stop) return streetAt(direction.path.map(([lat, lng]) => [lat, lng]), [stop.lat, stop.lng], streets);
    }
    return null;
  });
  const drawing = detourShareDrawing(section, routes);
  const plain = (path: readonly SharePoint[]) => path.map(([lat, lng]): [number, number] => [lat, lng]);
  const used = drawing.streets.flatMap((path) => streetsAlong(plain(path), streets));
  const runs = {
    skipped: drawing.skipped.flatMap((path) => streetRuns(plain(path), streets)),
    used: drawing.streets.flatMap((path) => streetRuns(plain(path), streets)),
  };
  return { stops, used, runs };
}

/** El trozo más largo de cada calle, de las de `names` que tengan uno. */
function longestRuns(names: readonly string[], runs: readonly StreetRun[]): StreetLabel[] {
  return names.flatMap((name) => {
    const best = runs.filter((r) => r.name === name).sort((a, b) => b.meters - a.meters)[0];
    return best ? [{ name, path: best.path.map(([lat, lng]): SharePoint => [lat, lng]) }] : [];
  });
}

/** Los sentidos del desvío, sin repetir el código del letrero, en el orden del tramo. */
function directionCodes(section: GpsDetourSection): string[] {
  return [...new Set(section.lines.map((l) => l.code))];
}

/**
 * El borrador de un aviso de desvío del GPS: la pieza y sus textos, dichos
 * desde `now`. Si de las últimas micros algunas siguen pasando (recent del
 * recolector), el desvío es de una parte de ellas y lo dice como las fichas
 * del visor, sin umbral: «Pasan menos micros por…» y cuántas de cada 10 se
 * desvían, en vez de que no pasan.
 */
export function detourPost(section: GpsDetourSection, routes: readonly Route[], now: number, streets?: DetourStreets): SocialPost<DetourShareCard> {
  const drawing = detourShareDrawing(section, routes);
  const codes = directionCodes(section);
  const passing = section.endedAt == null ? gpsPassingTenths(section.recent) : null;
  /** De cada 10 micros, cuántas se desvían si es una parte (1 a 9); null si no pasa ninguna o no se sabe. */
  const leaving = passing != null && passing > 0 ? 10 - passing : null;
  // Lo que hacen las que se desvían: en plural si son varias líneas o, en uno de una parte, varias de cada 10.
  const plural = leaving != null ? leaving > 1 : codes.length > 1;
  const verb = (one: string, many: string) => (plural ? many : one);
  const usedM = drawing.streets.reduce((sum, p) => sum + pathMeters(p.map(([lat, lng]) => [lat, lng])), 0);
  const along = streets ? stopStreets(streets.stops) : [];
  const used = streets ? usedStreets(streets.used, usedM) : [];
  const n = section.stopIds.length;
  const where = n === 1 ? stopName(section.stopIds[0]) : along.length > 0 ? `${n} paraderos de ${listJoin(along)}` : `${n} paraderos`;
  const since = gpsSinceLabel(section.since, now);
  const change = routeChange(section.fromStopId, section.toStopId, plural, false);
  // Lo que sigue a la frase de qué y dónde, de lo que más sirve a lo que menos: por dónde van y dónde dejan y retoman el recorrido.
  const usedText = used.length > 0 ? `${verb('Va', 'Van')} por ${listJoin(used)}.` : '';
  const changeText = change ? `${capitalize(change)}.` : '';
  const details = [usedText, changeText].filter(Boolean);
  // En la pieza, bajo la hora; si es una parte de las micros, primero cuántas se desvían (el título no lo dice).
  const body = leaving != null ? [`${leaving} de cada 10 ${verb('se desvía', 'se desvían')}.`, ...details] : details;
  const date = formatIsoDate(chileDate(new Date(now)));

  const byId = new Map(routes.map((r) => [r.id, r] as const));
  const seen = new Set<string>();
  const lines: ShareLine[] = [];
  const named: string[] = [];
  for (const l of section.lines) {
    if (seen.has(l.code)) continue;
    seen.add(l.code);
    const route = byId.get(l.routeId);
    lines.push({ code: l.code, color: pillRouteColor(l.color, 'light') });
    named.push(route ? directionName(route, l.directionId) : l.code);
  }

  const card: DetourShareCard = {
    kind: 'desvio',
    date,
    lines,
    title: leaving != null ? `Pasan menos micros por ${where}` : `No ${verb('pasa', 'pasan')} por ${where}`,
    when: capitalize(since),
    body: body.length > 0 ? body : undefined,
    drawing,
    ...(leaving != null ? { partial: true } : {}),
    link: VISOR_SITE,
    source: GPS_SOURCE,
  };

  // «La 14U», «la 14U y la 62H» o, con más de NAMED_LINES, «las micros de 6 líneas» y sus códigos aparte; si es una
  // parte de las micros, «8 de cada 10 micros de la 14U» o «de 6 líneas».
  const lineNames = codes.length <= NAMED_LINES ? listJoin(codes.map((c) => `la ${c}`)) : null;
  const subject =
    leaving != null ? `${leaving} de cada 10 micros de ${lineNames ?? `${codes.length} líneas`}` : (lineNames ?? `las micros de ${codes.length} líneas`);
  const leadAt = (place: string) => `${subject} no ${verb('pasa', 'pasan')} por ${place} ${since}.`;
  const lead = leadAt(where);
  // En X, si ni lo mínimo cabe con el nombre del paradero o las calles, va cuántos paraderos: la imagen y el enlace dicen cuáles.
  const x = xText([lead, leadAt(n === 1 ? 'un paradero' : `${n} paraderos`)], usedText, changeText, codes.length > NAMED_LINES ? codes : []);

  const stopList = section.stopIds.map((id) => `· ${stopName(id)}`).join('\n');
  const instagram = [
    `Desvío que ve el GPS · ${date}`,
    [capitalize(lead), ...details, ...(leaving != null ? ['Las demás siguen pasando.'] : [])].join(' '),
    `${n === 1 ? 'Paradero' : 'Paraderos'} ${leaving != null ? 'con menos micros' : 'sin micros'}:\n${stopList}`,
    `${named.length === 1 ? 'Línea' : 'Líneas'}: ${named.join('; ')}.`,
    `${MAYBE_NO_NOTICE} Mapa y llegadas en vivo: enlace en el perfil.`,
  ].join('\n\n');

  const fullAlt = shareCardAlt(card);
  const alt = fullAlt.length <= ALT_MAX ? fullAlt : `${fullAlt.slice(0, ALT_MAX - 1).trimEnd()}…`;
  // Cuando terminó: desde cuándo volvieron a pasar (la primera micro que volvió, antes de que se supiera).
  const back = section.endedAt == null ? null : gpsBackAt(section);
  const ended = back == null ? null : `Ya ${verb('pasa', 'pasan')} de nuevo por ${where}: el GPS vio volver las micros ${gpsAtLabel(back, now)}.`;
  // En el mapa, el nombre de la calle de los paraderos (también la de uno solo, que el título nombra por el paradero) y las de por dónde van.
  const stopStreetNames = n === 1 ? (streets?.stops[0] ? [streets.stops[0]] : []) : along;
  const labels = streets?.runs
    ? [...longestRuns(stopStreetNames, streets.runs.skipped), ...longestRuns(used.filter((name) => !stopStreetNames.includes(name)), streets.runs.used)]
    : [];
  return { card, x, instagram, alt, ended, labels };
}

/**
 * El texto de X: lo más completo que quepa en X_MAX con el enlace al final.
 * Se quita primero dónde dejan y retoman el recorrido; después se acortan los
 * códigos («y 4 más»: la imagen y el enlace los traen todos) y al final se
 * quita por dónde van. Lo que dice qué, dónde, desde cuándo, que lo ve el GPS
 * y el enlace va siempre; `leads` dice lo primero de lo más a lo menos
 * preciso, y se pasa al siguiente solo si ni lo mínimo cabe con el anterior.
 */
function xText(leads: readonly string[], used: string, change: string, codes: readonly string[]): string {
  const compose = (lead: string, withUsed: boolean, withChange: boolean, shown: number) => {
    const head = ['Desvío: ' + lead, withUsed ? used : '', withChange ? change : ''].filter(Boolean).join(' ');
    const rest = codes.length - shown;
    const codeLine = codes.length > 0 ? `Líneas: ${codes.slice(0, shown).join(', ')}${rest > 0 ? ` y ${rest} más` : ''}.` : '';
    return [head, codeLine, MAYBE_NO_NOTICE, VISOR_NOTICES_URL].filter(Boolean).join('\n');
  };
  const fewest = Math.min(codes.length, NAMED_LINES);
  // [por dónde van, dónde dejan y retoman, se pueden acortar los códigos]
  const tries: Array<[boolean, boolean, boolean]> = [
    [true, true, false],
    [true, false, true],
    [false, true, false],
    [false, false, true],
  ];
  for (const lead of leads) {
    for (const [withUsed, withChange, shorten] of tries) {
      if ((withUsed && !used) || (withChange && !change)) continue;
      for (let shown = codes.length; shown >= (shorten ? fewest : codes.length); shown--) {
        const text = compose(lead, withUsed, withChange, shown);
        if (xLength(text) <= X_MAX) return text;
      }
    }
  }
  return compose(leads[leads.length - 1], false, false, fewest);
}

// ── Taco fuera de lo común ─────────────────────────────────────────────────

/** Las calles de un taco: la de cada paradero del trecho, las esquinas de sus puntas y sus trozos. */
export interface TacoStreets {
  /** La calle de cada paradero del trecho (taco.stopIds), en orden; null si no se sabe. */
  stops: ReadonlyArray<string | null>;
  /**
   * La calle que cruza el trecho en su primer y en su último paradero, la que
   * dice su nombre de esquina («Paicaví esq. Paredes»), con su nombre y su
   * trozo del mapa base si está ahí (sin trozo si no); null si el paradero no
   * es de esquina.
   */
  from: StreetRun | null;
  to: StreetRun | null;
  /** Los trozos del trecho por cada calle, para rotular la del trecho. */
  runs: readonly StreetRun[];
}

/**
 * Dónde está un paradero del trecho y el trazado del sentido en que se
 * encontró: el dibujado (el de la primera línea, como tacoDrawings) o, si no
 * lo tiene, el de otra de sus líneas.
 */
function tacoStopOn(taco: Taco, routes: readonly Route[], stopId: string): { at: LatLngTuple; path: readonly LatLngTuple[] } | null {
  const byId = new Map(routes.map((r) => [r.id, r] as const));
  for (const line of taco.lines) {
    const direction = byId.get(line.routeId)?.directions?.find((d) => d.directionId === line.directionId);
    const stop = direction?.stops.find((s) => s.id === stopId);
    if (direction && stop) return { at: [stop.lat, stop.lng], path: direction.path };
  }
  return null;
}

const tacoStopAt = (taco: Taco, routes: readonly Route[], stopId: string): LatLngTuple | null => tacoStopOn(taco, routes, stopId)?.at ?? null;

/**
 * Lo que se dibuja del taco, como en el mapa del visor (tacoDrawings, con la
 * ficha de avisos): el trecho en el sentido en que van y sus paraderos,
 * llevados sobre el trecho para que el anillo caiga en la línea.
 */
export function tacoShareDrawing(taco: Taco, routes: readonly Route[]): TacoShareDrawing {
  const [drawing] = tacoDrawings([taco], routes, { kind: 'all' });
  if (!drawing) return { trecho: [], stops: [] };
  const trecho = drawing.path.map((p): SharePoint => [p[0], p[1]]);
  const stops = taco.stopIds.flatMap((id) => {
    const at = tacoStopAt(taco, routes, id);
    if (!at) return [];
    const p = pointAt(drawing.path, along(drawing.path, at));
    return [[p[0], p[1]] as SharePoint];
  });
  return { trecho, stops };
}

/**
 * Las calles del taco con las del mapa base (`streets`): la de cada paradero
 * del trecho, por el trazado de su sentido, y las de las esquinas de su
 * primer y su último paradero, por su nombre («Paicaví esq. Paredes»): en la
 * fuente hay paraderos de esquina a 70 m de ella, y más cerca puede pasar un
 * pasaje.
 */
export function tacoStreets(taco: Taco, routes: readonly Route[], streets: readonly NamedStreet[]): TacoStreets {
  // Cada paradero, por el trazado del sentido en que está: otro trazado puede pasar lejos de él.
  const stops = taco.stopIds.map((id) => {
    const on = tacoStopOn(taco, routes, id);
    const path = (on?.path ?? []).map(([lat, lng]): [number, number] => [lat, lng]);
    return on && path.length > 1 ? streetAt(path, on.at, streets) : null;
  });
  const own = [...new Set(stops.filter((s): s is string => s !== null))];
  const isOwn = (name: string) => own.some((o) => sameStreetName(o, name));
  const cross = (stopId: string): StreetRun | null => {
    const corner = stopCorner(stopName(stopId));
    const at = tacoStopAt(taco, routes, stopId);
    if (!corner || !at) return null;
    // El nombre dice primero la calle del paradero y después la que cruza, pero no siempre.
    const name = isOwn(corner.cross) ? corner.street : corner.cross;
    if (isOwn(name)) return null;
    return streetNamed(name, at, streets) ?? { name, path: [], meters: 0 };
  };
  const trecho = tacoShareDrawing(taco, routes).trecho.map(([lat, lng]): [number, number] => [lat, lng]);
  return { stops, from: cross(taco.fromStopId), to: cross(taco.toStopId), runs: streetRuns(trecho, streets) };
}

/** Minutos para recorrer `meters` a `kmh`, enteros y al menos 1. */
const minutesAt = (meters: number, kmh: number) => Math.max(1, Math.round((meters * 60) / (kmh * 1000)));
/** Los km/h como los dice el visor (kmhLabel): enteros, al menos 1. */
const kmhNumber = (kmh: number) => Math.max(1, Math.round(kmh));

/**
 * El borrador de un aviso de taco fuera de lo común: la pieza y sus textos,
 * dichos desde `now`; con `endedAt`, también la respuesta para cuando ya no
 * se ve.
 */
export function tacoPost(taco: Taco, routes: readonly Route[], now: number, streets?: TacoStreets, endedAt?: number): SocialPost<TacoShareCard> {
  const drawing = tacoShareDrawing(taco, routes);
  const along = streets ? stopStreets(streets.stops) : [];
  const from = streets?.from?.name;
  const to = streets?.to?.name;
  const ends = from && to && from !== to ? { from, to } : null;
  const between = `entre ${stopName(taco.fromStopId)} y ${stopName(taco.toStopId)}`;
  // Dónde: «Avenida Paicaví, de Paredes a General Cruz», «Avenida Paicaví» o, sin calles, entre sus dos paraderos.
  const title = along.length === 0 ? capitalize(between) : ends ? `${listJoin(along)}, de ${ends.from} a ${ends.to}` : listJoin(along);
  const where = along.length === 0 ? between : `en ${title}`;
  const kmh = kmhNumber(taco.kmh);
  const typical = kmhNumber(taco.typicalKmh);
  const since = gpsSinceLabel(taco.since, now);
  const date = formatIsoDate(chileDate(new Date(now)));

  // Las frases bajo las cifras: entre qué paraderos (si el título no dice las esquinas), cuánto se tarda y cuántas micros lo muestran.
  const betweenText = along.length > 0 && !ends ? `${capitalize(between)}.` : '';
  // Con los km/h que dice la pieza, para que el tiempo cuadre con ellos.
  const slow = minutesAt(taco.meters, kmh);
  const usual = minutesAt(taco.meters, typical);
  const timeText = slow > usual ? `Recorrer sus ${formatDistance(taco.meters)} toma ${slow} min en vez de ${usual}.` : '';
  const microsText = tacoMicrosLabel(taco) ?? '';
  const body = [betweenText, timeText, microsText].filter(Boolean);

  const byId = new Map(routes.map((r) => [r.id, r] as const));
  const seen = new Set<string>();
  const lines: ShareLine[] = [];
  const named: string[] = [];
  for (const l of taco.lines) {
    if (seen.has(l.code)) continue;
    seen.add(l.code);
    const route = byId.get(l.routeId);
    lines.push({ code: l.code, color: pillRouteColor(l.color, 'light') });
    named.push(route ? directionName(route, l.directionId) : l.code);
  }
  const codes = lines.map((l) => l.code);

  const card: TacoShareCard = {
    kind: 'taco',
    date,
    lines,
    title,
    kmh: taco.kmh,
    typicalKmh: taco.typicalKmh,
    since,
    body: body.length > 0 ? body : undefined,
    drawing,
    link: VISOR_SITE,
    source: GPS_SOURCE,
  };

  // Con las esquinas, «de Paredes a General Cruz» va entre comas.
  const leadAt = (place: string, comma: boolean) =>
    `Taco fuera de lo común ${place}${comma ? ',' : ''} ${since}: las micros van a ${kmh} km/h y lo común a esta hora es ${typical} km/h.`;
  const lead = leadAt(where, ends != null);
  // En X, si ni lo mínimo cabe con las esquinas o los dos paraderos, va solo la calle (o nada): la imagen y el enlace dicen dónde.
  const shortLead = along.length > 0 ? leadAt(`en ${listJoin(along)}`, false) : `Taco fuera de lo común ${since}: las micros van a ${kmh} km/h y lo común a esta hora es ${typical} km/h.`;
  const x = tacoXText([lead, shortLead], [betweenText, timeText].filter(Boolean).join(' '), codes);

  const stopList = taco.stopIds.map((id) => `· ${stopName(id)}`).join('\n');
  const instagram = [
    `Taco fuera de lo común · ${date}`,
    [`${capitalize(where)}, las micros van a ${kmh} km/h ${since}; lo común a esta hora es ${typical} km/h.`, timeText, microsText].filter(Boolean).join(' '),
    `Paraderos del trecho:\n${stopList}`,
    // Pocas líneas, con su destino; muchas, solo los códigos.
    `${codes.length === 1 ? 'Línea' : 'Líneas'}: ${codes.length <= NAMED_LINES ? named.join('; ') : codes.join(', ')}.`,
    `${MEASURED_BY_GPS} Mapa y velocidad en vivo: enlace en el perfil.`,
  ].join('\n\n');

  const fullAlt = shareCardAlt(card);
  const alt = fullAlt.length <= ALT_MAX ? fullAlt : `${fullAlt.slice(0, ALT_MAX - 1).trimEnd()}…`;
  const ended = endedAt == null ? null : `Ya no se ve el taco ${where}: el GPS dejó de verlo a las ${clockLabel(endedAt)}.`;
  // En el mapa, el nombre de la calle del trecho y, si el título las nombra, las de sus dos puntas.
  const labels: StreetLabel[] = streets ? longestRuns(along, streets.runs) : [];
  if (ends && streets?.from && streets.to) {
    for (const run of [streets.from, streets.to]) {
      if (run.path.length > 1) labels.push({ name: run.name, path: run.path.map(([lat, lng]): SharePoint => [lat, lng]) });
    }
  }
  return { card, x, instagram, alt, ended, labels };
}

/**
 * El texto de X de un taco: lo más completo que quepa en X_MAX con el enlace
 * al final. Se acortan primero los códigos («y 30 más»: la imagen y el enlace
 * los traen todos), después se quita lo que se tarda (y entre qué paraderos) y
 * al final los códigos. Qué, desde cuándo, las dos velocidades, que lo mide el
 * GPS y el enlace van siempre; dónde, de lo más a lo menos preciso (`leads`),
 * pasando al siguiente solo si ni lo mínimo cabe con el anterior.
 */
function tacoXText(leads: readonly string[], extra: string, codes: readonly string[]): string {
  const compose = (lead: string, withExtra: boolean, shown: number) => {
    const rest = codes.length - shown;
    const codeLine = shown > 0 ? `${codes.length === 1 ? 'Línea' : 'Líneas'}: ${codes.slice(0, shown).join(', ')}${rest > 0 ? ` y ${rest} más` : ''}.` : '';
    return [lead, withExtra ? extra : '', codeLine, MEASURED_BY_GPS, VISOR_NOTICES_URL].filter(Boolean).join('\n');
  };
  const fewest = Math.min(codes.length, NAMED_LINES);
  for (const lead of leads) {
    for (const withExtra of extra ? [true, false] : [false]) {
      for (let shown = codes.length; shown >= fewest; shown--) {
        const text = compose(lead, withExtra, shown);
        if (xLength(text) <= X_MAX) return text;
      }
    }
  }
  return compose(leads[leads.length - 1], false, 0);
}
