// Piezas de un bus rural subsidiado (src/data/rural-services.ts), las mismas en
// la ficha del visor (rural-service-sheet.tsx) y en las fichas del wiki
// (servicios-rurales-subsidiados): el estado en chips; por recorrido, la tabla
// de salidas de la semana (nunca una frecuencia: son de una a seis al día) y la
// tira de localidades con la tarifa a cada punta; los descuentos; el contrato
// en cifras y su historia en una línea de tiempo con los actos de la DTPR. De
// los operadores que son personas naturales solo se dice eso y el decreto.

import { AlertTriangle, Check, ExternalLink, MapPin } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { SourceChip } from '@/components/ui/data-rows';
import { FigureRow } from '@/components/ui/figure-row';
import { ScheduleGrid } from '@/components/ui/schedule-grid';
import { SectionLabel } from '@/components/ui/section-label';
import { StatusChip, type StatusChipTone } from '@/components/ui/status-chip';
import { StopStrip } from '@/components/ui/stop-strip';
import { Timeline } from '@/components/ui/timeline';
import { WeekDays } from '@/components/ui/week-days';
import { curatedRouteColor } from '@/data/route-identity';
import { dtprDocumentUrl, RURAL_DAYS, RURAL_PLACES, type RuralRoute, type RuralService, type RuralTag } from '@/data/rural-services';
import { formatIsoDate } from '@/lib/chile-time';
import {
  formatClp,
  formatRuralDays,
  nextDeparture,
  RURAL_DAY_NAME,
  ruralNow,
  ruralStateChips,
  ruralTimeline,
  weeklyRows,
  type RuralStateChip,
} from '@/lib/rural-schedule';

/** Color de la insignia de una línea del visor; sin color, va neutra. */
export type RouteColorOf = (code: string) => string | null | undefined;

const placeName = (id: string) => RURAL_PLACES[id]?.name ?? id;

const STATE_TONE: Record<RuralStateChip['tone'], StatusChipTone> = { ok: 'live', pending: 'dashed', warn: 'stale', info: 'muted' };

function StateIcon({ tone }: { tone: RuralStateChip['tone'] }) {
  if (tone === 'ok') return <Check aria-hidden />;
  if (tone === 'warn') return <AlertTriangle aria-hidden />;
  if (tone === 'pending') return <Pictogram kind="horario" />;
  return null;
}

/** El estado del contrato y lo demás que se sabe de hoy, en chips; «festivos incluidos» va aquí si hay más de un recorrido. */
export function RuralStateChips({ service, now }: { service: RuralService; now: number }) {
  return (
    <>
      {ruralStateChips(service, new Date(now)).map((state) => (
        <StatusChip key={state.text} tone={STATE_TONE[state.tone]} icon={<StateIcon tone={state.tone} />}>
          {state.text}
        </StatusChip>
      ))}
      <StatusChip tone="muted" icon={<Pictogram kind="horario" />} title="La SEREMI puede haberlos cambiado">
        horario y tarifas de las bases
      </StatusChip>
      {service.routes.length > 1 && <StatusChip tone="muted">festivos incluidos</StatusChip>}
    </>
  );
}

/** El terminal que las bases no nombran en un chip punteado; una línea del visor que para ahí, en su insignia. */
function PlaceTag({ tag, routeColor }: { tag: RuralTag; routeColor: RouteColorOf }) {
  if ('text' in tag) return <StatusChip tone="dashed">{tag.text}</StatusChip>;
  const color = routeColor(tag.route);
  return (
    <span title={tag.title} className="inline-flex items-center gap-0.5 text-muted-foreground" data-rural-tag-route={tag.route}>
      <MapPin aria-hidden className="size-3" />
      <span className="sr-only">{tag.title}: </span>
      <RouteBadge code={tag.route} color={color ?? ''} neutral={!color} size="sm" />
    </span>
  );
}

/**
 * Salidas de la semana. Con `now` marca hoy y, si hoy no sale, cuándo vuelve
 * (la ficha del visor); sin él, solo la tabla (el wiki). «festivos incluidos»
 * va junto a las salidas si hay un solo recorrido; con varios, una vez arriba.
 */
function Departures({ route, now, holidaysChip }: { route: RuralRoute; now?: number; holidaysChip: boolean }) {
  const date = now == null ? null : new Date(now);
  const day = date ? ruralNow(date).day : null;
  const todayIndex = day ? RURAL_DAYS.indexOf(day) : undefined;
  const first = placeName(route.places[0]);
  const last = placeName(route.places[route.places.length - 1]);
  const rows = weeklyRows(route.outbound, route.inbound);
  const runsToday = day == null || rows.some((row) => row.days.includes(day));
  const next = runsToday || !date ? null : nextDeparture(route.outbound, date);
  return (
    <div data-rural-departures>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
        <p className="text-detalle text-muted-foreground">Salidas</p>
        {holidaysChip && <StatusChip tone="muted">festivos incluidos</StatusChip>}
      </div>
      {!runsToday && (
        <p className="mb-1.5 flex flex-wrap gap-1" data-rural-not-today>
          <StatusChip tone="dashed">hoy no sale</StatusChip>
          {next && (
            <StatusChip tone="muted">
              vuelve {next.inDays === 1 ? 'mañana' : `el ${RURAL_DAY_NAME[next.day]}`} · <span className="tabular-nums">{next.time}</span>
            </StatusChip>
          )}
        </p>
      )}
      <ScheduleGrid
        label={`Salidas de ${route.name}`}
        columns={[`desde ${first}`, `desde ${last}`]}
        rows={rows.map((row) => {
          const today = day != null && row.days.includes(day);
          return {
            key: row.days.join(),
            label: (
              <WeekDays days={row.days.map((d) => RURAL_DAYS.indexOf(d))} label={formatRuralDays(row.days)} today={today ? todayIndex : undefined} />
            ),
            cells: [row.outbound, row.inbound],
            today,
          };
        })}
      />
      {route.scheduleChips && (
        <p className="mt-1.5 flex flex-wrap gap-1">
          {route.scheduleChips.map((chip) => (
            <StatusChip key={chip} tone="muted">
              {chip}
            </StatusChip>
          ))}
        </p>
      )}
    </div>
  );
}

function PlacesAndFares({ route, color, routeColor }: { route: RuralRoute; color: string; routeColor: RouteColorOf }) {
  const destinations = [...new Set(route.fares.map((f) => f.to))];
  const seen = new Set<string>();
  const stops = route.places.map((id, i) => {
    const repeated = seen.has(id);
    seen.add(id);
    const unplaced = !RURAL_PLACES[id]?.at;
    const tag = route.tags?.[id];
    return {
      key: `${i}-${id}`,
      name: placeName(id),
      unplaced,
      tag:
        tag || unplaced ? (
          <>
            {tag && <PlaceTag tag={tag} routeColor={routeColor} />}
            {unplaced && <StatusChip tone="dashed">sin ubicar</StatusChip>}
          </>
        ) : undefined,
      // Un recorrido en lazo pasa dos veces por el mismo lugar: la tarifa va en la primera.
      cells: destinations.map((to) => {
        const fare = repeated ? undefined : route.fares.find((f) => f.from === id && f.to === to);
        return fare ? formatClp(fare.clp) : undefined;
      }),
    };
  });
  return (
    <div data-rural-places>
      <p className="mb-1 text-detalle text-muted-foreground">Recorrido y tarifa adulto máxima</p>
      <StopStrip color={color} label={`Localidades y tarifas de ${route.name}`} columns={destinations.map((to) => `a ${placeName(to)}`)} stops={stops} />
      {route.otherFares && (
        <p className="mt-1.5 flex flex-wrap items-center gap-1">
          <span className="text-nota text-muted-foreground">también</span>
          {route.otherFares.map((fare) => (
            <StatusChip key={fare} tone="muted">
              {fare}
            </StatusChip>
          ))}
        </p>
      )}
    </div>
  );
}

/** Un recorrido: sus salidas y sus localidades con tarifa. Con más de uno, cada cual con su nombre y su largo. */
export function RuralRouteBlock({
  route,
  now,
  titled,
  color,
  routeColor = curatedRouteColor,
}: {
  route: RuralRoute;
  now?: number;
  titled: boolean;
  /** Color de la tira de localidades: el del trazado en el mapa. */
  color: string;
  routeColor?: RouteColorOf;
}) {
  return (
    <section aria-label={route.name} className="space-y-3" data-rural-route={route.id}>
      {titled && <SectionLabel aside={`${route.km} km`}>{route.name}</SectionLabel>}
      <Departures route={route} now={now} holidaysChip={!titled} />
      <PlacesAndFares route={route} color={color} routeColor={routeColor} />
    </section>
  );
}

/** Los pasajes con descuento: son los mismos en los siete servicios (bases, punto 4). */
export function RuralDiscounts() {
  return (
    <ul className="space-y-1 text-detalle leading-snug" aria-label="Pasajes con descuento" data-rural-discounts>
      <li className="flex items-baseline gap-2">
        <StatusChip tone="muted" className="tabular-nums">
          $0
        </StatusChip>
        <span>básica · menores de 7 · adultos mayores · discapacidad</span>
      </li>
      <li className="flex items-baseline gap-2">
        <StatusChip tone="muted" className="tabular-nums">
          33 %
        </StatusChip>
        <span>media y superior</span>
      </li>
    </ul>
  );
}

/** El contrato en cifras y chips, y su historia en una línea de tiempo con los actos de la DTPR. */
export function RuralContract({ service, now }: { service: RuralService; now: number }) {
  const { contract } = service;
  const figures = [
    { key: 'subsidio', value: formatClp(contract.monthlyClp), label: 'subsidio al mes' },
    ...(contract.months
      ? [
          { key: 'plazo', value: `${contract.months}`, label: 'meses' },
          { key: 'total', value: formatClp(contract.monthlyClp * contract.months), label: 'en total' },
        ]
      : contract.until
        ? [{ key: 'hasta', value: formatIsoDate(contract.until), label: 'hasta' }]
        : []),
    { key: 'operador', value: service.operator.kind === 'company' ? service.operator.name : 'Persona natural', label: 'operador' },
  ];
  const events = ruralTimeline(service, new Date(now));
  return (
    <section aria-label="Contrato" data-rural-contract>
      <SectionLabel>Contrato</SectionLabel>
      <FigureRow figures={figures} />
      {contract.chips && (
        <p className="mt-2 flex flex-wrap gap-1">
          {contract.chips.map((chip) => (
            <StatusChip key={chip} tone="muted">
              {chip}
            </StatusChip>
          ))}
        </p>
      )}
      <Timeline
        className="mt-3"
        events={events.map((event) => ({
          key: event.key,
          when: event.when,
          title: event.title,
          state: event.state,
          detail:
            event.chips.length > 0 || event.doc || event.link ? (
              <>
                {event.chips.map((chip) => (
                  <StatusChip key={chip} tone="muted">
                    {chip}
                  </StatusChip>
                ))}
                {event.doc && (
                  <SourceChip href={dtprDocumentUrl(event.doc.documentId)}>
                    <ExternalLink aria-hidden className="size-3" />
                    {event.doc.label}
                  </SourceChip>
                )}
                {event.link && (
                  <SourceChip href={event.link.href}>
                    <ExternalLink aria-hidden className="size-3" />
                    {event.link.label}
                  </SourceChip>
                )}
              </>
            ) : undefined,
        }))}
      />
    </section>
  );
}
