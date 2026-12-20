// Jardines de la JUNJI y de Fundación Integra para la capa «Educación»
// (scripts/fetch-kindergartens.ts): cuáles funcionan sale del resumen de
// matrícula de educación parvularia por establecimiento del Mineduc (uno por
// año) y dónde están, de las capas de puntos del Mineduc (la de la JUNJI de
// abril de 2024 y la de educación parvularia de 2021, que trae a Integra).
// Un jardín que funciona pero que ninguna capa ubica queda fuera: nunca se
// adivina su posición.

import { schoolName } from './school-name.ts';

export type KindergartenOperator = 'junji' | 'integra';
/** Cómo lo lleva la JUNJI: lo administra ella, un tercero con sus fondos (VTF) o es un programa alternativo. */
export type KindergartenProgram = 'direct' | 'vtf' | 'alternative';

export interface OfficialKindergarten {
  /** junji-<código JUNJI> o integra-<código Integra>. */
  id: string;
  name: string;
  commune: string;
  operator: KindergartenOperator;
  /** Solo los de la JUNJI que trae su capa de 2024. */
  program: KindergartenProgram | null;
  enrollment: number;
  lat: number;
  lng: number;
}

/** Una fila del resumen de matrícula: un establecimiento con párvulos ese año. */
export interface EnrollmentRow {
  operator: KindergartenOperator;
  code: number;
  name: string;
  commune: string;
  enrollment: number;
}

export interface LocatedPoint {
  lat: number;
  lng: number;
  program?: KindergartenProgram | null;
}

export interface Bbox {
  south: number;
  north: number;
  west: number;
  east: number;
}

/** ORIGEN del resumen: 2 JUNJI, 3 Integra (1 son los del Mineduc, que ya trae el directorio de colegios). */
const ORIGIN: Record<string, KindergartenOperator> = { '2': 'junji', '3': 'integra' };

/** Separa una línea del CSV del resumen (`,`, comillas dobles opcionales). */
export function splitCommaLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * «S.C. AITUÉ» → «Sala Cuna Aitué», «PASO A PASITO» → «Paso a Pasito»: los
 * nombres como los escribe el directorio de colegios (schoolName), con la sigla
 * de sala cuna de Integra escrita entera y la «a» en minúscula entre palabras.
 */
export function kindergartenName(raw: string): string {
  return schoolName(raw)
    .replace(/^S\.\s?C\.\s*/, 'Sala Cuna ')
    .replace(/(?<=\S )A(?= \S)/g, 'a');
}

/** Los jardines de la JUNJI y de Integra con párvulos matriculados en el resumen. */
export function parseEnrollment(csv: string): EnrollmentRow[] {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const header = splitCommaLine(lines[0]).map((h) => h.trim());
  const col = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`El resumen no trae la columna ${name}`);
    return i;
  };
  const c = { origin: col('ORIGEN'), code: col('ID_ESTAB'), name: col('NOM_ESTAB'), commune: col('NOM_COM_ESTAB'), total: col('N_TOTAL') };
  const rows: EnrollmentRow[] = [];
  for (const line of lines.slice(1)) {
    const f = splitCommaLine(line);
    const operator = ORIGIN[f[c.origin]?.trim() ?? ''];
    const code = Number(f[c.code]);
    const enrollment = Number(f[c.total]);
    if (!operator || !Number.isInteger(code) || !(enrollment > 0)) continue;
    rows.push({ operator, code, name: kindergartenName(f[c.name]), commune: schoolName(f[c.commune]), enrollment });
  }
  return rows;
}

/** PROGRAMA_E de la capa de la JUNJI. */
export function programOf(raw: string | null | undefined): KindergartenProgram | null {
  const text = (raw ?? '').toUpperCase();
  if (text.includes('VTF')) return 'vtf';
  if (text.includes('ADM. DIRECTA') || text.includes('ADMINISTRACIÓN DIRECTA')) return 'direct';
  if (text.includes('ALTERNATIVO')) return 'alternative';
  return null;
}

/**
 * Junta lo que funciona con dónde está: primero la capa de la JUNJI (más
 * nueva), después la de educación parvularia. Devuelve los ubicados dentro del
 * bbox y cuántos de los que funcionan quedaron sin ubicar.
 */
export function locateKindergartens(
  rows: readonly EnrollmentRow[],
  junjiPoints: ReadonlyMap<number, LocatedPoint>,
  parvulariaPoints: ReadonlyMap<string, LocatedPoint>,
  bbox: Bbox,
): { kindergartens: OfficialKindergarten[]; unlocated: number } {
  const kindergartens: OfficialKindergarten[] = [];
  let unlocated = 0;
  for (const row of rows) {
    // El resumen es de todo el país; las capas ubican algunos jardines de otras
    // comunas (Cañete, Florida) en la oficina regional de Concepción.
    if (!GREATER_CONCEPCION_COMMUNES.has(row.commune)) continue;
    const junji = row.operator === 'junji' ? junjiPoints.get(row.code) : undefined;
    const point = junji ?? parvulariaPoints.get(`${row.operator}-${row.code}`);
    if (!point) {
      unlocated++;
      continue;
    }
    if (point.lat < bbox.south || point.lat > bbox.north || point.lng < bbox.west || point.lng > bbox.east) continue;
    kindergartens.push({
      id: `${row.operator}-${row.code}`,
      name: row.name,
      commune: row.commune,
      operator: row.operator,
      program: junji?.program ?? null,
      enrollment: row.enrollment,
      lat: Math.round(point.lat * 1e6) / 1e6,
      lng: Math.round(point.lng * 1e6) / 1e6,
    });
  }
  // Un mismo punto para jardines de varias comunas es una oficina (la capa de
  // 2021 pone ahí los programas rurales de la JUNJI), no el jardín: quedan sin ubicar.
  const communesAt = new Map<string, Set<string>>();
  for (const k of kindergartens) {
    const key = `${k.lat},${k.lng}`;
    communesAt.set(key, (communesAt.get(key) ?? new Set()).add(k.commune));
  }
  const placed = kindergartens.filter((k) => (communesAt.get(`${k.lat},${k.lng}`)?.size ?? 0) < 2);
  unlocated += kindergartens.length - placed.length;
  placed.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id));
  return { kindergartens: placed, unlocated };
}

/** Comunas del Gran Concepción como las escribe schoolName (para contar los que quedan sin ubicar). */
export const GREATER_CONCEPCION_COMMUNES = new Set([
  'Concepción',
  'Coronel',
  'Chiguayante',
  'Hualqui',
  'Lota',
  'Penco',
  'San Pedro de la Paz',
  'Santa Juana',
  'Talcahuano',
  'Tomé',
  'Hualpén',
]);
