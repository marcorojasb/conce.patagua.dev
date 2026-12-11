// Lugares que abren la ficha de lugar (`?poi=`): el aeropuerto y los centros
// de atracción (siempre cargados), los establecimientos de la capa Salud (Minsal) y los de
// Educación (colegios del Mineduc, jardines de la JUNJI y de Integra, y los demás
// jardines, institutos y universidades de OSM). Salud y Educación bajan al
// prender su capa o al abrir uno por enlace; las capas y la ficha comparten estas cargas.

import { AIRPORT } from '@/data/airport';
import { POIS } from '@/data/pois.generated';
import type { HealthPlace } from '@/data/health.generated';
import type { School } from '@/data/schools.generated';
import type { OfficialSchool } from '@/data/school-directory.generated';
import type { OfficialKindergarten } from '@/data/kindergartens.generated';
import type { Poi } from '@/types/transport';

export type Place =
  | { source: 'airport'; id: string; name: string; lat: number; lng: number }
  | { source: 'poi'; id: string; name: string; lat: number; lng: number; poi: Poi }
  | { source: 'health'; id: string; name: string; lat: number; lng: number; health: HealthPlace }
  | { source: 'school'; id: string; name: string; lat: number; lng: number; school: OfficialSchool }
  | { source: 'kindergarten'; id: string; name: string; lat: number; lng: number; kindergarten: OfficialKindergarten }
  | { source: 'education'; id: string; name: string; lat: number; lng: number; education: School };

export interface EducationData {
  official: readonly OfficialSchool[];
  /** Jardines de la JUNJI y de Integra. */
  kindergartens: readonly OfficialKindergarten[];
  /** Jardines, institutos y universidades de OSM (los colegios salen del Mineduc), sin los que repiten un jardín de la JUNJI o de Integra. */
  osm: readonly School[];
}

/** Un jardín de OSM a esta distancia de uno de la JUNJI o de Integra es el mismo. */
const TWIN_M = 50;
/** Con el mismo nombre, hasta esta distancia. */
const NAMED_TWIN_M = 150;

/** «Jardín Infantil Los Notros» y «Los Notros» se llaman igual. */
function bareName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(jardin|infantil|sala|cuna|y|de|del|la|el|los|las)\b/g, ' ')
    .replace(/[^a-z0-9]/g, '');
}

function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLng = (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

/**
 * Los jardines de OSM que no repiten uno de la JUNJI o de Integra: el mismo
 * lugar (a 50 m o menos) o el mismo nombre cerca (150 m). Quedan los
 * particulares y los que las capas oficiales no ubican; institutos y
 * universidades pasan todos.
 */
export function withoutOfficialTwins(osm: readonly School[], official: readonly OfficialKindergarten[]): School[] {
  const named = official.map((k) => ({ k, name: bareName(k.name) }));
  return osm.filter((s) => {
    if (s.kind !== 'kindergarten') return true;
    const name = bareName(s.name);
    return !named.some(({ k, name: officialName }) => {
      const d = metersBetween(s, k);
      return d <= TWIN_M || (d <= NAMED_TWIN_M && name !== '' && name === officialName);
    });
  });
}

let health: readonly HealthPlace[] | null = null;
let healthPromise: Promise<readonly HealthPlace[]> | null = null;
let education: EducationData | null = null;
let educationPromise: Promise<EducationData> | null = null;
let byId: Map<string, Place> | null = null;

export function loadHealthPlaces(): Promise<readonly HealthPlace[]> {
  if (health) return Promise.resolve(health);
  healthPromise ??= import('@/data/health.generated').then(
    (mod) => {
      health = mod.HEALTH_PLACES;
      byId = null;
      return health;
    },
    (err: unknown) => {
      healthPromise = null;
      throw err;
    },
  );
  return healthPromise;
}

export function loadEducationPlaces(): Promise<EducationData> {
  if (education) return Promise.resolve(education);
  educationPromise ??= Promise.all([
    import('@/data/schools.generated'),
    import('@/data/school-directory.generated'),
    import('@/data/kindergartens.generated'),
  ]).then(
    ([osm, mineduc, early]) => {
      education = {
        official: mineduc.OFFICIAL_SCHOOLS,
        kindergartens: early.OFFICIAL_KINDERGARTENS,
        osm: withoutOfficialTwins(
          osm.SCHOOLS.filter((s) => s.kind !== 'school'),
          early.OFFICIAL_KINDERGARTENS,
        ),
      };
      byId = null;
      return education;
    },
    (err: unknown) => {
      educationPromise = null;
      throw err;
    },
  );
  return educationPromise;
}

function index(): Map<string, Place> {
  if (byId) return byId;
  const map = new Map<string, Place>();
  const put = (place: Place) => {
    // Un centro de atracción gana: la universidad de OSM puede estar en las dos listas.
    if (!map.has(place.id)) map.set(place.id, place);
  };
  put({ source: 'airport', id: AIRPORT.id, name: AIRPORT.name, lat: AIRPORT.lat, lng: AIRPORT.lng });
  for (const poi of POIS) put({ source: 'poi', id: poi.id, name: poi.name, lat: poi.lat, lng: poi.lng, poi });
  for (const h of health ?? []) put({ source: 'health', id: h.id, name: h.name, lat: h.lat, lng: h.lng, health: h });
  for (const s of education?.official ?? []) put({ source: 'school', id: s.id, name: s.name, lat: s.lat, lng: s.lng, school: s });
  for (const k of education?.kindergartens ?? []) put({ source: 'kindergarten', id: k.id, name: k.name, lat: k.lat, lng: k.lng, kindergarten: k });
  for (const s of education?.osm ?? []) put({ source: 'education', id: s.id, name: s.name, lat: s.lat, lng: s.lng, education: s });
  byId = map;
  return map;
}

/** Todos los lugares cargados hasta ahora (el aeropuerto y los centros de atracción siempre). */
export function allPlaces(): Place[] {
  return [...index().values()];
}

/** El lugar si ya está cargado (los centros de atracción siempre). */
export function placeNow(id: string): Place | null {
  return index().get(id) ?? null;
}

const HEALTH_ID = /^minsal-\d+$/;
const SCHOOL_ID = /^(rbd|junji|integra)-\d+$/;
const OSM_ID = /^osm-(node|way|relation)-\d+$/;

/**
 * Si el id puede ser un lugar: los de Salud y Educación se confirman al
 * cargar su dato, así un enlace a uno no se descarta antes de tiempo.
 */
export function mayBePlace(id: string): boolean {
  return placeNow(id) != null || HEALTH_ID.test(id) || SCHOOL_ID.test(id) || OSM_ID.test(id);
}

/** Carga lo que haga falta y devuelve el lugar, o null si no existe. */
export async function loadPlace(id: string): Promise<Place | null> {
  const now = placeNow(id);
  if (now) return now;
  if (HEALTH_ID.test(id)) await loadHealthPlaces();
  else if (SCHOOL_ID.test(id) || OSM_ID.test(id)) await loadEducationPlaces();
  return placeNow(id);
}

/** El lugar en OpenStreetMap, si sale de ahí (los de Salud, los colegios y los jardines de la JUNJI e Integra no). */
export function placeOsmUrl(place: Place): string | null {
  if (place.source === 'airport') return `https://www.openstreetmap.org/${AIRPORT.osmType}/${AIRPORT.osmId}`;
  if (place.source === 'poi') return `https://www.openstreetmap.org/${place.poi.osmType}/${place.poi.osmId}`;
  if (place.source !== 'education') return null;
  const osm = /^osm-(node|way|relation)-(\d+)$/.exec(place.id);
  return osm ? `https://www.openstreetmap.org/${osm[1]}/${osm[2]}` : null;
}
