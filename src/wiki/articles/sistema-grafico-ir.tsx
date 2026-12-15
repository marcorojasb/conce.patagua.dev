// Cuarta parte del manual de normas gráficas: «Ir», el modo del planificador
// que guía un viaje paso a paso con tu ubicación. Las muestras son la isla real
// (src/components/trip-guide-island.tsx) con viajes inventados, dentro de un
// contenedor `inert`: no se tocan ni piden la ubicación. Sin datos GTFS ni en
// vivo: las micros que vienen se muestran con la misma pieza de las islas
// (IslandPasses) y llegadas de ejemplo.

import type { ReactNode } from 'react';
import { IslandPasses, type IslandPass } from '@/components/stop-island';
import { GuideStrip, TripGuideIsland } from '@/components/trip-guide-island';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import type { GuideLeg, GuideStage, GuideTrip, TripGuide } from '@/lib/trip-guide';
import { INITIAL_LIVE_STATE, type LiveArrival } from '@/realtime/live-arrivals';
import { cn } from '@/lib/utils';
import { ArticleSummary, CollapsibleSection, FactStrip, KeyValueList, Section } from './_components';

const LINK = 'underline underline-offset-2';
const CAPTION = 'text-[12px] leading-snug text-muted-foreground';

const stop = (name: string) => ({ id: name, name, lat: -36.82, lng: -73.05 });

function leg(code: string, color: string, board: string, alight: string, patch: Partial<GuideLeg> = {}): GuideLeg {
  return {
    lines: [],
    code,
    color,
    mode: 'micro',
    destination: 'Higueras',
    routeIds: [],
    others: [],
    board: stop(board),
    alight: stop(alight),
    stops: 11,
    km: 6.5,
    departure: null,
    headwayMin: 9.6,
    ...patch,
  };
}

// Un viaje inventado: a pie al paradero, la 30Q hasta Plaza Perú, la 41C desde ahí mismo y a pie a B.
const TRIP: GuideTrip = {
  key: 'ejemplo',
  a: { lat: -36.8, lng: -73.06 },
  b: { lat: -36.83, lng: -73.03 },
  legs: [
    leg('30Q', '#0d7215', 'Colón esq. Chacabuco', 'Plaza Perú', { others: [{ code: '31K', color: '#1f5fae' }] }),
    leg('41C', '#b3261e', 'Plaza Perú', 'Av. Collao esq. Maipú', { stops: 6, km: 2.4, destination: 'Collao' }),
  ],
  walks: [320, 0, 150],
  minutes: [5, 4, 18, 6, 9, 2],
};
const STAGES: GuideStage[] = [
  { kind: 'walk', leg: 0, meters: 320 },
  { kind: 'wait', leg: 0 },
  { kind: 'ride', leg: 0 },
  { kind: 'wait', leg: 1 },
  { kind: 'ride', leg: 1 },
  { kind: 'walk', leg: 2, meters: 150 },
];

function guideAt(stage: number, patch: Partial<TripGuide> = {}): TripGuide {
  return {
    trip: TRIP,
    stages: STAGES,
    stage,
    since: 0,
    phase: 'going',
    metersLeft: null,
    stopsLeft: null,
    warned: false,
    manual: false,
    locationError: null,
    ...patch,
  };
}

// Sin datos en vivo: la isla muestra cada cuánto pasa la micro (como sin red).
const NO_LIVE: LiveArrivalsSnapshot = { stopId: null, stopCode: null, state: INITIAL_LIVE_STATE, loading: false };

function arrival(route: string, minutes: number): LiveArrival {
  return {
    route,
    direction: null,
    arrivalAt: minutes * 60_000,
    timeLabel: null,
    distanceM: null,
    plate: `EJ${route}${minutes}`,
    tripId: null,
    departsAt: null,
    position: null,
    realtime: true,
    universalAccess: false,
    electric: false,
    seenAt: 0,
  };
}

const PASSES: IslandPass[] = [
  { code: '30Q', color: '#0d7215', arrival: arrival('30Q', 2), minutes: 2, departure: null, universal: false, electric: false },
  { code: '31K', color: '#1f5fae', arrival: arrival('31K', 7), minutes: 7, departure: null, universal: true, electric: false },
];

const STRIP_SAMPLES = [
  { stage: 0, label: 'A pie', metersLeft: 120 },
  { stage: 2, label: 'Arriba de la 30Q', metersLeft: 3_000 },
  { stage: 4, label: 'Arriba de la 41C', metersLeft: 600 },
];

/** Una isla de muestra con su nombre y su regla; no se toca. */
function Stage({ name, rule, children, dark = false }: { name: string; rule: ReactNode; children: ReactNode; dark?: boolean }) {
  return (
    <figure className="overflow-hidden rounded-md border">
      <div inert className={cn('flex min-h-24 items-start justify-center px-3 py-4', dark ? 'bg-muted' : 'bg-[hsl(var(--muted)/0.6)]')}>
        {children}
      </div>
      <figcaption className="border-t bg-muted/40 px-3 py-2 text-[12px] leading-snug">
        <span className="font-medium text-foreground">{name}.</span> <span className="text-muted-foreground">{rule}</span>
      </figcaption>
    </figure>
  );
}

export default function SistemaGraficoIr() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <FactStrip
        items={[
          { label: 'Etapas', value: 'camina, espera, arriba, bájate' },
          { label: 'Isla', value: '320 px de ancho' },
          { label: 'Aviso', value: 'una vez por bajada' },
          { label: 'Datos', value: 'solo en el teléfono' },
        ]}
        snapshot="15 dic 2026"
      />

      <ArticleSummary
        bullets={[
          <>
            Cuarta parte del manual de normas gráficas (las otras son{' '}
            <a href="/wiki/sistema-grafico" className={LINK}>
              Sistema gráfico del visor
            </a>
            ,{' '}
            <a href="/wiki/sistema-grafico-interfaz" className={LINK}>
              la interfaz
            </a>{' '}
            y{' '}
            <a href="/wiki/sistema-grafico-piezas" className={LINK}>
              las piezas para compartir
            </a>
            ): cómo se ve y cómo habla «Ir», el modo del planificador que guía un viaje paso a paso.
          </>,
          <>Una instrucción a la vez y en grande, lo que falta en cifras y el viaje entero en una tira.</>,
          <>Las muestras son la isla real del visor con un viaje inventado.</>,
        ]}
      />

      <Section title="Principios">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Una instrucción a la vez: un verbo y un lugar («Camina a Plaza Perú»). Nunca dos pasos en la misma frase: el que
            sigue aparece al terminar este.
          </li>
          <li>Lo que falta va en cifras, nunca en una oración: metros y minutos a pie, paradas y metros arriba.</li>
          <li>
            Lo que viene se ve antes de llegar al paradero: las micros de tu tramo con sus minutos en vivo, y atenuada la que
            pasa antes de que llegues.
          </li>
          <li>La isla se invierte solo cuando hay que actuar (bajarse, llegar): es lo único que se invierte sobre el mapa.</li>
          <li>Sin ubicación también sirve: la isla queda igual y las flechas cambian de etapa a mano.</li>
          <li>El viaje y tu ubicación viven en la memoria del teléfono: ni en el enlace ni en un servidor.</li>
        </ul>
      </Section>

      <Section title="Anatomía de la isla">
        <Stage
          name="Camina"
          rule="La primera etapa de un viaje que parte a pie: la isla real con el viaje de ejemplo y sin datos en vivo."
        >
          <TripGuideIsland guide={guideAt(0, { metersLeft: 184 })} live={NO_LIVE} />
        </Stage>
        <ol className="ml-5 list-decimal space-y-1">
          <li>El pictograma de la etapa: el peatón, el paradero, el medio del tramo (micro o Biotrén) o la B del destino.</li>
          <li>
            La instrucción, en 15 px («destacado») y seminegrita. El nombre del lugar pasa de renglón: nunca se corta con «…».
          </li>
          <li>
            Lo que falta, en 12 px: a pie, «180 m · 3 min»; arriba, la insignia del tramo y «faltan 4 paradas · 1,2 km».
          </li>
          <li>
            Caminando al paradero o esperando en él, las micros de tu tramo que vienen, con la pieza de las islas; sin datos en
            vivo, la salida con horario («sale 08:42») o cada cuánto pasa («cada ~10 min»), con el pictograma del horario.
          </li>
          <li>
            El estado de la ubicación, solo cuando no sirve para contar: «Buscando tu ubicación», «Ubicación imprecisa», «Fuera
            del recorrido».
          </li>
          <li>Abajo, la tira del viaje entre ‹ y ›, que cambian de etapa a mano; arriba a la derecha, × «Terminar».</li>
        </ol>
        <p>
          Mide lo mismo que las otras islas sobre el mapa (hasta 320 px, y en el teléfono el ancho menos la columna de
          botones) y va primera en esa columna. Tocarla centra el mapa en ti.
        </p>
      </Section>

      <Section title="Las etapas">
        <div className="grid gap-3 lg:grid-cols-2">
          <Stage name="Espera" rule="En el paradero: con qué subes, en insignias, y las que hacen el mismo tramo después de «o».">
            <TripGuideIsland guide={guideAt(1)} live={NO_LIVE} />
          </Stage>
          <Stage
            name="Las micros que vienen"
            rule="En verde, los minutos en vivo; atenuada y con «no la alcanzas» para el lector de pantalla, la que pasa antes de que llegues."
          >
            <span className="surface-control w-[min(20rem,100%)] px-3 py-2">
              <IslandPasses passes={PASSES} stale={false} reachMin={3} />
            </span>
          </Stage>
          <Stage name="Arriba" rule="Bajas en: el lugar en el título; las paradas y los metros que quedan, junto a la insignia.">
            <TripGuideIsland guide={guideAt(2, { stopsLeft: 4, metersLeft: 1_234 })} live={NO_LIVE} />
          </Stage>
          <Stage
            name="Bájate"
            rule="Con la bajada como próxima parada o a 300 m o menos: invertida, una vibración y un aviso para el lector de pantalla."
          >
            <TripGuideIsland guide={guideAt(2, { phase: 'near', stopsLeft: 1, metersLeft: 180, warned: true })} live={NO_LIVE} />
          </Stage>
          <Stage name="Llegaste" rule="Diez segundos, invertida, con lo que sigue debajo; después pasa sola a la etapa siguiente.">
            <TripGuideIsland guide={guideAt(2, { phase: 'arrived', stopsLeft: 0, metersLeft: 0, warned: true })} live={NO_LIVE} />
          </Stage>
          <Stage name="Llegaste a B" rule="El fin del viaje, con la B en su color de destino; se apaga sola a los diez segundos.">
            <TripGuideIsland guide={guideAt(5, { phase: 'done', metersLeft: 0 })} live={NO_LIVE} />
          </Stage>
          <Stage name="Sin ubicación" rule="La etapa no cambia: lo que falta sale del pase, y el estado de la ubicación va al final, en 11 px.">
            <TripGuideIsland guide={guideAt(2, { phase: 'no-location', locationError: 'denied' })} live={NO_LIVE} />
          </Stage>
        </div>
      </Section>

      <Section title="La tira del viaje">
        <p>
          Es la barra de la opción en chico: a pie en puntos, la espera en gris y cada micro en el color de su insignia, cada
          etapa tan larga como sus minutos (iguales si no hay minutos medidos). Lo hecho queda al 35 %, y un anillo marca
          dónde vas, como el de subir y bajar del pase.
        </p>
        <div inert className="space-y-2 rounded-md border bg-card px-3 py-3">
          {STRIP_SAMPLES.map(({ stage, label, metersLeft }) => (
            <div key={stage} className="flex items-center gap-3">
              <span className={cn(CAPTION, 'w-24 shrink-0')}>{label}</span>
              <GuideStrip guide={guideAt(stage, { metersLeft })} />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Redacción">
        <p>En tú y en presente, con el nombre del paradero como en su ficha. Nunca «Toca…» ni cómo se calcula.</p>
        <KeyValueList
          items={[
            ['A pie', '«Camina a Colón esq. Chacabuco», al final «Camina a B»'],
            ['En el paradero', '«Espera en Colón esq. Chacabuco»'],
            ['Arriba', '«Bajas en Plaza Perú»; cerca, «Bájate en la próxima» o «Bajas en 2 paradas»'],
            ['Al llegar', '«Llegaste a Plaza Perú» y debajo lo que sigue: «Sube en Plaza Perú», «Camina a B» o «Fin del viaje»'],
            ['Biotrén', '«Camina a la estación Concepción»'],
          ]}
        />
      </Section>

      <Section title="Color, sonido y movimiento">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            En camino, la superficie de las islas. Invertida (el fondo en el color del texto) al acercarse la bajada, al llegar
            y en B: el momento de actuar se ve de lejos sin un color nuevo.
          </li>
          <li>El verde es solo lo en vivo; las insignias van en su color, y A y B en los de origen y destino.</li>
          <li>
            Una vibración y un aviso para el lector de pantalla por bajada, nunca más. El cambio de etapa se anuncia sin
            interrumpir, por etapa, parada o minuto a pie, nunca por metro.
          </li>
          <li>Entra con el mismo fundido de las islas; con movimiento reducido, sin él.</li>
        </ul>
      </Section>

      <Section title="En el planificador y en el mapa">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            «Ir» es el botón relleno del pase, la acción que completa el planificador, junto a «Por calles». En camino pasa a
            «Terminar», con borde. Reemplaza a «Seguir» y «Avisarme», que hacían partes de lo mismo.
          </li>
          <li>Mientras guía, el pase marca la etapa de ahora con el fondo de lo elegido y deja lo hecho a media tinta.</li>
          <li>
            En el teléfono el planificador se cierra y queda el mapa, que te sigue con el viaje dibujado; en el computador, el
            mapa encuadra el viaje entero.
          </li>
          <li>
            Un paradero en vivo a la vez: el de la ficha abierta, la subida de «Ir», el paradero seguido y el de Cerca de ti, en
            ese orden.
          </li>
          <li>Se apaga sola a las 2 horas, con el aviso «Ir otra vez», que vuelve a la etapa en que ibas.</li>
        </ul>
      </Section>

      <CollapsibleSection title="En el código" printable={false}>
        <KeyValueList
          items={[
            ['Etapas y ubicación', <code className="font-mono">src/lib/trip-guide.ts</code>],
            ['Viaje de una opción', <code className="font-mono">src/lib/guide-trip.ts</code>],
            ['Paradas que quedan', <code className="font-mono">src/lib/ride-progress.ts</code>],
            ['Isla', <code className="font-mono">src/components/trip-guide-island.tsx</code>],
            ['Prueba en el navegador', <code className="font-mono">scripts/smoke-services-browser.ts (N15c)</code>],
          ]}
        />
      </CollapsibleSection>
    </div>
  );
}
