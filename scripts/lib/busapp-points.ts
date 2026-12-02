// Transformación pura de la respuesta de la API pública de mibusapp.cl
// (centros de atención y puntos de recarga del pago electrónico) al dataset
// del visor. La usa scripts/fetch-busapp-points.ts; vive aparte para probarla.
//
// Qué se guarda y qué no:
// - Centros de atención (CAU): nombre, dirección, comuna, horario, teléfono
//   de atención (600) y servicios. Son oficinas del operador.
// - Puntos de recarga: solo dirección, coordenadas y si venden la tarjeta.
//   El nombre NO se guarda: muchos son almacenes inscritos a nombre de una
//   persona natural ("Constanza … Rodriguez"), y la dirección alcanza para
//   encontrarlos (llevan el cartel "Recarga tu tarjeta aquí").
// - Fuera de la caja del Gran Concepción se descarta (hay uno en Santiago y
//   otro en Los Ángeles); una longitud positiva dentro de la caja espejada es
//   un error de signo y se corrige.
// - El mismo local viene repetido (alta como recarga y luego como venta de
//   tarjetas): se junta por coordenada a 5 decimales (~1 m) y vende tarjeta si
//   alguna de las altas lo dice.

export const REGION = { minLat: -37.6, maxLat: -36.3, minLng: -73.6, maxLng: -72.5 };

export interface BusappServiceCenter {
  id: string;
  name: string;
  address: string;
  comuna: string;
  lat: number;
  lng: number;
  hours: string;
  phone: string;
  services: string[];
}

export interface BusappRechargePoint {
  id: string;
  address: string;
  lat: number;
  lng: number;
  sellsCard: boolean;
}

export interface BusappRechargeRules {
  min: number;
  max: number;
  maxBalance: number;
}

export interface BusappTransformStats {
  raw: number;
  outsideRegion: number;
  signFixed: number;
  merged: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

function inRegion(lat: number, lng: number): boolean {
  return lat >= REGION.minLat && lat <= REGION.maxLat && lng >= REGION.minLng && lng <= REGION.maxLng;
}

/** La API responde `{ isSuccess, objectResp }`; cualquier otra forma corta el sync. */
export function unwrapBusappResponse(body: unknown, label: string): unknown {
  if (!isRecord(body) || body.isSuccess !== true || !('objectResp' in body)) {
    throw new Error(`Respuesta inesperada de mibusapp.cl para ${label}`);
  }
  return body.objectResp;
}

/** Coordenadas usables en el Gran Concepción, con el error de signo corregido; null si no sirven. */
function placeIn(latRaw: unknown, lngRaw: unknown): { lat: number; lng: number; signFixed: boolean } | null {
  const lat = num(latRaw);
  const lng = num(lngRaw);
  if (lat == null || lng == null) return null;
  if (inRegion(lat, lng)) return { lat: round5(lat), lng: round5(lng), signFixed: false };
  if (lng > 0 && inRegion(lat, -lng)) return { lat: round5(lat), lng: round5(-lng), signFixed: true };
  return null;
}

export function transformServiceCenters(items: unknown): BusappServiceCenter[] {
  if (!Array.isArray(items)) throw new Error('mibusapp.cl: la lista de centros de atención no es un arreglo');
  const out: BusappServiceCenter[] = [];
  for (const item of items) {
    if (!isRecord(item)) continue;
    const id = str(item.id);
    const name = str(item.name);
    const place = placeIn(item.lat, item.lng);
    if (!id || !name || !place) continue;
    const services = Array.isArray(item.services)
      ? item.services.flatMap((s) => (isRecord(s) && str(s.name) ? [str(s.name)] : []))
      : [];
    out.push({
      id,
      name,
      address: str(item.address),
      comuna: str(item.zone),
      lat: place.lat,
      lng: place.lng,
      hours: str(item.hours),
      phone: str(item.phone),
      services,
    });
  }
  return out.sort((a, b) => Number(a.id) - Number(b.id) || a.id.localeCompare(b.id));
}

export function transformRechargePoints(items: unknown): { points: BusappRechargePoint[]; stats: BusappTransformStats } {
  if (!Array.isArray(items)) throw new Error('mibusapp.cl: la lista de puntos de recarga no es un arreglo');
  const stats: BusappTransformStats = { raw: items.length, outsideRegion: 0, signFixed: 0, merged: 0 };
  const byPlace = new Map<string, BusappRechargePoint>();
  for (const item of items) {
    if (!isRecord(item)) continue;
    const id = str(item.id);
    if (!id || item.isRechargePoint === false) continue;
    const place = placeIn(item.lat, item.lng);
    if (!place) {
      stats.outsideRegion += 1;
      continue;
    }
    if (place.signFixed) stats.signFixed += 1;
    const key = `${place.lat},${place.lng}`;
    const sellsCard = item.sellsCard === true;
    const existing = byPlace.get(key);
    if (existing) {
      stats.merged += 1;
      existing.sellsCard ||= sellsCard;
      // El id más bajo es el alta más antigua: se queda ese, así el id no baila.
      if (Number(id) < Number(existing.id)) existing.id = id;
      continue;
    }
    byPlace.set(key, { id, address: str(item.address), lat: place.lat, lng: place.lng, sellsCard });
  }
  const points = [...byPlace.values()].sort((a, b) => Number(a.id) - Number(b.id) || a.id.localeCompare(b.id));
  return { points, stats };
}

export function transformRechargeRules(body: unknown): BusappRechargeRules | null {
  if (!isRecord(body)) return null;
  const min = num(body.min);
  const max = num(body.max);
  const maxBalance = num(body.maxBalance);
  return min != null && max != null && maxBalance != null ? { min, max, maxBalance } : null;
}
