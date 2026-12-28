// 80 TC · Valle La Piedra (Chiguayante) ↔ San Guillermo (Concepción)
//
// Recorrido nuevo de Ruta Las Galaxias S.A. (UN80), con micros eléctricas.
// Trazado, largo y flota: ficha DTPR de modificación del programa UN80
// (recepción de propuestas, 10-sep-2026). Inicio, frecuencia y horario:
// prensa del 15-dic-2026 (acto de partida con el seremi). La app lo publicó
// en su GTFS el 17-dic-2026 (80T de ida, 80C de regreso) y el visor lo dibuja
// desde el 20-dic-2026. Micros vistas: llegadas que guardó el recolector del
// 17-dic (11:45) al 27-dic-2026; eléctrica, según el modelo de cada micro en
// el Registro Nacional, como en el resto del visor (revisado el 28-dic: el
// registro ya tenía micros que el 20-dic aún no figuraban como eléctricas).

import {
  CollapsibleSection,
  DataTable,
  FactStrip,
  Lead,
  PendingBanner,
  Section,
  SourceLink,
  Sources,
  Timeline,
} from './_components';

const SRC = {
  dtprUn80: { href: 'https://dtpr.gob.cl/wp-content/uploads/2026/09/FICHA-MODIFICACION-PO-UN80_v_final.pdf', label: 'DTPR · ficha UN80, sep-2026' },
  sabes15: { href: 'https://sabes.cl/2026/12/15/como-funcionara-el-nuevo-recorrido-de-buses-las-galaxias-en-concepcion', label: 'Sabes · 15-dic-2026' },
  sabes05: { href: 'https://sabes.cl/2026/12/05/confirman-fecha-para-nuevo-recorrido-de-micros-en-concepcion/', label: 'Sabes · 5-dic-2026' },
  diario15: { href: 'https://www.diarioconcepcion.cl/ciudad/2026/12/15/nuevos-recorridos-las-galaxias-concepcion-chiguayante.html', label: 'Diario Concepción · 15-dic-2026' },
  canal9: { href: 'https://www.canal9.cl/episodios/2026/12/15/linea-las-galaxias-suma-nuevo-recorrido-con-buses-electricos-entre-chiguayante-y-concepcion', label: 'Canal 9 · 15-dic-2026' },
  sala: { href: 'https://www.saladeprensa.cl/pretenden-aumentar-frecuencias-y-recorridos-las-galaxias-presento-15-nuevos-buses-electricos-para-su-flota/', label: 'Sala de Prensa · 29-oct-2026' },
  gore: { href: 'https://gorebiobio.cl/2026/10/28/transporte-publico-del-gran-concepcion-se-moderniza-con-la-llegada-de-15-buses-electricos/', label: 'GORE Biobío · 28-oct-2026' },
  sabes2025: { href: 'https://sabes.cl/2025/10/10/historico-confirman-que-buses-electricos-de-las-galaxias-conectaran-valle-la-piedra-de-chiguayante-con-el-sector-palomares-de-concepcion/', label: 'Sabes · 10-oct-2025' },
  rnt: { href: 'https://apps.mtt.cl/consultaweb/', label: 'MTT, consulta del Registro Nacional de Transporte Público' },
};

// Micros distintas que la app mostró en la 80T o la 80C cada día (de 00:00 a
// 24:00 de Chile), y cuántas eléctricas. El 17-dic desde las 11:45.
const SEEN = [
  { day: '17-dic', note: 'desde las 11:45', buses: 24, electric: 4 },
  { day: '18-dic', buses: 32, electric: 5 },
  { day: '19-dic', buses: 25, electric: 5 },
  { day: '20-dic', buses: 21, electric: 6 },
  { day: '21-dic', buses: 24, electric: 7 },
  { day: '22-dic', buses: 23, electric: 7 },
  { day: '23-dic', buses: 30, electric: 8 },
  { day: '24-dic', buses: 32, electric: 3 },
  { day: '25-dic', note: 'feriado', buses: 18, electric: 6 },
  { day: '26-dic', buses: 28, electric: 6 },
  { day: '27-dic', buses: 19, electric: 5 },
];
/** Micros distintas en todos esos días; las eléctricas son las 8 de la línea 80 en el Registro Nacional. */
const SEEN_TOTAL = { buses: 80, electric: 8 };

// Lo que dibuja el visor con el GTFS de la app, junto a la ficha de la DTPR.
const DIRECTIONS = [
  { name: 'Ida', service: '80T', stops: 82, km: '25,9', dtprKm: '25,1' },
  { name: 'Regreso', service: '80C', stops: 78, km: '26,1', dtprKm: '25,3' },
];

// Calles en el orden de la ficha DTPR. Calle 1, 2 y 4 son del Valle La Piedra.
const OUTBOUND = [
  'Terminal Valle La Piedra',
  'Calle 2, Calle 4, Calle 1',
  'O’Higgins Oriente y O’Higgins',
  'Camino a Chiguayante',
  'Av. Pedro de Valdivia',
  'Av. Prat',
  'San Martín',
  'Av. Paicaví',
  'Av. Los Carrera',
  'Padre Korda',
  'General Novoa',
  'Av. Collao',
  'Rotonda Palomares',
  '21 de Mayo',
  'Torres de Andalién',
];
const INBOUND = [
  'Los Arrayanes Poniente',
  '21 de Mayo',
  'Rotonda Palomares',
  'Av. Collao',
  'Av. Los Carrera',
  'Av. Paicaví',
  'Av. O’Higgins',
  'Padre Hurtado',
  'Av. Pedro de Valdivia',
  'Camino a Chiguayante',
  'O’Higgins y O’Higgins Oriente',
  'Calle 1, Calle 4, Calle 2',
  'Terminal Valle La Piedra',
];

export default function Recorrido80TcLasGalaxias() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <PendingBanner>
        <strong>Recorrido nuevo.</strong> Las calles son las de la ficha de la DTPR; el horario y las
        micros anunciadas, las del 15-dic-2026. En el mapa desde el 20-dic-2026, con el trazado de la app.
      </PendingBanner>

      <Lead
        infobox={
          <FactStrip
            snapshot="2026-12-20"
            items={[
              { label: 'Servicio', value: '80 TC' },
              { label: 'Operador', value: 'Ruta Las Galaxias S.A. (línea 80)' },
              { label: 'Desde', value: 'miércoles 16-dic-2026, 05:30' },
              { label: 'Cada', value: '20 min' },
              { label: 'Salidas', value: '05:30 a 20:30, desde Valle La Piedra' },
              { label: 'Micros anunciadas', value: '8 eléctricas Yutong' },
              { label: 'Micros vistas, 17 al 27-dic', value: `${SEEN_TOTAL.buses}, de ellas ${SEEN_TOTAL.electric} eléctricas` },
              { label: 'En el mapa', value: <a href="/?route=80TC">desde el 20-dic-2026</a> },
              { label: 'Largo', value: '25,1 km de ida · 25,3 km de regreso' },
              { label: 'Pasaje adulto', value: <a href="/wiki/buspay">$580, el urbano</a> },
            ]}
          />
        }
      >
        <p>
          La <strong>80 TC</strong> une Valle La Piedra, en Chiguayante, con Palomares y San Guillermo, en Concepción,
          y es el primer recorrido directo de la zona al Terminal Collao y la UBB. Es una variante de la línea 80 y no
          anunciaron un pasaje distinto. Se anunció con 8 <a href="/wiki/micros-alto-estandar">eléctricas</a>, pero
          anda sobre todo con las micros de siempre de la línea 80: del 17 al
          27-dic, {SEEN_TOTAL.electric} de {SEEN_TOTAL.buses} micros vistas eran eléctricas.
        </p>
      </Lead>

      <Section title="Recorrido">
        <p>Las calles, en orden, según la ficha de la DTPR. Pasa por el centro de Concepción y sube por Collao.</p>
        <DataTable columns={['Ida, a San Guillermo', 'Regreso, a Valle La Piedra']} fitsPhone>
          {Array.from({ length: Math.max(OUTBOUND.length, INBOUND.length) }, (_, i) => (
            <tr key={i}>
              <td className="px-3 py-1.5">{OUTBOUND[i] ?? ''}</td>
              <td className="px-3 py-1.5">{INBOUND[i] ?? ''}</td>
            </tr>
          ))}
        </DataTable>
        <Sources>
          <SourceLink href={SRC.dtprUn80.href}>{SRC.dtprUn80.label}</SourceLink>
        </Sources>
      </Section>

      <Section title="Micros">
        <p>
          Las Galaxias compró 22 eléctricas Yutong; 15 llegaron el 27-oct-2026 y 8 las pagó Renueva tu
          Micro. El recorrido parte con 8. Las otras 14 esperan un trámite en Contraloría, según el seremi.
          La ficha de la DTPR le asigna 9 buses.
        </p>
        <p>
          La app la muestra desde el 17-dic. Hasta el 27-dic la hicieron {SEEN_TOTAL.buses} micros
          distintas: {SEEN_TOTAL.electric} eléctricas, las mismas 8 que el Registro Nacional marca como
          eléctricas en toda la línea 80, y las demás de la flota de siempre. Las eléctricas también
          hacen los otros recorridos de la 80.
        </p>
        <DataTable columns={['Día', 'Micros vistas', 'Eléctricas']} fitsPhone>
          {SEEN.map((row) => (
            <tr key={row.day}>
              <td className="px-3 py-1.5">
                {row.day}
                {row.note && <span className="text-muted-foreground"> · {row.note}</span>}
              </td>
              <td className="px-3 py-1.5 tabular-nums">{row.buses}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.electric}</td>
            </tr>
          ))}
        </DataTable>
        <Sources>
          <SourceLink href={SRC.sabes15.href}>{SRC.sabes15.label}</SourceLink>
          <SourceLink href={SRC.sala.href}>{SRC.sala.label}</SourceLink>
          <SourceLink href={SRC.gore.href}>{SRC.gore.label}</SourceLink>
          <SourceLink href={SRC.rnt.href}>{SRC.rnt.label}</SourceLink>
        </Sources>
      </Section>

      <Section title="En el visor">
        <p>
          La app lo publicó en su GTFS el 17-dic-2026, como dos servicios: 80T de ida y 80C de regreso.
          El visor los junta en la{' '}
          <a href="/?route=80TC">80 TC</a> y la dibuja desde el
          20-dic-2026.
        </p>
        <DataTable columns={['Sentido', 'Paraderos', 'Largo en la app', 'En la ficha DTPR']} fitsPhone>
          {DIRECTIONS.map((row) => (
            <tr key={row.service}>
              <td className="px-3 py-1.5">
                {row.name} <span className="text-muted-foreground">· {row.service}</span>
              </td>
              <td className="px-3 py-1.5 tabular-nums">{row.stops}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.km} km</td>
              <td className="px-3 py-1.5 tabular-nums">{row.dtprKm} km</td>
            </tr>
          ))}
        </DataTable>
      </Section>

      <Section title="Cronología">
        <Timeline
          items={[
            { date: 'jul-2025', event: 'Las Galaxias propone un recorrido a Palomares, una zona sin micros.' },
            { date: 'oct-2025', event: 'El MTT anuncia el servicio, con micros eléctricas.', source: SRC.sabes2025 },
            { date: '10-sep-2026', event: 'La empresa presenta a la DTPR la variante 80 TC.', source: SRC.dtprUn80 },
            { date: '27-oct-2026', event: 'Llegan las primeras 15 eléctricas Yutong.', source: SRC.sala },
            { date: '5-dic-2026', event: 'Se anuncia la partida para el lunes 14.', source: SRC.sabes05 },
            { date: '15-dic-2026', event: 'Acto de partida en Chiguayante: parte el miércoles 16.', source: SRC.diario15 },
            { date: '17-dic-2026', event: 'La app la publica en su GTFS y muestra sus micros en vivo, como 80T y 80C.' },
            { date: '20-dic-2026', event: 'Entra al mapa del visor.' },
          ]}
        />
      </Section>

      <CollapsibleSection title="Bibliografía">
        <Sources>
          <SourceLink href={SRC.dtprUn80.href}>{SRC.dtprUn80.label}</SourceLink>
          <SourceLink href={SRC.sabes15.href}>{SRC.sabes15.label}</SourceLink>
          <SourceLink href={SRC.diario15.href}>{SRC.diario15.label}</SourceLink>
          <SourceLink href={SRC.canal9.href}>{SRC.canal9.label}</SourceLink>
          <SourceLink href={SRC.sabes05.href}>{SRC.sabes05.label}</SourceLink>
          <SourceLink href={SRC.rnt.href}>{SRC.rnt.label}</SourceLink>
        </Sources>
      </CollapsibleSection>
    </div>
  );
}
