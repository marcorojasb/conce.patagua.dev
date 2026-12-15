// 80 TC · Valle La Piedra (Chiguayante) ↔ San Guillermo (Concepción)
//
// Recorrido nuevo de Ruta Las Galaxias S.A. (UN80), con micros eléctricas.
// Trazado, largo y flota: ficha DTPR de modificación del programa UN80
// (recepción de propuestas, 10-sep-2026). Inicio, frecuencia y horario:
// prensa del 15-dic-2026 (acto de partida con el seremi). Cotejado el
// 15-dic-2026; el GTFS de la app (versión del 8-dic) todavía no lo trae.

import {
  ArticleSummary,
  DataTable,
  FactStrip,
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
};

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
        <strong>Recorrido nuevo, recién partido.</strong> El trazado es el de la ficha de la DTPR; el
        horario y la flota, los del anuncio del 15-dic-2026. El mapa lo dibuja cuando la app de
        Transapp lo publique en su GTFS.
      </PendingBanner>

      <FactStrip
        snapshot="2026-12-15"
        items={[
          { label: 'Servicio', value: '80 TC' },
          { label: 'Operador', value: 'Ruta Las Galaxias S.A. (línea 80)' },
          { label: 'Desde', value: 'miércoles 16-dic-2026, 05:30' },
          { label: 'Cada', value: '20 min' },
          { label: 'Salidas', value: '05:30 a 20:30, desde Valle La Piedra' },
          { label: 'Micros', value: '8 eléctricas Yutong al partir' },
          { label: 'Largo', value: '25,1 km de ida · 25,3 km de regreso' },
          { label: 'Pasaje adulto', value: <a href="/wiki/buspay" className="underline underline-offset-2">$580, el urbano</a> },
        ]}
      />

      <ArticleSummary
        bullets={[
          <>Une Valle La Piedra, en Chiguayante, con Palomares y San Guillermo, en Concepción.</>,
          <>Es el primer recorrido directo de la zona al Terminal Collao y la UBB.</>,
          <>Parte con 8 micros eléctricas. Después se suman micros de la flota de siempre.</>,
          <>Es una variante de la línea 80: no anunciaron un pasaje distinto.</>,
        ]}
      />

      <Section title="Recorrido">
        <p>Las calles, en orden, según la ficha de la DTPR. Pasa por el centro de Concepción y sube por Collao.</p>
        <DataTable columns={['Ida, a San Guillermo', 'Regreso, a Valle La Piedra']} bodyClassName="divide-y align-top text-[13px]">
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
        <Sources>
          <SourceLink href={SRC.sabes15.href}>{SRC.sabes15.label}</SourceLink>
          <SourceLink href={SRC.sala.href}>{SRC.sala.label}</SourceLink>
          <SourceLink href={SRC.gore.href}>{SRC.gore.label}</SourceLink>
        </Sources>
      </Section>

      <Section title="En el visor">
        <p>
          La red del mapa sale del GTFS de la app. Cuando la app publique este recorrido, el visor lo
          suma solo, con su trazado y sus paraderos. Antes de eso, la ficha del paradero ya muestra sus
          micros en vivo con el color de Las Galaxias.
        </p>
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
          ]}
        />
      </Section>

      <Section title="Fuentes">
        <Sources>
          <SourceLink href={SRC.dtprUn80.href}>{SRC.dtprUn80.label}</SourceLink>
          <SourceLink href={SRC.sabes15.href}>{SRC.sabes15.label}</SourceLink>
          <SourceLink href={SRC.diario15.href}>{SRC.diario15.label}</SourceLink>
          <SourceLink href={SRC.canal9.href}>{SRC.canal9.label}</SourceLink>
          <SourceLink href={SRC.sabes05.href}>{SRC.sabes05.label}</SourceLink>
        </Sources>
      </Section>
    </div>
  );
}
