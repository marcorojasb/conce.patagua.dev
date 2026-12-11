import { useState } from 'react';
import { Download } from 'lucide-react';
import { AboutDataFold, SourceList } from '@/components/about-data-fold';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { PROGRAM_URL } from '@/data/bus-feeds';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { GTFS_STOPS } from '@/data/gtfs-concepcion.generated';
import { POIS } from '@/data/pois.generated';
import { TERMINALS } from '@/data/terminals.generated';
import { useStickyState } from '@/hooks/use-sticky-state';
import { MAP_LAYER_BY_KEY } from '@/lib/map-layers';
import { buildExport, downloadGeoJSON, type ExportLayer } from '@/lib/geojson-export';
import { routeCountsText } from '@/lib/route-labels';
import type { CoverageCell } from '@/types/transport';

interface ExportRow {
  key: ExportLayer;
  label: string;
  /**
   * Cuánto suma la fila al archivo. Función cuando cuenta `ROUTES`, que se
   * muta in-place al llegar el chunk de micros (evaluado al importar el módulo
   * quedaría sin micros), o los recorridos del mapa.
   */
  detail: string | ((visible: number) => string);
  defaultChecked: boolean;
}

const points = (count: number) => `${count.toLocaleString('es-CL')} puntos`;

const EXPORT_ROWS: ExportRow[] = [
  {
    key: 'routes-visible',
    label: 'Recorridos en el mapa',
    detail: (visible) => (visible === 0 ? 'Ninguno' : `${visible} ${visible === 1 ? 'recorrido' : 'recorridos'}`),
    defaultChecked: true,
  },
  {
    key: 'routes-all',
    label: 'Todos los recorridos',
    detail: () =>
      routeCountsText({
        micro: ROUTES.filter((r) => r.type === 'micro').length,
        biotren: ROUTES.filter((r) => r.type === 'biotren').length,
      }),
    defaultChecked: false,
  },
  { key: 'paraderos', label: 'Paraderos', detail: points(GTFS_STOPS.length), defaultChecked: true },
  { key: 'terminales', label: 'Terminales', detail: points(TERMINALS.length), defaultChecked: false },
  { key: 'centros', label: 'Centros de atracción', detail: points(POIS.length), defaultChecked: false },
  {
    key: 'cobertura',
    label: MAP_LAYER_BY_KEY.coverage.label,
    // Sin conteo fijo: la grilla se regenera con los paraderos y la red
    // peatonal (11.294 celdas en dic 2026, ~3 MB exportadas).
    detail: 'Celdas de 170 m · 3 MB',
    defaultChecked: false,
  },
];

export default function ExportTool({ visibleRouteIds }: { visibleRouteIds: readonly string[] }) {
  // Los textos de las filas cuentan ROUTES: se rehacen cuando llegan las micros.
  useRoutesVersion();
  const [selected, setSelected] = useStickyState<ReadonlySet<ExportLayer>>(
    'export.selected',
    () => new Set(EXPORT_ROWS.filter((row) => row.defaultChecked).map((row) => row.key)),
  );
  const [busy, setBusy] = useState(false);

  const toggle = (key: ExportLayer) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
        // Mutual exclusion between "solo visibles" y "todos": tener ambos
        // activos resultaría en duplicados.
        if (key === 'routes-visible') next.delete('routes-all');
        if (key === 'routes-all') next.delete('routes-visible');
      }
      return next;
    });
  };

  const download = async () => {
    setBusy(true);
    try {
      let coverageCells: readonly CoverageCell[] | null = null;
      if (selected.has('cobertura')) {
        const mod = await import('@/data/coverage.generated');
        coverageCells = mod.COVERAGE_CELLS;
      }
      const fc = buildExport(new Set(selected), { visibleRouteIds: [...visibleRouteIds], coverageCells });
      const stamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-')
        .slice(0, 19);
      downloadGeoJSON(fc, `conce-patagua-dev-${stamp}.geojson`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-md border">
        <ul className="divide-y">
          {EXPORT_ROWS.map((row) => {
            const checked = selected.has(row.key);
            return (
              <li key={row.key}>
                <label className="flex cursor-pointer items-center gap-2 px-3 py-2 transition-colors hover:bg-accent/40">
                  <div className="min-w-0 flex-1">
                    <div className="text-cuerpo leading-5 font-medium">{row.label}</div>
                    <div className="text-nota tabular-nums text-muted-foreground">
                      {typeof row.detail === 'function' ? row.detail(visibleRouteIds.length) : row.detail}
                    </div>
                  </div>
                  <Switch
                    checked={checked}
                    onCheckedChange={() => toggle(row.key)}
                    aria-label={row.label}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      <Button
        type="button"
        onClick={download}
        disabled={selected.size === 0 || busy}
        className="w-full"
      >
        <Download className="size-4" />
        {busy ? 'Generando…' : 'Descargar GeoJSON'}
      </Button>

      {/* Qué trae el archivo y de quién es cada dato: una vez, al pie. */}
      <AboutDataFold source={['Transapp', 'DTPR', 'OpenStreetMap']}>
        <p>
          Un solo archivo GeoJSON. Cada elemento dice de qué capa es en el campo{' '}
          <code className="font-mono text-nota">layer</code>.
        </p>
        <p>
          Los recorridos y paraderos de micro vienen del GTFS que publica la app Transapp; la 302 y la 304, del GTFS
          oficial de la DTPR. Ninguno declara licencia. Terminales, lugares y trazado del Biotrén son de OpenStreetMap,
          bajo ODbL. Una publicación con estos datos cita esas fuentes.
        </p>
        <SourceList
          items={[
            { href: PROGRAM_URL, label: 'DTPR · granconcepcion.zip' },
            { href: 'https://www.openstreetmap.org/copyright', label: 'OpenStreetMap', aside: 'ODbL' },
          ]}
        />
      </AboutDataFold>
    </div>
  );
}
