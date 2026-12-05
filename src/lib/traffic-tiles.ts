// Capa de tráfico: teselas vectoriales de flujo de TomTom (Orbis Traffic Flow),
// pedidas por el Worker (api/traffic-tile.ts) para que la clave no llegue al
// navegador. Lo comparten el Worker, que valida cada pedido, y el estilo del
// mapa base (src/lib/basemap-style.ts), que solo pide lo que el Worker acepta.
//
// El plan gratis de TomTom da 200.000 teselas al mes y sus términos (cl. 11.4)
// no permiten que una tesela pedida para una persona se sirva a otra: no hay
// caché compartida, cada tesela la pide el navegador de quien mira. Por eso la
// capa se apaga por defecto, solo cubre el Gran Concepción, pide de z10 a z14
// (más cerca MapLibre sobreescala la de z14) y se renueva cada 5 minutos, no
// cada vez que TomTom publica datos nuevos (cada minuto).
//
// Sin imports con alias: el Worker lo importa con una ruta relativa.

export const TRAFFIC_TILE_PATH = '/api/traffic-tile';

/** Zoom de las teselas (MapLibre, teselas de 512 px: zoom de Leaflet − 1). */
export const TRAFFIC_ZOOM = { min: 10, max: 14 } as const;

/** Zoom de Leaflet desde el que se ve la capa. */
export const TRAFFIC_MIN_MAP_ZOOM = TRAFFIC_ZOOM.min + 1;

/**
 * Caja del Gran Concepción con todos los paraderos del GTFS (Dichato a Lota y
 * Santa Juana) y un margen: fuera de ella no se pide ni se sirve nada.
 */
export const TRAFFIC_BOUNDS = { west: -73.25, south: -37.25, east: -72.8, north: -36.45 } as const;

/** Cada cuánto se vuelven a pedir las teselas a la vista (si la pestaña se ve). */
export const TRAFFIC_REFRESH_MS = 5 * 60_000;

function tileLng(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}

function tileLat(y: number, z: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
}

/** La tesela z/x/y existe, está en el rango de zoom de la capa y toca la caja del Gran Concepción. */
export function trafficTileAllowed(z: number, x: number, y: number): boolean {
  if (![z, x, y].every(Number.isInteger)) return false;
  if (z < TRAFFIC_ZOOM.min || z > TRAFFIC_ZOOM.max) return false;
  const size = 2 ** z;
  if (x < 0 || y < 0 || x >= size || y >= size) return false;
  const b = TRAFFIC_BOUNDS;
  return tileLng(x, z) < b.east && tileLng(x + 1, z) > b.west && tileLat(y + 1, z) < b.north && tileLat(y, z) > b.south;
}

/**
 * Plantilla de URL de las teselas para MapLibre (absoluta: el worker de
 * MapLibre no resuelve rutas relativas). `v` cambia cada TRAFFIC_REFRESH_MS
 * para que el navegador no reuse una tesela vieja de su caché.
 */
export function trafficTilesUrl(origin: string, now: number): string {
  return `${origin}${TRAFFIC_TILE_PATH}?z={z}&x={x}&y={y}&v=${Math.floor(now / TRAFFIC_REFRESH_MS)}`;
}
