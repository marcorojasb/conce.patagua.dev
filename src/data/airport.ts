// Aeropuerto Carriel Sur (Talcahuano, IATA CCP), curado a mano: los centros
// de atracción de OSM (fetch-pois.ts) no traen aeródromos, y ningún dato
// abierto dice dónde se toma la micro. Punto: el edificio del terminal
// (OSM way 115464313, «Terminal Aeropuerto Carriel Sur»).
//
// Las micros no entran al terminal: su paradero es Rotonda Aeropuerto Carriel
// Sur (GTFS 4950739), en la rotonda de Av. Jorge Alessandri. Las líneas de
// `lines` son las que pasan de verdad: cada una la anunció la fuente en vivo
// para ese paradero con micros ya en camino (muestras de
// `/api/stop-arrivals?stop=P4950739` el 7-12-2026) y el GPS las vio cruzar el
// punto (recolector de velocidad, 6 y 7-12-2026; las que el GTFS de la DTPR no
// traía ahí, con el GPS en vivo). La 60K que ponía el GTFS de la DTPR no pasa
// (0 de 38 micros el 7-12-2026); el GTFS de Transapp, que usa el visor desde
// el 8-12-2026, trae justo estas (airport.test.ts). Bitácora:
// docs/research/rotonda-aeropuerto-gps-2026-12-07.md.
// Una línea nueva entra con las dos pruebas y la fecha de `checked`.

export interface AirportLine {
  /** Servicio como lo nombra la fuente en vivo («44A», «B02I»): el visor le busca su línea y su destino. */
  service: string;
  /** Sentido que pasa, según la fuente («I» ida, «R» regreso): se lee solo si el GTFS no tiene la línea. */
  direction: 'I' | 'R';
}

export const AIRPORT = {
  id: 'osm-way-115464313',
  name: 'Aeropuerto Carriel Sur',
  lat: -36.7768833,
  lng: -73.0596,
  osmType: 'way',
  osmId: 115464313,
  /** Su paradero de micros. */
  stopId: 'gtfs-stop-4950739',
  /** Cuándo se comprobó qué líneas pasan. */
  checked: '2026-12-07',
  lines: [
    { service: '30Z', direction: 'I' },
    { service: '44A', direction: 'I' },
    { service: '44E', direction: 'I' },
    { service: '60M', direction: 'R' },
    { service: '63G', direction: 'R' },
    { service: '63I', direction: 'I' },
    { service: 'B02I', direction: 'I' },
  ] satisfies AirportLine[],
} as const;
