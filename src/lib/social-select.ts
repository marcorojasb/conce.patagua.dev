// Qué merece salir en redes de lo que ve el GPS: un desvío nuevo, un taco
// fuera de lo común y el fin de uno ya publicado. Lo usan el simulacro
// (scripts/rrss/simulacro.ts), que lo corre sobre días ya pasados para ver
// cuántos borradores habrían salido, y más adelante el vigía de los avisos en
// vivo. Nada de esto publica: elige borradores, que pasan por una persona.
//
// Mira solo la evidencia general que ya dan los detectores del recolector y
// las reglas del visor, nunca un paradero o una línea por su nombre:
// - datos de hace 15 minutos o menos (ningún aviso sale con datos viejos);
// - un desvío, si es novedad como lo dice el visor (isNewGpsDetour: sigue, y
//   a esta hora no es lo de siempre ni se repite de otros días), de calle
//   (varias líneas dejaron de pasar por esos paraderos) y la lista lo trae
//   sin faltar desde hace DETOUR_CONFIRM_MS: dos vueltas del recolector
//   después de la primera. No basta la hora de su aviso: un tramo puede
//   asomarse a la lista una sola vez, horas después de su aviso (en el
//   simulacro del 10 al 12 dic, 5 de 22 estuvieron en una sola lista; con
//   el detector del 12 dic ya ninguno, pero uno duró 15 min). Uno
//   de una sola línea queda en el visor y fuera de redes: repetido con el
//   detector del 12 dic (fin junto con la calle, paraderos de las puntas y
//   desde cuándo vuelven a pasar), de los 6 que habrían salido las pasadas
//   desde el borrador confirman 1; en los otros 5 pasan tan pocas micros que
//   no hay con qué comparar, y en 3 de ellos ya habían vuelto a pasar al
//   salir el borrador o volvieron a los pocos minutos. De los 6 de calle, en
//   2 dejaron de pasar, en 3 pasaron menos y 1 sin con qué comparar (con el
//   detector anterior, de 7 de una línea se confirmaba 1);
// - un taco, apenas lo dice el detector (ya pide dos evaluaciones seguidas),
//   una vez por día de Chile por trecho, y nada de tacos mientras la fuente
//   no manda el GPS (no se sabe si uno sigue);
// - el fin, solo de lo que ya salió: el desvío que volvió a pasar o el taco
//   que el detector dejó de ver. Un desvío publicado que la lista deja de
//   traer sin fin (se juntó con otro, se olvidó, lo cubre un aviso oficial o
//   terminó hace más de una hora) no tiene respuesta segura: pasados
//   DETOUR_CONFIRM_MS sin volver, queda para que una persona lo revise.

import type { Taco } from '@/lib/anomalies';
import { chileDate } from '@/lib/chile-time';
import { isNewGpsDetour, type GpsDetourSection } from '@/lib/gps-detours';

/** Cuánto tiene que seguir un desvío en la lista para salir: dos vueltas de 15 min del recolector después de la primera. */
export const DETOUR_CONFIRM_MS = 30 * 60_000;
/** Lo más viejo que pueden ser los datos de un aviso. */
export const SOCIAL_MAX_AGE_MS = 15 * 60_000;

/** Lo que ya salió, para no repetirlo y para saber de qué toca avisar el fin. Se guarda como JSON. */
export interface SocialLog {
  /** Desvíos publicados, por id del tramo: cuándo salió, cuándo salió su fin y, si la lista lo dejó de traer sin fin, cuándo quedó para revisar. */
  detours: Record<string, { postedAt: number; endedAt: number | null; lostAt?: number }>;
  /** Tacos publicados, por trecho («<paradero>><paradero>»): el día de Chile, cuándo salió y cuándo dejó de verse. */
  tacos: Record<string, { day: string; postedAt: number; endedAt: number | null }>;
  /** Desvíos que siguen sin publicar: desde cuándo los trae la lista sin faltar (ms). Uno que falta en una lista al día empieza de nuevo. */
  listed: Record<string, number>;
  /** Desvíos publicados, sin fin, que la lista no trae: desde cuándo faltan sin volver (ms). */
  missing: Record<string, number>;
}

export const emptySocialLog = (): SocialLog => ({ detours: {}, tacos: {}, listed: {}, missing: {} });

export type SocialPick =
  | { kind: 'desvio'; section: GpsDetourSection }
  | { kind: 'desvio-fin'; section: GpsDetourSection; endedAt: number }
  /** Uno publicado que la lista dejó de traer sin fin desde `since`: no se sabe si volvieron a pasar; lo revisa una persona. */
  | { kind: 'desvio-fuera'; id: string; since: number }
  | { kind: 'taco'; taco: Taco }
  | { kind: 'taco-fin'; id: string; endedAt: number };

export interface SocialInput {
  now: number;
  /** Desvíos del visor (resolveGpsDetours) y cuándo los calculó el recolector (generatedAt, ms); null sin lista. */
  sections: readonly GpsDetourSection[];
  detoursAt: number | null;
  /** Tacos del visor (resolveAnomalies) y cuándo evaluaron los detectores (ms); null sin evaluación. */
  tacos: readonly Taco[];
  tacosAt: number | null;
  /** Si en esa evaluación la fuente no mandaba el GPS de la mayoría de las líneas (ResolvedAnomalies.outage). */
  outage: boolean;
}

const fresh = (at: number | null, now: number): at is number => at != null && at > 0 && now - at <= SOCIAL_MAX_AGE_MS && at <= now + 60_000;

/** Los borradores que tocan ahora, en orden: primero los fines, después lo nuevo (desvíos y tacos, de lo más antiguo a lo más nuevo). */
export function pickSocialPosts(input: SocialInput, log: SocialLog): SocialPick[] {
  const { now } = input;
  const ends: SocialPick[] = [];
  const news: SocialPick[] = [];
  if (fresh(input.detoursAt, now)) {
    for (const section of input.sections) {
      const posted = log.detours[section.id];
      if (posted) {
        if (posted.endedAt == null && section.endedAt != null) ends.push({ kind: 'desvio-fin', section, endedAt: section.endedAt });
        continue;
      }
      if (section.kind !== 'calle' || !isNewGpsDetour(section)) continue;
      if (now - (log.listed[section.id] ?? now) >= DETOUR_CONFIRM_MS) news.push({ kind: 'desvio', section });
    }
    for (const [id, since] of Object.entries(log.missing)) {
      const posted = log.detours[id];
      const back = input.sections.some((s) => s.id === id);
      if (posted && posted.endedAt == null && posted.lostAt == null && !back && now - since >= DETOUR_CONFIRM_MS) ends.push({ kind: 'desvio-fuera', id, since });
    }
  }
  // Sin el GPS de la fuente, que no se vea un taco no dice que terminó.
  if (!input.outage && fresh(input.tacosAt, now)) {
    const day = chileDate(new Date(now));
    const seen = new Set(input.tacos.map((t) => t.id));
    for (const [id, posted] of Object.entries(log.tacos)) {
      if (posted.endedAt == null && !seen.has(id)) ends.push({ kind: 'taco-fin', id, endedAt: input.tacosAt });
    }
    for (const taco of input.tacos) {
      const posted = log.tacos[taco.id];
      if (posted && (posted.day === day || posted.endedAt == null)) continue;
      news.push({ kind: 'taco', taco });
    }
  }
  const since = (p: SocialPick) => (p.kind === 'desvio' ? p.section.since : p.kind === 'taco' ? p.taco.since : 0);
  return [...ends, ...news.sort((a, b) => since(a) - since(b))];
}

/** El registro después de sacar `picks` con lo que trae `input`: lo que salió y, con una lista al día, desde cuándo trae cada desvío. */
export function recordSocialPicks(log: SocialLog, picks: readonly SocialPick[], input: SocialInput): SocialLog {
  const { now } = input;
  const next: SocialLog = { detours: { ...log.detours }, tacos: { ...log.tacos }, listed: log.listed, missing: log.missing };
  for (const pick of picks) {
    if (pick.kind === 'desvio') next.detours[pick.section.id] = { postedAt: now, endedAt: null };
    else if (pick.kind === 'desvio-fin') next.detours[pick.section.id] = { ...next.detours[pick.section.id], endedAt: pick.endedAt };
    else if (pick.kind === 'desvio-fuera') next.detours[pick.id] = { ...next.detours[pick.id], lostAt: now };
    else if (pick.kind === 'taco') next.tacos[pick.taco.id] = { day: chileDate(new Date(now)), postedAt: now, endedAt: null };
    else next.tacos[pick.id] = { ...next.tacos[pick.id], endedAt: pick.endedAt };
  }
  if (fresh(input.detoursAt, now)) {
    next.listed = {};
    next.missing = {};
    const ids = new Set(input.sections.map((s) => s.id));
    for (const section of input.sections) {
      if (section.endedAt == null && !next.detours[section.id]) next.listed[section.id] = log.listed[section.id] ?? now;
    }
    for (const [id, posted] of Object.entries(next.detours)) {
      if (posted.endedAt == null && posted.lostAt == null && !ids.has(id)) next.missing[id] = log.missing[id] ?? now;
    }
  }
  return next;
}
