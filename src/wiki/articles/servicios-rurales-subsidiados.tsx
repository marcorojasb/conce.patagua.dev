// Buses rurales subsidiados de la provincia de Concepción: los siete servicios
// en bus que el MTT licita con la Ley 20.378. Las fichas se arman con
// src/data/rural-services.ts, el mismo dato de la capa del visor, para que el
// artículo y el mapa no se separen. Leído en las bases y decretos de la
// Consulta de licitaciones de la DTPR el 2026-12-07.

import { Fragment } from 'react';
import {
  DTPR_TENDERS_URL,
  dtprDocumentUrl,
  RURAL_PLACES,
  RURAL_SERVICES,
  type RuralService,
} from '@/data/rural-services';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import { formatClp, formatRuralDays, weeklyRows } from '@/lib/rural-schedule';
import { DiagramCard } from '@/wiki/diagram-card';
import { MapLink } from '@/wiki/map-link';
import {
  ArticleSummary,
  CollapsibleSection,
  DataTable,
  FactStrip,
  PendingBanner,
  Section,
  ServiceCode,
  SourceLink,
  Sources,
  VerifiedBanner,
} from './_components';

const placeName = (id: string) => RURAL_PLACES[id]?.name ?? id;

function readableDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${Number(day)} ${MONTH_ABBREVIATIONS[Number(month) - 1]} ${year}`;
}

function maxFare(service: RuralService): number {
  return Math.max(...service.routes.flatMap((r) => r.fares.map((f) => f.clp)));
}

function daysSummary(service: RuralService): string {
  const days = new Set(service.routes.flatMap((r) => [...r.outbound, ...r.inbound].flatMap((d) => d.days)));
  return formatRuralDays([...days]);
}

function ServiceFicha({ service }: { service: RuralService }) {
  const { contract } = service;
  return (
    <section className="space-y-2" aria-label={`${service.code} ${service.name}`} id={service.code.toLowerCase()}>
      <h3 className="mt-3 flex flex-wrap items-center gap-2 text-[15px] font-semibold tracking-tight">
        <ServiceCode>{service.code}</ServiceCode>
        {service.name}
      </h3>
      <p className="text-[13px]">
        {service.statusText} Comuna de {service.commune} en la ficha de la DTPR.{' '}
        <MapLink rural={service.code}>Ver en el mapa</MapLink>
      </p>
      {service.routes.map((route) => {
        const first = placeName(route.places[0]);
        const last = placeName(route.places[route.places.length - 1]);
        const destinations = [...new Set(route.fares.map((f) => f.to))];
        return (
          <div key={route.id} className="space-y-1.5">
            {service.routes.length > 1 && (
              <p className="text-[13px] font-medium">
                {route.name} <span className="font-normal text-muted-foreground">· {route.km} km</span>
              </p>
            )}
            <p className="text-[13px] text-muted-foreground">
              {route.places.map(placeName).join(' – ')}
              {service.routes.length === 1 && ` (${route.km} km)`}.
            </p>
            <DataTable columns={['Días', `Desde ${first}`, `Desde ${last}`]} fitsPhone>
              {weeklyRows(route.outbound, route.inbound).map((row) => (
                <tr key={row.days.join()}>
                  <td className="px-3 py-1.5 first-letter:uppercase">{formatRuralDays(row.days)}</td>
                  <td className="px-3 py-1.5 tabular-nums">{row.outbound.join(' · ') || '—'}</td>
                  <td className="px-3 py-1.5 tabular-nums">{row.inbound.join(' · ') || '—'}</td>
                </tr>
              ))}
            </DataTable>
            <p className="text-[13px]">
              <span className="text-muted-foreground">Tarifa adulto máxima. </span>
              {destinations.map((to, i) => (
                <Fragment key={to}>
                  {i > 0 && ' '}A {placeName(to)}:{' '}
                  {route.fares
                    .filter((f) => f.to === to)
                    .map((f) => `${placeName(f.from)} ${formatClp(f.clp)}`)
                    .join(', ')}
                  .
                </Fragment>
              ))}
            </p>
            {route.note && <p className="text-[13px] text-muted-foreground">{route.note}</p>}
          </div>
        );
      })}
      <p className="text-[13px]">
        <span className="text-muted-foreground">Contrato. </span>
        {service.operator.kind === 'company' ? service.operator.name : 'Persona natural'}, {formatClp(contract.monthlyClp)} al
        mes{contract.months ? `, ${contract.months} meses` : ''}
        {contract.until ? `, hasta el ${readableDate(contract.until)}` : ''}.{' '}
        {service.notes.join(' ')}
      </p>
      <Sources>
        <SourceLink href={dtprDocumentUrl(contract.bases.documentId)}>
          Bases · {contract.bases.label} ({readableDate(contract.bases.date)})
        </SourceLink>
        <SourceLink href={dtprDocumentUrl(contract.award.documentId)}>
          Adjudicación · {contract.award.label} ({readableDate(contract.award.date)})
        </SourceLink>
        {service.documents.map((doc) => (
          <SourceLink key={doc.documentId} href={dtprDocumentUrl(doc.documentId)}>
            {doc.label} ({readableDate(doc.date)})
          </SourceLink>
        ))}
        {service.links?.map((link) => (
          <SourceLink key={link.href} href={link.href}>
            {link.label}
          </SourceLink>
        ))}
      </Sources>
    </section>
  );
}

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps chronology, citations, and copy review coherent.
export default function ServiciosRuralesSubsidiados() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <VerifiedBanner>
        <strong>Verificado en las bases y los decretos de la DTPR</strong> (leídos
        el 7-dic-2026): recorridos, días y horas, tarifas, operador y subsidio.{' '}
        <strong>Pendientes</strong>: dónde para cada bus, el terminal urbano, la
        fecha de inicio de los contratos de 2025 y 2026 y quién opera el CTR0238
        desde mayo de 2026.
      </VerifiedBanner>

      <FactStrip
        snapshot="2026-12-07"
        items={[
          { label: 'Servicios en bus', value: String(RURAL_SERVICES.length) },
          { label: 'Rutas', value: String(RURAL_SERVICES.reduce((n, s) => n + s.routes.length, 0)) },
          { label: 'Tarifa adulto', value: 'hasta $1.500' },
          { label: 'GTFS', value: 'No hay' },
          { label: 'Mapa', value: <MapLink rural="CTR0402">Capa del visor</MapLink> },
        ]}
      />

      <ArticleSummary
        bullets={[
          <>
            La provincia tiene siete buses rurales que el MTT subsidia con la{' '}
            <a href="/wiki/subsidio-ley-20378" className="underline underline-offset-2">Ley 20.378</a>:
            cinco de conectividad rural (CTR), uno de zona aislada (CTA) y el
            contrato de Florida, que suma el nocturno a Concepción.
          </>,
          <>
            Corren pocas veces: de una salida por semana a seis por día. En los
            festivos corren como el día de la semana que es, al revés que la{' '}
            <a href="/wiki/ruta-201-santa-juana" className="underline underline-offset-2">201</a>.
          </>,
          <>
            Gratis para estudiantes de básica, menores de 7 años, adultos
            mayores y personas con discapacidad; media y superior pagan el 33 %.
            Es más que la rebaja urbana, donde el adulto mayor paga la mitad.
          </>,
          <>
            Ninguno está en el GTFS ni en datos abiertos. Las bases nombran
            localidades, no paraderos: en el visor van como capa aparte, con
            trazado aproximado.
          </>,
        ]}
      />

      <Section title="Los siete servicios">
        <DataTable columns={['Servicio', 'Días', { label: 'Tarifa máx.', numeric: true }, 'Operador', 'Estado']}>
          {RURAL_SERVICES.map((service) => (
            <tr key={service.code}>
              <td className="px-3 py-2">
                <a href={`#${service.code.toLowerCase()}`} className="underline underline-offset-2">
                  {service.code}
                </a>{' '}
                {service.name}
              </td>
              <td className="px-3 py-2 text-muted-foreground first-letter:uppercase">{daysSummary(service)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatClp(maxFare(service))}</td>
              <td className="px-3 py-2 text-muted-foreground">
                {service.operator.kind === 'company' ? service.operator.name : 'Persona natural'}
              </td>
              <td className="px-3 py-2 text-muted-foreground">
                {service.status === 'unknown' ? 'Sin contrato publicado' : service.status === 'running' ? 'Corre' : 'Adjudicado'}
              </td>
            </tr>
          ))}
        </DataTable>
        <p className="text-[13px] text-muted-foreground">
          Fuera del bus, la provincia suma la lancha subsidiada Lota – Isla
          Santa María (CAM0002, trato directo prorrogado hasta el 3-oct-2025) y
          el tren Corto Laja (CFF0002).
        </p>
        <Sources>
          <SourceLink href={DTPR_TENDERS_URL}>DTPR · Consulta de licitaciones (rurales del Biobío)</SourceLink>
          <SourceLink href="https://dtpr.gob.cl/wp-content/uploads/2026/06/Ficha-Biobio-2026-vdef.pdf">DTPR · Ficha Biobío 2026 (jun-2026)</SourceLink>
          <SourceLink href={dtprDocumentUrl(22064694)}>CAM0002 · prórroga, D.Ex. 5723/2024</SourceLink>
        </Sources>
      </Section>

      <Section title="Plano esquemático">
        <p>
          Los siete servicios en un afiche de la provincia, con las localidades
          que une cada uno en el orden de sus bases. El Biotrén, las micros
          urbanas y los interurbanos están en el{' '}
          <a href="/wiki/plano-red-gran-concepcion" className="underline underline-offset-2">
            plano de la red
          </a>
          .
        </p>
        <div className="max-w-[260px]">
          <DiagramCard view="rurales" caption={false} />
        </div>
      </Section>

      <Section title="Fichas">
        <p className="text-[13px] text-muted-foreground">
          Horario y tarifas de las bases del contrato vigente o adjudicado. La
          SEREMI puede cambiarlos por resolución; las bases obligan a llevar en
          el bus un letrero con el recorrido y las tarifas.
        </p>
        {RURAL_SERVICES.map((service) => (
          <ServiceFicha key={service.code} service={service} />
        ))}
      </Section>

      <Section title="En el visor">
        <p>
          La capa <strong>Buses rurales subsidiados</strong> (grupo Transporte)
          dibuja cada ruta con una línea fina punteada y marca las localidades
          que nombran las bases. El CTR0201 y el CTR0222 usan la ruta de bus que
          colaboradores de OpenStreetMap ya mapearon con ese código. Los demás
          unen las localidades por el camino más corto de OSM: es un dibujo
          aproximado, no el recorrido oficial, y no marca paraderos. Las
          localidades que no se pudieron ubicar en OSM salen en la ficha pero no
          en el dibujo.
        </p>
        <p>
          No entran al planificador ni a las micros estimadas del mapa: con una
          salida al día y sin paradero fijo darían viajes que no se pueden
          tomar. Eso cambia cuando se sepa dónde paran.
        </p>
      </Section>

      <CollapsibleSection title="Datos pendientes">
        <PendingBanner>
          Casi todo se cierra con un pedido a la SEREMI de Transportes del
          Biobío: el Ministerio recibe de cada operador, cada mes, la fecha, el
          lugar y la hora de salida de cada viaje (punto 2.1 de las bases).
        </PendingBanner>
        <ul className="ml-5 list-disc space-y-1 text-[13px]">
          <li>Paraderos y terminales en Lota, Concepción, Talcahuano y Santa Juana.</li>
          <li>Fecha de inicio y término de los contratos de 2025 y 2026 (CTR0402, CTR0345, CTR0201, CTR0222).</li>
          <li>Quién opera el CTR0238 desde el 30-abr-2026: prórroga, trato directo o servicio suspendido.</li>
          <li>Resultado de la relicitación del CTR0237 (segundo llamado, en evaluación).</li>
          <li>Si los horarios en la calle son los de las bases.</li>
          <li>Ubicación de Santa Rosa (CTR0402), El Sauco, Campo Lindo, San Miguel y Santa Pilar (CTR0345), Panquehua y El Naranjo (CTA0691), los sectores de Hualpén del CTR0222 y Los Cruceros, Alto Cabrera y Colico Alto (CTR0238).</li>
        </ul>
      </CollapsibleSection>
    </div>
  );
}
