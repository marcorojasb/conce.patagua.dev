// Viaducto Chacabuco · Puente Bicentenario ↔ Av. Chacabuco (Concepción)
//
// Obra del MOP (OHLA, desde sep-2023), abierta al tránsito el 22-dic-2026 cerca
// de las 09:00 (prensa del día). Con ella se eliminó el viraje a la
// izquierda de la Costanera a Esmeralda, y la Seremi de Transportes ajustó desde
// las 10:00 el recorrido de los servicios que doblaban ahí (prensa del 22-dic,
// que cita a @MTTBiobio). Lo que hicieron las micros sale del GPS: los reportes
// fuera del trazado que guarda el recolector, del 21-dic (antes de abrir) a la
// mañana del 23-dic, y los desvíos que marcó su detector. Bitácora:
// docs/research/viaducto-chacabuco-gps-2026-12-22.md.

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

// Micros que el GPS vio al menos una vez en cada lugar, según los reportes que
// el recolector guarda cuando una micro va a más de 60 m de su trazado (cada
// ~30 s): una micro que pasó entre dos reportes no cuenta, así que son mínimos.
// «Vuelta»: al oeste de Costanera, en el acceso al Puente Bicentenario, solo los
// ocho servicios del ajuste. «Viaducto»: sobre el tablero, al oeste de la vía
// férrea y en su eje, cualquier línea, separadas por el rumbo.
const SEEN: Array<{ hours: string; loop: number; up: number; down: number }> = [
  { hours: '21-dic, todo el día', loop: 15, up: 0, down: 0 },
  { hours: '22-dic, hasta 10:00', loop: 16, up: 5, down: 0 },
  { hours: '22-dic, 10:00–14:00', loop: 47, up: 10, down: 0 },
  { hours: '22-dic, 14:00–18:00', loop: 44, up: 6, down: 2 },
  { hours: '22-dic, 18:00–23:00', loop: 29, up: 6, down: 2 },
  { hours: '23-dic, 06:00–09:35', loop: 31, up: 2, down: 11 },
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
          Ninguna línea tiene el viaducto en su recorrido, pero el GPS ve micros que lo usan: unas pocas hacia
          Chacabuco y, desde la tarde del 22-dic, algunas que bajan al puente rumbo a San Pedro.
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

      <Section title="Lo que ve el GPS">
        <DataTable columns={['Día y hora', 'Por la vuelta', 'Viaducto a Chacabuco', 'Viaducto al puente']} fitsPhone>
          {SEEN.map((row) => (
            <tr key={row.hours}>
              <td className="px-3 py-1.5 tabular-nums">{row.hours}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.loop}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.up}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.down}</td>
            </tr>
          ))}
        </DataTable>
        <p>
          Son las micros que el GPS vio al menos una vez en cada lugar, así que son mínimos. La vuelta cuenta los
          ocho servicios del ajuste: antes de abrir casi ninguno pasaba por ahí, y desde las 10:00 del 22-dic es lo
          normal. Unas pocas siguieron por el viaducto hasta Chacabuco sin pasar por Esmeralda; el detector de
          desvíos lo marcó el 22-dic en Esmeralda esq. Nueva Costanera, de 09:33 a 09:51.
        </p>
        <p>
          El 23-dic en la mañana, micros que van a San Pedro, como la 40G, la 63I y la 22C, bajaron por el
          viaducto al puente. El detector marcó Costanera esq. Central Norte, que diez recorridos saltaron de
          07:03 a 09:21. Hasta ese día no había aviso oficial de este cambio.
        </p>
      </Section>

      <Section title="En el visor">
        <p>
          El visor dibuja los recorridos con el GTFS de la app, que el 23-dic todavía trae el viraje directo a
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
            { date: '23-dic-2026', event: 'El detector de desvíos marca Costanera esq. Central Norte: micros rumbo a San Pedro bajan por el viaducto.' },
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
