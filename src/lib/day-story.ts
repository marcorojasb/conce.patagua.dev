// Lo que dice el video de un rato de un día (src/brand/day-video.ts,
// scripts/rrss/video.ts): el título («Un sábado por la mañana»), la fecha, las
// frases que aparecen mientras corre, la del cuadro quieto del final y los
// textos para publicarlo (X, Instagram y el texto alternativo), con las
// reglas de los avisos (src/lib/social-posts.ts): X hasta 280 caracteres como
// los cuenta X con el enlace al final, Instagram sin enlace. Todo sale de la
// curva de micros en la calle del rato (microsSeries de src/lib/day-tracks.ts):
// ninguna frase se escribe a mano para un día.

import { formatIsoDate } from '@/lib/chile-time';
import { clockLabel } from '@/lib/service-notices';
import { ALT_MAX, MEASURED_BY_GPS, VISOR_SITE, X_MAX, xLength } from '@/lib/social-posts';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

const weekdayOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Una cifra como se escriben en Chile: «1.042». */
export const count = (n: number) => Math.round(n).toLocaleString('es-CL');

/** «Sábado 12 dic 2026», con la forma de las fechas del visor. */
export function dayLabel(day: string): string {
  return `${capitalize(weekdayOf(day))} ${formatIsoDate(day)}`;
}

/** Un rato de más de esto, en horas, no es una parte del día: el título dice solo el día. */
const PART_OF_DAY_MAX_H = 10;

/**
 * El título del video: el día de la semana (con «festivo» si es un festivo
 * que no cae en domingo) y la parte del día que lleva la hora del medio del
 * rato: «Un sábado por la mañana», «Un martes festivo por la tarde».
 */
export function dayTitle(day: string, dayType: 0 | 1 | 2, from: number, to: number): string {
  const weekday = weekdayOf(day);
  const name = dayType === 2 && weekday !== 'domingo' ? `${weekday} festivo` : weekday;
  if ((to - from) / 3_600_000 > PART_OF_DAY_MAX_H) return `Un ${name}`;
  const hour = Number(clockLabel((from + to) / 2).slice(0, 2));
  const part = hour < 6 ? 'de madrugada' : hour < 13 ? 'por la mañana' : hour < 20 ? 'por la tarde' : 'por la noche';
  return `Un ${name} ${part}`;
}

export interface DayScene {
  /** Desde qué segundo del rato vale la frase. */
  t: number;
  text: string;
}

/** Las frases del video y la del final. */
export interface DayStory {
  scenes: DayScene[];
  /** La del cuadro quieto del final: lo más que hubo y cuántas micros distintas anduvieron. */
  closing: string;
}

/** El rato con que se busca cuándo más se sumaron micros, en segundos. */
export const DAY_SCENE_RISE_S = 2 * 3600;

/** «una cada 19 segundos» o «una cada 3 minutos»: cada cuánto se sumó una micro, en promedio. */
function everyLabel(seconds: number): string {
  return seconds < 90 ? `una cada ${Math.round(seconds)} segundos` : `una cada ${Math.round(seconds / 60)} minutos`;
}

/**
 * Las frases del video, de las cifras del rato: cómo empieza, las dos horas
 * en que más micros se sumaron (y a qué ritmo) y lo más que hubo; al final,
 * lo más que hubo y cuántas micros distintas anduvieron (`distinct`). Dos
 * frases a menos de una décima del rato no se alcanzan a leer: queda la que
 * viene después; si lo más que hubo cae en la última décima, lo dice solo el
 * final.
 */
export function dayStory(series: ReadonlyArray<{ t: number; micros: number }>, from: number, distinct: number): DayStory {
  if (series.length === 0) return { scenes: [], closing: '' };
  const first = series[0];
  const last = series[series.length - 1];
  const span = last.t - first.t;
  const peak = series.reduce((a, b) => (b.micros > a.micros ? b : a), first);
  const at = (t: number) => clockLabel(from + t * 1000);
  const scenes: DayScene[] = [
    {
      t: first.t,
      text: first.micros < peak.micros / 10 ? `${at(first.t)}. Salen las primeras micros.` : `${at(first.t)}. Ya hay ${count(first.micros)} micros en la calle.`,
    },
  ];
  // Las dos horas en que más se sumaron, si el rato las tiene.
  let rise: { from: (typeof series)[number]; to: (typeof series)[number] } | null = null;
  for (const a of series) {
    const b = series.find((p) => p.t >= a.t + DAY_SCENE_RISE_S);
    if (b && b.micros - a.micros > (rise ? rise.to.micros - rise.from.micros : 0)) rise = { from: a, to: b };
  }
  if (rise) {
    const added = rise.to.micros - rise.from.micros;
    scenes.push({ t: rise.to.t, text: `De ${at(rise.from.t)} a ${at(rise.to.t)} se sumaron ${count(added)} micros, ${everyLabel((rise.to.t - rise.from.t) / added)}.` });
  }
  if (peak.t - first.t < span * 0.9) scenes.push({ t: peak.t, text: `${at(peak.t)}. ${count(peak.micros)} micros en la calle, lo más del rato.` });
  scenes.sort((a, b) => a.t - b.t);
  return {
    scenes: scenes.filter((s, i) => i === scenes.length - 1 || scenes[i + 1].t - s.t >= span / 10),
    closing: `Lo más: ${count(peak.micros)} micros a las ${at(peak.t)}. En todo el rato anduvieron ${count(distinct)} distintas.`,
  };
}

/** La frase que va a los `t` segundos: la de la última escena que empezó. */
export function sceneAt(scenes: readonly DayScene[], t: number): string {
  let text = scenes[0]?.text ?? '';
  for (const s of scenes) if (s.t <= t) text = s.text;
  return text;
}

/** Lo que va con el video: el texto para X, el de Instagram y el texto alternativo. */
export interface DayVideoTexts {
  x: string;
  instagram: string;
  alt: string;
}

/**
 * Los textos del video, con las mismas frases que lleva (`story`). En X va el
 * enlace al visor al final y, si no cabe todo, se dejan fuera las frases del
 * medio; en Instagram, sin enlace (ahí no se puede tocar), cada frase en su
 * renglón.
 */
export function dayVideoTexts(input: { title: string; day: string; from: number; to: number; story: DayStory }): DayVideoTexts {
  const { title, story } = input;
  const date = formatIsoDate(input.day);
  const span = `de ${clockLabel(input.from)} a ${clockLabel(input.to)}`;
  const lead = `${title} en el Gran Concepción: el ${date}, ${span}, según el GPS de las micros.`;
  const middle = story.scenes.slice(1).map((s) => s.text);
  let x = [lead, ...middle, story.closing, VISOR_SITE].join(' ');
  if (xLength(x) > X_MAX) x = [lead, story.closing, VISOR_SITE].join(' ');
  const instagram = [
    `${title} · ${date}`,
    `${capitalize(span)}, cada cuadrado verde es una micro con GPS en el Gran Concepción, por su recorrido.`,
    [...story.scenes.map((s) => s.text), story.closing].join('\n'),
    `${MEASURED_BY_GPS} Mapa y llegadas en vivo: enlace en el perfil.`,
  ].join('\n\n');
  const altLead = [
    `Video vertical de un mapa del Gran Concepción con las micros que vio el GPS el ${date}, ${span}, como cuadrados verdes que avanzan por sus calles; la cámara se acerca al centro y vuelve a alejarse.`,
    'Arriba, la hora y cuántas micros hay en la calle; abajo, una frase y la curva del rato.',
  ];
  // Sin cortar ninguna frase: si no cabe todo, sin las del medio.
  let alt = [...altLead, ...story.scenes.map((s) => s.text), story.closing].join(' ');
  if (alt.length > ALT_MAX) alt = [...altLead, story.closing].join(' ');
  return { x, instagram, alt };
}
