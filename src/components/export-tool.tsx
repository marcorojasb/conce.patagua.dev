import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Switch } from '@/components/ui/switch';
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
  // Lazy cuando el texto depende de `ROUTES`, que se muta in-place al llegar
  // el chunk de micros: evaluado al importar el módulo quedaría sin micros.
  detail: string | (() => string);
  defaultChecked: boolean;
  size?: () => number;
}

const EXPORT_ROWS: ExportRow[] = [
  {
    key: 'routes-visible',
    label: 'Recorridos visibles',
    detail: 'Solo los recorridos actualmente activos en el mapa',
    defaultChecked: true,
  },
  {
    key: 'routes-all',
    label: 'Todos los recorridos',
    detail: () => {
      const counts = {
        micro: ROUTES.filter((r) => r.type === 'micro').length,
        biotren: ROUTES.filter((r) => r.type === 'biotren').length,
      };
      return `${counts.micro + counts.biotren} recorridos (${routeCountsText(counts)}), aunque no estén en el mapa`;
    },
    defaultChecked: false,
  },
  {
    key: 'paraderos',
    label: 'Paraderos',
    detail: `${GTFS_STOPS.length.toLocaleString('es-CL')} puntos GTFS`,
    defaultChecked: true,
  },
  {
    key: 'terminales',
    label: 'Terminales',
    detail: `${TERMINALS.length} estaciones intermodales`,
    defaultChecked: false,
  },
  {
    key: 'centros',
    label: 'Centros de atracción',
    detail: `${POIS.length} lugares: hospitales, universidades, malls y similares`,
    defaultChecked: false,
  },
  {
    key: 'cobertura',
    label: MAP_LAYER_BY_KEY.coverage.label,
    // Sin conteo fijo: la grilla se regenera con los paraderos y la red
    // peatonal (11.294 celdas en dic 2026, ~3 MB exportadas).
    detail: 'Celdas de ~170 m con calles, a menos de 3 km caminando de un paradero · ~3 MB sin comprimir',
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
      <p className="text-detalle leading-snug text-muted-foreground">
        Descarga lo elegido en un solo archivo{' '}
        <code className="rounded bg-muted px-1 py-0.5 font-mono text-nota">
          .geojson
        </code>{' '}
        para abrirlo en QGIS, Python (geopandas), R (sf) u otra herramienta de mapas. Cada
        elemento dice de qué capa es en el campo{' '}
        <code className="font-mono text-nota">layer</code>, para filtrar.
      </p>

      <div className="overflow-hidden rounded-md border">
        <ul className="divide-y">
          {EXPORT_ROWS.map((row) => {
            const checked = selected.has(row.key);
            return (
              <li key={row.key}>
                <label className="flex cursor-pointer items-center gap-2 px-3 py-2 transition-colors hover:bg-accent/40">
                  <div className="min-w-0 flex-1">
                    <div className="text-cuerpo leading-5 font-medium">{row.label}</div>
                    <div className="text-nota text-muted-foreground">
                      {typeof row.detail === 'function' ? row.detail() : row.detail}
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

      <Notice>
        Cita las fuentes en cualquier publicación: los recorridos y paraderos de micros
        vienen del GTFS que publica la app Transapp (la 302 y la 304, del GTFS oficial
        de la DTPR; ninguno declara licencia); terminales, lugares y
        trazado del Biotrén, de OpenStreetMap bajo ODbL.
      </Notice>
    </div>
  );
}
