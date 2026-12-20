// Un rato de un día junto al mismo rato de otro (el carrusel de un rato del
// día, src/brand/day-carousel.ts, scripts/rrss/carrusel.ts): cuántas micros
// había en la calle cada 5 minutos, a qué velocidad anduvieron cada hora y las
// frases y los textos que lo dicen. Todo sale de los recorridos de los dos
// días (src/lib/day-tracks.ts), con las reglas del video (src/lib/day-story.ts):
// ninguna frase se escribe a mano para un día.

import { formatIsoDate } from '@/lib/chile-time';
import { count, dayLabel, dayTitle } from '@/lib/day-story';
import { DAY_SERIES_STEP_S, DAY_TRACK_GAP_S, distinctMicros, microsSeries, type DayPlayer } from '@/lib/day-tracks';
import { clockLabel } from '@/lib/service-notices';
import { ALT_MAX, MEASURED_BY_GPS, VISOR_SITE, X_MAX, xLength } from '@/lib/social-posts';

/**
 * Lo que una micro anda a menos de esto de las puntas de su recorrido no
 * cuenta en la velocidad, en metros: ahí espera su salida, a veces con el GPS
 * encendido, y ese rato no es viaje.
 */
export const DAY_SPEED_END_M = 500;

const HOUR_S = 3600;

export interface HourSpeed {
  /** Desde qué segundo del rato: una hora entera (en Chile la diferencia con UTC es de horas enteras). */
  t: number;
  /** Km/h por su recorrido, con sus paradas; null si ninguna micro la midió. */
  kmh: number | null;
  /** Horas de micro que la midieron. */
  hours: number;
}

/**
 * La velocidad de las micros en cada hora entera del rato: los metros que
 * avanzaron por su recorrido entre dos posiciones seguidas (a lo más
 * DAY_TRACK_GAP_S una de otra, como las dibuja el video) sobre el tiempo entre
 * ellas, con las paradas y los semáforos dentro, sin lo que anduvieron cerca
 * de las puntas (DAY_SPEED_END_M). Cada par cuenta en la hora de su punto
 * medio; un retroceso del GPS no resta.
 */
export function speedByHour(player: DayPlayer): HourSpeed[] {
  const { data } = player;
  const first = Math.ceil(data.from / (HOUR_S * 1000)) * HOUR_S * 1000;
  const starts: number[] = [];
  for (let at = first; at + HOUR_S * 1000 <= data.to; at += HOUR_S * 1000) starts.push((at - data.from) / 1000);
  const meters = starts.map(() => 0);
  const seconds = starts.map(() => 0);
  for (const track of data.tracks) {
    const length = player.walkers.get(track.service)?.length;
    if (length == null || starts.length === 0) continue;
    const { s, m } = track;
    for (let i = 0; i + 1 < s.length; i++) {
      const dt = s[i + 1] - s[i];
      if (dt <= 0 || dt > DAY_TRACK_GAP_S) continue;
      if (Math.min(m[i], m[i + 1]) < DAY_SPEED_END_M || Math.max(m[i], m[i + 1]) > length - DAY_SPEED_END_M) continue;
      const k = Math.floor(((s[i] + s[i + 1]) / 2 - starts[0]) / HOUR_S);
      if (k < 0 || k >= starts.length) continue;
      meters[k] += Math.max(0, m[i + 1] - m[i]);
      seconds[k] += dt;
    }
  }
  return starts.map((t, k) => ({ t, kmh: seconds[k] > 0 ? (meters[k] / seconds[k]) * 3.6 : null, hours: seconds[k] / HOUR_S }));
}

export interface ComparedDay {
  day: string;
  dayType: 0 | 1 | 2;
  /** Micros distintas que anduvieron en el rato. */
  distinct: number;
  /** Lo más que hubo en la calle y cuándo (la primera vez). */
  peak: { t: number; micros: number };
}

export interface DayComparison {
  /** El día de la pieza. */
  a: ComparedDay;
  /** El día con que se compara, a las mismas horas. */
  b: ComparedDay;
  /** El rato del día de la pieza, en ms Unix. */
  from: number;
  to: number;
  /** Cada DAY_SERIES_STEP_S: micros en la calle de cada día. */
  street: Array<{ t: number; a: number; b: number }>;
  /** Cada hora entera: velocidad de cada día. */
  speed: Array<{ t: number; a: number | null; b: number | null }>;
  /** Cuándo más se apartan las micros en la calle de un día y del otro (la primera vez). */
  widest: { t: number; a: number; b: number };
  /** La hora en que más se aparta la velocidad, o null si ninguna hora la tiene en los dos días. */
  speedWidest: { t: number; a: number; b: number } | null;
}

/** Los dos días, a las mismas horas de Chile: si no, no se comparan. */
export function compareDays(a: DayPlayer, b: DayPlayer): DayComparison {
  const span = (d: DayPlayer) => (d.data.to - d.data.from) / 1000;
  if (a.data.day === b.data.day) throw new Error(`Un día no se compara consigo mismo: ${a.data.day}.`);
  if (clockLabel(a.data.from) !== clockLabel(b.data.from) || span(a) !== span(b)) {
    throw new Error(
      `Los dos días tienen que cubrir las mismas horas: ${clockLabel(a.data.from)}–${clockLabel(a.data.to)} y ${clockLabel(b.data.from)}–${clockLabel(b.data.to)}.`,
    );
  }
  const sa = microsSeries(a, DAY_SERIES_STEP_S);
  const sb = microsSeries(b, DAY_SERIES_STEP_S);
  const street = sa.map((p, i) => ({ t: p.t, a: p.micros, b: sb[i].micros }));
  const widest = street.reduce((w, p) => (Math.abs(p.a - p.b) > Math.abs(w.a - w.b) ? p : w), street[0]);
  const vb = speedByHour(b);
  const speed = speedByHour(a).map((h, i) => ({ t: h.t, a: h.kmh, b: vb[i]?.kmh ?? null }));
  const both = speed.filter((h): h is { t: number; a: number; b: number } => h.a != null && h.b != null);
  const speedWidest = both.length > 0 ? both.reduce((w, h) => (Math.abs(h.a - h.b) > Math.abs(w.a - w.b) ? h : w)) : null;
  const day = (p: DayPlayer, series: typeof sa): ComparedDay => ({
    day: p.data.day,
    dayType: p.data.dayType,
    distinct: distinctMicros(p.data),
    peak: series.reduce((m, q) => (q.micros > m.micros ? { t: q.t, micros: q.micros } : m), { t: series[0].t, micros: series[0].micros }),
  });
  return { a: day(a, sa), b: day(b, sb), from: a.data.from, to: a.data.to, street, speed, widest, speedWidest };
}

// ── Lo que dice el carrusel ────────────────────────────────────────────────

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** «Jueves 10 dic»: el día sin el año, para nombrarlo junto a otro del mismo año. */
export function shortDayLabel(day: string): string {
  return dayLabel(day).replace(/ \d{4}$/, '');
}

const kmh = (v: number) => `${Math.round(v)} km/h`;

/** Lo que dice cada lámina del carrusel y los textos para publicarlo. */
export interface DayCarouselTexts {
  title: string;
  cover: { kicker: string; title: string; caption: string; alt: string };
  maps: { kicker: string; title: string; labels: [string, string]; alt: string };
  street: { kicker: string; title: string; legend: [string, string]; phrase: string; alt: string };
  speed: { kicker: string; title: string; legend: [string, string]; phrase: string; alt: string };
  x: string;
  instagram: string;
}

/**
 * Las láminas y los textos del carrusel: la portada con lo más que hubo en la
 * calle; los dos días a la hora en que más se apartan; las micros en la calle
 * de todo el rato, con cuántas distintas anduvieron; y la velocidad de cada
 * hora, con la hora en que más se aparta. En X va el enlace al visor al final
 * y, si no cabe todo, quedan fuera la velocidad y después lo más que hubo; en
 * Instagram, sin enlace, cada frase en su renglón. Ningún texto alternativo
 * se corta: si no cabe, va sin la lista de cada hora.
 */
export function dayCarouselTexts(cmp: DayComparison, title = dayTitle(cmp.a.day, cmp.a.dayType, cmp.from, cmp.to)): DayCarouselTexts {
  const clock = (t: number) => clockLabel(cmp.from + t * 1000);
  const span = (cmp.to - cmp.from) / 1000;
  const hours = `de ${clock(0)} a ${clock(span)}`;
  const aName = shortDayLabel(cmp.a.day);
  const bName = shortDayLabel(cmp.b.day);
  const bLower = lowerFirst(bName);
  const aFull = lowerFirst(dayLabel(cmp.a.day));
  const legend: [string, string] = [aName, bName];
  const { peak } = cmp.a;
  const { widest, speedWidest } = cmp;
  const stepMin = Math.round(DAY_SERIES_STEP_S / 60);

  const cover = {
    kicker: `${dayLabel(cmp.a.day)} · ${hours}`,
    title,
    caption: `micros en la calle a las ${clock(peak.t)}`,
    alt: `Mapa del Gran Concepción con las ${count(peak.micros)} micros con GPS que había en la calle a las ${clock(peak.t)} del ${aFull}, cada una como un cuadrado verde sobre su recorrido. Título: ${title}.`,
  };

  const maps = {
    kicker: 'Micros en la calle',
    title: `A las ${clock(widest.t)}`,
    labels: legend,
    alt: `Dos mapas del Gran Concepción con el mismo encuadre y las micros con GPS en la calle a las ${clock(widest.t)}: a la izquierda, en verde, el ${lowerFirst(aName)}, ${count(widest.a)}; a la derecha, en gris, el ${bLower}, ${count(widest.b)}.`,
  };

  const distinctPhrase = `En todo el rato anduvieron ${count(cmp.a.distinct)} micros distintas; el ${bLower}, ${count(cmp.b.distinct)}.`;
  const describe = (name: string, color: string, values: number[], peakOf: ComparedDay['peak']) =>
    `El ${lowerFirst(name)}, en ${color}, empezó con ${count(values[0])} y terminó con ${count(values[values.length - 1])}; lo más, ${count(peakOf.micros)} a las ${clock(peakOf.t)}.`;
  const street = {
    kicker: `${capitalize(hours)}, cada ${stepMin} minutos`,
    title: 'Micros en la calle',
    legend,
    phrase: distinctPhrase,
    alt: [
      `Gráfico de las micros con GPS en la calle cada ${stepMin} minutos, ${hours}.`,
      describe(aName, 'verde', cmp.street.map((p) => p.a), cmp.a.peak),
      describe(bName, 'gris', cmp.street.map((p) => p.b), cmp.b.peak),
      distinctPhrase,
    ].join(' '),
  };

  const speedPhrase = !speedWidest
    ? null
    : Math.round(speedWidest.a) === Math.round(speedWidest.b)
      ? `Cada hora anduvieron a la misma velocidad que el ${bLower}.`
      : `De ${clock(speedWidest.t)} a ${clock(speedWidest.t + HOUR_S)} anduvieron a ${kmh(speedWidest.a)}; el ${bLower}, a ${kmh(speedWidest.b)}.`;
  const measured = cmp.speed.filter((h) => h.a != null || h.b != null);
  const speedLead = `Gráfico de barras de la velocidad de las micros con GPS por su recorrido, con sus paradas, cada hora de ${clock(measured[0]?.t ?? 0)} a ${clock((measured[measured.length - 1]?.t ?? 0) + HOUR_S)}: el ${lowerFirst(aName)} en verde y el ${bLower} en gris.`;
  const perHour = measured.map((h) => `${clock(h.t)}, ${h.a != null ? Math.round(h.a) : 'sin dato'} y ${h.b != null ? Math.round(h.b) : 'sin dato'} km/h`).join('; ');
  let speedAlt = [speedLead, `${capitalize(perHour)}.`, speedPhrase].filter(Boolean).join(' ');
  if (speedAlt.length > ALT_MAX) speedAlt = [speedLead, speedPhrase].filter(Boolean).join(' ');
  const speed = {
    kicker: 'Por su recorrido, con sus paradas',
    title: 'Velocidad de las micros',
    legend,
    phrase: speedPhrase ?? `Sin velocidad medida ${hours}.`,
    alt: speedAlt,
  };

  const date = formatIsoDate(cmp.a.day);
  const peakPhrase = `Lo más: ${count(peak.micros)} micros en la calle a las ${clock(peak.t)}.`;
  const widestPhrase = `A las ${clock(widest.t)} había ${count(widest.a)} micros en la calle; el ${bLower}, ${count(widest.b)}.`;
  const lead = `${title} en el Gran Concepción, según el GPS de las micros.`;
  const options = [
    [lead, widestPhrase, peakPhrase, speedPhrase, VISOR_SITE],
    [lead, widestPhrase, peakPhrase, VISOR_SITE],
    [lead, widestPhrase, VISOR_SITE],
  ].map((parts) => parts.filter(Boolean).join(' '));
  const x = options.find((text) => xLength(text) <= X_MAX) ?? options[options.length - 1];
  const instagram = [
    `${title} · ${date}`,
    `${capitalize(hours)}, las micros con GPS en el Gran Concepción, junto al ${bLower} a las mismas horas.`,
    [peakPhrase, widestPhrase, distinctPhrase, speedPhrase].filter(Boolean).join('\n'),
    `${MEASURED_BY_GPS} Mapa y llegadas en vivo: enlace en el perfil.`,
  ].join('\n\n');

  return { title, cover, maps, street, speed, x, instagram };
}
