// Cuentas de la lista de micros (src/data/fleet-registry.generated.ts): por
// marca, por línea, por año y la búsqueda por patente o línea, para el
// artículo «Micros de alto estándar» del wiki. Solo cuenta lo que dicen la
// fuente en vivo y el Registro Nacional: el acceso universal de cada micro es
// el que marca la fuente, nunca uno deducido de la marca, el modelo o el año.

import { BUS_LINES, type BusLine } from '@/data/bus-lines';
import type { RegisteredBus } from '@/data/fleet-registry.generated';
import { fold, lineFamily } from './route-labels';

/**
 * País donde se fabrica el chasis de los modelos de cada marca que circulan
 * en el Gran Concepción (los Mercedes-Benz LO, Volkswagen, Agrale y Volare
 * son brasileños). El registro no dice la carrocería, que puede ser de otra
 * empresa y otro país. Sin la marca aquí, sin país.
 */
export const MAKE_COUNTRY: Readonly<Record<string, string>> = {
  'Mercedes-Benz': 'Brasil',
  Volkswagen: 'Brasil',
  Agrale: 'Brasil',
  Volare: 'Brasil',
  Marcopolo: 'Brasil',
  Zhongtong: 'China',
  Sunlong: 'China',
  'King Long': 'China',
  Yutong: 'China',
  Youyi: 'China',
  'Golden Dragon': 'China',
  Huanghai: 'China',
  Foton: 'China',
  BYD: 'China',
  Chevrolet: 'Japón',
  Isuzu: 'Japón',
};

const LINES = new Map(BUS_LINES.map((line) => [lineFamily(line.number), line]));

/** Línea (unidad de negocio) de un recorrido: «02AD» → la 2, Hualpensan. */
export function lineOfRoute(code: string): { key: string; label: string; line: BusLine | undefined } {
  const key = lineFamily(code);
  const line = LINES.get(key);
  return { key, label: line?.number ?? key, line };
}

/** Las líneas en que se vio la micro (casi siempre una). */
export function linesOfBus(bus: Pick<RegisteredBus, 'routes'>): string[] {
  return [...new Set(bus.routes.map((code) => lineFamily(code)))];
}

/**
 * Modelo sin el largo ni la versión que agrega la revisión técnica: los
 * Mercedes-Benz «LO 916 45», «LO 916 48 AUT» y «DW9 LO 916» son el LO 916.
 * Los demás quedan como los escribe el registro (en Zhongtong, «LCK6850 EVG»
 * es otro bus que «LCK6850D»).
 */
export function modelFamily(model: string): string {
  const mercedes = /\b(LO|OF) ?-?(\d{3,4})\b/.exec(model);
  return mercedes ? `${mercedes[1]} ${mercedes[2]}` : model;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** Los más comunes primero, y a igual cuenta por nombre. */
function ranked(counts: Map<string, number>): Array<[string, number]> {
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
}

function bump(counts: Map<string, number>, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

export interface MakeRow {
  make: string;
  country: string | null;
  buses: number;
  universal: number;
  /** Modelos (`modelFamily`), los más comunes primero. */
  models: Array<[string, number]>;
  firstYear: number | null;
  lastYear: number | null;
}

export function byMake(buses: readonly RegisteredBus[]): MakeRow[] {
  const groups = new Map<string, RegisteredBus[]>();
  for (const bus of buses) {
    if (!bus.make) continue;
    groups.set(bus.make, [...(groups.get(bus.make) ?? []), bus]);
  }
  return [...groups]
    .map(([make, list]) => {
      const models = new Map<string, number>();
      for (const bus of list) if (bus.model) bump(models, modelFamily(bus.model));
      const years = list.map((bus) => bus.year).filter((y): y is number => y !== null);
      return {
        make,
        country: MAKE_COUNTRY[make] ?? null,
        buses: list.length,
        universal: list.filter((bus) => bus.universal).length,
        models: ranked(models),
        firstYear: years.length ? Math.min(...years) : null,
        lastYear: years.length ? Math.max(...years) : null,
      };
    })
    .sort((a, b) => b.buses - a.buses || a.make.localeCompare(b.make, 'es'));
}

export interface LineRow {
  key: string;
  label: string;
  name: string | null;
  /** Micros vistas en la línea. */
  buses: number;
  /** Con ficha del registro. */
  withRecord: number;
  universal: number;
  medianYear: number | null;
  newestYear: number | null;
  /** Entraron al registro desde `since`. */
  recent: number;
  /** Flota inscrita: suma de la flota de los folios de la línea (null si ninguno). */
  registered: number | null;
  /** Marca y modelo más comunes. */
  topModel: [string, number] | null;
}

/**
 * Folio del registro → línea: la línea en que se vio la mayoría de sus micros.
 * Un folio es un servicio inscrito; una línea puede tener más de uno (la 50,
 * con dos empresas).
 */
export function folioLines(buses: readonly RegisteredBus[]): Map<string, string> {
  const votes = new Map<string, Map<string, number>>();
  for (const bus of buses) {
    if (!bus.folio) continue;
    const counts = votes.get(bus.folio) ?? new Map<string, number>();
    for (const line of linesOfBus(bus)) bump(counts, line);
    votes.set(bus.folio, counts);
  }
  const lines = new Map<string, string>();
  for (const [folio, counts] of votes) {
    const [best] = ranked(counts);
    if (best) lines.set(folio, best[0]);
  }
  return lines;
}

export function byLine(buses: readonly RegisteredBus[], since: string): LineRow[] {
  const groups = new Map<string, RegisteredBus[]>();
  for (const bus of buses) {
    for (const line of linesOfBus(bus)) groups.set(line, [...(groups.get(line) ?? []), bus]);
  }
  const folioFleet = new Map<string, number>();
  for (const bus of buses) if (bus.folio && bus.folioFleet) folioFleet.set(bus.folio, bus.folioFleet);
  const registered = new Map<string, number>();
  for (const [folio, line] of folioLines(buses)) {
    const fleet = folioFleet.get(folio);
    if (fleet) registered.set(line, (registered.get(line) ?? 0) + fleet);
  }
  return [...groups]
    .map(([key, list]) => {
      const { label, line } = lineOfRoute(key);
      const years = list.map((bus) => bus.year).filter((y): y is number => y !== null);
      const models = new Map<string, number>();
      for (const bus of list) if (bus.make) bump(models, [bus.make, bus.model && modelFamily(bus.model)].filter(Boolean).join(' '));
      return {
        key,
        label,
        name: line?.name ?? null,
        buses: list.length,
        withRecord: list.filter((bus) => bus.make || bus.year).length,
        universal: list.filter((bus) => bus.universal).length,
        medianYear: median(years),
        newestYear: years.length ? Math.max(...years) : null,
        recent: list.filter((bus) => bus.rntSince !== null && bus.rntSince >= since).length,
        registered: registered.get(key) ?? null,
        topModel: ranked(models)[0] ?? null,
      };
    })
    .sort((a, b) => compareLineKeys(a.key, b.key));
}

/** Por número («2» antes que «10»), y las que no son número (Biobús) al final. */
export function compareLineKeys(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  if (Number.isFinite(na)) return -1;
  if (Number.isFinite(nb)) return 1;
  return a.localeCompare(b, 'es');
}

export interface YearBand {
  label: string;
  buses: number;
  universal: number;
}

/** Cuántas micros con ficha hay por tramo de año de fabricación. */
export function yearBands(buses: readonly RegisteredBus[]): YearBand[] {
  const bands: Array<{ label: string; from: number; to: number }> = [
    { label: '2024 o después', from: 2024, to: Infinity },
    { label: '2019 a 2023', from: 2019, to: 2023 },
    { label: '2014 a 2018', from: 2014, to: 2018 },
    { label: '2009 a 2013', from: 2009, to: 2013 },
    { label: '2008 o antes', from: -Infinity, to: 2008 },
  ];
  return bands.map(({ label, from, to }) => {
    const list = buses.filter((bus) => bus.year !== null && bus.year >= from && bus.year <= to);
    return { label, buses: list.length, universal: list.filter((bus) => bus.universal).length };
  });
}

/**
 * Busca por patente («VTRH», sin guion ni espacios), por línea («30», «b0») o
 * por recorrido («30ZH»), sin tildes ni mayúsculas.
 */
export function matchesBusQuery(bus: Pick<RegisteredBus, 'plate' | 'routes'>, query: string): boolean {
  const q = fold(query).replace(/^linea\s+/, '').replace(/[\s.-]+/g, '').toUpperCase();
  if (!q) return true;
  if (bus.plate.startsWith(q)) return true;
  // Solo un número es una línea («2» es la 02); con letras, el comienzo del recorrido.
  const line = /^\d{1,3}$/.test(q) ? lineFamily(q) : null;
  return bus.routes.some((code) => code.toUpperCase().startsWith(q) || (line !== null && lineFamily(code) === line));
}
