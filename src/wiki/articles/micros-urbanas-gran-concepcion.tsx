// Las micros urbanas del Gran Concepción: qué son, cómo se nombran y cómo se ven en el visor.
// Datos de la red: GTFS oficial DTPR «Gran Concepción20250228» (ver `gtfs-gran-concepcion`),
// ejemplos de letreros leídos de src/data/gtfs-bus-routes.generated.ts.
// Zonas y empresas: Wikipedia (Perímetro de Exclusión), que cita la Res. Ex. DTPR 2166/2023
// (el PDF original respondió 404 al verificarlo).

import {
  CollapsibleSection,
  DataTable,
  FactStrip,
  Hatnote,
  Lead,
  PendingBanner,
  Section,
  ServiceCode,
  ServiceSign,
  SourceLink,
  VerifiedBanner,
} from './_components';
import { DiagramFiles, DiagramThumb } from '@/wiki/diagram-card';
import { MapLink } from '@/wiki/map-link';

const WIKI_PE = 'https://es.wikipedia.org/wiki/Per%C3%ADmetro_de_Exclusi%C3%B3n_del_Gran_Concepci%C3%B3n';

const ZONES: Array<[string, string, string]> = [
  ['Chiguayante', '10–17', '10 Vía Láctea · 11 Vía Futuro · 12 Nueva Sotrapel · 13 Vía Siglo XXI · 14 Chiguayante Sur · 16 Vía Universo · 17 Expresos Chiguayante'],
  ['Hualqui', '18, 80–81', '18 Palomares · 80 Las Galaxias · 81 Vía del Sol'],
  ['San Pedro de la Paz', '20–24', '20 Nueva Llacolén · 21 Riviera Bío Bío · 22 San Pedro · 23 San Pedro del Mar · 24 San Remo'],
  ['Penco', '30–32', '30 Ruta Las Playas · 31 y 32 Ruta del Mar'],
  ['Hualpén', '02, 40–44', '02 Hualpensan · 40 Las Golondrinas · 41 Mini Verde · 42 Hualpencillo · 43 Flota Las Lilas · 44 Flota Centauro'],
  ['Talcahuano', '50–56', '50 Campanil (y Denavi Sur) · 52 Géminis Sur · 56 Base Naval'],
  ['Concepción Norte', '60–65', '60 Tucapel · 62 Mi Expreso · 63 Rengo Lientur · 65 Cóndor'],
  ['Concepción Oriente', '70–72', '70 Las Bahías · 71 Puchacay · 72 Pedro de Valdivia'],
  ['Concepción Poniente', '90', '90 Nueva Sol Yet'],
  ['Biobús', 'B0 (B01, B02)', 'Única unidad con micros naranjas; sin letras por sentido'],
];

type Sign = [code: string, destination: string] | null;
const EXAMPLES: Array<[string, string, Sign, Sign]> = [
  ['10AN', 'Vía Láctea', ['10A', 'Centinela'], ['10N', 'Los Bloques']],
  ['14ZU', 'Chiguayante Sur', ['14Z', 'Term. Collao'], ['14U', 'Los Altos']],
  ['24MF', 'San Remo', ['24M', 'Los Fresnos'], ['24F', 'Candelaria']],
  ['30QE', 'Ruta Las Playas', ['30Q', 'Higueras'], ['30E', 'Penco Chico']],
  ['80KH', 'Las Galaxias', ['80K', 'San Vicente'], ['80H', 'Hualqui']],
  ['B02', 'Biobús', ['B02', 'Casino Marina del Sol'], ['B02', 'Centro Concepción']],
];

export default function MicrosUrbanasGranConcepcion() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Hatnote>
        Este artículo trata de la red. Las micros nuevas, una por una, van en <a href="/wiki/micros-alto-estandar">Micros de alto estándar</a>.
      </Hatnote>
      <VerifiedBanner>
        <strong>Verificado con el feed del visor (25-nov-2026).</strong> Conteos y
        letreros salen del GTFS oficial. La numeración por zona y los nombres de
        empresa vienen de Wikipedia, que cita una resolución DTPR que no pudimos
        abrir: ver los pendientes al final.
      </VerifiedBanner>

      <Lead
        infobox={
          <FactStrip
            image={<DiagramThumb view="urbanos" />}
            snapshot="2026-11-25"
            items={[
              { label: 'Recorridos', value: '102' },
              { label: 'Sentidos', value: '188' },
              { label: 'Paraderos', value: '2.239' },
              { label: 'Feed', value: 'DTPR · Gran Concepción20250228' },
              { label: 'Régimen', value: 'Perímetro de exclusión' },
              { label: 'Tarifa adulto', value: <a href="/wiki/buspay">$580</a> },
            ]}
          />
        }
      >
        <p>
          Las <strong>micros urbanas</strong> del Gran Concepción son el servicio licitado
          del <a href="/wiki/perimetro-exclusion-gran-concepcion-2024">perímetro de exclusión</a>. «Línea» es la
          empresa, una unidad de negocio con su número; el recorrido es el <strong>servicio</strong>: número, letra y
          destino. El número indica la zona del terminal de la empresa en la licitación de 2002, no adónde van sus
          micros.
        </p>
        <p>
          Un código del visor junta los dos sentidos: <MapLink route="10AN">10AN</MapLink> es la 10A (sentido 0) más
          la 10N (sentido 1). El <a href="/wiki/gtfs-gran-concepcion">feed oficial</a> vence el 31-dic-2025 y no trae
          11 servicios de 2026; el mapa muestra las micros con GPS y estima solo los sentidos donde el GPS no está.
        </p>
      </Lead>

      <Section title="Plano esquemático">
        <p>
          Los corredores por donde pasan más micros urbanas, entre lugares clave y más anchos mientras más recorridos llevan, en un afiche para ver o imprimir. Con el Biotrén y los interurbanos, en el{' '}
          <a href="/wiki/plano-red-gran-concepcion">
            plano de la red
          </a>
          .
        </p>
        <DiagramFiles view="urbanos" />
      </Section>

      <Section title="Qué son">
        <p>
          Son las micros del Gran Concepción que operan bajo el régimen de
          perímetro de exclusión, que reemplazó a los taxibuses de la licitación
          de 2002. El marco legal, las olas de incorporación y los plazos están en{' '}
          <a href="/wiki/perimetro-exclusion-gran-concepcion-2024">perímetro de exclusión 2024</a>;
          el subsidio, en{' '}
          <a href="/wiki/subsidio-ley-20378">Ley 20.378</a>. Se pagan con{' '}
          <a href="/wiki/buspay">BusPay</a> o en efectivo. Los colectivos son otro servicio:{' '}
          <a href="/wiki/taxis-colectivos-gran-concepcion">taxis colectivos</a>.
        </p>
      </Section>

      <Section title="Quién las opera y qué número lleva">
        <p>
          El GTFS trae una sola agencia, «DTPR». El nombre de empresa que muestra el
          visor sale del prefijo del letrero. Según Wikipedia (que cita la Res. Ex.
          DTPR 2166/2023), cada empresa lleva el número de la zona donde tenía su
          terminal en 2002. Concepción Centro y Concepción Sur son solo zonas de
          destino, sin terminal.
        </p>
        <DataTable columns={['Zona del terminal', 'Números', 'Empresas']}>
          {ZONES.map(([zone, range, companies]) => (
            <tr key={zone}>
              <td className="px-3 py-2 font-medium">{zone}</td>
              <td className="px-3 py-2 font-condensed text-[13px] font-bold">{range}</td>
              <td className="px-3 py-2 text-[12px] text-muted-foreground">{companies}</td>
            </tr>
          ))}
        </DataTable>
        <p className="text-[12px] text-muted-foreground">
          Lista parcial: solo empresas con fuente. Hay números que no aparecen
          aquí. La 02 es el antiguo servicio local de Hualpén y la 18 está en el
          rango de los 10 pero es de Hualqui.
        </p>
        <p>
          El número dice de dónde es la empresa, no adónde van sus servicios: la
          10 sale de Chiguayante y llega a Talcahuano. Los 30 son solo Penco; los
          60, Concepción Norte; los 80, Hualqui. Los interurbanos (201, 302/304,
          401/411/421) no son parte de esta red: ver{' '}
          <a href="/wiki/recorridos-interurbanos">recorridos interurbanos</a>.
        </p>
      </Section>

      <Section title="Cómo se nombran">
        <p>
          El código es el <strong>número de la empresa más dos letras</strong>, una
          por sentido, y cada letra identifica un destino. El letrero oficial dice{' '}
          <code className="font-mono">empresa + variante - destino</code>.
          Por ejemplo, «Vía Láctea 10A - Centinela» y «Vía Láctea 10N - Los Bloques»
          son los dos sentidos del 10AN. La primera letra es el sentido 0.
        </p>
        <DataTable columns={['Código', 'Empresa', 'Sentido 0', 'Sentido 1']} bodyClassName="divide-y align-top text-[12px]">
          {EXAMPLES.map(([code, company, dir0, dir1]) => (
            <tr key={code}>
              <td className="px-3 py-2">
                <ServiceCode>{code}</ServiceCode>
              </td>
              <td className="px-3 py-2">{company}</td>
              {[dir0, dir1].map((sign, i) => (
                <td key={i} className="px-3 py-2">
                  {sign ? <ServiceSign code={sign[0]} destination={sign[1]} /> : <span className="text-muted-foreground">sin sentido 0</span>}
                </td>
              ))}
            </tr>
          ))}
        </DataTable>
        <ul className="ml-5 list-disc space-y-1 text-[13px]">
          <li>
            Las letras no tienen significado propio: AN, KP, BS o AD son solo las
            letras de los dos destinos. Al principio no se repetían dentro de una
            zona; con los años sí (10A y 02A).
          </li>
          <li>
            Los servicios de un solo sentido (70F, 80J-Y) traen solo la letra de ese
            destino. La Biobús usa B + número, sin letras.
          </li>
          <li>
            <strong>Sentidos sueltos.</strong> El feed trae cada sentido de la 80
            como un servicio aparte (80J, 80K y 80L a San Vicente; 80Q, 80H y 80Z
            de vuelta). El visor junta la ida y el regreso que van por las mismas
            calles y vuelven al mismo lugar: <MapLink route="80JQ">80JQ</MapLink>,{' '}
            <MapLink route="80KH">80KH</MapLink> y <MapLink route="80LZ">80LZ</MapLink>, como en el
            programa de la DTPR. La regla vale para todas las líneas: la 70 y la
            11C con la 11M no vuelven al mismo lugar y siguen aparte.
          </li>
          <li>
            <strong>Letreros cruzados.</strong> En <MapLink route="02AD">02AD</MapLink>,
            02KP y 23BS el feed trae el letrero cambiado entre sentidos (por ejemplo,
            el viaje que termina en el Terminal Collao dice «23S - Av. Michaihue»).
            El visor lo corrige solo cuando viene cruzado y no se edita a mano en
            los datos generados.
          </li>
        </ul>
        <p>
          En la calle, la prensa nombra la micro por la empresa («Las Galaxias»,
          «Chiguayante Sur») y a veces con número («línea 14»); para un servicio
          preciso usa el código del letrero («10JL»). No encontramos fuentes sobre
          cómo lo dice la gente en voz alta.
        </p>
      </Section>

      <Section title="Limitaciones">
        <PendingBanner>
          <strong>El feed de la DTPR está vencido.</strong> Su calendario declarado va
          de 2024-01-01 a 2025-12-31 y es la última publicación oficial. Los conteos
          de este artículo son de ese feed, al 25-nov-2026. Detalle en{' '}
          <a href="/wiki/gtfs-gran-concepcion">GTFS Gran Concepción</a>.
        </PendingBanner>
        <p>
          La red cambió en 2026: hay 11 servicios que el feed de la DTPR no trae
          (02H, 02L, 20F, 20N, 30H, 30Z, 50SY, 70FY, 70HY, 80B y 80V). Desde el
          8-dic-2026 el visor toma la red del GTFS que publica la app Transapp, que
          sí los trae: aparecen como 02LH, 20NF, 30ZH, 50S-Y, 70F-Y, 70H-Y y 80BV,
          con su recorrido, sus paraderos y su horario de servicio, pero sin
          frecuencia, porque no estaban en el programa de 2025 de la DTPR.
        </p>
      </Section>

      <Section title="En el visor">
        <ul className="ml-5 list-disc space-y-1.5 text-[13px]">
          <li>
            <strong>Líneas y sentido.</strong> Se elige una línea (por ejemplo{' '}
            <MapLink route="30QE">30QE</MapLink>) y un sentido; el mapa dibuja el trazado
            y sus paraderos. La ficha muestra cada cuánto pasan según el GPS y, donde
            no hay medición, la frecuencia del programa oficial (no es un itinerario).
          </li>
          <li>
            <strong>Micros en el mapa.</strong> Un solo mapa: las micros con GPS real
            y, solo en los sentidos donde el GPS no está, micros estimadas: tantas
            como el GPS suele ver andar a la vez a esa hora, con la duración del viaje
            que midió, o, sin medición, con el programa corregido por lo que el GPS
            mide en el resto de la red.
            <ul className="mt-1 ml-4 list-disc space-y-0.5">
              <li>Un mismo sentido nunca lleva las dos.</li>
              <li>Un sentido que suele tener GPS y ahora no muestra micros no se rellena: es una pausa o ya no opera.</li>
              <li>Fuera de las horas en que el GPS ve correr un sentido no se estima nada, salvo que la app diga que anda sin GPS.</li>
              <li>La barra «Ahora en el mapa» cuenta las que van con GPS y las estimadas; el globo de cada estimada lo dice.</li>
              <li>Donde se conoce la flota, no se estiman más micros que buses tiene la línea.</li>
            </ul>
          </li>
          <li>
            <strong>Ficha del paradero.</strong>
            <ul className="mt-1 ml-4 list-disc space-y-0.5">
              <li>
                Arriba, las llegadas en vivo, con minutos y distancia. Los de una micro que el GPS de su línea ve venir los
                estima el visor con ese GPS y la velocidad de la última hora: los de la app son optimistas cerca del paradero.
              </li>
              <li>
                Si la app deja fuera una micro que su GPS ve venir (6 % de las veces, en todas las líneas), la ficha la suma
                con una campana tachada, y el título de la lista dice cuántas van «sin anunciar».
              </li>
              <li>
                Debajo, «Más tarde»: las demás líneas del paradero, con cada cuánto pasan según el GPS, las salidas de hora
                fija y la primera y la última; sin nada en vivo, «Próximas pasadas».
              </li>
              <li>
                La fuente es la app de Transapp, no oficial ni documentada: puede cambiar o cortarse sin aviso, y si no está
                activada en el servidor, el visor lo dice.
              </li>
            </ul>
          </li>
          <li>
            Ejemplos para abrir: <MapLink route="10AN">10AN</MapLink>,{' '}
            <MapLink route="24MF">24MF</MapLink>,{' '}
            <MapLink route="14ZU">14ZU</MapLink>, <MapLink route="80KH">80KH</MapLink> y{' '}
            <MapLink route="B02">B02</MapLink>.
          </li>
        </ul>
      </Section>

      <CollapsibleSection title="Datos pendientes">
        <ul className="ml-5 list-disc space-y-1">
          <li>Abrir la Res. Ex. DTPR 2166/2023 (manual de normas gráficas) y confirmar zonas y empresas con fuente primaria.</li>
          <li>Razón social y operador de cada número que falta en la tabla.</li>
          <li>Qué nombre lleva pintado la 42 y la 50 (Campanil o Denavi Sur) en 2026.</li>
          <li>Si existe una norma para los interurbanos por centena (2xx, 3xx, 4xx), hoy solo observada en el feed.</li>
          <li>Cómo se dice cada micro en la calle.</li>
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Bibliografía">
        <ul className="ml-5 list-disc space-y-1 text-[12px]">
          <li>
            <SourceLink href="https://dtpr.gob.cl/wp-content/uploads/2025/12/granconcepcion.zip">
              DTPR · GTFS Gran Concepción20250228
            </SourceLink>{' '}
            (ver <a href="/wiki/gtfs-gran-concepcion">ficha del feed</a>)
          </li>
          <li>
            <SourceLink href={WIKI_PE}>Wikipedia · Perímetro de Exclusión del Gran Concepción</SourceLink>{' '}
            (zonas, letreros, empresas; cita Res. Ex. DTPR 2166/2023)
          </li>
          <li>
            <SourceLink href="https://es.wikipedia.org/wiki/Buses_licitados_del_Gran_Concepci%C3%B3n">
              Wikipedia · Buses licitados del Gran Concepción
            </SourceLink>
          </li>
          <li>
            <SourceLink href="https://www.diariooficial.interior.gob.cl/publicaciones/2025/10/21/44280/01/2714624.pdf">
              Diario Oficial · Res. Ex. 2044/2025 SEREMITT Biobío
            </SourceLink>{' '}
            («Unidad de Negocios Nº 60», Buses Tucapel)
          </li>
          <li>
            <SourceLink href="https://dtpr.gob.cl/wp-content/uploads/2026/09/FICHA-MODIFICACION-PO-UN80_v_final.pdf">
              DTPR · ficha de modificación del programa UN80 (sep-2026)
            </SourceLink>{' '}
            (servicios 80JQ, 80KH, 80LZ, 80J-Y, 80BV y la nueva 80TC, con ida y regreso)
          </li>
          <li>
            <SourceLink href="https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2019/11/11/estas-son-las-lineas-de-buses-que-han-llamado-a-paralizar-servicios-en-el-gran-concepcion.shtml">
              BioBioChile · 11-nov-2019
            </SourceLink>{' '}
            (líneas nombradas por empresa)
          </li>
          <li>
            <SourceLink href="https://www.cnnchile.com/pais/sistema-transporte-gran-concepcion-nuevo-bus-electrico-este-sera-su-recorrido_20251127/">
              CNN Chile · 27-nov-2025
            </SourceLink>{' '}
            (servicio 10JL)
          </li>
        </ul>
      </CollapsibleSection>
    </div>
  );
}
