// Plano esquemático de la red del Gran Concepción: Biotrén, corredores de
// micros urbanas e interurbanos en un afiche propio (src/brand/network-diagram.ts).
// El SVG se arma acá mismo con los datos generados (network-diagram.generated.ts),
// así toma la letra de la página y el tema del sitio (en papel o sobre tinta);
// el afiche para descargar es el mismo dibujo, publicado en public/plano/ con
// `npm run diagram:build`. El plano sobre la ciudad (src/brand/network-map.ts,
// `npm run map:build`) va como imagen: se enlazan sus archivos, sin cargar sus datos.

import { useEffect, useRef, useState } from 'react';
import { DIAGRAM_MIN_TEXT, NETWORK_DIAGRAM_FILES, networkDiagramSvg } from '@/brand/network-diagram';
import { networkMapFiles } from '@/brand/network-map-files';
import { MAP_SIZE as CITY_SIZE } from '@/data/network-map-layout';
import type { PosterTheme } from '@/brand/network-diagram-files';
import { DIAGRAM_NODES, DIAGRAM_SIZE, STREET_LABELS } from '@/data/network-diagram-layout';
import { NETWORK_DIAGRAM } from '@/data/network-diagram.generated';
import { biobioBridge } from '@/data/biobio-bridges';
import { bridgeCrossingText } from '@/lib/bridge-crossings';
import { MODE_POSTERS } from '@/brand/network-diagram-files';
import { useCurrentTheme } from '@/hooks/use-theme';
import { DiagramCard, DiagramDownloads, PosterDownloads } from '@/wiki/diagram-card';
import {
  CollapsibleSection,
  DataTable,
  FactStrip,
  Lead,
  Section,
  ServiceCode,
  SourceLink,
  Sources,
} from './_components';

const LINK = 'underline underline-offset-2';
// El de papel se arma al cargar el artículo; el oscuro, la primera vez que se pide.
const SVGS: Partial<Record<PosterTheme, string>> = { light: networkDiagramSvg(NETWORK_DIAGRAM) };
const posterSvg = (theme: PosterTheme) => (SVGS[theme] ??= networkDiagramSvg(NETWORK_DIAGRAM, 'red', theme));
// Ancho con el que el texto más chico del afiche queda en 11 px.
const MIN_WIDTH = Math.ceil((DIAGRAM_SIZE.width * 11) / DIAGRAM_MIN_TEXT);

const placeName = (id: string) => {
  const node = DIAGRAM_NODES.find((n) => n.id === id);
  const name = (node?.name ?? id).replace(/\n/g, ' ');
  return node?.deck ? `puente ${name}` : name;
};
const streetOf = (edge: string) => STREET_LABELS.find((s) => s.edge === edge)?.text;

/** Tramo «Concepción centro – Paicaví», con el centro primero cuando está. */
function corridorName(edge: string): string {
  const [a, b] = edge.split('|');
  return b === 'centro' ? `${placeName(b)} – ${placeName(a)}` : `${placeName(a)} – ${placeName(b)}`;
}

const corridors = NETWORK_DIAGRAM.corridors;
const places = DIAGRAM_NODES.filter((n) => !n.junction).length;
const feedDate = NETWORK_DIAGRAM.source.date.split('-').reverse().join('-');
const stations = new Set([...NETWORK_DIAGRAM.biotren.L1, ...NETWORK_DIAGRAM.biotren.L2]).size;

const DOWNLOADS = [
  { href: NETWORK_DIAGRAM_FILES.pdf, label: 'PDF para imprimir', note: 'A2 vertical (420 × 594 mm), con la letra incluida.' },
  { href: NETWORK_DIAGRAM_FILES.png, label: 'PNG', note: `${DIAGRAM_SIZE.width * 2} × ${DIAGRAM_SIZE.height * 2} px, para pantallas y redes.` },
  { href: NETWORK_DIAGRAM_FILES.svg, label: 'SVG', note: 'Vectorial, para editar o ampliar. Usa Inter y JetBrains Mono si están instaladas.' },
];

/**
 * El afiche va en el tema del sitio: en papel o sobre tinta. Con el texto más chico en 11 px es más ancho que
 * la columna: en pantallas anchas sale de la columna y cabe; si no, se desplaza de lado dentro del marco y
 * solo entonces entra al orden del tabulador (como DataTable).
 */
function PosterFrame() {
  const svg = posterSvg(useCurrentTheme());
  const frameRef = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(() => setScrolls(frame.scrollWidth > frame.clientWidth));
    // react-doctor-disable-next-line react-doctor/no-initialize-state -- Si el plano se desplaza se sabe al medirlo ya pintado, y cambia con el ancho de la ventana.
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={frameRef}
      className="overflow-x-auto rounded-md border bg-white focus-ring dark:bg-background"
      {...(scrolls && { tabIndex: 0, role: 'region', 'aria-label': 'Plano esquemático de la red (se desplaza de lado)' })}
    >
      <div
        className="[&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
        style={{ minWidth: MIN_WIDTH }}
        // SVG armado por el propio sitio (src/brand/network-diagram.ts) con datos del repo, sin datos de terceros.
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps the figure, tables and method together.
/** El plano sobre la ciudad, en el tema del sitio: la miniatura abre el PNG grande y al pie van las descargas. */
function CityMap() {
  const files = networkMapFiles(useCurrentTheme());
  return (
    <figure className="max-w-md space-y-1.5">
      <a href={files.png} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border bg-white focus-ring dark:bg-background">
        <img
          src={files.svg}
          alt="Plano de la red de transporte público sobre la ciudad: Biotrén, micros urbanas por las calles que recorren e interurbanos, con el centro de Concepción ampliado y en un recuadro."
          width={CITY_SIZE.width}
          height={CITY_SIZE.height}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full"
        />
      </a>
      <figcaption className="text-[12px] leading-snug text-muted-foreground">
        <span className="font-medium text-foreground">Plano sobre la ciudad</span> · Descargar{' '}
        <PosterDownloads files={networkMapFiles('light')} theme="light" />
        <span className="block">
          Versión oscura: <PosterDownloads files={networkMapFiles('dark')} theme="dark" />
        </span>
      </figcaption>
    </figure>
  );
}

export default function PlanoRedGranConcepcion() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Lead
        infobox={
          <FactStrip
            snapshot="2026-12-07"
            items={[
              { label: 'Biotrén', value: `L1 · L2 · ${stations} estaciones` },
              { label: 'Tramos de micros', value: `${corridors.length} entre ${places} lugares clave` },
              { label: 'Interurbanos', value: NETWORK_DIAGRAM.interurban.map((n) => n.codes.join('/')).join(' · ') },
              { label: 'Fuente', value: `GTFS de Transapp del ${feedDate}` },
              {
                label: 'Descargar',
                value: (
                  <>
                    <a href={NETWORK_DIAGRAM_FILES.pdf} download>PDF</a>
                    {' · '}
                    <a href={NETWORK_DIAGRAM_FILES.png} download>PNG</a>
                    {' · '}
                    <a href={NETWORK_DIAGRAM_FILES.svg} download>SVG</a>
                  </>
                ),
              },
            ]}
          />
        }
      >
        <p>
          El <strong>plano esquemático de la red</strong> muestra el transporte público del Gran Concepción en una
          hoja: las dos líneas del <a href="/wiki/biotren">Biotrén</a>, los tramos de las{' '}
          <a href="/wiki/micros-urbanas-gran-concepcion">micros urbanas</a> entre lugares clave y los{' '}
          <a href="/wiki/recorridos-interurbanos">interurbanos</a> a Santa Juana, Lota y Tomé. Es esquemático: las líneas van solo en horizontal,
          vertical o a 45 grados y las distancias no están a escala.
        </p>
        <p>
          Un tramo gris junta todas las micros urbanas que van de un lugar clave al siguiente; mientras más ancho, más
          recorridos lo hacen en un mismo sentido, y el detalle de cada línea está en el visor. Qué tramos se dibujan y
          cuántos recorridos lleva cada uno sale del GTFS de la app Transapp; la ubicación de cada lugar en el plano es
          un diseño propio.
        </p>
        <p>
          Se puede descargar en PDF para imprimir en A2, en PNG y en SVG, y también en una versión oscura, sobre fondo
          negro, que es la que se ve acá con el tema oscuro. Hay además un plano sobre la ciudad, en A1: las micros
          urbanas por las calles que de verdad recorren, con el centro de Concepción ampliado.
        </p>
      </Lead>

      <figure className="space-y-2 md:-mx-8">
        <PosterFrame />
        <figcaption className="text-[12px] text-muted-foreground">
          Sin escala. Todo tramo que hace algún recorrido urbano según el GTFS de la app Transapp (copia del {feedDate}).
          Para imprimir, descarga el{' '}
          <a href={NETWORK_DIAGRAM_FILES.pdf} download>
            PDF
          </a>
          .
        </figcaption>
      </figure>

      <Section title="Sobre la ciudad">
        <p>
          Otra versión, con la forma real de la ciudad: las micros urbanas van por las calles que recorren, más anchas
          mientras más recorridos la hacen en un mismo sentido (va toda calle con micros, fina si son pocas), sobre las
          autopistas y avenidas principales, con el Biotrén, los interurbanos y los cinco puentes del Biobío. El centro
          de Concepción va ampliado: la escala es la real en el centro y se achica hacia afuera, y el damero del
          centro va aparte en un recuadro a su escala. Es un afiche A1 para imprimir.
        </p>
        <CityMap />
      </Section>

      <Section title="Por medio de transporte">
        <p>
          El mismo plano, con un solo medio a la vez: el Biotrén con todas sus estaciones, los corredores de micros
          urbanas y los interurbanos. Los <a href="/wiki/servicios-rurales-subsidiados">buses rurales subsidiados</a> van en un plano aparte, de toda la provincia
          (de Caleta Chome a Florida y Espigado), con las localidades que une cada servicio según sus bases de
          licitación. Cada uno se descarga aparte, en los mismos tamaños que el de la red.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {MODE_POSTERS.map((view) => (
            <DiagramCard key={view} view={view} />
          ))}
        </div>
      </Section>

      <Section title="Cómo leerlo">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            <strong>Biotrén</strong>: L1 de Mercado de Talcahuano a Hualqui y L2 de Concepción a Coronel, con
            todas sus estaciones. Una barra hueca con borde marca la combinación con un lugar clave de las micros:
            la estación y el lugar son lo más cerca uno del otro, a 1,2 km o menos, y alguna micro que pasa por el
            lugar pasa también a 300 m o menos de la estación.
          </li>
          <li>
            <strong>Micros urbanas</strong>: cada tramo gris va de un lugar clave al siguiente y su ancho dice
            cuántos recorridos urbanos lo hacen hacia el lado que más tiene (de 1 a 3, de 4 a 9, de 10 a 19, de 20
            a 29, 30 o más): la ida y la vuelta de una línea cuentan uno. Donde dos tramos van por la misma calle
            van en un solo tubo, con la suma. Los nombres en cursiva son la calle o ruta principal del tramo.
          </li>
          <li>
            <strong>Interurbanos</strong>: van en el color de su línea en el visor, por dentro de los tramos que
            comparten con las micros urbanas, y llevan sus códigos donde terminan. Ahí el tubo gris es al menos tan
            ancho como ellos, para que se vea que también pasan micros.
          </li>
          <li>
            <strong>Río y puentes</strong>: la costa y el río Biobío van como referencia, con sus cinco puentes
            numerados en el agua de la desembocadura hacia arriba y, en una clave, quiénes cruzan cada uno según los
            trazados del GTFS:
            <ol className="mt-1 ml-5 list-decimal space-y-0.5">
              {NETWORK_DIAGRAM.bridges.map((b) => (
                <li key={b.id}>
                  {biobioBridge(b.id).name}: {bridgeCrossingText(b.codes, biobioBridge(b.id).otherwise)}.
                </li>
              ))}
            </ol>
          </li>
          <li>
            <strong>Lugares clave</strong>: donde se juntan los corredores y donde terminan las micros, con el
            nombre del destino que llevan sus letreros (Santa Sabina, Candelaria, Boca Sur, Los Fresnos, Km 10,
            Cerro Verde…). El Mall Plaza Trébol, al norte del centro por Paicaví, y el aeropuerto Carriel Sur llevan
            los tramos que llegan a cada uno. El 201 a Santa Juana va por la Ruta de la Madera, por la orilla del
            Biobío, y para en Patagual. En gris y cursiva van otras referencias para ubicarse, como el terminal de
            buses de Collao o la Universidad de Concepción.
          </li>
          <li>
            <strong>Centro de Concepción</strong>: no es un punto. Va agrandado, como el damero entre Los Carrera,
            Prat, Chacabuco y Paicaví, junto a la estación del Biotrén, y cada corredor entra por donde entra de
            verdad: 21 de Mayo, que viene de Lorenzo Arenas entre la línea del tren y el río, por el poniente;
            Paicaví, Collao y el camino a Penco por Los Carrera con Paicaví; y Llacolén y Pedro de Valdivia por el
            sur.
          </li>
          <li>
            Los colores y la letra son los del{' '}
            <a href="/wiki/sistema-grafico">
              sistema gráfico del visor
            </a>
            ; no son los de los planos de EFE, Red o la DTPR.
          </li>
        </ul>
      </Section>

      <Section title="Descargas">
        <ul className="divide-y rounded-md border">
          {DOWNLOADS.map((d) => (
            <li key={d.href} className="px-3 py-2 text-[13px] leading-snug">
              <a href={d.href} download className={`${LINK} font-medium`}>
                {d.label}
              </a>
              <div className="text-[12px] text-muted-foreground">{d.note}</div>
            </li>
          ))}
          <li className="px-3 py-2 text-[13px] leading-snug">
            <span className="font-medium">Versión oscura</span>:{' '}
            <DiagramDownloads view="red" theme="dark" className={`${LINK} font-medium`} />
            <div className="text-[12px] text-muted-foreground">
              El mismo plano sobre fondo negro, con los colores del tema oscuro del visor. Para pantallas; para
              imprimir conviene el de papel.
            </div>
          </li>
          <li className="px-3 py-2 text-[13px] leading-snug">
            <span className="font-medium">Plano sobre la ciudad</span>:{' '}
            <PosterDownloads files={networkMapFiles('light')} theme="light" className={`${LINK} font-medium`} />
            {'; versión oscura: '}
            <PosterDownloads files={networkMapFiles('dark')} theme="dark" className={`${LINK} font-medium`} />
            <div className="text-[12px] text-muted-foreground">
              A1 vertical (594 × 841 mm), con la letra incluida en el PDF; el PNG mide {CITY_SIZE.width * 2} ×{' '}
              {CITY_SIZE.height * 2} px.
            </div>
          </li>
        </ul>
        <p className="text-[12px] text-muted-foreground">
          Se puede imprimir y compartir citando la fuente que lleva al pie. El logotipo identifica a
          conce.patagua.dev: no lo uses para presentar otro servicio como si fuera este.
        </p>
      </Section>

      <CollapsibleSection title="Tramos y recorridos">
        <p>
          Los {corridors.length} tramos de micros urbanas del plano, de más a menos recorridos. La cifra es la del
          ancho: cuántos lo hacen hacia el lado que más tiene. Los códigos son todos los que lo hacen en algún
          sentido.
        </p>
        <DataTable columns={['Tramo', { label: 'Por sentido', numeric: true }, 'Códigos']}>
          {corridors.map((c) => (
            <tr key={c.edge}>
              <td className="px-3 py-2">
                {corridorName(c.edge)}
                {streetOf(c.edge) && <div className="text-[12px] text-muted-foreground">por {streetOf(c.edge)}</div>}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{c.routes}</td>
              <td className="px-3 py-2 font-condensed text-[13px] font-bold leading-snug">{c.codes.join(' · ')}</td>
            </tr>
          ))}
        </DataTable>
        <p className="text-[13px]">
          Interurbanos, por donde pasan en el plano:
        </p>
        <ul className="divide-y rounded-md border">
          {NETWORK_DIAGRAM.interurban.map((net) => (
            <li key={net.network} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
              <span className="flex flex-wrap gap-1">
                {net.codes.map((code) => (
                  <ServiceCode key={code}>{code}</ServiceCode>
                ))}
              </span>
              <span>{net.paths[0].map(placeName).join(' – ')}</span>
            </li>
          ))}
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Método">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Cada lugar clave tiene un punto real y un radio (de 300 m en Lorenzo Arenas a 1,5 km en Santa Juana).
            El centro de Concepción es un área: el damero real, con su borde. Para cada sentido de cada recorrido del
            GTFS se anota en qué orden su trazado entra a esos radios o al damero; dos lugares seguidos en esa lista
            son un tramo que el recorrido hace.
          </li>
          <li>
            Los puentes del Biobío también son lugares, pero un recorrido pasa por uno solo si su trazado va por el
            tablero: así cada cruce del río va por el puente que de verdad usa.
          </li>
          <li>
            Cada punta llega al lugar clave más cerca de donde el recorrido termina de verdad, a 3 km o menos, si
            queda a menos de la mitad de lo que queda el último lugar por donde pasó. Donde terminan varias micros
            sin un lugar cerca, se suma un lugar con el nombre de su destino.
          </li>
          <li>
            Si entre dos lugares el recorrido da una vuelta larga (más de 1,6 veces la distancia en línea recta,
            más 1,5 km), no cuenta: se mete a un barrio y sale por otro lado, no hace el corredor.
          </li>
          <li>
            Se dibuja todo tramo que hace al menos un recorrido urbano. Su ancho cuenta, en cada sentido, los
            sentidos de recorrido que lo hacen, y vale el sentido que más tiene: una línea de ida y vuelta cuenta
            uno, igual que una que el GTFS trae como dos códigos de un solo sentido. Donde el trazado lleva dos
            tramos por la misma calle, se dibujan en un tubo con la suma.
          </li>
          <li>
            Dónde va cada lugar, la costa y el río es un trazado hecho a mano en una grilla, con tramos solo a 0,
            45 y 90 grados. Las pruebas del repositorio revisan que todos los trazos sigan esos ángulos, que ningún
            rótulo tape a otro ni a una línea y que el plano esté al día con el GTFS.
          </li>
          <li>
            El plano sobre la ciudad junta los trazados del GTFS que van por la misma calle, cuenta en cada tramo de
            calle cuántos recorridos urbanos la hacen en cada sentido y dibuja toda calle con micros, enderezadas
            levemente para que se lean como un plano. Todo pasa por una lupa centrada en la plaza de la
            Independencia, que agranda el centro sin cortar la ciudad. Las calles de fondo, la costa y el río salen
            de OpenStreetMap. Su código: <code className="font-mono">src/lib/network-map-flow.ts</code> (calles y
            conteos), <code className="font-mono">src/data/network-map-layout.ts</code> (lupa y recuadro) y{' '}
            <code className="font-mono">src/brand/network-map.ts</code> (dibujo), con{' '}
            <code className="font-mono">npm run map:build</code>.
          </li>
          <li>
            El código vive en el repositorio:{' '}
            <code className="font-mono">src/data/network-diagram-layout.ts</code> (trazado),{' '}
            <code className="font-mono">src/lib/network-diagram-edges.ts</code> (tramos desde el GTFS) y{' '}
            <code className="font-mono">src/brand/network-diagram.ts</code> (dibujo).{' '}
            <code className="font-mono">npm run diagram:build</code> regenera los datos y los archivos de los cuatro
            planos: el de la red y uno por medio, que salen del mismo trazado.
          </li>
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Lo que no muestra">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Por qué calles va cada micro dentro de un barrio: entre dos lugares clave el esquemático muestra solo el
            tramo (las calles están en el plano sobre la ciudad). Tampoco los colectivos.
          </li>
          <li>
            Las salidas: el GTFS de Transapp trae la red de 2026 pero no cada cuánto pasa cada línea (ver{' '}
            <a href="/wiki/gtfs-gran-concepcion">GTFS Gran Concepción</a>).
          </li>
          <li>
            Los interurbanos a Florida y Yumbel, que no están en el GTFS, y las extensiones del Biotrén en estudio
            (ver <a href="/wiki/biotren-extensiones-proyectos">proyectos</a>).
          </li>
        </ul>
      </CollapsibleSection>

      <Sources>
        <SourceLink href={NETWORK_DIAGRAM.source.url}>
          Transapp · GTFS de la app (copia del {feedDate}): recorridos urbanos e interurbanos
        </SourceLink>
        <SourceLink href="https://www.openstreetmap.org/copyright">
          OpenStreetMap · estaciones del Biotrén y, en el plano sobre la ciudad, costa, río y calles (© colaboradores
          de OpenStreetMap)
        </SourceLink>
        <SourceLink href="https://github.com/marcorojasb/conce.patagua.dev/blob/main/src/data/network-diagram-layout.ts">
          Trazado del plano · src/data/network-diagram-layout.ts
        </SourceLink>
        <SourceLink href="https://github.com/marcorojasb/conce.patagua.dev/blob/main/src/data/network-map-layout.ts">
          Lupa y recuadro del plano sobre la ciudad · src/data/network-map-layout.ts
        </SourceLink>
      </Sources>
    </div>
  );
}
