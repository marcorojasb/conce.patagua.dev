// Corredores de transporte público MOP del Biobío: Ruta 160, Ruta 150 y
// Autopista Concepción-Talcahuano Tramo II. Se licitaron en 2024 como dos
// concesiones (oferente único en cada una: Electro-Cointer y Electro-Cointer
// II, Grupo Azvi); un oficio de Hacienda del 24-jul-2026 frenó los decretos de
// adjudicación y el 6-ago-2026 el MOP anunció que pasan a obra pública de la
// Dirección de Vialidad, que el 30-nov-2026 licitó el diseño de la Ruta 160. Estado al
// 2026-12-04; bitácora en docs/research/.

import { Info } from 'lucide-react';
import { RouteBadge } from '@/components/route-badge';
import { FigureRow, type Figure } from '@/components/ui/figure-row';
import { Notice } from '@/components/ui/notice';
import { curatedRouteColor } from '@/data/route-identity';
import { MapLink } from '@/wiki/map-link';
import { TraceFigure } from '@/wiki/trace-figure';
import {
  ArticleSummary,
  CollapsibleSection,
  DataTable,
  FactStrip,
  IssueNotice,
  KeyValueList,
  NewsPulse,
  PendingBanner,
  Section,
  SourceLink,
  Sources,
  Timeline,
  VerifiedBanner,
} from './_components';

const DGC = 'https://concesiones.mop.gob.cl/uploads/sites/4';
const DO_DISENO_R160 = 'https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/30/44612/04/2909031.pdf';
const MP_DISENO_R160 = 'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=5048-74-O126';
const BASES_R160_1 = `${DGC}/2025/03/Bases-de-Licitacion-Parte-1-TPR160.pdf`;
const BASES_R160_2 = `${DGC}/2025/03/Bases-de-Licitacion-Parte-2-TPR160.pdf`;
const BASES_R150 = `${DGC}/2025/03/Bases-de-Licitacion-R150ACT.pdf`;
const CA3_R160 = `${DGC}/2025/12/RES-DGC-N71-TR.pdf`;
const CA3_R150 = `${DGC}/2025/12/RES-DGC-N%C2%B078TR.pdf`;
const APERTURA_R160 = `${DGC}/2025/12/Acta-Apertura-de-Ofertas-Economicas-Ruta-160.pdf`;
const APERTURA_R150 = `${DGC}/2026/01/Acta-de-Apertura-de-Ofertas-Economicas-Corredores-Transporte-Publico-Ruta-150.pdf`;
const FICHA_R160 = `${DGC}/2025/12/8.-Concesion-Electrocorredores-de-Concepcion-R160-Dic-25.pdf`;
const FICHA_R150 = `${DGC}/2025/12/9.-Concesion-Electrocorredores-de-Concepcion-R150-y-Tramo-II-Dic-25.pdf`;
const CONSEJO_30JUN = `${DGC}/2026/07/Acta-Sesion-del-Consejo-de-Concesiones-30.06.26.pdf`;
const LEY_CONCESIONES = 'https://www.bcn.cl/leychile/navegar?idNorma=16121';
const DGC_LLAMADOS = 'https://concesiones.mop.gob.cl/hoy-se-publicaron-en-el-diario-oficial-los-llamados-a-licitacion-de-dos-proyectos-de-corredores-de-transporte-publico-para-concepcion/';
const COPSA_HACIENDA = 'https://copsa.cl/2026/08/04/hacienda-congela-corredores-de-transporte-de-transporte-publico-por-us-400-millones-en-biobio-por-estrechez-fiscal/';
const MOP_6AGO = 'https://www.mop.gob.cl/biministro-louis-de-grange-entrega-certezas-sobre-corredores-de-transporte-publico-del-gran-concepcion-el-compromiso-del-gobierno-es-cumplir-con-los-plazos-y-los-estandares-de-la-obra/';
const BBCL_5AGO = 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/05/gobernador-anuncia-que-corredores-del-gran-concepcion-si-se-realizaran-pero-no-como-concesiones.shtml';
const BBCL_6AGO = 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/06/de-grange-dice-que-se-mantendra-diseno-y-plazos-de-corredores-de-transporte-publico-de-gran-concepcion.shtml';
const BBCL_EXPLICA = 'https://www.biobiochile.cl/noticias/bbcl-explica/bbcl-explica-notas/2026/08/07/de-concesion-a-obra-publica-el-nuevo-escenario-de-los-corredores-de-transporte-para-gran-concepcion.shtml';
const BBCL_20AGO = 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/20/corredores-de-ruta-160-y-camino-a-penco-siguen-en-incertidumbre-mop-aun-no-retira-concesion.shtml';
const BBCL_21AGO = 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/21/de-grange-corredores-del-gran-concepcion-se-atrasaran-solo-de-2-a-11-meses-al-pasar-a-obra-publica.shtml';
const MOP_6OCT = 'https://www.mop.gob.cl/plan-chile-despega-mop-proyecta-inversion-adicional-en-region-del-biobio-por-37-000-millones-para-crear-2-300-nuevos-empleos/';
const DC_6OCT = 'https://www.diarioconcepcion.cl/ciudad/2026/10/06/corredor-ruta-160-rs.html';
const DF_6OCT = 'https://www.df.cl/regiones/biobio/rs-aprobada-para-corredor-de-la-ruta-160-biministro-de-grange-estamos';
const DC_28OCT = 'https://www.diarioconcepcion.cl/politica/2026/10/28/gobierno-revoca-concesiones-corredores-gran-concepcion.html';
const DC_29OCT = 'https://www.diarioconcepcion.cl/politica/2026/10/29/de-grange-responde-munoz-corredores-transporte.html';
const UDEC_R150 = 'https://www.radioudec.cl/obras-podrian-comenzar-en-2030-ruta-150-obtiene-rs-y-avanza-hacia-su-ingenieria-de-detalles/';
const DC_DESPACHO = 'https://www.diarioconcepcion.cl/politica/2026/11/25/congreso-despacha-ley-de-presupuestos-2027.html';
const DC_GLOSA = 'https://www.diarioconcepcion.cl/politica/2026/11/27/biobio-discusion-presupuesto-2027.html';
const DC_MIXTA = 'https://www.diarioconcepcion.cl/politica/2026/11/11/presupuesto-2027-reposiciones-indicaciones-biobio.html';
const DC_CAMARA = 'https://www.diarioconcepcion.cl/politica/2026/11/16/presupuesto-2027-senado-discusion-biobio.html';
const CANAL9_1DIC = 'https://www.canal9.cl/episodios/2026/12/01/bio-bio-publican-bases-de-licitacion-para-disenar-corredor-del-transporte-publico-en-la-ruta-160';
const DC_7NOV2025 = 'https://www.diarioconcepcion.cl/ciudad/2025/11/07/gran-concepcion-contara-con-mas-de-30-km-de-electrocorredores-los-primeros-fuera-de-santiago.html';
const DC_1NOV2022 = 'https://www.diarioconcepcion.cl/ciudad/2022/11/01/nuevo-corredor-vial-de-la-ruta-150-puede-frenar-llegada-de-biotren-a-penco.html';

const LINK = 'underline underline-offset-2';

// Lo que dijo De Grange el 21-ago-2026 del paso a obra pública.
const OBRA_PUBLICA_FIGURES: Figure[] = [
  { key: 'inversion', value: '−20 %', label: 'inversión, o más' },
  { key: 'r160', value: '+2 meses', label: 'Ruta 160' },
  { key: 'r150', value: '+11 meses', label: 'Ruta 150', tone: 'stale' },
];

// Líneas del GTFS oficial que hoy van con el tráfico por donde irían los corredores.
const SHARED_LANES: { road: string; where: string; codes: string[] }[] = [
  { road: 'Ruta 160', where: 'todo el tramo', codes: ['302', '304'] },
  { road: 'Ruta 160', where: 'en parte, en San Pedro de la Paz', codes: ['22RC', '23CH'] },
  { road: 'Ruta 160', where: 'el primer medio kilómetro, desde Daniel Belmar', codes: ['20TM', '20ZW', '22JO', '23BS', '23NT'] },
  {
    road: 'Ruta 150',
    where: 'todo el tramo',
    codes: ['17AW', '17MC', '30MB', '30NC', '30QE', '30RD', '31DF', '32EG', '32JK', '62HM', '401', '401Y', '411', '421'],
  },
  { road: 'Ruta 150', where: 'en parte', codes: ['50YP'] },
];

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps chronology, citations, and copy review coherent.
export default function CorredoresTransportePublicoMOPBiobio() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <VerifiedBanner>
        <strong>
          Verificado con MOP Concesiones (bases, circulares y actas), el
          Diario Oficial, Mercado Público y prensa con nombre, hasta el
          4-dic-2026.
        </strong>{' '}
        Licitaciones y ofertas de 2024–2026, oficio de Hacienda (24-jul-2026),
        paso a obra pública (6-ago-2026) y licitación del diseño de la Ruta 160
        (30-nov-2026).
        <span className="mt-1 block">
          <strong>Pendientes:</strong>
        </span>
        <ul className="ml-5 list-disc">
          <li>las resoluciones de cierre de la Dirección General de Concesiones (DGC), que solo reporta la prensa;</li>
          <li>la licitación del diseño de la Ruta 150 y el Tramo II;</li>
          <li>
            la ficha en el Banco Integrado de Proyectos (BIP) de las dos recomendaciones satisfactorias (RS) de 2026, el
            visto bueno del Ministerio de Desarrollo Social y Familia (MDSF) tras su evaluación social;
          </li>
          <li>el texto de la glosa del Presupuesto 2027.</li>
        </ul>
      </VerifiedBanner>

      <Notice icon={<Info />}>
        <strong>Nombre.</strong> El wiki usa "Corredores de Transporte
        Público MOP"; "electrocorredor" queda como clave de búsqueda porque
        así los llama la prensa (y se llaman los oferentes: Electro-Cointer).
        Las bases no exigen buses eléctricos ni cargadores para buses, y la
        Seremi de Transportes aclaró en nov-2025 que por los corredores
        circularán buses eléctricos y diésel.
      </Notice>

      <FactStrip
        snapshot="2026-12-04"
        items={[
          { label: 'Proyectos', value: '3 (2 licitaciones)' },
          { label: 'Pista exclusiva', value: '23,5 km (14,2 + 9,3)' },
          { label: 'Presupuesto oficial 2024', value: 'UF 8,8 M (~US$ 398 M)' },
          { label: 'Régimen', value: 'Obra pública (MOP Vialidad)' },
          { label: 'Próximo hito', value: '27-ene-2027, ofertas del diseño de la Ruta 160' },
          { label: 'Mapa', value: <MapLink project="corredor-ruta-160">Ruta 160 (proyecto)</MapLink> },
        ]}
      />

      <ArticleSummary
        bullets={[
          <>
            Son pistas exclusivas para buses sobre la Ruta 160 (San Pedro de
            la Paz ↔ Coronel), la Ruta 150 (Concepción ↔ Penco) y la
            Autopista Concepción-Talcahuano Tramo II.
          </>,
          <>
            Se licitaron en 2024 como dos concesiones: la Ruta 160, y la Ruta
            150 con el Tramo II. Cada llamado tuvo una sola oferta, de
            consorcios del Grupo Azvi, y las dos pidieron el subsidio máximo.
            Un oficio de Hacienda del 24-jul-2026, conocido el 4-ago, frenó
            los decretos de adjudicación, que nunca se firmaron.
          </>,
          <>
            El 6-ago-2026 el MOP anunció que los ejecutará como obra pública,
            vía Vialidad; según la prensa, la DGC cerró las licitaciones de
            concesión entre septiembre y octubre. El 30-nov-2026 Vialidad publicó la licitación de la
            ingeniería de detalle de la Ruta 160: 600 días, ofertas hasta el
            27-ene-2027. La del diseño de la Ruta 150 y el Tramo II se anunció
            para diciembre. No hay licitación de obras.
          </>,
          <>
            El MOP mantuvo la apertura a fines de 2031 (6-ago-2026); después
            el biministro de Obras Públicas y de Transportes, Louis de Grange,
            estimó atrasos de unos 2 meses en la Ruta 160 y 11 en la Ruta 150.
            El seremi MOP espera iniciar la construcción de la Ruta 150 y el
            Tramo II en 2029-2030 (25-nov-2026); no dio fecha de operación.
          </>,
          <>
            La Ruta 160 se ve en la capa «Tramos futuros» del mapa. La Ruta
            150 y el Tramo II entran cuando haya un documento oficial a la
            vista: el aviso de licitación de su diseño o la ficha BIP de su
            RS.
          </>,
        ]}
      />

      <NewsPulse
        items={[
          {
            date: '30-nov-2026',
            title: 'Vialidad licita el diseño de la Ruta 160',
            detail:
              'Estudio de ingeniería de detalle "Ampliación Ruta 160, sector: San Pedro de la Paz - Coronel, Región del Biobío" (Mercado Público 5048-74-O126), de 600 días. Ofertas hasta el 27-ene-2027; el presupuesto oficial se conoce en la apertura económica del 10-feb-2027.',
            source: { href: DO_DISENO_R160, label: 'Diario Oficial · aviso de licitación' },
          },
          {
            date: '25-nov-2026',
            title: 'Se informa la RS para el diseño de la Ruta 150 y el Tramo II',
            detail:
              'Según Radio UdeC, el MDSF dio la RS a la ingeniería de detalle "Mejoramiento Ruta 150 y Autopista Concepción-Talcahuano, Tramo II", con $4.362 millones aprobados; la nota no da la fecha del documento. El seremi MOP anunció la licitación del diseño para diciembre.',
            source: { href: UDEC_R150, label: 'Radio UdeC · 25-nov-2026' },
          },
          {
            date: '28-oct-2026',
            title: 'Se informa el cierre de las licitaciones de concesión',
            detail:
              'Resoluciones exentas de la DGC, firmadas en septiembre y tramitadas a comienzos de octubre (número no publicado), desestimaron las ofertas de Electro-Cointer y Electro-Cointer II y ordenaron devolver las boletas de garantía. La nota cita el Oficio Ord. N° 1673 de Hacienda, del 24-jul-2026.',
            source: { href: DC_28OCT, label: 'Diario Concepción · 28-oct-2026' },
          },
        ]}
      />

      <Section title="Estado hoy por proyecto">
        <DataTable
          columns={['Proyecto', 'Estado al 4-dic-2026', 'Lo que viene']}
          bodyClassName="divide-y align-top text-[12px]"
        >
          <tr>
            <td className="px-3 py-2 font-medium">
              Ruta 160 · Daniel Belmar (San Pedro de la Paz) ↔ acceso a
              Escuadrón (Coronel) · 14,2 km
            </td>
            <td className="px-3 py-2">
              Oferta única del Consorcio Electro-Cointer (sobres el
              5-nov-2025); la económica, abierta el 3-dic-2025, pidió el
              subsidio máximo. Presupuesto oficial: UF 4.414.000. Hacienda
              frenó el decreto de adjudicación (24-jul-2026) y el MOP pasó el
              proyecto a obra pública.
            </td>
            <td className="px-3 py-2">
              Licitación del estudio de ingeniería de detalle (Mercado Público
              5048-74-O126; Diario Oficial del 30-nov-2026): ofertas hasta el
              27-ene-2027, apertura económica el 10-feb-2027, 600 días. El
              portal estima adjudicar el 11-ago-2027. Sin licitación de obras.
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">
              Ruta 150 · Rotonda Bonilla ↔ Enlace Penco · 6,7 km
            </td>
            <td className="px-3 py-2">
              Oferta única del Consorcio Electro-Cointer II: sobres el
              10-dic-2025 y oferta económica el 15-ene-2026, también con el
              subsidio máximo. Misma suerte que la Ruta 160. Radio UdeC
              informó el 25-nov-2026 que obtuvo la RS para la ingeniería de
              detalle, con $4.362 millones aprobados; la nota no da la fecha
              del documento.
            </td>
            <td className="px-3 py-2">
              Licitación del diseño anunciada para diciembre de 2026; no está
              en el Diario Oficial hasta la edición del 3-dic ni estaba esa
              noche en la unidad de Vialidad Nivel Central de Mercado Público
              (no se revisaron las unidades regionales). El seremi
              MOP espera tener la ingeniería en 2027-2028 e iniciar la
              construcción en 2029-2030. Tomé pide extender el corredor más
              allá de Penco; no está en el proyecto.
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">
              Autopista Concepción-Talcahuano Tramo II · 2,6 km
            </td>
            <td className="px-3 py-2">
              Licitado en el mismo contrato que la Ruta 150, con un
              presupuesto oficial de UF 4.431.000 para los dos sectores. Mismo
              estado; entra en la misma RS de diseño.
            </td>
            <td className="px-3 py-2">
              El estudio anunciado actualiza la ingeniería existente. La
              concesión soterraba las calzadas de autos frente al Mall El
              Trébol; el MOP dijo el 6-ago que mantiene el diseño, pero el
              alcance del nuevo estudio no está publicado.
            </td>
          </tr>
        </DataTable>
        <p>
          Con la obra pública ejecuta y paga el MOP, por la Dirección de
          Vialidad; según De Grange cambia el mecanismo de financiamiento, no
          el diseño ni los plazos (
          <SourceLink href={MOP_6AGO}>MOP · 6-ago-2026</SourceLink>
          ). Si las obras van en paralelo o por etapas se definirá con la
          ingeniería (
          <SourceLink href={BBCL_6AGO}>BioBioChile · 6-ago-2026</SourceLink>
          ). En la concesión, el Fisco iba a pagarle a la concesionaria un
          subsidio a la construcción en 22 cuotas anuales y otro anual a la
          operación (
          <SourceLink href={BASES_R160_1}>bases Ruta 160, art. 1.13</SourceLink>
          ).
        </p>
        <p className="text-[13px] text-muted-foreground">
          Lo que dijo De Grange del cambio el 21-ago (
          <SourceLink href={BBCL_21AGO}>BioBioChile · 21-ago-2026</SourceLink>
          ):
        </p>
        <FigureRow figures={OBRA_PUBLICA_FIGURES} />
        <p>Qué se dijo del cierre de las concesiones:</p>
        <Timeline
          items={[
            {
              date: '7-ago-2026',
              event: <>El Gobierno sostiene que el decreto de adjudicación "nunca llegó a firmarse".</>,
              source: { href: BBCL_EXPLICA, label: 'BioBioChile' },
            },
            {
              date: '20-ago-2026',
              event: (
                <>
                  En la Comisión de Obras Públicas del Senado, la directora general de Concesiones, Lorena Herrera, dice
                  que aún no se oficia a los licitantes y que el cierre será "a través de una resolución de la Dirección
                  General de Concesiones con visto bueno de diferentes ministerios"; según BioBioChile, la DGC dijo que
                  "aún no se ha retirado la toma de razón de la concesión".
                </>
              ),
              source: { href: BBCL_20AGO, label: 'BioBioChile' },
            },
            {
              date: '28-oct-2026',
              event: <>Diario Concepción habla de revocar "las actas de adjudicación" y "los oficios de adjudicación".</>,
              source: { href: DC_28OCT, label: 'Diario Concepción' },
            },
          ]}
        />
        <p>Sin las resoluciones de cierre no se sabe qué actos se dejaron sin efecto.</p>
        <p>Presupuesto 2027, según la prensa:</p>
        <Timeline
          items={[
            {
              date: '11-nov-2026',
              event: (
                <>
                  La Comisión Especial Mixta de Presupuestos agrega a la partida del MOP una glosa: informar cada trimestre
                  el avance de los tres corredores y en 15 días cualquier cambio de modalidad, cronograma o alcance.
                </>
              ),
              source: { href: DC_MIXTA, label: 'Diario Concepción' },
            },
            {
              date: '16-nov-2026',
              event: <>La Cámara aprueba la partida con informes trimestrales sobre avance, costos, financiamiento y cronogramas.</>,
              source: { href: DC_CAMARA, label: 'Diario Concepción' },
            },
            {
              date: '25-nov-2026',
              event: <>El Congreso despacha la ley.</>,
              source: { href: DC_DESPACHO, label: 'Diario Concepción' },
            },
            {
              date: '27-nov-2026',
              event: (
                <>
                  Según Diario Concepción, la ley trae reportes de avance físico y financiero, costos, plazos y cambios de
                  modalidad, sin decir cada cuánto, y esas obligaciones "no representan por sí mismas una asignación
                  adicional de recursos".
                </>
              ),
              source: { href: DC_GLOSA, label: 'Diario Concepción' },
            },
          ]}
        />
        <Sources>
          <SourceLink href={FICHA_R160}>MOP Concesiones · ficha Electrocorredores de Concepción R160 (dic-2025)</SourceLink>
          <SourceLink href={FICHA_R150}>MOP Concesiones · ficha R150 y Tramo II (dic-2025)</SourceLink>
          <SourceLink href={UDEC_R150}>Radio UdeC · 25-nov-2026, RS de la Ruta 150 y el Tramo II y plazos del seremi MOP</SourceLink>
        </Sources>
        <PendingBanner>
          <strong>Sin verificar:</strong> las resoluciones exentas de la DGC
          que desestimaron las ofertas (según Diario Concepción, firmadas en
          septiembre y tramitadas a comienzos de octubre de 2026; sin número
          publicado ni copia en MOP Concesiones); la ficha BIP de las dos RS
          de 2026; la licitación del diseño de la Ruta 150 y el Tramo II; la
          fecha de inicio de obras; si Electro-Cointer reclamará; el texto
          final de la glosa del Presupuesto 2027, que según la prensa no trae
          montos por proyecto.
        </PendingBanner>
      </Section>

      <Section title="La licitación abierta: diseño de la Ruta 160">
        <KeyValueList
          items={[
            [
              'Nombre',
              '"Estudio de ingeniería de detalle Ampliación Ruta 160, sector: San Pedro de la Paz - Coronel, Región del Biobío"',
            ],
            [
              'Quién y dónde',
              <>
                Dirección de Vialidad (MOP). Aviso en el Diario Oficial N°
                44.612 del 30-nov-2026 (código de verificación, CVE, 2909031)
                y Mercado Público{' '}
                <span className="font-mono">5048-74-O126</span>.
              </>,
            ],
            ['Plazo', '600 días. Precios unitarios y suma alzada, reajustable por IPC.'],
            [
              'Calendario',
              <ul className="ml-4 list-disc tabular-nums">
                <li>consultas hasta el 30-dic-2026;</li>
                <li>respuestas el 14-ene-2027 y aclaraciones el 26-ene;</li>
                <li>cierre de ofertas y apertura técnica el 27-ene-2027;</li>
                <li>apertura económica el 10-feb-2027;</li>
                <li>adjudicación estimada por el portal el 11-ago-2027 (no es un compromiso).</li>
              </ul>,
            ],
            ['Presupuesto', 'Se da a conocer en la apertura económica del 10-feb-2027.'],
            [
              'Qué dice y qué no',
              'El aviso describe un "mejoramiento integral de la Ruta 160" y no menciona pista exclusiva, buses ni paraderos; que es el diseño del corredor lo dice el seremi MOP José Piña. Las bases están tras un captcha y no se leyeron: no se sabe el tramo exacto ni si incluye expropiaciones o el estudio ambiental.',
            ],
          ]}
        />
        <p>
          El 6-oct-2026 el MOP anunció que el corredor "ya tiene RS para
          iniciar obras"; según el documento de RS que cita Diario Concepción,
          esa etapa "corresponde al desarrollo de un estudio de ingeniería en
          detalle". Con 600 días corridos, si parte en marzo de 2027, como
          espera Piña, la ingeniería terminaría entre el 20-oct y el 20-nov de
          2028, según el día de inicio (cálculo propio). La
          licitación de las obras se estima hacia fines de 2028 (cálculo de la
          prensa, no fecha del MOP).
        </p>
        <TraceFigure project="corredor-ruta-160" ends={['Daniel Belmar', 'Acceso a Escuadrón']} />
        <Sources>
          <SourceLink href={DO_DISENO_R160}>Diario Oficial · aviso de licitación, 30-nov-2026</SourceLink>
          <SourceLink href={MP_DISENO_R160}>Mercado Público · ficha 5048-74-O126</SourceLink>
          <SourceLink href={CANAL9_1DIC}>Canal 9 · 1-dic-2026, Piña: consultoría desde marzo de 2027</SourceLink>
          <SourceLink href={MOP_6OCT}>MOP · 6-oct-2026, RS del corredor de la Ruta 160</SourceLink>
          <SourceLink href={DC_6OCT}>Diario Concepción · 6-oct-2026, la RS cubre el estudio de ingeniería</SourceLink>
        </Sources>
      </Section>

      <Section title="Las licitaciones de concesión (2024–2026)">
        <p>
          Fueron dos llamados de la Dirección General de Concesiones (DGC). Los
          licitantes no ofrecían una tarifa ni un pago por disponibilidad:
          ofrecían qué fracción pedían de dos subsidios fijos del Fisco, con
          los factores S1 (construcción) y S2 (operación), entre 0 y 1. Ganaba
          el puntaje más alto, que baja mientras más subsidio se pide.
        </p>
        <DataTable columns={['', 'Ruta 160', 'Ruta 150 + Tramo II']} bodyClassName="divide-y align-top text-[12px]">
          <tr>
            <td className="px-3 py-2 font-medium">Tramo</td>
            <td className="px-3 py-2">Daniel Belmar → acceso al Parque Industrial Escuadrón I, 14,2 km en 2 sectores; 29 paradas</td>
            <td className="px-3 py-2">Ruta 150, puente del Andalién junto a la Rotonda Bonilla → Enlace Penco (6,7 km), y Tramo II, nudo O'Higgins → Paicaví/Alonso de Ribera (2,6 km); 33 paradas</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Bases</td>
            <td className="px-3 py-2">Res. DGC N° 98 (12-sep-2024)</td>
            <td className="px-3 py-2">Res. DGC N° 111 (10-oct-2024)</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Toma de razón y llamado</td>
            <td className="px-3 py-2" colSpan={2}>
              La Contraloría General de la República (CGR) tomó razón con
              alcances de las dos bases el 11-nov-2024;
              los llamados salieron en el Diario Oficial N° 44.002 del
              19-nov-2024 (CVE 2572652 y 2572705).
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Presupuesto oficial</td>
            <td className="px-3 py-2 tabular-nums">UF 4.414.000 sin IVA</td>
            <td className="px-3 py-2 tabular-nums">UF 4.431.000 sin IVA</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Subsidios máximos</td>
            <td className="px-3 py-2 tabular-nums">22 cuotas anuales de UF 420.000 × S1; UF 143.000 × S2 al año</td>
            <td className="px-3 py-2 tabular-nums">22 cuotas anuales de UF 456.500 × S1; UF 112.000 × S2 al año</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Plazo</td>
            <td className="px-3 py-2" colSpan={2}>
              Las bases contaban 300 meses desde el decreto de adjudicación.
              Las circulares aclaratorias N° 3 (Res. DGC N° 71 y N° 78,
              oct.–nov. 2025) lo cambiaron: la concesión terminaba 240 meses
              después de la puesta en servicio provisoria de todas las obras.
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Compraron bases</td>
            <td className="px-3 py-2 tabular-nums">10 empresas</td>
            <td className="px-3 py-2 tabular-nums">11 empresas</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Ofertas</td>
            <td className="px-3 py-2">1: Consorcio Electro-Cointer (5-nov-2025)</td>
            <td className="px-3 py-2">1: Consorcio Electro-Cointer II (10-dic-2025)</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Oferta económica</td>
            <td className="px-3 py-2 tabular-nums">3-dic-2025: S1 = S2 = 1,000 (el máximo)</td>
            <td className="px-3 py-2 tabular-nums">15-ene-2026: S1 = S2 = 1,000 (el máximo)</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Adjudicación</td>
            <td className="px-3 py-2" colSpan={2}>
              Exige un decreto supremo del MOP con la firma del ministro de
              Hacienda (art. 8 de la Ley de Concesiones). El 30-jun-2026 los
              dos figuraban "En trámite en el Ministerio de Hacienda"; un
              oficio de Hacienda del 24-jul-2026 los frenó y no se firmaron.
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Cierre</td>
            <td className="px-3 py-2" colSpan={2}>
              Resoluciones exentas de la DGC (sep.–oct. 2026, según la prensa;
              sin número publicado) desestimaron las ofertas y ordenaron
              devolver las boletas de seriedad de UF 148.000. El 5-nov-2026
              la cartera de la DGC ya no los incluía.
            </td>
          </tr>
        </DataTable>
        <p className="text-[12px] text-muted-foreground">
          Con el subsidio máximo, lo pedido sumaba del orden de UF 12 millones
          nominales por corredor en 20 a 22 años (cálculo propio con las
          bases): el presupuesto oficial no es lo que iba a pagar el Fisco.
        </p>
        <Sources>
          <SourceLink href={BASES_R160_1}>MOP Concesiones · bases Ruta 160, parte 1</SourceLink>
          <SourceLink href={BASES_R160_2}>MOP Concesiones · bases Ruta 160, parte 2</SourceLink>
          <SourceLink href={BASES_R150}>MOP Concesiones · bases Ruta 150 y Tramo II</SourceLink>
          <SourceLink href={CA3_R160}>MOP Concesiones · Res. DGC N° 71, circular aclaratoria N° 3 (Ruta 160)</SourceLink>
          <SourceLink href={CA3_R150}>MOP Concesiones · Res. DGC N° 78, circular aclaratoria N° 3 (Ruta 150)</SourceLink>
          <SourceLink href={APERTURA_R160}>MOP Concesiones · acta de apertura económica Ruta 160, 3-dic-2025</SourceLink>
          <SourceLink href={APERTURA_R150}>MOP Concesiones · acta de apertura económica Ruta 150, 15-ene-2026</SourceLink>
          <SourceLink href={CONSEJO_30JUN}>MOP Concesiones · acta del Consejo de Concesiones, 30-jun-2026</SourceLink>
          <SourceLink href={LEY_CONCESIONES}>BCN · Ley de Concesiones (DS MOP 900), art. 8</SourceLink>
          <SourceLink href={DC_28OCT}>Diario Concepción · 28-oct-2026, cierre de las licitaciones</SourceLink>
          <SourceLink href="https://concesiones.mop.gob.cl/cartera-de-proyectos/">MOP Concesiones · cartera de proyectos 2026–2030</SourceLink>
        </Sources>
      </Section>

      <Section title="Qué son y por qué importan">
        <p>
          Segregan, en el eje de troncales muy cargadas, una calzada central
          bidireccional exclusiva para buses, con paraderos en la mediana,
          cruces peatonales, ciclovía y veredas. Son 23,5 km: 14,2 en la Ruta
          160 y 9,3 en la Ruta 150 con el Tramo II. Para la Ruta 160 la DGC
          estimó cerca de 80.000 viajes diarios (
          <SourceLink href="https://concesiones.mop.gob.cl/proyecto-concesion-corredor-de-transporte-publico-ruta-160-avanza-tras-apertura-de-oferta-economica-presentada-por-consorcio-electro-cointer/">
            MOP Concesiones · 3-dic-2025
          </SourceLink>
          ).
        </p>
        <p>
          Los presupuestos oficiales sumaban UF 4.414.000 + UF 4.431.000; la
          DGC los convirtió en 2024 a "en torno a los MM USD 398", y de ahí
          salen los ~US$ 400 M de la prensa de 2026 (
          <SourceLink href={DGC_LLAMADOS}>MOP Concesiones · 19-nov-2024</SourceLink>
          ). Otras cifras de prensa, como ~US$ 250 M y "más de 30 km" (
          <SourceLink href={DC_7NOV2025}>Diario Concepción · 7-nov-2025</SourceLink>
          ), no calzan con las oficiales.
        </p>
        <p>En el GTFS oficial que usa el visor, hoy comparten pista con el tráfico:</p>
        <DataTable columns={['Ruta', 'Por dónde', 'Líneas']}>
          {SHARED_LANES.map((row) => (
            <tr key={`${row.road}-${row.where}`}>
              <td className="px-3 py-2 font-medium">{row.road}</td>
              <td className="px-3 py-2">{row.where}</td>
              <td className="px-3 py-2">
                <span className="flex flex-wrap gap-1">
                  {row.codes.map((code) => (
                    <RouteBadge key={code} code={code} color={curatedRouteColor(code) ?? ''} neutral={!curatedRouteColor(code)} size="sm" />
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </DataTable>
        <p>
          En el Tramo II, servicios a Hualpén y Talcahuano. La Ruta 150 en el visor, en{' '}
          <a href="/wiki/concepcion-tome" className={LINK}>
            Concepción ↔ Tomé
          </a>
          .
        </p>
      </Section>

      <Section title="Buses, tren y pago">
        <p>
          <strong>Buses.</strong> La concesión no incluía buses ni cargadores
          para buses; lo único ligado a vehículos eléctricos es un servicio
          complementario que la concesionaria podía explotar: áreas para
          estaciones de servicio de combustibles y recarga eléctrica (art.
          1.12.3.3 de las bases; búsqueda en el texto OCR, sin los
          Antecedentes Referenciales).
        </p>
        <KeyValueList
          items={[
            ['En obra', 'el eje completo: calzadas de autos, ciclovías, veredas, desniveles y paraderos.'],
            ['En explotación', 'solo la calzada de buses y sus medianas.'],
          ]}
        />
        <p>
          Los buses siguen en el régimen del
          Ministerio de Transportes y Telecomunicaciones (MTT) del{' '}
          <a href="/wiki/perimetro-exclusion-gran-concepcion-2024" className={LINK}>
            Perímetro de Exclusión 2024
          </a>
          . El anuncio de 2022 sumaba 200 buses eléctricos que licitaría el
          MTT por separado (
          <SourceLink href="https://concesiones.mop.gob.cl/ministros-de-transportes-y-obras-publicas-anuncian-red-de-electrocorredores-del-gran-concepcion-por-usd-450-millones/">
            MOP Concesiones · 25-oct-2022
          </SourceLink>
          ); hoy no hay compromiso de flota eléctrica.
        </p>
        <p>
          <strong>Biotrén.</strong> Las extensiones a Penco-Lirquén y a Lota
          son proyectos de EFE, aparte de estos corredores. En 2022 el
          alcalde de Penco advirtió que, con buenos buses por la Ruta 150, "la
          gran mayoría va a utilizar los buses", dudó de que Penco sola diera
          la rentabilidad para un tren con frecuencia razonable y propuso
          sumar Tomé a la extensión (
          <SourceLink href={DC_1NOV2022}>Diario Concepción · 1-nov-2022</SourceLink>
          ). Estado de cada extensión en{' '}
          <a href="/wiki/biotren-extensiones-proyectos" className={LINK}>
            Biotrén · extensiones y proyectos
          </a>
          .
        </p>
        <p>
          <strong>Pago.</strong> La integración tarifaria depende de{' '}
          <a href="/wiki/buspay" className={LINK}>
            BusPay
          </a>
          ; los corredores, de operar, llegarían cuando el sistema ya lleve
          años en régimen.
        </p>
      </Section>

      <CollapsibleSection title="Marco legal y financiamiento original (concesión)">
        <KeyValueList
          items={[
            [
              'Régimen',
              'Ley de Concesiones (decreto supremo MOP N° 900 de 1996), Dirección General de Concesiones. La CGR tomó razón con alcances de las dos bases el 11-nov-2024 y los llamados salieron en el Diario Oficial el 19-nov-2024. La adjudicación exige un decreto supremo del MOP con la firma del ministro de Hacienda (art. 8).',
            ],
            [
              'Modelo',
              'La concesionaria construía todo el eje y luego conservaba solo la calzada de buses y sus medianas. No cobraba al usuario: el Fisco le pagaba un subsidio fijo a la construcción (22 cuotas anuales) y uno a la operación (anual, descontado el saldo negativo del Fondo al Desempeño Operacional). El plazo terminaba 240 meses después de la puesta en servicio provisoria de todas las obras (circulares N° 3), con un máximo posible de 25 años.',
            ],
            [
              'Subsidio al bus',
              <>
                Separado del contrato: Ley 20.378 de 2009 (Subsidio Nacional
                al Transporte Público). Monto para estos corredores no
                publicado.
              </>,
            ],
            [
              'Oferentes',
              'Consorcio Electro-Cointer (Ruta 160) y Consorcio Electro-Cointer II (Ruta 150 + Tramo II), del Grupo Azvi (Sevilla), cuya filial de concesiones es Cointer. La composición de los consorcios no está publicada.',
            ],
          ]}
        />
        <p className="text-[12px] text-muted-foreground">
          Con la obra pública dejan de aplicar la concesión y sus subsidios.
          Vialidad licita por separado el estudio de ingeniería de detalle de
          la Ruta 160; el contrato de obras no está licitado.
        </p>
        <Sources>
          <SourceLink href={DGC_LLAMADOS}>MOP Concesiones · publicación de los llamados en el Diario Oficial</SourceLink>
          <SourceLink href={BASES_R160_1}>MOP Concesiones · bases Ruta 160, parte 1 (arts. 1.3, 1.5, 1.13 y 1.14)</SourceLink>
          <SourceLink href={LEY_CONCESIONES}>BCN · Ley de Concesiones, art. 8</SourceLink>
          <SourceLink href="https://www.bcn.cl/leychile/navegar?idNorma=1006182">
            BCN · Ley 20.378 (Subsidio Nacional al Transporte Público)
          </SourceLink>
          <SourceLink href={`${DGC}/2025/03/lista1.pdf`}>MOP Concesiones · compradores de las bases de la Ruta 160</SourceLink>
        </Sources>
      </CollapsibleSection>

      <CollapsibleSection title="Cronología">
        <Timeline
          items={[
            {
              date: '25-oct-2022',
              event: 'Los ministros de Transportes y Obras Públicas anuncian una red de electrocorredores de 93 km con 200 buses eléctricos.',
              source: { href: 'https://concesiones.mop.gob.cl/ministros-de-transportes-y-obras-publicas-anuncian-red-de-electrocorredores-del-gran-concepcion-por-usd-450-millones/', label: 'MOP Concesiones' },
            },
            {
              date: '11-nov-2024',
              event: 'La CGR toma razón con alcances de las bases de las dos concesiones: la Ruta 160, y la Ruta 150 con el Tramo II en un solo contrato.',
              source: { href: BASES_R160_1, label: 'Bases Ruta 160 (timbre de la CGR)' },
            },
            {
              date: '19-nov-2024',
              event: 'Los dos llamados salen en el Diario Oficial (CVE 2572652 y 2572705). La DGC anuncia adjudicación en sep-2025 y operación en 2031.',
              source: { href: DGC_LLAMADOS, label: 'MOP Concesiones' },
            },
            {
              date: '5-nov-2025',
              event: 'Se reciben los sobres de la Ruta 160. Único licitante: Consorcio Electro-Cointer. Desde la circular N° 3 (toma de razón el 3-nov), la concesión termina 240 meses después de la puesta en servicio.',
              source: { href: `${DGC}/2025/11/ACTA-ROE-R160-ELECTRO.pdf`, label: 'MOP Concesiones · acta de recepción' },
            },
            {
              date: '7-nov-2025',
              event: 'La Seremi de Transportes aclara que por los corredores circularán buses eléctricos y diésel. La nota habla de "más de 30 km" y ~US$ 250 M, cifras que no calzan con las de la DGC.',
              source: { href: DC_7NOV2025, label: 'Diario Concepción' },
            },
            {
              date: '3-dic-2025',
              event: 'En Concepción se abre la oferta económica de la Ruta 160: Electro-Cointer pide el subsidio máximo (S1 = S2 = 1,000).',
              source: { href: APERTURA_R160, label: 'MOP Concesiones · acta' },
            },
            {
              date: '10-dic-2025',
              event: 'Ofertas de la Ruta 150 + Tramo II. Único licitante: Consorcio Electro-Cointer II.',
              source: { href: `${DGC}/2025/12/AROTE_150_10122025.pdf`, label: 'MOP Concesiones · acta de recepción' },
            },
            {
              date: '15-ene-2026',
              event: 'Se abre la oferta económica de Electro-Cointer II: también pide el subsidio máximo.',
              source: { href: APERTURA_R150, label: 'MOP Concesiones · acta' },
            },
            {
              date: '30-jun-2026',
              event: 'El Consejo de Concesiones registra los dos corredores "En trámite en el Ministerio de Hacienda".',
              source: { href: CONSEJO_30JUN, label: 'MOP Concesiones · acta' },
            },
            {
              date: '24-jul-2026',
              event: 'Un oficio del ministro de Hacienda, Jorge Quiroz (Ord. N° 1673, según Diario Concepción), frena los decretos de adjudicación: dice que "en las condiciones actuales, no es posible absorber" esos compromisos. Se conoce el 4-ago.',
              source: { href: COPSA_HACIENDA, label: 'COPSA (Diario Financiero) · 4-ago-2026' },
            },
            {
              date: '5-ago-2026',
              event: 'Tras reunirse con el Gobierno, el gobernador Sergio Giacaman anuncia que los corredores se harán, pero no como concesiones.',
              source: { href: BBCL_5AGO, label: 'BioBioChile' },
            },
            {
              date: '6-ago-2026',
              event: 'De Grange anuncia la obra pública con Vialidad: ingeniería en 2027-2028 y apertura a fines de 2031; "esos plazos se mantienen".',
              source: { href: MOP_6AGO, label: 'MOP' },
            },
            {
              date: '21-ago-2026',
              event: 'De Grange estima atrasos de ~2 meses (Ruta 160) y ~11 meses (Ruta 150) y un ahorro de más de 20 %.',
              source: { href: BBCL_21AGO, label: 'BioBioChile' },
            },
            {
              date: '21-sep-2026',
              event: 'Vialidad ingresa dos proyectos de diseño al Sistema Nacional de Inversiones.',
              source: { href: 'https://cpichile.org/proyectan-licitar-en-diciembre-disenos-para-nuevos-corredores-de-transporte-del-gran-concepcion/', label: 'CPI' },
            },
            {
              date: '6-oct-2026',
              event: 'El MOP anuncia que el corredor de la Ruta 160 "ya tiene RS para iniciar obras".',
              source: { href: MOP_6OCT, label: 'MOP' },
            },
            {
              date: '6-oct-2026',
              event: 'Diario Concepción cita el documento de RS: la etapa recomendada "corresponde al desarrollo de un estudio de ingeniería en detalle" de la Ruta 160.',
              source: { href: DC_6OCT, label: 'Diario Concepción' },
            },
            {
              date: '6-oct-2026',
              event: 'De Grange dice a DF que el cierre de la concesión y la notificación a Electro-Cointer siguen en revisión.',
              source: { href: DF_6OCT, label: 'Diario Financiero' },
            },
            {
              date: '28-oct-2026',
              event: 'Se informan las resoluciones exentas de la DGC que desestiman las ofertas.',
              source: { href: DC_28OCT, label: 'Diario Concepción' },
            },
            {
              date: '25-nov-2026',
              event: 'Radio UdeC informa la RS para la ingeniería de detalle de la Ruta 150 + Tramo II, sin la fecha del documento.',
              source: { href: UDEC_R150, label: 'Radio UdeC' },
            },
            {
              date: '25-nov-2026',
              event: 'El Congreso despacha la Ley de Presupuestos 2027.',
              source: { href: DC_DESPACHO, label: 'Diario Concepción' },
            },
            {
              date: '30-nov-2026',
              event: 'Vialidad licita el estudio de ingeniería de detalle de la Ruta 160 (Mercado Público 5048-74-O126).',
              source: { href: DO_DISENO_R160, label: 'Diario Oficial' },
            },
          ]}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Riesgos y críticas">
        <div className="space-y-2">
          <IssueNotice title="Plazos">
            El MOP mantuvo la apertura a fines de 2031 el 6-ago-2026, pero el
            estudio de la Ruta 160 dura 600 días y aún no se adjudica, la Ruta
            150 no tiene su diseño licitado y no hay licitación de obras. Las
            fichas de la concesión ya ponían la puesta en servicio en dic-2031
            sin Resolución de Calificación Ambiental (RCA) o en ene-2033 con
            ella.
          </IssueNotice>
          <IssueNotice title="Litigio posible">
            Consultado el 6-ago-2026 por una posible demanda de la empresa
            que iba en la licitación, De Grange dijo que los litigios
            "podrían ocurrir a futuro" (
            <SourceLink href={BBCL_6AGO}>BioBioChile · 6-ago-2026</SourceLink>
            ). Al 2-dic-2026 la prensa no informa ninguna acción judicial de
            Azvi o Cointer.
          </IssueNotice>
          <IssueNotice title="Oferta única y estudios de demanda">
            Los dos llamados tuvieron un solo oferente, y los dos pidieron el
            subsidio máximo. Los estudios de demanda no son públicos y los
            operadores del perímetro no han fijado posición sobre flota.
          </IssueNotice>
        </div>
        <p className="text-[12px] text-muted-foreground">
          La RS es el resultado de la evaluación social del MDSF, no un permiso
          ambiental. Las concesiones tuvieron informes favorables del MDSF en
          2024; las RS de 2026 son de Vialidad y cubren solo la ingeniería de
          detalle.
        </p>
        <p className="text-[12px] text-muted-foreground">
          Cuando el exministro de Transportes Juan Carlos Muñoz lamentó en X
          que "se descarta un trabajo de más de una década", De Grange le
          respondió que "ya se obtuvieron ambas RS recientemente" (
          <SourceLink href={DC_29OCT}>Diario Concepción · 29-oct-2026</SourceLink>
          ). Ninguna fuente revisada menciona un ingreso de los corredores al
          Sistema de Evaluación de Impacto Ambiental (SEIA); su buscador no se
          pudo consultar.
        </p>
      </CollapsibleSection>

      <Section title="Cobertura del visor">
        <p className="text-[13px]">
          Ningún corredor está en el visor como servicio: las pistas no
          existen. La Ruta 160 se ve en la capa «Tramos futuros» con un
          trazado de referencia: el eje de la ruta en OpenStreetMap entre los
          extremos de las bases. La Ruta 150 y el Tramo II entran cuando haya
          un documento oficial a la vista: el aviso de licitación de su
          diseño o la ficha BIP de su RS.
          Hoy se ven las líneas que comparten pista con el tráfico.
        </p>
        <p className="text-[12px]">
          <MapLink project="corredor-ruta-160">Ver la Ruta 160 en el mapa →</MapLink>
        </p>
      </Section>

      <CollapsibleSection title="Datos pendientes y vínculos">
        <ul className="ml-5 list-disc space-y-1 text-[13px]">
          <li>
            Número y texto de las resoluciones de cierre de la DGC, oficio a
            los licitantes, devolución de las boletas de UF 148.000 y posible
            litigio con Azvi.
          </li>
          <li>
            Presupuesto oficial del diseño de la Ruta 160 (se conoce el
            10-feb-2027), licitación del diseño de la Ruta 150 + Tramo II y
            licitación de obras.
          </li>
          <li>
            Texto de la glosa del Presupuesto 2027 (
            <SourceLink href={DC_GLOSA}>Diario Concepción · 27-nov-2026</SourceLink>
            ) y nómina de iniciativas de Vialidad 2027 en el Biobío.
          </li>
          <li>Ingreso de los corredores al SEIA o consultas de pertinencia.</li>
          <li>Política de flota eléctrica y modelo de compra de buses.</li>
          <li>Integración tarifaria BusPay ↔ Biotrén (Conecta).</li>
        </ul>
        <p className="text-[12px] text-muted-foreground">
          Vías de cierre: Ley de Transparencia a la Dirección de Vialidad, a
          Concesiones MOP y a Hacienda; el portal BIP del MDSF; Mercado
          Público.
        </p>
        <ul className="ml-5 list-disc space-y-1 text-[13px]">
          <li>
            <a href="/wiki/concepcion-tome" className={LINK}>
              Concepción ↔ Tomé
            </a>
            : ficha del corredor norte (Ruta 150).
          </li>
          <li>
            <a href="/wiki/recorridos-interurbanos" className={LINK}>
              Recorridos interurbanos
            </a>
            : índice de los corredores troncales.
          </li>
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Bibliografía y contribución">
        <Sources>
          <SourceLink href={MP_DISENO_R160}>Mercado Público · 5048-74-O126, diseño de la Ruta 160</SourceLink>
          <SourceLink href={FICHA_R160}>MOP Concesiones · ficha R160 (dic-2025)</SourceLink>
          <SourceLink href={FICHA_R150}>MOP Concesiones · ficha R150 y Tramo II (dic-2025)</SourceLink>
          <SourceLink href="https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/08/04/gobierno-frena-corredores-de-transporte-publico-en-gran-concepcion-en-que-invertirian-us400-millones.shtml">
            BioBioChile · 4-ago-2026, el Gobierno frena los corredores
          </SourceLink>
          <SourceLink href={BBCL_EXPLICA}>BioBioChile · 7-ago-2026, de concesión a obra pública</SourceLink>
          <SourceLink href={DF_6OCT}>Diario Financiero · 6-oct-2026, RS de la Ruta 160</SourceLink>
          <SourceLink href={BBCL_5AGO}>BioBioChile · 5-ago-2026, el gobernador: se harán, pero no como concesiones</SourceLink>
          <SourceLink href="https://www.openstreetmap.org/relation/9239557">
            OSM relation 9239557 · Ruta 160 (ref=160, decreto MOP 121/2009)
          </SourceLink>
          <SourceLink href="https://www.openstreetmap.org/relation/6599805">
            OSM relation 6599805 · Ruta 150 (ref=150, decreto MOP 179/2013)
          </SourceLink>
        </Sources>
        <p className="text-[13px]">
          ¿Tienes las resoluciones de cierre, las bases del diseño o la ficha
          BIP de las RS? Abre un pull request en{' '}
          <SourceLink href="https://github.com/marcorojasb/conce.patagua.dev/edit/main/src/wiki/articles/corredores-transporte-publico-mop-biobio.tsx">
            github.com/marcorojasb/conce.patagua.dev
          </SourceLink>
          .
        </p>
      </CollapsibleSection>
    </div>
  );
}
