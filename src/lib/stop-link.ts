// El paradero en un enlace (`?stop=`): su código del GTFS, «?stop=37477», que
// se lee y se dicta mejor que el id interno «gtfs-stop-37477». Los enlaces
// viejos con el id completo siguen abriendo el mismo paradero, y las
// estaciones del Biotrén (`osm-…`) van con su id, que no tiene otro código.

const GTFS_PREFIX = 'gtfs-stop-';
const OSM_PREFIX = 'osm-';

/** Lo que va en `?stop=`: «37477» por «gtfs-stop-37477»; una estación, tal cual. */
export function stopLinkRef(id: string): string {
  return id.startsWith(GTFS_PREFIX) ? id.slice(GTFS_PREFIX.length) : id;
}

/** El id de un `?stop=`: «37477» → «gtfs-stop-37477»; un id completo (enlaces viejos) o una estación, tal cual. */
export function stopIdFromLink(ref: string): string {
  const value = ref.trim();
  if (value.startsWith(GTFS_PREFIX) || value.startsWith(OSM_PREFIX)) return value;
  return `${GTFS_PREFIX}${value}`;
}
