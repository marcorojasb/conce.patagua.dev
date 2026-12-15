// Ficha de un bus rural subsidiado (src/data/rural-services.ts), con piezas en
// vez de frases: arriba el estado en chips; después, por recorrido, la tabla
// de salidas de la semana con hoy marcado (nunca una frecuencia: son de una a
// seis al día) y la tira de localidades con la tarifa a cada punta; al final
// el contrato en cifras y su historia en una línea de tiempo con los actos de
// la DTPR. De dónde sale el dibujo va al pie, en «Sobre estos datos». De los
// operadores que son personas naturales solo se dice eso y el decreto.

import { AlertTriangle, Check, ExternalLink, MapPin } from 'lucide-react';
import { AboutDataFold, SourceList } from '@/components/about-data-fold';
import { Pictogram } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { Button } from '@/components/ui/button';
import { SourceChip } from '@/components/ui/data-rows';
import { FigureRow } from '@/components/ui/figure-row';
import { Notice } from '@/components/ui/notice';
import { ScheduleGrid } from '@/components/ui/schedule-grid';
import { SectionLabel } from '@/components/ui/section-label';
import { StatusChip, type StatusChipTone } from '@/components/ui/status-chip';
import { StopStrip } from '@/components/ui/stop-strip';
import { Timeline } from '@/components/ui/timeline';
import { WeekDays } from '@/components/ui/week-days';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { CenterOnMapButton, SheetActions } from '@/components/sheet-actions';
import { WikiLinkButton } from '@/components/wiki-link';
import {
  DTPR_TENDERS_URL,
  dtprDocumentUrl,
  RURAL_DAYS,
  RURAL_PLACES,
  RURAL_SERVICE_BY_CODE,
  RURAL_WIKI_SLUG,
  type RuralRoute,
  type RuralService,
  type RuralTag,
} from '@/data/rural-services';
import { findRoute, useRoutesVersion } from '@/data/routes';
import { useClock } from '@/hooks/use-clock';
import { useCurrentTheme } from '@/hooks/use-theme';
import { formatIsoDate } from '@/lib/chile-time';
import { RURAL_COLOR } from '@/lib/map-theme';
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
import type { RuralServiceSheetProps } from '@/types/ui-contracts';

const EYEBROW = (
  <>
    <Pictogram kind="interurbano" />
    Bus rural subsidiado
  </>
);

const placeName = (id: string) => RURAL_PLACES[id]?.name ?? id;

const STATE_TONE: Record<RuralStateChip['tone'], StatusChipTone> = { ok: 'live', pending: 'dashed', warn: 'stale', info: 'muted' };

function StateIcon({ tone }: { tone: RuralStateChip['tone'] }) {
  if (tone === 'ok') return <Check aria-hidden />;
  if (tone === 'warn') return <AlertTriangle aria-hidden />;
  if (tone === 'pending') return <Pictogram kind="horario" />;
  return null;
}

/** El terminal que las bases no nombran en un chip punteado; una línea del visor que para ahí, en su insignia. */
function PlaceTag({ tag }: { tag: RuralTag }) {
  useRoutesVersion();
  if ('text' in tag) return <StatusChip tone="dashed">{tag.text}</StatusChip>;
  const route = findRoute(tag.route)?.route;
  return (
    <span title={tag.title} className="inline-flex items-center gap-0.5 text-muted-foreground" data-rural-tag-route={tag.route}>
      <MapPin aria-hidden className="size-3" />
      <span className="sr-only">{tag.title}: </span>
      <RouteBadge code={tag.route} color={route?.color ?? ''} neutral={!route} size="sm" />
    </span>
  );
}

/** «festivos incluidos» va junto a las salidas si hay un solo recorrido; con varios, una vez arriba. */
function Departures({ route, now, holidaysChip }: { route: RuralRoute; now: number; holidaysChip: boolean }) {
  const date = new Date(now);
  const { day } = ruralNow(date);
  const todayIndex = RURAL_DAYS.indexOf(day);
  const first = placeName(route.places[0]);
  const last = placeName(route.places[route.places.length - 1]);
  const rows = weeklyRows(route.outbound, route.inbound);
  const runsToday = rows.some((row) => row.days.includes(day));
  const next = runsToday ? null : nextDeparture(route.outbound, date);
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
          const today = row.days.includes(day);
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

function PlacesAndFares({ route, color }: { route: RuralRoute; color: string }) {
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
            {tag && <PlaceTag tag={tag} />}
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

function RouteBlock({ route, now, titled, color }: { route: RuralRoute; now: number; titled: boolean; color: string }) {
  return (
    <section aria-label={route.name} className="space-y-3" data-rural-route={route.id}>
      {titled && <SectionLabel aside={`${route.km} km`}>{route.name}</SectionLabel>}
      <Departures route={route} now={now} holidaysChip={!titled} />
      <PlacesAndFares route={route} color={color} />
    </section>
  );
}

function Discounts() {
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

function Contract({ service, now }: { service: RuralService; now: number }) {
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

/** De dónde sale el trazado del mapa, para «Sobre estos datos». */
function ruralTraceAbout(service: RuralService): string {
  return service.routes.every((r) => r.osmRelation != null)
    ? 'El trazado es la ruta de bus que colaboradores de OpenStreetMap mapearon con este código. Las bases no dicen dónde para: los puntos son las localidades que nombran, no paraderos.'
    : 'Trazado aproximado: une las localidades de las bases por los caminos de OpenStreetMap. Las bases no dicen por qué calles va, dónde para ni cuál es su terminal.';
}

export function RuralServiceSheet({ chrome, code, onFocus, traceError, onRetryTrace }: RuralServiceSheetProps) {
  const now = useClock(60_000);
  const theme = useCurrentTheme();
  const service = RURAL_SERVICE_BY_CODE.get(code);
  if (!service) return null;
  const { contract } = service;
  const states = ruralStateChips(service, new Date(now));

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={service.name}
      eyebrow={EYEBROW}
      description={`${service.code} · comuna de ${service.commune}`}
      headerTools={<WikiLinkButton kind="slug" slug={RURAL_WIKI_SLUG} iconOnly />}
      actions={
        <SheetActions>
          <CenterOnMapButton onClick={onFocus} />
        </SheetActions>
      }
    >
      <div data-rural-service={service.code} className="space-y-4">
        <p className="flex flex-wrap gap-1" data-rural-state>
          {states.map((state) => (
            <StatusChip key={state.text} tone={STATE_TONE[state.tone]} icon={<StateIcon tone={state.tone} />}>
              {state.text}
            </StatusChip>
          ))}
          <StatusChip tone="muted" icon={<Pictogram kind="horario" />} title="La SEREMI puede haberlos cambiado">
            horario y tarifas de las bases
          </StatusChip>
          {service.routes.length > 1 && <StatusChip tone="muted">festivos incluidos</StatusChip>}
        </p>

        {traceError && (
          <Notice tone="danger" icon={<AlertTriangle />}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>No se pudo cargar el trazado en el mapa.</span>
              <Button size="sm" variant="outline" onClick={onRetryTrace}>
                Reintentar
              </Button>
            </div>
          </Notice>
        )}

        {service.routes.map((route) => (
          <RouteBlock key={route.id} route={route} now={now} titled={service.routes.length > 1} color={RURAL_COLOR[theme]} />
        ))}

        <Discounts />

        <Contract service={service} now={now} />

        <AboutDataFold source={['Bases de licitación', 'DTPR', 'leídas el 7 dic 2026']}>
          <p>
            Horario y tarifas de las bases ({contract.bases.label}): la SEREMI puede haberlos cambiado. {ruralTraceAbout(service)}
          </p>
          <SourceList
            items={[
              ...[contract.bases, contract.award, ...service.documents].map((doc) => ({
                href: dtprDocumentUrl(doc.documentId),
                label: doc.label,
                aside: formatIsoDate(doc.date),
              })),
              ...(service.links ?? []),
              { href: DTPR_TENDERS_URL, label: 'DTPR · Consulta de licitaciones (rurales del Biobío)' },
            ]}
          />
        </AboutDataFold>
      </div>
    </FloatingInfoPanel>
  );
}
