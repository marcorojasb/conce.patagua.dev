// «Pasaje desde aquí» de la ficha de una estación del Biotrén: lo que cuesta
// ir a cada zona, porque EFE cobra por la zona donde se sube y la zona donde
// se baja (src/data/biotren-fares.ts).

import { useState } from 'react';
import { Pictogram } from '@/components/brand/pictogram';
import { List, ListRow, ListRowText } from '@/components/ui/list';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusChip } from '@/components/ui/status-chip';
import { BIOTREN_L1_STOPS, BIOTREN_L2_STOPS } from '@/data/biotren.generated';
import { BIOTREN_FARES_SINCE } from '@/data/biotren-fares';
import { biotrenFare, biotrenFareZone } from '@/lib/biotren-fares';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import { formatClp, type FareKind } from '@/lib/fares';
import { cn } from '@/lib/utils';
import { wikiUrl } from '@/wiki/map-links';
import type { Stop } from '@/types/transport';

const KIND_OPTIONS = [
  { value: 'adult', label: 'Adulto' },
  { value: 'student', label: 'Estudiante', name: 'Estudiante (TNE)' },
  { value: 'senior', label: 'Persona mayor' },
] as const satisfies readonly { value: FareKind; label: string; name?: string }[];

const [SINCE_Y, SINCE_M, SINCE_D] = BIOTREN_FARES_SINCE.split('-').map(Number);
const SINCE = `${SINCE_D} ${MONTH_ABBREVIATIONS[SINCE_M - 1]} ${SINCE_Y}`;

// De Hualqui a Talcahuano (L1) y de Concepción a Coronel (L2): así las zonas
// quedan en orden y, dentro de cada una, las estaciones desde Concepción hacia afuera.
const STATIONS: readonly Stop[] = [
  ...BIOTREN_L1_STOPS,
  ...[...BIOTREN_L2_STOPS].reverse().filter((s) => !BIOTREN_L1_STOPS.some((l1) => l1.id === s.id)),
];

interface ZoneRow {
  zone: number;
  stations: Stop[];
}

function zoneRows(fromId: string): ZoneRow[] {
  const rows: ZoneRow[] = [];
  for (const station of STATIONS) {
    if (station.id === fromId) continue;
    const zone = biotrenFareZone(station.id);
    if (zone == null) continue;
    const row = rows.find((r) => r.zone === zone);
    if (row) row.stations.push(station);
    else rows.push({ zone, stations: [station] });
  }
  return rows.sort((a, b) => a.zone - b.zone);
}

export function BiotrenFaresFromStation({ stopId }: { stopId: string }) {
  const [kind, setKind] = useState<FareKind>('adult');
  const zone = biotrenFareZone(stopId);
  if (zone == null) return null;
  const rows = zoneRows(stopId).map((row) => ({ ...row, amount: biotrenFare(stopId, row.stations[0].id)?.[kind] ?? null }));
  const missing = rows.some((r) => r.amount == null);
  return (
    <section aria-label="Pasaje desde aquí" data-biotren-fares={zone}>
      <SectionLabel aside={`Zona ${zone}`}>Pasaje desde aquí</SectionLabel>
      <SegmentedControl label="Pasaje de" value={kind} options={KIND_OPTIONS} onChange={setKind} variant="radio" size="sm" />
      <List className="mt-1">
        {rows.map((row) => (
          <ListRow key={row.zone} data-biotren-fare-zone={row.zone}>
            <ListRowText title={row.stations.map((s) => s.name).join(', ')} wrap>
              {row.zone === zone ? `Zona ${row.zone}, la misma` : `Zona ${row.zone}`}
            </ListRowText>
            <span
              className={cn(
                'shrink-0 text-right tabular-nums',
                row.amount == null ? 'text-detalle text-muted-foreground' : 'text-cuerpo leading-5 font-medium',
              )}
            >
              {row.amount == null ? 'Sin dato' : formatClp(row.amount)}
            </span>
          </ListRow>
        ))}
      </List>
      {/* Con qué se paga, desde cuándo y el transbordo, en chips; el cálculo lo explica el wiki. */}
      <div className="mt-1.5 flex flex-wrap items-center gap-1" data-biotren-fare-facts>
        <StatusChip tone="muted" icon={<Pictogram kind="tarjeta" />}>
          tarjeta Conecta
        </StatusChip>
        <StatusChip tone="muted" className="whitespace-nowrap">
          desde {SINCE}
        </StatusChip>
        <StatusChip tone="muted">transbordo en Concepción: un pasaje</StatusChip>
        {missing && <StatusChip tone="dashed">sin dato: EFE no lo publica</StatusChip>}
        <a
          href={`${wikiUrl('biotren')}#tarifas-vigentes-2026`}
          className="ml-1 text-detalle text-muted-foreground underline decoration-foreground/30 underline-offset-2 transition-colors hover:text-foreground hover:decoration-foreground focus-ring"
        >
          Cómo se calcula
        </a>
      </div>
    </section>
  );
}
