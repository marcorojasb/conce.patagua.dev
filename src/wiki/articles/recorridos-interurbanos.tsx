// Recorridos interurbanos del Gran Concepción: índice de servicios.
// 201/201-AU, 401/401Y/411/421 y 302/304 vienen del GTFS oficial DTPR
// (versión Gran Concepción20250228) que alimenta el visor. Florida y Yumbel no
// tienen GTFS: capa de corredores con trazado aproximado (src/data/interurban-corridors.ts).

import { CollapsibleSection, DataTable, FactStrip, Lead, Section, SourceLink } from './_components';
import { DiagramFiles, DiagramThumb } from '@/wiki/diagram-card';
import { MapLink } from '@/wiki/map-link';

export default function RecorridosInterurbanos() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Lead
        infobox={
          <FactStrip
            image={<DiagramThumb view="interurbanos" />}
            items={[
              { label: 'Con GTFS oficial', value: '201 · 401 · 411 · 421 · 302 · 304' },
              { label: 'Sin GTFS', value: 'Florida · Yumbel' },
              { label: 'Sin GPS en vivo', value: '302 · 304' },
              { label: 'Autoridad', value: <a href="/wiki/seremitt-dtpr-biobio">SEREMITT Biobío</a> },
            ]}
          />
        }
      >
        <p>
          Los <strong>recorridos interurbanos</strong> del visor son la 201, 401, 411, 421, 302 y 304, que vienen
          del <a href="/wiki/gtfs-gran-concepcion">GTFS oficial de la DTPR</a> con sus dos sentidos, paraderos y
          horario programado. Las llegadas en vivo y el GPS no siguen la 302 ni la 304: en el mapa sus micros van
          siempre estimadas, nunca son GPS, con el programa corregido por lo que el GPS mide en el resto de la red.
        </p>
        <p>
          Florida y Yumbel no publican GTFS ni horario. En el mapa van en la capa de corredores interurbanos, con un
          trazado aproximado por los caminos y una ficha con dónde se toman, operadores, tiempo y tarifa. La autoridad
          es la <a href="/wiki/seremitt-dtpr-biobio">SEREMITT Biobío</a>, y el pago electrónico se trata
          en <a href="/wiki/buspay">BusPay</a>.
        </p>
      </Lead>

      <Section title="Plano esquemático">
        <p>
          Los interurbanos del GTFS (201, 302 y 304, y la red a Tomé) por los lugares donde pasan, en un afiche para ver o imprimir. Con el Biotrén y las micros urbanas, en el{' '}
          <a href="/wiki/plano-red-gran-concepcion" className="underline underline-offset-2">
            plano de la red
          </a>
          .
        </p>
        <DiagramFiles view="interurbanos" />
      </Section>

      <Section title="Servicios">
        <DataTable columns={['Servicio', 'Ruta', 'Operador', 'Ficha y mapa']}>
          <tr>
            <td className="px-3 py-2 font-medium">Concepción ↔ Santa Juana</td>
            <td className="px-3 py-2 font-mono text-[12px]">201 · 201-AU</td>
            <td className="px-3 py-2 text-muted-foreground">Sociedad de Transporte de Pasajeros Santa Juana SpA</td>
            <td className="px-3 py-2 text-[12px]">
              <a href="/wiki/ruta-201-santa-juana" className="underline underline-offset-2">Ruta 201</a>
              {' · '}
              <MapLink route="201">Mapa</MapLink>
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Concepción ↔ Tomé, Dichato y Bellavista</td>
            <td className="px-3 py-2 font-mono text-[12px]">401 · 401Y · 411 · 421</td>
            <td className="px-3 py-2 text-muted-foreground">Transportes Tomé (operador único del perímetro de Tomé)</td>
            <td className="px-3 py-2 text-[12px]">
              <a href="/wiki/concepcion-tome" className="underline underline-offset-2">Concepción ↔ Tomé</a>
              {' · '}
              <MapLink route="401">Mapa</MapLink>
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Lota ↔ Concepción</td>
            <td className="px-3 py-2 font-mono text-[12px]">302 · 304</td>
            <td className="px-3 py-2 text-muted-foreground">Pendiente: el GTFS no nombra al operador</td>
            <td className="px-3 py-2 text-[12px]">
              <a href="/wiki/concepcion-coronel-lota" className="underline underline-offset-2">Concepción ↔ Coronel ↔ Lota</a>
              {' · '}
              <MapLink route="302">Mapa</MapLink>
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Concepción ↔ Florida</td>
            <td className="px-3 py-2 text-muted-foreground">Sin GTFS</td>
            <td className="px-3 py-2 text-muted-foreground">Cuatro operadores privados (corredor de El Pimentón)</td>
            <td className="px-3 py-2 text-[12px]">
              <a href="/wiki/concepcion-florida" className="underline underline-offset-2">Concepción ↔ Florida</a>
              {' · '}
              <MapLink corridor="concepcion-florida">Mapa</MapLink>
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Concepción ↔ Yumbel</td>
            <td className="px-3 py-2 text-muted-foreground">Sin GTFS (Ruta 146)</td>
            <td className="px-3 py-2 text-muted-foreground">Cuatro operadores privados</td>
            <td className="px-3 py-2 text-[12px]">
              <a href="/wiki/concepcion-yumbel" className="underline underline-offset-2">Concepción ↔ Yumbel</a>
              {' · '}
              <MapLink corridor="concepcion-yumbel">Mapa</MapLink>
            </td>
          </tr>
        </DataTable>
        <p className="text-[12px] text-muted-foreground">
          El feed no distingue urbanos de interurbanos: el visor los rotula «Interurbano Santa Juana», «Interurbano Tomé»
          e «Interurbano Lota». Florida y Yumbel van con trazado aproximado y sin horario, curados en{' '}
          <code className="font-mono">src/data/interurban-corridors.ts</code>.
        </p>
      </Section>

      <p className="text-[13px] text-muted-foreground">
        ¿Tienes horarios, operador o trazado de un interurbano? Abre un pull
        request al{' '}
        <a
          href="https://github.com/marcorojasb/conce.patagua.dev/tree/main/src/wiki/articles"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          repositorio del wiki
        </a>{' '}
        y cita la fuente de cada dato. Sin fuente, queda como pendiente de verificación.
      </p>

      <CollapsibleSection title="Fuentes oficiales conocidas">
        <ul className="ml-5 list-disc space-y-1">
          <li>
            <SourceLink href="https://dtpr.gob.cl/pe/gran-concepcion/gtfs-2/">
              DTPR · GTFS Gran Concepción
            </SourceLink>
            : el zip que usa el visor (201, 201-AU, 401, 401Y, 411, 421, 302 y 304).
          </li>
          <li>
            <SourceLink href="https://dtpr.gob.cl/pe/tome/gtfs/">DTPR · GTFS Tomé</SourceLink>
            : feed del Perímetro de Exclusión de Tomé (versión Tomé20230308).
          </li>
          <li>
            <SourceLink href="https://transformacion.dtpr.cl/">DTPR Biobío</SourceLink>
            : bases de licitación y resoluciones por servicio.
          </li>
          <li>
            <SourceLink href="https://www.subtrans.gob.cl/">Subsecretaría de Transportes</SourceLink>
            : documentos normativos del sector.
          </li>
          <li>OSM Overpass, para terminales y los caminos de los corredores sin GTFS (Florida, Yumbel).</li>
        </ul>
      </CollapsibleSection>
    </div>
  );
}
