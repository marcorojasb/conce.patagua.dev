// Plano esquemático de la red del Gran Concepción: Biotrén, corredores de
// micros urbanas e interurbanos en un afiche propio (src/brand/network-diagram.ts),
// dibujado sobre el esqueleto de calles principales (scripts/diagram-layout/).
// El SVG se arma acá mismo con los datos generados (network-diagram.generated.ts),
// así toma la letra de la página y el tema del sitio (en papel o sobre tinta);
// el afiche para descargar es el mismo dibujo, publicado en public/plano/ con
// `npm run diagram:build`. El plano sobre la ciudad (src/brand/network-map.ts,
// `npm run map:build`) va como imagen: se enlazan sus archivos, sin cargar sus datos.

import { useEffect, useRef, useState } from 'react';
import { DIAGRAM_MIN_TEXT, NETWORK_DIAGRAM_FILES, networkDiagramSvg, streetLabel } from '@/brand/network-diagram';
import { networkMapFiles } from '@/brand/network-map-files';
import { MAP_SIZE as CITY_SIZE } from '@/data/network-map-layout';
import type { PosterTheme } from '@/brand/network-diagram-files';
import { DIAGRAM_NODES, DIAGRAM_SIZE } from '@/data/network-diagram-layout';
import { DIAGRAM_SKELETON } from '@/data/network-diagram-skeleton.generated';
import { NETWORK_DIAGRAM } from '@/data/network-diagram.generated';
import { biobioBridge } from '@/data/biobio-bridges';
import { bridgeCrossingText } from '@/lib/bridge-crossings';
import { lineFamily } from '@/lib/route-labels';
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

const placeName = (id: string) => (DIAGRAM_NODES.find((n) => n.id === id)?.name ?? id).replace(/\n/g, ' ');

/** El lugar clave más cerca de un tramo del esqueleto (por su punto del medio en la grilla). */
function nearestPlace(edge: number): string {
  const path = DIAGRAM_SKELETON.edges[edge].path;
  const [x, y] = path[Math.floor(path.length / 2)];
  let best = { id: '', d: Infinity };
  for (const [id, node] of Object.entries(DIAGRAM_SKELETON.places)) {
    if (id === 'centro') continue;
    const [px, py] = DIAGRAM_SKELETON.nodes[node];
    const d = Math.hypot(px - x, py - y);
    if (d < best.d) best = { id, d };
  }
  return placeName(best.id);
}

const corridors = NETWORK_DIAGRAM.corridors;
/** Una fila por calle: el tramo con más recorridos manda el ancho y se juntan los códigos. */
const streets = (() => {
  const rows = new Map<string, { name: string; note: string; routes: number; codes: Set<string> }>();
  for (const c of corridors) {
    const raw = DIAGRAM_SKELETON.edges[c.edge].name;
    const street = raw ? (streetLabel(raw) ?? raw) : null;
    const key = street ?? `cerca de ${nearestPlace(c.edge)}`;
    const row = rows.get(key) ?? { name: street ?? 'Calles de barrio', note: street ? '' : `cerca de ${nearestPlace(c.edge)}`, routes: 0, codes: new Set<string>() };
    row.routes = Math.max(row.routes, c.routes);
    for (const code of c.codes) row.codes.add(code);
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.routes - a.routes || a.name.localeCompare(b.name, 'es'));
})();
/** Las líneas de unos recorridos («10AN» y «10BO» son la 10), por número y la B0 al final. */
function linesOf(codes: Iterable<string>): string[] {
  const families = new Set([...codes].map(lineFamily));
  const rank = (line: string) => (/^\d+$/.test(line) ? Number(line) : Infinity);
  return [...families].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'es'));
}

const places = DIAGRAM_NODES.filter((n) => !n.junction).length;
const feedDate = NETWORK_DIAGRAM.source.date.split('-').reverse().join('-');
const stations = new Set([...NETWORK_DIAGRAM.biotren.L1.stations, ...NETWORK_DIAGRAM.biotren.L2.stations].map((st) => st.name)).size;

const DOWNLOADS = [
  { href: NETWORK_DIAGRAM_FILES.pdf, label: 'PDF para imprimir', note: 'A2 vertical (420 × 594 mm), con la letra incluida.' },
  { href: NETWORK_DIAGRAM_FILES.png, label: 'PNG', note: `${DIAGRAM_SIZE.width * 2} × ${DIAGRAM_SIZE.height * 2} px, para pantallas y redes.` },
  { href: NETWORK_DIAGRAM_FILES.svg, label: 'SVG', note: 'Vectorial, para editar o ampliar. Usa Inter, Roboto Condensed y JetBrains Mono si están instaladas.' },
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
            snapshot="2026-12-23"
            items={[
              { label: 'Biotrén', value: `L1 · L2 · ${stations} estaciones` },
              { label: 'Calles con micros', value: `${streets.length}, con ${places} lugares clave` },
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
          <a href="/wiki/micros-urbanas-gran-concepcion">micros urbanas</a> por las calles principales y los{' '}
          <a href="/wiki/recorridos-interurbanos">interurbanos</a> a Santa Juana, Lota y Tomé. Es esquemático: las líneas van solo en horizontal,
          vertical o a 45 grados y las distancias no están a escala.
        </p>
        <p>
          Parte de las calles: las que más usan los autos y las micros forman su esqueleto, con el centro agrandado, y
          ese esqueleto se ordena solo en una grilla de ocho direcciones. Un tubo gris es una calle con micros
          urbanas; mientras más ancho, más recorridos van por ella en un mismo sentido. Qué recorridos van por cada
          calle sale del GTFS de la app Transapp, y el detalle de cada línea está en el visor.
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
          Sin escala. Toda calle principal con algún recorrido urbano según el GTFS de la app Transapp (copia del {feedDate}).
          Para imprimir, descarga el{' '}
          <a href={NETWORK_DIAGRAM_FILES.pdf} download>
            PDF
          </a>
          .
        </figcaption>
      </figure>

      <Section title="Sobre la ciudad">
        <p>
          Otra versión, con la forma real de la ciudad: las micros urbanas van por sus calles, sobre las autopistas y
          avenidas principales, junto al Biotrén, los interurbanos y los cinco puentes del Biobío. Va toda calle con
          micros, más ancha mientras más recorridos la hacen en un mismo sentido. El centro va ampliado (la escala se
          achica hacia afuera) y su damero va aparte en un recuadro. Es un afiche A1 para imprimir.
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
            <strong>Micros urbanas</strong>: cada tubo gris es una calle principal, o calles paralelas que en el plano
            son una, y su ancho dice cuántos recorridos urbanos van por ella hacia el lado que más tiene (de 1 a 3, de
            4 a 9, de 10 a 19, de 20 a 29, 30 o más): la ida y la vuelta de una línea cuentan uno. Las líneas finas
            sin tubo son avenidas o rutas principales sin micros urbanas. Los nombres en cursiva son el de la calle.
          </li>
          <li>
            <strong>Interurbanos</strong>: van en el color de su línea en el visor, junto al tubo de la calle por
            donde pasan, y llevan sus códigos donde terminan.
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
            <strong>Lugares clave</strong>: donde terminan las micros, con el destino de sus letreros (Candelaria,
            Boca Sur, Los Fresnos, Km 10, Cerro Verde…), más el Mall Plaza Trébol, el aeropuerto Carriel Sur y
            Patagual. Cada uno va en el cruce de calles más cerca de donde está. El 201 a Santa Juana va por la Ruta
            de la Madera, por la orilla del Biobío. En gris y cursiva van otras referencias, como el terminal de
            buses de Collao o la Universidad de Concepción.
          </li>
          <li>
            <strong>Centro de Concepción</strong>: no es un punto. Es un área que cubre las calles del damero entre
            Los Carrera, Prat, Chacabuco y Paicaví, y cada tubo llega a ella por la calle por donde entra de verdad.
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
          Las {streets.length} calles con micros urbanas del plano, de más a menos recorridos. La cifra es la del
          tubo más ancho de la calle: cuántos recorridos van por ahí hacia el lado que más tiene. Las líneas son
          las que tienen al menos un recorrido por la calle, en algún sentido (la 10 junta la 10AN, la 10BO y las
          demás).
        </p>
        <DataTable columns={['Calle', { label: 'Por sentido', numeric: true }, 'Líneas']}>
          {streets.map((row) => (
            <tr key={row.name + row.note}>
              <td className="px-3 py-2">
                {row.name}
                {row.note && <div className="text-[12px] text-muted-foreground">{row.note}</div>}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{row.routes}</td>
              <td className="px-3 py-2 font-condensed text-[13px] font-bold leading-snug">{linesOf(row.codes).join(' · ')}</td>
            </tr>
          ))}
        </DataTable>
        <p className="text-[13px]">
          Interurbanos, dónde termina cada código:
        </p>
        <ul className="divide-y rounded-md border">
          {NETWORK_DIAGRAM.interurban.map((net) => (
            <li key={net.network} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
              <span className="flex flex-wrap gap-1">
                {net.codes.map((code) => (
                  <ServiceCode key={code}>{code}</ServiceCode>
                ))}
              </span>
              <span>{net.termini.map((t) => `${placeName(t.node)} (${t.codes.join(', ')})`).join(' · ')}</span>
            </li>
          ))}
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Método">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Primero las calles. Un modelo de cómo se mueven hoy los autos (la red de OpenStreetMap de autopistas a
            calles terciarias, la población de WorldPop y los destinos de OpenStreetMap, cada viaje por el camino más
            rápido) dice cuánto se usa cada calle. Las más usadas, las calles por donde pasan las micros, la vía del
            Biotrén, la costa y el río forman el esqueleto del plano.
          </li>
          <li>
            Una lupa agranda el centro (2,2 veces en la plaza de la Independencia, parejo hasta unos 4 km) y achica
            hacia afuera sin apretar ningún anillo; otra más chica (1,8 veces) abre el nudo de Talcahuano, Las
            Higueras y Hualpén. Las calles paralelas que en el dibujo quedarían pegadas, como una avenida de doble
            calzada, se juntan en una. Nunca se juntan calles de las dos orillas del Biobío: el río se cruza solo
            donde un puente lo cruza de verdad.
          </li>
          <li>
            El esqueleto pasa a una grilla de ocho direcciones con el método de Bast, Brosi y Storandt: cada calle va
            en horizontal, vertical o a 45 grados, sin cruces que no existen y con las calles en el mismo orden en
            cada cruce. Los lugares clave son cruces del esqueleto. Nada de esto se ubica a mano.
          </li>
          <li>
            Cada sentido de cada recorrido del GTFS se ajusta al esqueleto como un camino continuo, el más probable,
            como se hace con un GPS. Así cada tubo cuenta los recorridos que van por esa calle y cada cruce del río va
            por el puente que de verdad usa.
          </li>
          <li>
            El ancho cuenta, en cada sentido, los sentidos de recorrido que van por la calle, y vale el sentido que
            más tiene: una línea de ida y vuelta cuenta uno, igual que una que el GTFS trae como dos códigos de un solo
            sentido. Las pruebas del repositorio revisan los ángulos, que ningún rótulo tape a otro ni a una línea y
            que el plano esté al día con el GTFS.
          </li>
          <li>
            El plano sobre la ciudad junta los trazados del GTFS que van por la misma calle, cuenta cuántos
            recorridos urbanos hacen cada tramo en cada sentido y dibuja toda calle con micros, levemente
            enderezada. Una lupa centrada en la plaza de la Independencia agranda el centro sin cortar la ciudad; las
            calles de fondo, la costa y el río salen de OpenStreetMap. Su código: <code className="font-mono">src/lib/network-map-flow.ts</code> (calles y
            conteos), <code className="font-mono">src/data/network-map-layout.ts</code> (lupa y recuadro) y{' '}
            <code className="font-mono">src/brand/network-map.ts</code> (dibujo), con{' '}
            <code className="font-mono">npm run map:build</code>.
          </li>
          <li>
            El código vive en el repositorio: <code className="font-mono">scripts/diagram-layout/</code> (esqueleto, con{' '}
            <code className="font-mono">npm run diagram:layout</code>),{' '}
            <code className="font-mono">src/lib/network-diagram-match.ts</code> (ajuste de los recorridos),{' '}
            <code className="font-mono">src/lib/network-diagram-data.ts</code> (datos) y{' '}
            <code className="font-mono">src/brand/network-diagram.ts</code> (dibujo).{' '}
            <code className="font-mono">npm run diagram:build</code> regenera los datos y los archivos de los cuatro
            planos: el de la red y uno por medio, que salen del mismo esqueleto.
          </li>
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Lo que no muestra">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Por qué calles va cada micro dentro de un barrio: el esquemático muestra solo las calles principales (las
            demás están en el plano sobre la ciudad). Tampoco los colectivos.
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
          OpenStreetMap · calles, vía y estaciones del Biotrén, costa y río de los dos planos (© colaboradores de
          OpenStreetMap)
        </SourceLink>
        <SourceLink href="https://www.worldpop.org/">
          WorldPop · población a 100 m, para el modelo de autos del esqueleto
        </SourceLink>
        <SourceLink href="https://github.com/marcorojasb/conce.patagua.dev/tree/main/scripts/diagram-layout">
          Esqueleto del plano · scripts/diagram-layout/
        </SourceLink>
        <SourceLink href="https://github.com/marcorojasb/conce.patagua.dev/blob/main/src/data/network-map-layout.ts">
          Lupa y recuadro del plano sobre la ciudad · src/data/network-map-layout.ts
        </SourceLink>
      </Sources>
    </div>
  );
}
