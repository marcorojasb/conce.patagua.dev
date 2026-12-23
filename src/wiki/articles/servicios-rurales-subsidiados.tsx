// Buses rurales subsidiados de la provincia de Concepción: los siete servicios
// en bus que el MTT licita con la Ley 20.378. Las fichas se arman con
// src/data/rural-services.ts, el mismo dato de la capa del visor, para que el
// artículo y el mapa no se separen. Leído en las bases y decretos de la
// Consulta de licitaciones de la DTPR el 2026-12-07.

import { useState } from 'react';
import { RuralContract, RuralDiscounts, RuralRouteBlock, RuralStateChips } from '@/components/rural-pieces';
import { StatusChip } from '@/components/ui/status-chip';
import { WeekDays } from '@/components/ui/week-days';
import {
  DTPR_TENDERS_URL,
  dtprDocumentUrl,
  RURAL_DAYS,
  RURAL_SERVICES,
  type RuralService,
} from '@/data/rural-services';
import { useCurrentTheme } from '@/hooks/use-theme';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import { RURAL_COLOR } from '@/lib/map-theme';
import { formatClp, formatRuralDays, ruralStateChips } from '@/lib/rural-schedule';
import { DiagramFiles, DiagramThumb } from '@/wiki/diagram-card';
import { MapLink } from '@/wiki/map-link';
import {
  CollapsibleSection,
  DataTable,
  FactStrip,
  Lead,
  PendingBanner,
  Section,
  ServiceCode,
  SourceLink,
  Sources,
  VerifiedBanner,
} from './_components';

function readableDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${Number(day)} ${MONTH_ABBREVIATIONS[Number(month) - 1]} ${year}`;
}

function maxFare(service: RuralService): number {
  return Math.max(...service.routes.flatMap((r) => r.fares.map((f) => f.clp)));
}

function serviceDays(service: RuralService) {
  const days = new Set(service.routes.flatMap((r) => [...r.outbound, ...r.inbound].flatMap((d) => d.days)));
  return RURAL_DAYS.filter((day) => days.has(day));
}

/**
 * La ficha de un servicio con las piezas de la ficha del visor: estado en
 * chips, salidas de la semana, localidades con su tarifa y el contrato con su
 * historia. Sin hoy marcado: el artículo es de consulta.
 */
function ServiceFicha({ service, now, color }: { service: RuralService; now: number; color: string }) {
  const { contract } = service;
  return (
    <section className="space-y-3 border-t pt-3" aria-label={`${service.code} ${service.name}`} id={service.code.toLowerCase()}>
      <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold tracking-tight">
        <ServiceCode>{service.code}</ServiceCode>
        {service.name}
      </h3>
      <div className="flex flex-wrap items-center gap-1">
        <RuralStateChips service={service} now={now} />
        <StatusChip tone="muted">comuna de {service.commune}</StatusChip>
        <MapLink rural={service.code}>Ver en el mapa</MapLink>
      </div>
      {service.routes.map((route) => (
        <RuralRouteBlock key={route.id} route={route} titled={service.routes.length > 1} color={color} />
      ))}
      <RuralContract service={service} now={now} />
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
  const theme = useCurrentTheme();
  // Estado de los contratos a la hora de abrir el artículo (uno terminado, otro que ya partió).
  const [now] = useState(() => Date.now());
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <VerifiedBanner>
        <strong>Verificado en las bases y los decretos de la DTPR</strong> (leídos
        el 7-dic-2026): recorridos, días y horas, tarifas, operador y subsidio.{' '}
        <strong>Pendientes</strong>: dónde para cada bus, el terminal urbano, la
        fecha de inicio de los contratos de 2025 y 2026 y quién opera el CTR0238
        desde mayo de 2026.
      </VerifiedBanner>

      <Lead
        infobox={
          <FactStrip
            image={<DiagramThumb view="rurales" />}
            snapshot="2026-12-07"
            items={[
              { label: 'Servicios en bus', value: String(RURAL_SERVICES.length) },
              { label: 'Rutas', value: String(RURAL_SERVICES.reduce((n, s) => n + s.routes.length, 0)) },
              { label: 'Tarifa adulto', value: 'hasta $1.500' },
              { label: 'GTFS', value: 'No hay' },
              { label: 'Mapa', value: <MapLink rural="CTR0402">Capa del visor</MapLink> },
            ]}
          />
        }
      >
        <p>
          Los <strong>buses rurales subsidiados</strong> de la provincia son siete servicios que el MTT subsidia con
          la <a href="/wiki/subsidio-ley-20378">Ley 20.378</a>: cinco de conectividad rural (CTR), uno de zona aislada
          (CTA) y el contrato de <a href="/wiki/concepcion-florida">Florida</a>, que suma el nocturno a Concepción.
          Corren pocas veces, de una salida por semana a seis por día, y en los festivos corren como el día de la
          semana que es, al revés que la <a href="/wiki/ruta-201-santa-juana">201</a>.
        </p>
        <p>
          Son gratis para estudiantes de básica, menores de 7 años, adultos mayores y personas con discapacidad; los
          de media y superior pagan el 33 %. Es más que la rebaja urbana, donde el adulto mayor paga la mitad. Ninguno
          está en el GTFS ni en datos abiertos: las bases nombran localidades, no paraderos, así que en el visor van
          como capa aparte, con trazado aproximado.
        </p>
      </Lead>

      <Section title="Los siete servicios">
        <DataTable columns={['Servicio', 'Días', { label: 'Tarifa máx.', numeric: true }, 'Operador', 'Estado']}>
          {RURAL_SERVICES.map((service) => (
            <tr key={service.code}>
              <td className="min-w-[10rem] px-3 py-2">
                <a href={`#${service.code.toLowerCase()}`}>
                  {service.code}
                </a>{' '}
                {service.name}
              </td>
              <td className="px-3 py-2">
                <WeekDays days={serviceDays(service).map((day) => RURAL_DAYS.indexOf(day))} label={formatRuralDays(serviceDays(service))} />
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{formatClp(maxFare(service))}</td>
              <td className="px-3 py-2 text-muted-foreground">
                {service.operator.kind === 'company' ? service.operator.name : 'Persona natural'}
              </td>
              <td className="px-3 py-2 text-muted-foreground">{ruralStateChips(service, new Date(now))[0].text}</td>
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
          que une cada uno en el orden de sus bases. El <a href="/wiki/biotren">Biotrén</a>, las{' '}
          <a href="/wiki/micros-urbanas-gran-concepcion">micros urbanas</a> y los{' '}
          <a href="/wiki/recorridos-interurbanos">interurbanos</a> están en el{' '}
          <a href="/wiki/plano-red-gran-concepcion">
            plano de la red
          </a>
          .
        </p>
        <DiagramFiles view="rurales" />
      </Section>

      <Section title="Fichas">
        <p className="text-[13px] text-muted-foreground">
          Horario y tarifas de las bases del contrato vigente o adjudicado. La
          SEREMI puede cambiarlos por resolución; las bases obligan a llevar en
          el bus un letrero con el recorrido y las tarifas.
        </p>
        <RuralDiscounts />
        {RURAL_SERVICES.map((service) => (
          <ServiceFicha key={service.code} service={service} now={now} color={RURAL_COLOR[theme]} />
        ))}
      </Section>

      <Section title="En el visor">
        <p>
          La capa <strong>Buses rurales subsidiados</strong> (grupo Transporte)
          dibuja cada ruta con una línea fina punteada y marca las localidades
          que nombran las bases. El CTR0201 y el CTR0222 usan la ruta de bus que
          colaboradores de <a href="/wiki/openstreetmap-fuente-visor">OpenStreetMap</a> ya mapearon con ese código. Los demás
          unen las localidades por el camino más corto de OSM: es un dibujo
          aproximado, no el recorrido oficial, y no marca paraderos. Las
          localidades que no se pudieron ubicar en OSM salen en la ficha pero no
          en el dibujo.
        </p>
        <p>
          No entran al <a href="/wiki/como-calcula-el-planificador">planificador</a> ni a las micros estimadas del mapa: con una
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
