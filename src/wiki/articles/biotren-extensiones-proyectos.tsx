// Biotrén · extensiones y proyectos futuros (estado al 2026-11-25).
// Para el servicio operativo (L1, L2, tarifas, horarios) ver `biotren`.
// Extensiones: Penco-Lirquén (L1, en estudios), Lota (L2, ingeniería
// adjudicada en 2025), Tomé y ramal a Carriel Sur (solo ideas). Ninguna
// tiene contrato de obras.

import {
  CollapsibleSection,
  DataTable,
  FactStrip,
  KeyValueList,
  Lead,
  NewsPulse,
  PendingBanner,
  Section,
  SourceLink,
  Sources,
  Timeline,
  VerifiedBanner,
} from './_components';
import { MapLink } from '@/wiki/map-link';
import { TraceFigure } from '@/wiki/trace-figure';

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps chronology, citations, and copy review coherent.
export default function BiotrenExtensionesProyectos() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <VerifiedBanner>
        <strong>Proyectos en estudio, no obras adjudicadas.</strong>{' '}
        Las extensiones a Penco-Lirquén y a Lota tienen estudios o
        ingeniería en marcha con fuente (EFE Sur, prensa con nombre, hasta
        el 24-nov-2026); Tomé y Carriel Sur siguen sin proyecto formal.
        Ninguna tiene contrato de obras. Toda fecha de servicio es
        proyección de EFE, no compromiso.
      </VerifiedBanner>

      <Lead
        infobox={
          <FactStrip
            snapshot="2026-12-14"
            items={[
              { label: 'Penco-Lirquén', value: 'estudios · servicio 2034 (proy.)' },
              { label: 'Lota', value: 'ingeniería adjudicada 2025 · diseño a 2028' },
              { label: 'Tomé', value: 'sin proyecto' },
              { label: 'Carriel Sur', value: 'sin proyecto' },
              { label: 'Mapa', value: <MapLink project="biotren-extension-coronel-lota">Tramo a Lota (proyecto)</MapLink> },
            ]}
          />
        }
      >
        <p>
          Las <strong>extensiones del Biotrén</strong> son los proyectos para llevar el tren más allá de sus puntas de
          hoy. La de <strong>Penco-Lirquén</strong>, en la L1, pasa a estudios de factibilidad, ingeniería y
          evaluación ambiental: EFE Sur estima US$ 210 M en total y US$ 16 M para esta etapa, con obras desde 2032 y
          operación en 2034.
        </p>
        <p>
          La de <strong>Lota</strong>, en la L2, suma 9 km y 5 estaciones por US$ 155 M (EFE, jun-2025); su ingeniería
          ya está adjudicada y termina en 2028, sin fecha de obras. Tomé y Carriel Sur son ideas sin estudio ni
          recomendación satisfactoria (RS) del Ministerio de Desarrollo Social y Familia (MDSF).
        </p>
        <p>
          En ago-2026 los alcaldes de Lota y Penco temieron que la congelación de
          los <a href="/wiki/corredores-transporte-publico-mop-biobio">corredores de bus</a> afectara a estas
          extensiones; no se ha confirmado ningún atraso. La carta Gantt que citó Penco (obras 2029, entrega 2031)
          difiere de la que mostró EFE en octubre (2032 y 2034).
        </p>
      </Lead>

      <NewsPulse
        items={[
          {
            date: '24-nov-2026',
            title: 'Sin estaciones nuevas entre Concepción y Chiguayante en el corto plazo',
            detail:
              'Consultada por las obras de los Juegos ODESUR 2030 (el centro acuático en Lonco, Chiguayante, y la villa que podría ir en La Mochita), EFE Sur dijo que «en el corto plazo no está contemplado» sumar paradas al Biotrén en ese tramo.',
            source: {
              href: 'https://sabes.cl/2026/11/24/ante-obras-anunciadas-para-odesur-2030-efe-descarta-incorporar-al-corto-plazo-nuevas-estaciones-del-biotren-entre-concepcion-y-chiguayante',
              label: 'Sabes · 24-nov-2026',
            },
          },
          {
            date: '20-oct-2026',
            title: 'Biotrén a Penco y Lirquén: estudios, obras desde 2032 y servicio en 2034',
            detail:
              'El presidente de EFE Sur, Jorge Sabag, dijo que los recursos están en la Ley de Presupuestos 2026 y que la licitación se hará. Las consultorías durarían tres años; el directorio de EFE debía aprobar su licitación en noviembre y la mesa con las autoridades vuelve a reunirse el 27-nov.',
            source: {
              href: 'https://www.meganoticias.cl/nacional/534357-biotren-extension-recorrido-penco-lirquen-inversion-efe-sur-obras-2034-20-10-2026.html',
              label: 'Meganoticias · 20-oct-2026',
            },
          },
          {
            date: '5-ago-2026',
            title: 'Alcaldes de Lota y Penco piden asegurar la continuidad de la extensión',
            detail:
              'Tras la congelación de los corredores de bus (Rutas 160 y 150), Jaime Vásquez (Lota) y Rodrigo Vera (Penco) pidieron sostener los proyectos del Biotrén. Vera citó una carta Gantt entregada en 2025, con obras desde 2029 y entrega en 2031, distinta de la de EFE en octubre (obras 2032, servicio 2034).',
            source: {
              href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/05/alcaldes-de-lota-y-penco-expresan-preocupacion-por-continuidad-de-proyecto-de-extension-del-biotren.shtml',
              label: 'BioBioChile · 5-ago-2026',
            },
          },
        ]}
      />

      <Section title="Estado de cada extensión">
        <DataTable
          columns={['Extensión', 'Estado', 'Cifras (fuente)']}
          bodyClassName="divide-y align-top text-[12px]"
        >
          <tr>
            <td className="px-3 py-2 font-medium">Penco-Lirquén (L1)</td>
            <td className="px-3 py-2">
              Estudios de factibilidad, ingeniería y evaluación ambiental;
              consultorías por licitar. Prefactibilidad con "alta
              rentabilidad social" (EFE Sur, oct-2026).
            </td>
            <td className="px-3 py-2">
              US$ 210 M total, US$ 16 M esta etapa; obras desde 2032,
              servicio 2034 (Meganoticias, 20-oct-2026).
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Lota (L2, desde Coronel)</td>
            <td className="px-3 py-2">
              Diseño de ingeniería adjudicado; define estaciones, vía y
              pasos peatonales. El tramo tiene hoy una sola vía de carga.
            </td>
            <td className="px-3 py-2">
              ~9 km, 5 estaciones, US$ 155 M; Lota a 51 min de Concepción;
              diseño listo en 2028 (BioBioChile, 12-jun-2025). Sin fecha de
              obras.
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Tomé</td>
            <td className="px-3 py-2">
              Sin proyecto de EFE ni RS del MDSF. Tomé pidió en
              nov-2025 extender el beneficio del corredor de bus, no el tren.
            </td>
            <td className="px-3 py-2">Sin cifras.</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Carriel Sur</td>
            <td className="px-3 py-2">
              Idea recurrente (~3 km desde El Arenal); sin propuesta
              formal de EFE ni del MOP.
            </td>
            <td className="px-3 py-2">Sin cifras.</td>
          </tr>
        </DataTable>
        <p>
          Penco tiene hoy servicio de bus urbano (17MC, 30MB, 30NC, 30QE,
          31DF, 50YP, 62HM del{' '}
          <a href="/wiki/gtfs-gran-concepcion" className="underline underline-offset-2">
            GTFS Gran Concepción
          </a>
          ) e interurbano de Transportes Tomé (401/411/421). Para el eje
          norte completo ver{' '}
          <a href="/wiki/concepcion-tome" className="underline underline-offset-2">
            Concepción ↔ Tomé
          </a>
          ; para Lota,{' '}
          <a href="/wiki/concepcion-coronel-lota" className="underline underline-offset-2">
            Concepción ↔ Coronel ↔ Lota
          </a>
          .
        </p>
        <Sources>
          <SourceLink href="https://www.meganoticias.cl/nacional/534357-biotren-extension-recorrido-penco-lirquen-inversion-efe-sur-obras-2034-20-10-2026.html">
            Meganoticias · 20-oct-2026, Penco y Lirquén
          </SourceLink>
          <SourceLink href="https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2025/06/12/efe-anuncia-avances-en-proyecto-de-extension-del-biotren-que-conectara-lota-con-coronel-y-concepcion.shtml">
            BioBioChile · 12-jun-2025, Extensión a Lota
          </SourceLink>
          <SourceLink href="http://www.tomealdia.com/2025/11/tome-tambien-se-beneficara-con-proyecto.html">
            Tomé al día · nov-2025, Tomé pide extender el beneficio del corredor
          </SourceLink>
        </Sources>
        <PendingBanner>
          <strong>Pendiente:</strong> trazado y estaciones de Penco-Lirquén,
          inversión de Tomé y Carriel Sur, RS del MDSF de cada una y si la
          licitación de consultorías se aprobó en noviembre (sin noticia
          al 14-dic-2026). Cierre: Ley de Transparencia a EFE Sur y reunión
          del 27-nov.
        </PendingBanner>
      </Section>

      <Section title="Tensión con el electrocorredor Ruta 150">
        <Timeline
          items={[
            {
              date: 'nov-2022',
              event: (
                <>
                  El alcalde de Penco, Víctor Hugo Figueroa, advierte que con buenos buses por la Ruta 150 "la gran mayoría
                  va a utilizar los buses" y duda de que Penco sola dé la rentabilidad para un tren con frecuencia razonable.
                </>
              ),
              source: {
                href: 'https://www.diarioconcepcion.cl/ciudad/2022/11/01/nuevo-corredor-vial-de-la-ruta-150-puede-frenar-llegada-de-biotren-a-penco.html',
                label: 'Diario Concepción · 1-nov-2022',
              },
            },
            { date: 'ago-2026', event: 'La concesión del corredor no se adjudica: pasa a obra pública del MOP, vía Vialidad.' },
            {
              date: '25-nov-2026',
              event: 'Según Radio UdeC, su ingeniería de detalle tiene RS del MDSF y el seremi MOP anuncia su licitación para diciembre.',
              source: {
                href: 'https://www.radioudec.cl/obras-podrian-comenzar-en-2030-ruta-150-obtiene-rs-y-avanza-hacia-su-ingenieria-de-detalles/',
                label: 'Radio UdeC · 25-nov-2026',
              },
            },
          ]}
        />
        <p>
          No hay licitación de obras, y la extensión Penco-Lirquén avanza en estudios. El detalle del corredor está en{' '}
          <a href="/wiki/corredores-transporte-publico-mop-biobio" className="underline underline-offset-2">
            Corredores de Transporte Público MOP
          </a>
          .
        </p>
      </Section>

      <Section title="Cobertura del visor">
        <KeyValueList
          items={[
            [
              'Coronel–Lota',
              <>
                En la capa «Tramos futuros», con un trazado de referencia: la vía del ramal de carga en OpenStreetMap, porque
                EFE no ha publicado el trazado ni las estaciones.
              </>,
            ],
            [
              'Penco-Lirquén',
              <>
                No se dibuja: EFE la describe como 19,5 km por la vía de carga hasta Lirquén, con 7 estaciones nuevas, pero
                no tiene un acto adjudicado (licitación de factibilidad anunciada para el segundo semestre de 2026;{' '}
                <SourceLink href="https://www.efe.cl/proyectos/otros-desarrollos/">EFE · Otros desarrollos, consultado 3-dic-2026</SourceLink>
                ).
              </>,
            ],
            ['Tomé y Carriel Sur', 'Ideas sin proyecto.'],
            [
              'En servicio',
              <>
                L1 y L2 (ver{' '}
                <a href="/wiki/biotren" className="underline underline-offset-2">
                  Biotrén
                </a>
                ).
              </>,
            ],
          ]}
        />
        <TraceFigure project="biotren-extension-coronel-lota" ends={['Estación Coronel', 'Antigua estación Lota']} />
      </Section>

      <CollapsibleSection title="Línea temporal">
        <Timeline
          items={[
            {
              date: '~2010',
              event: 'Entran al debate público las extensiones a Penco y Tomé; la de Lota se menciona sin estudios formales.',
              source: { href: 'https://es.wikipedia.org/wiki/Biotr%C3%A9n', label: 'Wikipedia · Biotrén' },
            },
            {
              date: '1-nov-2022',
              event: 'Diario Concepción plantea que el corredor MOP Ruta 150 puede frenar la llegada del Biotrén a Penco; el alcalde duda de que Penco sola rentabilice el tren.',
              source: { href: 'https://www.diarioconcepcion.cl/ciudad/2022/11/01/nuevo-corredor-vial-de-la-ruta-150-puede-frenar-llegada-de-biotren-a-penco.html', label: 'Diario Concepción' },
            },
            {
              date: '11-nov-2024',
              event: 'La CGR toma razón de las bases de las dos licitaciones de concesión de corredores de bus: la Ruta 160, y la Ruta 150 con el Tramo II de la Autopista Concepción-Talcahuano.',
              source: { href: 'https://www.diarioconcepcion.cl/ciudad/2024/11/13/visan-licitaciones-para-convertir-rutas-160-150-y-autopista-concepcion-talcahuano-en-corredores-de-transporte-publico.html', label: 'Diario Concepción · 13-nov-2024' },
            },
            {
              date: '12-jun-2025',
              event: 'EFE presenta el avance de la extensión a Lota: US$ 155 M, 9 km, 5 estaciones; diseño de ingeniería adjudicado.',
              source: { href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2025/06/12/efe-anuncia-avances-en-proyecto-de-extension-del-biotren-que-conectara-lota-con-coronel-y-concepcion.shtml', label: 'BioBioChile' },
            },
            {
              date: '7-nov-2025',
              event: 'Cobertura regional de los electrocorredores y de su cronograma.',
              source: { href: 'https://www.diarioconcepcion.cl/ciudad/2025/11/07/gran-concepcion-contara-con-mas-de-30-km-de-electrocorredores-los-primeros-fuera-de-santiago.html', label: 'Diario Concepción' },
            },
            {
              date: 'nov-2025',
              event: 'Tomé pide que el beneficio del corredor MOP llegue hasta Tomé (no es sobre el tren).',
              source: { href: 'http://www.tomealdia.com/2025/11/tome-tambien-se-beneficara-con-proyecto.html', label: 'Tomé al día' },
            },
            {
              date: '10-dic-2025',
              event: 'Oferta única de Electro-Cointer II para Ruta 150 + Conce-Talcahuano II.',
              source: { href: 'https://concesiones.mop.gob.cl/hoy-se-recibieron-las-ofertas-tecnicas-y-economicas-para-proyecto-corredores-de-transporte-publico-en-ruta-150-y-autopista-concepcion-talcahuano-tramo-ii/', label: 'MOP Concesiones' },
            },
            {
              date: '5-ago-2026',
              event: 'Alcaldes de Lota y Penco piden continuidad tras el congelamiento de los corredores.',
              source: { href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/05/alcaldes-de-lota-y-penco-expresan-preocupacion-por-continuidad-de-proyecto-de-extension-del-biotren.shtml', label: 'BioBioChile' },
            },
            {
              date: '20-oct-2026',
              event: 'EFE Sur: estudios de Penco-Lirquén, obras desde 2032 y servicio en 2034.',
              source: { href: 'https://www.meganoticias.cl/nacional/534357-biotren-extension-recorrido-penco-lirquen-inversion-efe-sur-obras-2034-20-10-2026.html', label: 'Meganoticias' },
            },
            {
              date: '24-nov-2026',
              event: 'EFE Sur descarta en el corto plazo estaciones nuevas entre Concepción y Chiguayante, pese a las obras de los Juegos ODESUR 2030.',
              source: { href: 'https://sabes.cl/2026/11/24/ante-obras-anunciadas-para-odesur-2030-efe-descarta-incorporar-al-corto-plazo-nuevas-estaciones-del-biotren-entre-concepcion-y-chiguayante', label: 'Sabes' },
            },
          ]}
        />
        <p className="text-[12px] text-muted-foreground">
          Otras fuentes: Wikipedia · Biotrén (historia y propuestas).
        </p>
      </CollapsibleSection>

      <CollapsibleSection title="Vínculos, datos pendientes y contribución">
        <ul className="ml-5 list-disc space-y-1 text-[13px]">
          <li>
            <a href="/wiki/biotren" className="underline underline-offset-2">Biotrén</a>
            : servicio operativo, tarifas y horarios.
          </li>
          <li>
            <a href="/wiki/perimetro-exclusion-tome" className="underline underline-offset-2">Perímetro de Exclusión de Tomé</a>
            : régimen de bus que hoy cubre Concepción ↔ Penco ↔ Tomé.
          </li>
          <li>Pendientes: posición actual del MTT y del MOP sobre tren vs bus; documentos de planificación regional (PROT Biobío, PRMC).</li>
        </ul>
        <p className="text-[12px] text-muted-foreground">
          Vías de cierre: Ley de Transparencia a EFE Sur, SUBTRANS Biobío y
          MDSF; cartas de las municipalidades de Penco, Tomé y Lota.
        </p>
        <p className="text-[13px]">
          ¿Tienes bases de las consultorías o la carta Gantt actualizada?
          Abre un pull request en{' '}
          <SourceLink href="https://github.com/marcorojasb/conce.patagua.dev/edit/main/src/wiki/articles/biotren-extensiones-proyectos.tsx">
            github.com/marcorojasb/conce.patagua.dev
          </SourceLink>
          .
        </p>
      </CollapsibleSection>
    </div>
  );
}
