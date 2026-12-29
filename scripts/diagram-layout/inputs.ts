// Entradas del trazado del plano (layout.py) sacadas de los datos del repo:
// recorridos del GTFS, vía del Biotrén, lugares clave y costa y río (los de
// las piezas para compartir). Escribe JSON en la carpeta de trabajo.
// Uso: node --experimental-strip-types scripts/diagram-layout/inputs.ts <carpeta>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BIOTREN_L1_TRACK, BIOTREN_L2_TRACK } from '../../src/data/biotren-track.generated.ts';
import { GTFS_BUS_ROUTES } from '../../src/data/gtfs-bus-routes.generated.ts';
import { DIAGRAM_NODES } from '../../src/data/network-diagram-layout.ts';
import { SHARE_GEOGRAPHY } from '../../src/data/share-geography.generated.ts';

const dir = process.argv[2];
if (!dir) throw new Error('Falta la carpeta de trabajo');
mkdirSync(dir, { recursive: true });
const write = (name: string, value: unknown) => writeFileSync(join(dir, name), JSON.stringify(value));

write(
  'routes.json',
  GTFS_BUS_ROUTES.map((r) => ({
    id: r.id,
    ref: r.ref,
    name: r.name,
    network: r.network,
    operator: r.operator,
    dirs: r.directions.map((d) => ({ dir: d.directionId, variant: d.variant, headsign: d.headsign, destination: d.destination, path: d.path })),
  })),
);
write('rail.json', { L1: BIOTREN_L1_TRACK, L2: BIOTREN_L2_TRACK });
write(
  'places.json',
  DIAGRAM_NODES.map((n) => ({ id: n.id, name: n.name, at: n.at })),
);
write('geo.json', SHARE_GEOGRAPHY);
console.log(`${GTFS_BUS_ROUTES.length} recorridos, ${DIAGRAM_NODES.length} lugares → ${dir}`);
