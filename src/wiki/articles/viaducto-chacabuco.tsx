// Viaducto Chacabuco · Puente Bicentenario ↔ Av. Chacabuco (Concepción)
//
// Obra del MOP (OHLA, desde sep-2023), abierta al tránsito el 22-dic-2026 cerca
// de las 09:00 (prensa del día). Con ella se eliminó el viraje a la
// izquierda de la Costanera a Esmeralda, y la Seremi de Transportes ajustó desde
// las 10:00 el recorrido de los servicios que doblaban ahí (prensa del 22-dic,
// que cita a @MTTBiobio). Lo que hicieron las micros ese día sale del GPS: los
// reportes fuera del trazado que guarda el recolector (de la apertura a las 09:45) y las
// posiciones en vivo de toda la red (/api/route-vehicles) en dos muestras de la
// mañana. Bitácora: docs/research/viaducto-chacabuco-gps-2026-12-22.md.

import { RouteBadge } from '@/components/route-badge';
import { CollapsibleSection, DataTable, FactStrip, Lead, Section, SourceLink, Sources, Timeline } from './_components';

const SRC = {
  diarioAjuste: {
    href: 'https://www.diarioconcepcion.cl/ciudad/2026/12/22/recorridos-transporte-publico-viaducto-chacabuco.html',
    label: 'Diario Concepción · 22-dic-2026',
  },
  diarioApertura: {
    href: 'https://www.diarioconcepcion.cl/ciudad/2026/12/22/apertura-parcial-viaducto-chacabuco-concepcion.html',
    label: 'Diario Concepción · apertura, 22-dic-2026',
  },
  sabes22: {
    href: 'https://sabes.cl/2026/12/22/tras-16-anos-de-espera-habilitan-completamente-el-puente-chacabuco-en-concepcion-y-modifican-circulacion-en-avenida-costanera',
    label: 'Sabes · 22-dic-2026',
  },
  biobio21: {
    href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/12/21/viaducto-chacabuco-este-martes-se-habilita-conexion-entre-puente-bicentenario-y-centro-de-concepcion.shtml',
    label: 'BioBioChile · 21-dic-2026',
  },
  canal9: {
    href: 'https://www.canal9.cl/episodios/2026/12/21/viaducto-chacabuco-este-martes-se-habilitara-conexion-directa-entre-el-puente-bicentenario-y-el-centro-de-concepcion',
    label: 'Canal 9 · 21-dic-2026',
  },
  sabes03: {
    href: 'https://sabes.cl/2026/12/03/mop-anuncia-que-puente-chacabuco-estara-habilitado-antes-de-navidad',
    label: 'Sabes · 3-dic-2026',
  },
  padreHurtado: {
    href: 'https://biobio.transporteinforma.cl/noticias/sector-poniente-de-concepcion-retorna-a-transito-habitual-por-inminente-apertura-de-puente-chacabuco/',
    label: 'Transporte Informa Biobío · nov-2026',
  },
  vigas: {
    href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2025/10/30/habilitan-transito-en-avenida-padre-hurtado-de-concepcion-tras-avances-de-obras-de-viaducto-chacabuco.shtml',
    label: 'BioBioChile · 30-oct-2025',
  },
};

// Los servicios del ajuste, como los nombra la Seremi (empresa y número de
// línea), con el color oficial de cada línea en el GTFS.
const CHANGED = [
  { operator: 'Nueva Llacolén', line: '20', services: [['20J', '#b10086']] },
  { operator: 'Riviera Biobío', line: '21', services: [['21Q', '#ce5504']] },
  { operator: 'San Pedro', line: '22', services: [['22J', '#0d7215'], ['22R', '#b10086'], ['22S', '#4e0963']] },
  { operator: 'Las Golondrinas', line: '40', services: [['40N', '#ad0101']] },
  { operator: 'Rengo Lientur', line: '63', services: [['63G', '#0d7215']] },
] as const;

// Micros que bajaban por Costanera hacia Esmeralda el 22-dic, por dónde
// siguieron. «Sin ver la vuelta»: llegaron a Esmeralda sin un reporte dentro de
// la vuelta (el GPS informa cada ~30 s). Antes de las 10:00, solo lo que el
// recolector guarda fuera del trazado: se ven las que tomaron el viaducto.
const SEEN: Array<{ hours: string; loop?: number; unseen?: number; viaduct: number }> = [
  { hours: 'hasta 09:45', viaduct: 5 },
  { hours: '10:00–10:27', loop: 9, unseen: 5, viaduct: 1 },
  { hours: '11:13–11:25', loop: 2, unseen: 1, viaduct: 0 },
];

export default function ViaductoChacabuco() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Lead
        infobox={
          <FactStrip
            snapshot="2026-12-22"
            items={[
              { label: 'Une', value: 'Puente Bicentenario y Av. Chacabuco' },
              { label: 'Abierto', value: 'martes 22-dic-2026, cerca de las 09:00' },
              { label: 'Largo', value: '540 m' },
              { label: 'Pasa sobre', value: 'la vía del Biotrén y Padre Hurtado' },
              { label: 'Obra', value: 'MOP, construye OHLA desde sep-2023' },
              { label: 'Pendiente', value: 'paisajismo del Parque Aurora, a mar-2027' },
              { label: 'Micros', value: '8 servicios cambian su viraje a Esmeralda' },
            ]}
          />
        }
      >
        <p>
          El <strong>viaducto Chacabuco</strong> une el Puente Bicentenario con la Av. Chacabuco por sobre la vía del
          tren: de San Pedro de la Paz al centro sin pasar por Esmeralda. Con su apertura se acabó el viraje a la
          izquierda de Costanera a Esmeralda. Ocho servicios de <a href="/wiki/micros-urbanas-gran-concepcion">micros urbanas</a> que doblaban ahí dan ahora una vuelta por el acceso al
          puente; desde Esmeralda siguen igual y ningún paradero cambia.
        </p>
        <p>
          Ninguna línea tiene el viaducto en su recorrido, y el primer día el GPS vio pocas micros cruzarlo, casi
          todas antes de que rigiera el ajuste.
        </p>
      </Lead>

      <Section title="Cambio en las micros">
        <p>
          Desde las 10:00 del 22-dic-2026. Siguen por la pista derecha de Costanera, entran al acceso del Puente
          Bicentenario y salen por Esmeralda.
        </p>
        <DataTable columns={['Empresa', 'Línea', 'Servicios']} fitsPhone>
          {CHANGED.map((row) => (
            <tr key={row.line}>
              <td className="px-3 py-1.5">{row.operator}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.line}</td>
              <td className="px-3 py-1.5">
                <span className="flex flex-wrap gap-1.5">
                  {row.services.map(([code, color]) => (
                    <RouteBadge key={code} code={code} color={color} />
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </DataTable>
        <p>
          El anuncio dice ocho servicios y su tabla trae siete. La 22X, de la misma empresa, también baja por
          Costanera, y el GPS la vio dar la misma vuelta.
        </p>
        <Sources>
          <SourceLink href={SRC.diarioAjuste.href}>{SRC.diarioAjuste.label}</SourceLink>
          <SourceLink href={SRC.sabes22.href}>{SRC.sabes22.label}</SourceLink>
        </Sources>
      </Section>

      <Section title="El primer día, según el GPS">
        <DataTable columns={['Hora', 'Por la vuelta', 'Sin ver la vuelta', 'Por el viaducto']} fitsPhone>
          {SEEN.map((row) => (
            <tr key={row.hours}>
              <td className="px-3 py-1.5 tabular-nums">{row.hours}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.loop ?? '–'}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.unseen ?? '–'}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.viaduct}</td>
            </tr>
          ))}
        </DataTable>
        <p>
          Antes de las 10:00, cinco micros de la 22X, 40N, 22S, 21Q y 24T siguieron por el viaducto hasta
          Chacabuco y no pasaron por Esmeralda. El detector de desvíos del visor lo marcó solo en el paradero
          Esmeralda esq. Nueva Costanera, de 09:33 a 09:51. Hacia el puente no bajó ninguna micro.
        </p>
      </Section>

      <Section title="En el visor">
        <p>
          El visor dibuja los recorridos con el GTFS de la app, que el 22-dic todavía trae el viraje directo a
          Esmeralda. El tramo distinto es corto y no cambia paraderos. Cuando la app publique el trazado nuevo,
          el visor lo dibuja solo desde la noche siguiente.
        </p>
      </Section>

      <Section title="Cronología">
        <Timeline
          items={[
            { date: 'sep-2023', event: 'Parten las obras.', source: SRC.canal9 },
            { date: '30-oct-2025', event: 'Puestas las vigas, se reabre el tránsito en Padre Hurtado.', source: SRC.vigas },
            { date: 'nov-2026', event: 'Vuelve el tránsito habitual al sector poniente de Concepción.', source: SRC.padreHurtado },
            { date: '3-dic-2026', event: 'El MOP promete abrirlo antes de Navidad.', source: SRC.sabes03 },
            { date: '21-dic-2026', event: 'El MOP anuncia la apertura para el martes.', source: SRC.biobio21 },
            { date: '22-dic-2026', event: 'Se abre al tránsito, en la mañana.', source: SRC.sabes22 },
            { date: '22-dic-2026, 10:00', event: 'Rige el ajuste de los ocho servicios.', source: SRC.diarioAjuste },
          ]}
        />
      </Section>

      <CollapsibleSection title="Bibliografía">
        <Sources>
          <SourceLink href={SRC.diarioAjuste.href}>{SRC.diarioAjuste.label}</SourceLink>
          <SourceLink href={SRC.diarioApertura.href}>{SRC.diarioApertura.label}</SourceLink>
          <SourceLink href={SRC.sabes22.href}>{SRC.sabes22.label}</SourceLink>
          <SourceLink href={SRC.biobio21.href}>{SRC.biobio21.label}</SourceLink>
          <SourceLink href={SRC.canal9.href}>{SRC.canal9.label}</SourceLink>
          <SourceLink href={SRC.sabes03.href}>{SRC.sabes03.label}</SourceLink>
        </Sources>
      </CollapsibleSection>
    </div>
  );
}
