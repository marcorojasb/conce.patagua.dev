// Tercera parte del manual de normas gráficas: las piezas para compartir en
// redes (una por línea, una por paradero, el aviso, las del GPS: desvío y
// taco, y el video de un rato del día). Las muestras se dibujan con el mismo
// código que las arma (src/brand/share-card.ts y src/brand/day-video.ts), con
// datos de ejemplo: sin datos GTFS. El mapa de la pieza de línea usa la
// geografía de OpenStreetMap de las piezas reales
// (src/data/share-geography.generated.ts); el de calles del desvío y el taco y
// el del video van sin su mapa base, que dibuja MapLibre fuera del navegador
// (scripts/rrss).

import { useEffect, useRef, type ReactNode } from 'react';
import {
  DAY_VIDEO_HEIGHT,
  DAY_VIDEO_RAIL,
  DAY_VIDEO_WIDTH,
  dayVideoCameras,
  dayVideoLayout,
  paintDayVideoFrame,
  placeDayVideoLabels,
  type DayVideoFrame,
} from '@/brand/day-video';
import {
  LINK_PREVIEW_HEIGHT,
  LINK_PREVIEW_MARGIN,
  LINK_PREVIEW_SIZE,
  loadShareFonts,
  paintLinkPreview,
  paintShareCard,
  SHARE_TAGLINE,
  SHARE_FORMATS,
  SHARE_MAP_COLORS,
  SHARE_MIN_TEXT,
  SHARE_WIDTH,
  shareCardAlt,
  type DetourShareCard,
  type LineShareCard,
  type NoticeShareCard,
  type ShareCard,
  type ShareFormat,
  type StopShareCard,
  type TacoShareCard,
} from '@/brand/share-card';
import { shareMapProjector } from '@/brand/share-map';
import { SHARE_GEOGRAPHY } from '@/data/share-geography.generated';
import { cn } from '@/lib/utils';
import { ArticleSummary, CollapsibleSection, FactStrip, KeyValueList, Section } from './_components';

const LINK = 'underline underline-offset-2';
const CAPTION = 'text-[12px] leading-snug text-muted-foreground';
/** Tinta al 14 %: la pieza es siempre blanca, en los dos temas. */
const SAFE_ZONE = 'rgb(9 9 11 / 0.14)';

// Línea inventada («EJ») con un trazado esquemático sobre el mapa de verdad: el recorrido no existe.
const EXAMPLE_PATH = Array.from({ length: 48 }, (_, i) => {
  const t = i / 47;
  return [-36.84 + 0.07 * t, -73.07 + 0.05 * t + 0.012 * Math.sin(t * 9)] as const;
});

const EXAMPLE_LINE: LineShareCard = {
  kind: 'linea',
  line: { code: 'EJ', color: '#6d28d9', livery: ['Línea de', 'ejemplo'] },
  name: 'Recorrido de ejemplo',
  directions: [
    { code: 'EJ1', headsign: 'Terminal de ejemplo' },
    { code: 'EJ2', headsign: 'Plaza de ejemplo' },
  ],
  path: EXAMPLE_PATH,
  ends: ['Plaza de ejemplo', 'Terminal de ejemplo'],
  geography: SHARE_GEOGRAPHY,
  facts: [
    { label: 'Tarifa adulto', value: '$580' },
    { label: 'Paraderos', value: '64' },
    { label: 'Largo', value: '21,3 km' },
  ],
  link: 'conce.patagua.dev/?ruta=EJ',
  source: 'datos de ejemplo. En una pieza real: GTFS de Transapp y su fecha.',
};

const EXAMPLE_NOTICE: NoticeShareCard = {
  kind: 'aviso',
  date: '5 dic 2026',
  lines: [
    { code: 'EJ1', color: '#6d28d9' },
    { code: 'EJ2', color: '#6d28d9' },
    { code: 'EJ3', color: '#0f766e' },
  ],
  title: 'Desvío de ejemplo por obras en el centro',
  body: 'Este es un aviso de ejemplo. Dice en una o dos frases qué cambia para quien viaja: por qué calles pasa la micro y qué paraderos no atiende.\nSi hay más detalle, va en el enlace.',
  when: 'Desde el lunes 7 hasta el viernes 11 de diciembre',
  link: 'conce.patagua.dev/wiki',
  source: 'datos de ejemplo. En una pieza real: quién lo anunció (DTPR, Seremitt, operador o EFE) y cuándo.',
};

// Paradero inventado: su QR lleva a esta página, no a un paradero que no existe.
const EXAMPLE_STOP: StopShareCard = {
  kind: 'paradero',
  code: '00000',
  name: 'Avenida de ejemplo esq. Calle de ejemplo',
  lines: [
    { code: 'EJ1', color: '#6d28d9', destination: 'Terminal de ejemplo' },
    { code: 'EJ3', color: '#0f766e', destination: 'Plaza de ejemplo' },
    { code: 'EJ5', color: '#b45309', destination: 'Costanera de ejemplo' },
    { code: 'EJ8', color: '#be123c', ends: true },
  ],
  link: 'conce.patagua.dev/wiki/sistema-grafico-piezas',
  source: 'datos de ejemplo. En una pieza real: GTFS de Transapp y su fecha.',
};

// Desvío inventado, dibujado sobre la tierra lisa: dejan la avenida, van por otra calle y vuelven.
const EXAMPLE_DETOUR: DetourShareCard = {
  kind: 'desvio',
  date: '12 dic 2026',
  lines: [
    { code: 'EJ1', color: '#6d28d9' },
    { code: 'EJ3', color: '#0f766e' },
  ],
  title: 'No pasan por 3 paraderos de Avenida de ejemplo',
  when: 'Desde las 07:06',
  body: ['Van por Calle de ejemplo.', 'Dejan el recorrido después de Avenida de ejemplo esq. Calle Uno y lo retoman en Avenida de ejemplo esq. Calle Cuatro.'],
  drawing: {
    route: [
      [
        [-36.8262, -73.0558],
        [-36.8275, -73.052],
      ],
      [
        [-36.8305, -73.043],
        [-36.8316, -73.0398],
      ],
    ],
    skipped: [
      [
        [-36.8275, -73.052],
        [-36.8305, -73.043],
      ],
    ],
    streets: [
      [
        [-36.8275, -73.052],
        [-36.8258, -73.0474],
        [-36.8288, -73.0425],
        [-36.8305, -73.043],
      ],
    ],
    stops: [
      [-36.8282, -73.0499],
      [-36.829, -73.0475],
      [-36.8298, -73.0452],
    ],
    ends: [
      [-36.8275, -73.052],
      [-36.8305, -73.043],
    ],
  },
  link: 'conce.patagua.dev',
  source: 'datos de ejemplo',
};

// Taco inventado: un trecho recto con sus cuatro paraderos.
const EXAMPLE_TACO_STOPS = [
  [-36.8088, -73.0514],
  [-36.8111, -73.05],
  [-36.8133, -73.0486],
  [-36.8156, -73.0471],
] as const;
const EXAMPLE_TACO: TacoShareCard = {
  kind: 'taco',
  date: '12 dic 2026',
  lines: [
    { code: 'EJ1', color: '#6d28d9' },
    { code: 'EJ5', color: '#b45309' },
  ],
  title: 'Avenida de ejemplo, de Calle Uno a Calle Cuatro',
  kmh: 7,
  typicalKmh: 19,
  since: 'desde las 07:46',
  body: ['Recorrer sus 815 m toma 7 min en vez de 3.'],
  drawing: { trecho: EXAMPLE_TACO_STOPS, stops: EXAMPLE_TACO_STOPS },
  link: 'conce.patagua.dev',
  source: 'datos de ejemplo',
};

// Un rato inventado para el video: tres recorridos de ejemplo con micros repartidas por ellos.
const EXAMPLE_VIDEO_PATHS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  EXAMPLE_PATH,
  Array.from({ length: 40 }, (_, i) => {
    const t = i / 39;
    return [-36.93 + 0.13 * t, -73.035 - 0.015 * Math.sin(t * 4)] as const;
  }),
  Array.from({ length: 40 }, (_, i) => {
    const t = i / 39;
    return [-36.815 - 0.006 * Math.sin(t * 5), -73.14 + 0.15 * t] as const;
  }),
];
// La curva de un sábado por la mañana, cada 15 min desde las 05:30: sale lento, sube rápido y sigue subiendo.
const EXAMPLE_VIDEO_SERIES = Array.from({ length: 31 }, (_, i) => ({
  t: i * 900,
  micros: Math.round(i < 2 ? 3 + i * 20 : i < 10 ? 43 + (i - 2) * 47 : 420 + (i - 10) * 12),
}));
const EXAMPLE_VIDEO_NOW = 17;
const VIDEO_LAYOUT = dayVideoLayout();

/** Un cuadro del video a tamaño real, con datos de ejemplo y sin el mapa base, y las franjas que tapa la app. */
function DayVideoPreview() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { top, bottom } = SHARE_FORMATS.historia;
  useEffect(() => {
    let cancelled = false;
    void loadShareFonts().then(() => {
      const ctx = ref.current?.getContext('2d');
      if (cancelled || !ctx) return;
      const { far } = dayVideoCameras(EXAMPLE_VIDEO_PATHS.flat(), VIDEO_LAYOUT);
      const project = shareMapProjector(far);
      // Una micro cada cuatro puntos del trazado, con su rastro hasta tres puntos atrás.
      const dots = EXAMPLE_VIDEO_PATHS.flatMap((path) =>
        path.flatMap((point, i) => {
          if (i % 4 !== 3) return [];
          const [x, y] = project(point);
          return [{ x, y, trail: path.slice(i - 3, i + 1).map((p) => project(p)) }];
        }),
      );
      const now = EXAMPLE_VIDEO_SERIES[EXAMPLE_VIDEO_NOW];
      const frame: DayVideoFrame = {
        title: 'Un sábado por la mañana',
        day: 'Sábado 12 dic 2026',
        clock: '09:45',
        micros: now.micros,
        phrase: 'De 06:00 a 08:00 se sumaron 377 micros, una cada 19 segundos.',
        series: EXAMPLE_VIDEO_SERIES,
        now: now.t,
        dots,
        labels: placeDayVideoLabels(ctx, SHARE_GEOGRAPHY.places, project, VIDEO_LAYOUT),
        source: 'datos de ejemplo',
        link: 'conce.patagua.dev',
      };
      paintDayVideoFrame(ctx, frame, null, VIDEO_LAYOUT);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div className="relative w-full max-w-[17rem] print:max-w-[12rem]">
      <canvas
        ref={ref}
        width={DAY_VIDEO_WIDTH}
        height={DAY_VIDEO_HEIGHT}
        role="img"
        aria-label="Un cuadro del video de ejemplo: arriba, la hora y cuántas micros hay en la calle; al medio, el mapa con las micros como cuadrados verdes; abajo, una frase, la curva del rato y la fuente."
        className="h-auto w-full rounded-md border bg-white"
      />
      <div
        aria-hidden
        className="absolute inset-x-px top-px rounded-t-md"
        style={{ height: `${(top / DAY_VIDEO_HEIGHT) * 100}%`, background: SAFE_ZONE }}
      />
      <div
        aria-hidden
        className="absolute inset-x-px bottom-px rounded-b-md"
        style={{ height: `${(bottom / DAY_VIDEO_HEIGHT) * 100}%`, background: SAFE_ZONE }}
      />
      <div
        aria-hidden
        className="absolute right-px"
        style={{
          top: `${(VIDEO_LAYOUT.bottomPanel / DAY_VIDEO_HEIGHT) * 100}%`,
          bottom: `${(bottom / DAY_VIDEO_HEIGHT) * 100}%`,
          width: `${(DAY_VIDEO_RAIL / DAY_VIDEO_WIDTH) * 100}%`,
          background: SAFE_ZONE,
        }}
      />
    </div>
  );
}

/** Muestras de los colores y trazos del mapa de la pieza. */
function MapRules() {
  const rows: Array<[string, ReactNode, string]> = [
    ['Tierra', <span className="block h-4 w-8 rounded-sm border" style={{ background: SHARE_MAP_COLORS.land }} />, 'El fondo del recuadro.'],
    [
      'Agua',
      <span className="block h-4 w-8 rounded-sm" style={{ background: SHARE_MAP_COLORS.water }} />,
      'Mar, lagunas y ríos: los anchos con su orilla, los demás como una línea.',
    ],
    [
      'Límite comunal',
      <span className="block h-0 w-8 border-t-2 border-dashed" style={{ borderColor: SHARE_MAP_COLORS.boundary }} />,
      'Punteado y gris; el agua lo tapa donde sigue un río.',
    ],
    [
      'Lugares',
      <span className="text-[13px] font-semibold" style={{ color: SHARE_MAP_COLORS.place }}>
        Penco
      </span>,
      'Ciudades y localidades; los barrios, solo si el recuadro muestra menos de 16 km.',
    ],
    [
      'Aguas',
      <span className="text-[13px] italic" style={{ color: SHARE_MAP_COLORS.waterLabel }}>
        Río Biobío
      </span>,
      'Bahías y el río que más se ve, si queda lugar.',
    ],
  ];
  return (
    <div className="space-y-2">
      <p>
        Los nombres no tapan la línea ni a otro nombre: cada uno prueba varios lugares alrededor de su punto y, si no
        cabe en ninguno, no va. Un lugar que ya nombra un extremo no se repite.
      </p>
      <ul className="divide-y border-y">
        {rows.map(([name, swatch, rule]) => (
          <li key={name} className="grid grid-cols-[7rem_4rem_minmax(0,1fr)] items-center gap-3 py-2 text-[13px]">
            <span className="font-medium">{name}</span>
            <span aria-hidden>{swatch}</span>
            <span className="text-muted-foreground">{rule}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** La pieza dibujada a tamaño real en un lienzo, mostrada al ancho de la columna. */
function SharePreview({ card, format = 'feed', className }: { card: ShareCard; format?: ShareFormat; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { height } = SHARE_FORMATS[format];
  useEffect(() => {
    let cancelled = false;
    void loadShareFonts().then(() => {
      const ctx = ref.current?.getContext('2d');
      if (!cancelled && ctx) paintShareCard(ctx, card, format);
    });
    return () => {
      cancelled = true;
    };
  }, [card, format]);
  return (
    <canvas
      ref={ref}
      width={SHARE_WIDTH}
      height={height}
      role="img"
      aria-label={shareCardAlt(card)}
      className={cn('h-auto w-full rounded-md border bg-white', className)}
    />
  );
}

/** La vista previa del enlace de una línea (og:image), al ancho de la columna. */
function LinkPreview({ card }: { card: LineShareCard }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    void loadShareFonts().then(() => {
      const ctx = ref.current?.getContext('2d');
      if (!cancelled && ctx) paintLinkPreview(ctx, card);
    });
    return () => {
      cancelled = true;
    };
  }, [card]);
  return (
    <canvas
      ref={ref}
      width={LINK_PREVIEW_SIZE.width}
      height={LINK_PREVIEW_SIZE.height}
      role="img"
      aria-label={`Vista previa del enlace de la línea ${card.line.code}, ${card.name}, con su trazado sobre el mapa.`}
      className="h-auto w-full rounded-md border bg-white"
    />
  );
}

/** Historia con las franjas que tapa la app (nombre de la cuenta arriba, responder abajo). */
function StoryPreview({ card }: { card: ShareCard }) {
  const { height, top, bottom } = SHARE_FORMATS.historia;
  return (
    // En el PDF, las tres en una fila (a 15rem pasaban a dos filas y dejaban
    // «Texto alternativo» solo en la última página).
    <div className="relative w-full max-w-[15rem] print:max-w-[12rem]">
      <SharePreview card={card} format="historia" />
      <div
        aria-hidden
        className="absolute inset-x-px top-px rounded-t-md"
        style={{ height: `${(top / height) * 100}%`, background: SAFE_ZONE }}
      />
      <div
        aria-hidden
        className="absolute inset-x-px bottom-px rounded-b-md"
        style={{ height: `${(bottom / height) * 100}%`, background: SAFE_ZONE }}
      />
    </div>
  );
}

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps the manual's order and copy review coherent.
export default function SistemaGraficoPiezas() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <FactStrip
        items={[
          { label: 'Formatos', value: '4:5, 9:16 y 1,91:1' },
          { label: 'Ancho', value: `${SHARE_WIDTH} px` },
          { label: 'Texto mínimo', value: `${SHARE_MIN_TEXT} px` },
          { label: 'Siempre', value: 'marca, «Visor ciudadano» y fuente' },
        ]}
        snapshot="14 dic 2026"
      />

      <ArticleSummary
        bullets={[
          <>
            Tercera parte del manual de normas gráficas (la primera es{' '}
            <a href="/wiki/sistema-grafico" className={LINK}>
              Sistema gráfico del visor
            </a>{' '}
            y la segunda{' '}
            <a href="/wiki/sistema-grafico-interfaz" className={LINK}>
              Sistema gráfico · interfaz
            </a>
            ): las piezas para publicar en redes, una por línea, otra por paradero, otra para avisos, dos para lo
            que ve el GPS (un desvío y un taco) y un video de un rato del día, y la vista previa que muestran las
            redes al pegar el enlace de un recorrido.
          </>,
          <>
            Están hechas para que nadie las confunda con un aviso oficial: llevan la marca del visor, dicen
            «Visor ciudadano» y citan la fuente.
          </>,
          <>
            Se dibujan con código (<code className="font-mono">src/brand/share-card.ts</code> y, el video,{' '}
            <code className="font-mono">src/brand/day-video.ts</code>), así la letra, los colores y los márgenes salen
            siempre iguales. Las de esta página llevan datos inventados.
          </>,
        ]}
      />

      <Section title="Reglas">
        <p>Toda pieza:</p>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Lleva arriba el logotipo corto y «{SHARE_TAGLINE}», y abajo la fuente. El código no dibuja una pieza
            sin fuente.
          </li>
          <li>
            Va sobre papel blanco, con tinta y el color de la línea como en el visor (la insignia, con texto blanco o
            negro según el fondo). El turquesa queda solo en el isotipo.
          </li>
          <li>
            Usa Inter; para el código y el nombre de una línea, Roboto Condensed, la letra de la insignia, y para el
            código de un paradero, JetBrains Mono. Nada bajo {SHARE_MIN_TEXT} px en el lienzo de{' '}
            {SHARE_WIDTH}: unos 11 px cuando un teléfono la muestra a 360 px de ancho.
          </li>
          <li>
            Corta con «…» el texto que no cabe; nunca lo achica. Un aviso largo se resume y lleva el enlace. En las del
            GPS, el título va siempre entero y las frases de abajo, enteras o no van.
          </li>
          <li>Se publica con su texto alternativo (abajo, cómo se arma).</li>
        </ul>
        <p>Ninguna pieza:</p>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Usa logos, colores ni letra del Gobierno, del MTT, de la DTPR, de Red, de EFE ni de los operadores, ni la
            franja azul y roja de las piezas de gobierno.
          </li>
          <li>
            Imita un letrero de paradero, una señal vial o el triángulo de advertencia. Un aviso del visor informa; no
            ordena.
          </li>
          <li>
            Anuncia algo que no publicó antes una fuente primaria. Si el dato es del visor (programa del GTFS,
            estimación, GPS), la fuente lo dice con esas palabras.
          </li>
          <li>Marca como accesible o eléctrica una micro estimada: como en el visor, eso solo sale de la fuente en vivo.</li>
        </ul>
      </Section>

      <Section title="Pieza de una línea">
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <figure className="space-y-1.5">
            <SharePreview card={EXAMPLE_LINE} />
            <figcaption className={CAPTION}>Publicación 4:5 con datos de ejemplo.</figcaption>
          </figure>
          <ol className="ml-5 list-decimal space-y-1.5">
            <li>Arriba, el logotipo corto a color y «{SHARE_TAGLINE}».</li>
            <li>
              El bloque de la línea, sobre el color de la insignia del visor: arriba, la insignia «como en la micro»,
              con el código en Roboto Condensed 700 a 120 px y a su lado el nombre de la línea en los renglones con
              que va pintado (500, 52 px); debajo, el nombre del recorrido.
            </li>
            <li>Un renglón por sentido, con su insignia y «a Santa Juana»: la «a» en 400 y gris, el destino en 600.</li>
            <li>
              El trazado de un sentido sobre un mapa mínimo para ubicarlo, no para orientarse calle a calle: tierra,
              mar, lagunas y ríos con los colores del mapa base claro, límites comunales punteados y algunos nombres
              de lugares. Los extremos llevan el nombre de los letreros, en tinta; los lugares, en gris, y las aguas,
              en cursiva.
            </li>
            <li>
              Hasta tres cifras que no cambian con el día: tarifa adulto, paraderos y largo. El horario y la
              frecuencia no van, porque dependen del día y del programa del GTFS, y una imagen en redes dura más.
            </li>
            <li>Al pie, el enlace al recorrido en el visor y la fuente de cada dato, con «mapa © OpenStreetMap».</li>
          </ol>
        </div>
        <MapRules />
        <p>
          En el visor, el botón «Compartir» de la ficha de cada recorrido ofrece primero el enlace y después arma esta
          pieza con sus datos reales, en publicación o historia, con el texto alternativo listo para copiar.
        </p>
      </Section>

      <Section title="Vista previa del enlace">
        <figure className="space-y-1.5">
          <LinkPreview card={EXAMPLE_LINE} />
          <figcaption className={CAPTION}>
            Vista previa 1,91:1 con datos de ejemplo, como la muestran WhatsApp, Telegram, Facebook o X.
          </figcaption>
        </figure>
        <p>
          Al pegar el enlace de un recorrido (<code className="font-mono">conce.patagua.dev/?route=201</code>), las
          redes arman una tarjeta con el título, la descripción y la imagen que trae el HTML. La imagen es la pieza de
          la línea apaisada:
        </p>
        <ol className="ml-5 list-decimal space-y-1.5">
          <li>Arriba a la izquierda, el logotipo corto y «{SHARE_TAGLINE}».</li>
          <li>
            Debajo, el bloque de la línea: arriba la insignia «como en la micro» (el código a 96 px y el nombre de la
            línea a su lado, a 40 px) y abajo el nombre del recorrido, en los renglones que quepan.
          </li>
          <li>
            A la derecha, el mapa casi cuadrado, con las mismas reglas de la pieza. Si con el trazado al centro el
            recuadro se saldría del mapa, el encuadre se corre hacia adentro sin cortar el trazado.
          </li>
          <li>Abajo, a todo el ancho, la fuente de lo que se ve: el trazado y el mapa.</li>
        </ol>
        <p>
          No lleva enlace, porque la vista previa ya es el enlace, ni sentidos ni cifras: esos van en el texto de la
          tarjeta («30Q hacia Penco Chico; 30E hacia Higueras. Tarifa adulto: $580 · Paraderos: 64 · Largo: 31,2
          km.»), que las redes escriben con su letra.
        </p>
      </Section>

      <Section title="Aviso">
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <figure className="space-y-1.5">
            <SharePreview card={EXAMPLE_NOTICE} />
            <figcaption className={CAPTION}>Publicación 4:5 con datos de ejemplo.</figcaption>
          </figure>
          <ol className="ml-5 list-decimal space-y-1.5">
            <li>Logotipo y «{SHARE_TAGLINE}», como en toda pieza.</li>
            <li>«Aviso» y la fecha en que se publica.</li>
            <li>Las líneas afectadas, con sus insignias.</li>
            <li>El título: qué pasa, en una frase. Hasta cuatro renglones a 76 px.</li>
            <li>El cuerpo, en párrafos cortos. Lo que no cabe se corta con «…».</li>
            <li>La vigencia, con el pictograma «horario».</li>
            <li>Al pie, el enlace con el detalle y la fuente: quién lo anunció y cuándo.</li>
          </ol>
        </div>
        <p>
          Para armar uno, el{' '}
          <a href="/wiki/editor-de-avisos" className={LINK}>
            editor de avisos
          </a>{' '}
          lo dibuja mientras se llena y lo descarga en PNG, con su texto alternativo.
        </p>
      </Section>

      <Section title="Desvío y taco del GPS">
        <p>
          Dos piezas cuentan lo que ve el GPS de las micros, haya o no un aviso oficial: un desvío (paraderos por donde
          las micros dejaron de pasar) y un taco fuera de lo común (un trecho donde van mucho más lento que lo común a
          esa hora). Salen de los mismos datos que los avisos del visor y llevan un mapa de calles.
        </p>
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <figure className="space-y-1.5">
            <SharePreview card={EXAMPLE_DETOUR} format="historia" />
            <figcaption className={CAPTION}>Desvío en historia 9:16, con datos de ejemplo y sin el mapa base.</figcaption>
          </figure>
          <ol className="ml-5 list-decimal space-y-1.5">
            <li>Logotipo y «{SHARE_TAGLINE}», como en toda pieza.</li>
            <li>
              Las insignias de los sentidos desviados y, a la derecha, «Desvío» y la fecha. Las que no caben en la
              fila van como «+N».
            </li>
            <li>
              El título: por qué paraderos no pasan, con el nombre del paradero o de su calle; si algunas micros siguen
              pasando, «Pasan menos micros por…». Va siempre entero, hasta cuatro renglones.
            </li>
            <li>Desde cuándo, con el pictograma «horario».</li>
            <li>
              Frases cortas, de la que más sirve a la que menos: cuántas de cada 10 micros se desvían, si es una parte
              de ellas, por dónde van y dónde dejan y retoman el recorrido. Van enteras o no van: antes que bajar el
              mapa de su alto mínimo, se quitan desde la última (en la publicación 4:5 suelen no caber).
            </li>
            <li>
              El mapa de calles: el recorrido de siempre en gris oscuro, el tramo sin micros (o con menos micros) en
              gris discontinuo con sus paraderos, por dónde van en ámbar y los nombres de las calles que dice el aviso.
            </li>
            <li>Al pie, el enlace al visor y la fuente: «GPS de las micros» y el mapa.</li>
          </ol>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <figure className="space-y-1.5">
            <SharePreview card={EXAMPLE_TACO} />
            <figcaption className={CAPTION}>Taco en publicación 4:5, con datos de ejemplo y sin el mapa base.</figcaption>
          </figure>
          <ol className="ml-5 list-decimal space-y-1.5">
            <li>Logotipo y «{SHARE_TAGLINE}».</li>
            <li>Las insignias de las líneas que pasan por todo el trecho, «Taco» y la fecha.</li>
            <li>
              El título: la calle y las que la cruzan en las puntas del trecho («Avenida Paicaví, de Paredes a
              General Cruz»). Sin calles, entre qué paraderos.
            </li>
            <li>
              Dos cifras: a cuántos km/h van ahora, en rojo oscuro y con desde cuándo debajo, y lo común a esta hora,
              en tinta.
            </li>
            <li>
              Cuánto toma recorrer el trecho hoy y cuánto lo común. Entera o no va, como las frases del desvío.
            </li>
            <li>
              El mapa de calles: el trecho en rojo oscuro, con flechas en el sentido en que van, sus paraderos y el
              nombre de la calle.
            </li>
            <li>Al pie, el enlace y la fuente.</li>
          </ol>
        </div>
        <p>
          El mapa de calles es el mapa base claro del visor (OpenFreeMap, con datos de OpenStreetMap), encuadrado en lo
          que se dibuja. Los nombres de las calles que dice el aviso van en negrita sobre su calle, sin tapar el dibujo
          ni la leyenda; del mapa base quedan los nombres que caben enteros y lejos del dibujo. Sin la calle por donde
          van, el desvío se dibuja sin ella: el visor no la adivina.
        </p>
        <p>
          Cada pieza sale con su texto para X (hasta 280 caracteres, con el enlace a los avisos del visor), el de
          Instagram (sin enlace: va en el perfil) y su texto alternativo. Cuando las micros vuelven a pasar, o el taco
          ya no se ve, sale una respuesta corta con la hora (en un desvío, la de la primera micro que volvió). Las arma
          un programa aparte que deja borradores: nada se publica sin que una persona lo apruebe.
        </p>
      </Section>

      <Section title="Video de un rato del día">
        <p>
          Un video vertical cuenta cómo anda el transporte en un rato de un día («Un sábado por la mañana»): las micros
          que vio el GPS avanzan por sus calles sobre el mapa base del visor, con la hora y cuántas hay en la calle.
          Dura unos 26 segundos a 30 cuadros por segundo y va sin música.
        </p>
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <figure className="space-y-1.5">
            <DayVideoPreview />
            <figcaption className={CAPTION}>
              Un cuadro en 9:16, con datos de ejemplo y sin el mapa base. Las franjas grises marcan lo que tapa la app.
            </figcaption>
          </figure>
          <ol className="ml-5 list-decimal space-y-1.5">
            <li>Logotipo y «{SHARE_TAGLINE}», como en toda pieza.</li>
            <li>
              El título, con el día de la semana y la parte del día que lleva la hora del medio del rato (con
              «festivo» si lo es). Debajo, la hora a 108 px en tinta y cuántas micros hay en la calle, en el verde del
              GPS, con el día y «micros en la calle» en gris. Las cifras van en celdas del mismo ancho: no bailan cuando
              cambian.
            </li>
            <li>
              El mapa: cada micro es un cuadrado verde con borde blanco, como las micros con GPS en el mapa del visor,
              con su rastro de los últimos 3 minutos por su calle; debajo, los recorridos del rato en verde muy claro, y
              encima, los nombres de las ciudades y localidades que caben sin tocarse. Una micro avanza por su recorrido
              entre dos posiciones del GPS a menos de 5 minutos una de otra; después de la última, queda quieta 2
              minutos y deja de verse. «En la calle» cuenta las que se ven.
            </li>
            <li>
              Una frase, siempre entera en dos renglones (el código no dibuja una que no cabe): cómo empieza el rato,
              las dos horas en que más micros se sumaron y a qué ritmo, y lo más que hubo. Salen de las cifras del
              rato; ninguna se escribe a mano.
            </li>
            <li>
              La curva de micros en la calle de todo el rato: lo que ya pasó, lleno en verde claro; lo que falta, en
              gris, y un punto en la hora del cuadro.
            </li>
            <li>Al pie, el enlace al visor y la fuente: «GPS de las micros» y el mapa.</li>
          </ol>
        </div>
        <p>
          La cámara empieza con la red entera, se acerca a donde más micros se juntan mientras se llenan las calles y
          vuelve a alejarse al final. El primer cuadro se queda quieto un segundo y el último tres, con lo más que hubo
          y cuántas micros distintas anduvieron. Todo el texto queda dentro del margen seguro de una historia y, abajo,
          la frase, la curva y la fuente dejan libre el lado derecho, donde un reel pone sus botones.
        </p>
        <p>
          Sale con su portada (el cuadro de lo más alto de la curva), su texto para X (con el enlace al visor), el de
          Instagram (sin enlace) y su texto alternativo. Nada se publica sin que una persona lo apruebe.
        </p>
      </Section>

      <Section title="Pieza de un paradero">
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <figure className="space-y-1.5">
            <SharePreview card={EXAMPLE_STOP} />
            <figcaption className={CAPTION}>Publicación 4:5 con datos de ejemplo; su QR trae a esta página.</figcaption>
          </figure>
          <ol className="ml-5 list-decimal space-y-1.5">
            <li>Logotipo y «{SHARE_TAGLINE}», como en toda pieza.</li>
            <li>
              El pictograma «paradero» (o «Biotrén» en una estación), la palabra y el código del GTFS en mono, chico:
              la pieza nombra el paradero, no es su placa.
            </li>
            <li>El nombre del paradero, hasta tres renglones a 60 px.</li>
            <li>
              Arriba a la derecha, un QR en tinta a la ficha del paradero en el visor, de unos 230 px y con módulos de
              px enteros. Su margen blanco es el papel: nada a menos de cuatro módulos. Al lado, qué hacer con él.
            </li>
            <li>
              Los recorridos que se detienen, con la insignia del letrero de la micro y hacia dónde siguen («a
              Santa Juana», como en el visor), o «termina aquí». Si no caben en un renglón cada uno, van en dos columnas; si tampoco, solo las
              insignias, con «+N» para las que no entran.
            </li>
            <li>Al pie, el enlace a la ficha y la fuente.</li>
          </ol>
        </div>
        <p>
          Lleva solo lo que no cambia con el día: nada de horas, frecuencias ni llegadas, que están en la ficha a la que
          lleva el QR. Tampoco marca acceso universal ni micros eléctricas, que solo dice la fuente en vivo. Es papel
          blanco con la marca del visor, sin placa de color, franja ni número de paradero grande: no se confunde con el
          letrero del paradero. En el visor la arma el botón «Compartir» de la ficha del paradero, después del enlace.
        </p>
      </Section>

      <Section title="Formatos">
        <KeyValueList
          items={[
            [SHARE_FORMATS.feed.label, `${SHARE_WIDTH} × ${SHARE_FORMATS.feed.height} px, margen de 72 px por lado.`],
            [
              SHARE_FORMATS.historia.label,
              `${SHARE_WIDTH} × ${SHARE_FORMATS.historia.height} px. Margen seguro de ${SHARE_FORMATS.historia.top} px arriba y ${SHARE_FORMATS.historia.bottom} px abajo, donde la app pone el nombre de la cuenta y la caja para responder.`,
            ],
            [
              'Vista previa del enlace 1,91:1',
              `${LINK_PREVIEW_SIZE.width} × ${LINK_PREVIEW_SIZE.height} px, el tamaño que piden las redes. Se dibuja en ${SHARE_WIDTH} × ${LINK_PREVIEW_HEIGHT}, con el mismo texto mínimo, y margen de ${LINK_PREVIEW_MARGIN} px.`,
            ],
          ]}
        />
        <div className="flex flex-wrap items-end gap-4">
          <StoryPreview card={EXAMPLE_NOTICE} />
          <StoryPreview card={EXAMPLE_LINE} />
          <StoryPreview card={EXAMPLE_STOP} />
        </div>
        <p className={CAPTION}>Historias 9:16. Las franjas grises marcan lo que tapa la app.</p>
      </Section>

      <Section title="Texto alternativo">
        <p>
          Al publicar, la imagen va con su descripción para lectores de pantalla.{' '}
          <code className="font-mono">shareCardAlt</code> la arma con los mismos datos de la pieza. La del aviso de
          ejemplo:
        </p>
        <blockquote className="rounded-md border bg-muted/40 px-3 py-2 text-[13px] leading-relaxed">
          {shareCardAlt(EXAMPLE_NOTICE)}
        </blockquote>
      </Section>

      <CollapsibleSection title="Cómo se arma una pieza en el código" printable={false}>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            <code className="font-mono">paintShareCard(ctx, pieza, formato)</code> dibuja en un lienzo de{' '}
            <code className="font-mono">shareCardSize(formato)</code>;{' '}
            <code className="font-mono">renderShareCard</code> espera las letras y devuelve el lienzo listo para
            guardar como PNG.
          </li>
          <li>
            La pieza recibe el código, el color de la insignia (<code className="font-mono">pillRouteColor</code> en
            claro) y el trazado ya calculados: el módulo no lee datos GTFS, así esta página no los carga.
          </li>
          <li>
            La geografía del mapa sale de OpenStreetMap con <code className="font-mono">npm run sync:share-geography</code>{' '}
            (<code className="font-mono">scripts/fetch-share-geography.ts</code>): el mar se arma con la línea de costa,
            y todo va simplificado a unos 25 a 80 m. La carga el diálogo «Compartir», aparte del visor.
          </li>
          <li>
            <code className="font-mono">paintLinkPreview(ctx, pieza)</code> dibuja la vista previa del enlace. El build
            (<code className="font-mono">scripts/build-link-previews.ts</code>, dentro de{' '}
            <code className="font-mono">npm run build</code>) la dibuja para cada recorrido con @napi-rs/canvas y las
            mismas letras, sin navegador, y escribe el índice que lee el Worker para poner título, descripción e imagen
            en el HTML de <code className="font-mono">/?route=…</code>: los rastreadores de las redes no ejecutan
            JavaScript.
          </li>
          <li>
            Las del GPS las arma <code className="font-mono">scripts/rrss/avisos.ts</code> con los textos de{' '}
            <code className="font-mono">src/lib/social-posts.ts</code>: dibuja la pieza una vez sin mapa para saber su
            cámara, pide a MapLibre en Chromium sin ventana (<code className="font-mono">scripts/rrss/basemap.ts</code>)
            el mapa base y sus rótulos aparte, y la vuelve a dibujar con ellos. Qué merece salir y cuándo lo decide{' '}
            <code className="font-mono">src/lib/social-select.ts</code>, y{' '}
            <code className="font-mono">scripts/rrss/simulacro.ts</code> lo repite sobre días ya pasados.
          </li>
          <li>
            El video lo arma <code className="font-mono">scripts/rrss/video.ts</code>: lee los recorridos del rato que
            arma el recolector desde su archivo (<code className="font-mono">src/lib/day-tracks.ts</code>), escribe las
            frases y los textos con <code className="font-mono">src/lib/day-story.ts</code> y dibuja cada cuadro con{' '}
            <code className="font-mono">paintDayVideoFrame</code> sobre el mapa base de MapLibre, que pide de nuevo
            mientras la cámara se mueve; ffmpeg junta los cuadros en H.264.{' '}
            <code className="font-mono">day-video.test.ts</code> comprueba la marca, la fuente, el texto mínimo, los
            márgenes y los colores del mapa del visor.
          </li>
          <li>
            <code className="font-mono">share-card.test.ts</code> comprueba en los dos formatos que estén la marca,
            «{SHARE_TAGLINE}» y la fuente, que ningún texto baje de {SHARE_MIN_TEXT} px y que todo quede dentro del margen
            seguro.
          </li>
        </ul>
      </CollapsibleSection>
    </div>
  );
}
