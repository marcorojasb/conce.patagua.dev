// Manual de normas gráficas de conce.patagua.dev: marca, color, letra,
// pictogramas, mapa y redacción. Las muestras salen del mismo código que
// dibuja el visor (src/brand, pin-html.ts, map-swatches.tsx): si cambia el
// visor, cambia el manual. Sin datos GTFS.

import type { CSSProperties, ReactNode } from 'react';
import { BRAND_COLORS, ISOTIPO_GEOMETRY, ISOTIPO_PATH } from '@/brand/isotipo';
import { INSIGNIA, logotipoLayout } from '@/brand/logo';
import { PICTOGRAM_IDS, PICTOGRAMS, type PictogramGroup, type PictogramId } from '@/brand/pictograms';
import { WORDMARK_CONCE } from '@/brand/wordmark';
import { AccessSymbol } from '@/components/access-symbol';
import { BrandInsignia } from '@/components/brand/insignia';
import { Isotipo } from '@/components/brand/isotipo';
import { ElectricSymbol, Pictogram } from '@/components/brand/pictogram';
import { CircleMarkerSwatch, LineSwatch, PinSwatch, RechargePointSwatch, StopSwatch, VehicleSwatch } from '@/components/map/map-swatches';
import {
  airportPinHtml,
  corridorPinHtml,
  lineEndDotHtml,
  lineEndNameHtml,
  nearbyStopPinHtml,
  plannerPinHtml,
  poiPinHtml,
  rechargeCenterPinHtml,
  terminalPinHtml,
} from '@/components/map/pin-html';
import { RouteBadge } from '@/components/route-badge';
import { StreetStretch } from '@/components/street-stretch';
import { SymbolStack } from '@/components/symbol-stack';
import { ToDestination } from '@/components/to-destination';
import { useCurrentTheme } from '@/hooks/use-theme';
import { ACCESS_BLUE } from '@/lib/access-symbol';
import { DETOUR_STYLE, MAP_THEME } from '@/lib/map-theme';
import { TYPE_SCALE } from '@/lib/type-scale';
import { cn } from '@/lib/utils';
import {
  ArticleSummary,
  CollapsibleSection,
  DataTable,
  FactStrip,
  KeyValueList,
  Section,
  SourceLink,
  Sources,
} from './_components';

const LINK = 'underline underline-offset-2';

/** Un desvío como lo dibuja el mapa (detour-layer.tsx): el tramo saltado con un paradero y, debajo, por dónde van entre sus dos puntas. */
function DetourSample() {
  const colors = MAP_THEME[useCurrentTheme()];
  const { skipped, street, stop, end } = DETOUR_STYLE;
  const dot = (radius: number, fillColor: string) => (
    <CircleMarkerSwatch style={{ radius, weight: stop.weight, color: colors.casing, fillColor, fillOpacity: 1 }} />
  );
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center">
        <LineSwatch color={colors.muted} dash={skipped.dash} weight={skipped.weight} cap="butt" width={20} height={10} />
        {dot(stop.radius, colors.muted)}
        <LineSwatch color={colors.muted} dash={skipped.dash} weight={skipped.weight} cap="butt" width={20} height={10} />
      </span>
      <span className="flex items-center">
        {dot(end.radius, colors.stale)}
        <LineSwatch color={colors.stale} weight={street.weight} width={26} height={10} />
        {dot(end.radius, colors.stale)}
      </span>
    </span>
  );
}
const num = (n: number) => n.toLocaleString('es-CL');
const CAPTION = 'text-[12px] leading-snug text-muted-foreground';

/** «Mostrar antes que escribir»: el dato, la frase que se evita y la forma que la reemplaza (Redacción). */
const SHOW_DONT_WRITE: Array<[string, string, ReactNode]> = [
  [
    'Una línea',
    '«La 30Q deja el recorrido…»',
    <>
      <RouteBadge code="30Q" color="#0d7215" size="sm" /> Su insignia; nunca el código dentro de una oración.
    </>,
  ],
  ['Paraderos', '«No pasa por Lientur esq. Freire, O’Higgins esq. Galvarino y…»', 'Filas de paradero; muchos, plegados con su cuenta: «12 paraderos».'],
  ['Una hora o un rango', '«desde las 06:35 hasta las 16:30»', '«06:35–16:30», «desde las 08:35».'],
  [
    'Una causa o un estado',
    '«Hoy hay feria libre en Av. Central, de Las Torres a Lautaro, 07:00–16:00.»',
    'Un chip con su pictograma y a lo más tres palabras: «Feria libre · Av. Central · 07:00–16:00», «Se repite», «con GPS».',
  ],
  ['Una proporción', '«9 de cada 10 dejan el recorrido…»', 'Un medidor de diez marcas, con la cifra al lado.'],
  ['Días de la semana', '«los lunes, miércoles y viernes»', 'La tira L M M J V S D con los días marcados.'],
  ['El horario del día', '«pasa más seguido en la mañana y en la tarde»', 'Una barra de horas, como la de Horarios.'],
  [
    'Un tramo o una calle',
    '«dejan el recorrido después de X y lo retoman en Y»',
    'El tramo dibujado: dos puntos donde dejan y retoman, la raya cortada con «3 paraderos sin micros» y «Ver en el mapa».',
  ],
  [
    'El tramo de un taco',
    '«Taco fuera de lo común en Gran Bretaña, de Edyce a Bb.»',
    <>
      La calle y, debajo, sus esquinas unidas por la marca del tramo:
      <StreetStretch names={['Gran Bretaña esq. Edyce Oriente', 'Gran Bretaña esq. Bb Oriente']} className="mt-1" />
    </>,
  ],
  [
    'Un cobro o un trámite en pasos',
    '«Valida al subir y otra vez al bajar, en cualquier validador.»',
    'Los pasos en chips unidos por una flecha: «valida [al subir] → [al bajar]».',
  ],
  [
    'Un plazo que cambia algo',
    '«Desde el 1 mar 2027, solo pago electrónico; quedan 82 días.»',
    'Una barra en dos tramos: lo de ahora, con hoy marcado y lo que queda; lo que viene, punteado.',
  ],
  ['Una comparación', '«A 4 km/h; lo común a esta hora, 56 km/h.»', 'Una barra o la diferencia con signo: «+20 min», «4 km/h · lo común 56».'],
  ['La cifra que importa', '«Micros de 30 líneas dejan su recorrido en 5 lugares.»', 'La cifra grande y su rótulo chico: «5 lugares · 30 líneas».'],
];

// --- Piezas del manual -------------------------------------------------------

/** Fondo fijo de marca (papel o tinta), igual en los dos temas: así se ven las versiones positiva y negativa. */
function BrandPanel({ dark = false, children, className }: { dark?: boolean; children: ReactNode; className?: string }) {
  return (
    <div
      className={cn('grid min-h-32 place-items-center rounded-md border p-5', className)}
      style={{ background: dark ? BRAND_COLORS.tinta : BRAND_COLORS.papel }}
    >
      {children}
    </div>
  );
}

function Figure({ caption, children }: { caption: ReactNode; children: ReactNode }) {
  return (
    <figure className="space-y-1.5">
      {children}
      <figcaption className={CAPTION}>{caption}</figcaption>
    </figure>
  );
}

/** Construcción del isotipo en su grilla de 48: la placa, el eje de la «C» y su abertura. */
function IsotipoConstruction() {
  const { grid, cx, cy, radius, opening } = ISOTIPO_GEOMETRY;
  const guide = { stroke: BRAND_COLORS.turquesaPapel, strokeWidth: 0.3 };
  const ray = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return { x1: cx, y1: cy, x2: cx + (radius + 8) * Math.cos(a), y2: cy + (radius + 8) * Math.sin(a) };
  };
  return (
    <svg
      viewBox={`0 0 ${grid} ${grid}`}
      className="h-auto w-full max-w-[280px] text-foreground"
      role="img"
      aria-label="Construcción del isotipo sobre una grilla de 48 por 48"
    >
      {Array.from({ length: grid / 4 + 1 }, (_, i) => i * 4).map((v) => (
        <g key={v} stroke="currentColor" strokeOpacity={0.1} strokeWidth={0.12}>
          <line x1={v} y1={0} x2={v} y2={grid} />
          <line x1={0} y1={v} x2={grid} y2={v} />
        </g>
      ))}
      <line x1={grid / 2} y1={0} x2={grid / 2} y2={grid} stroke="currentColor" strokeOpacity={0.35} strokeWidth={0.2} strokeDasharray="0.8 0.8" />
      <path d={ISOTIPO_PATH} fill="currentColor" fillOpacity={0.88} />
      <circle cx={cx} cy={cy} r={radius} fill="none" {...guide} strokeDasharray="1 0.7" />
      <line {...ray(-opening / 2)} {...guide} />
      <line {...ray(opening / 2)} {...guide} />
      <circle cx={cx} cy={cy} r={0.55} fill={BRAND_COLORS.turquesaPapel} />
    </svg>
  );
}

/**
 * Construcción de la insignia con las cotas en píxeles de la insignia a 30 px
 * de alto, la de las líneas del visor: márgenes, separación y alto.
 */
function InsigniaConstruction() {
  const I = INSIGNIA;
  const l = logotipoLayout({ tone: 'color', domain: false });
  const u = I.height / 30;
  const codeEnd = I.padLeft + WORDMARK_CONCE.width;
  const spans: Array<[number, number, string]> = [
    [0, I.padLeft, '6'],
    [codeEnd, codeEnd + I.gap, '6'],
    [l.insigniaWidth - I.padRight, l.insigniaWidth, '8'],
  ];
  const top = 12 * u;
  const left = 12 * u;
  const font = 5 * u;
  const ink = { stroke: 'currentColor', strokeWidth: 0.5 * u };
  return (
    <svg
      viewBox={`0 0 ${l.insigniaWidth + left + 2 * u} ${l.height + top + 2 * u}`}
      className="h-auto w-full max-w-[420px] text-foreground"
      role="img"
      aria-label="Construcción de la insignia: 30 de alto, 6 de margen a la izquierda y entre «conce» y el nombre, 8 a la derecha"
    >
      <g transform={`translate(${left} ${top})`}>
        {l.shapes.map((sh, i) => (
          <path
            key={i}
            fill={sh.fill}
            transform={`translate(${sh.x} ${sh.y})${sh.scale === 1 ? '' : ` scale(${sh.scale})`}`}
            d={sh.d}
          />
        ))}
        {spans.map(([a, b, label]) => (
          <g key={a}>
            <rect x={a} y={0} width={b - a} height={l.height} fill={BRAND_COLORS.tinta} fillOpacity={0.28} />
            <path d={`M${a} ${-3 * u}V${-6 * u}M${b} ${-3 * u}V${-6 * u}M${a} ${-4.5 * u}H${b}`} fill="none" {...ink} />
            <text x={(a + b) / 2} y={-7.5 * u} fontSize={font} textAnchor="middle" fill="currentColor">
              {label}
            </text>
          </g>
        ))}
        <path d={`M${-3 * u} 0H${-6 * u}M${-3 * u} ${l.height}H${-6 * u}M${-4.5 * u} 0V${l.height}`} fill="none" {...ink} />
        <text
          x={-7.5 * u}
          y={l.height / 2}
          fontSize={font}
          textAnchor="middle"
          fill="currentColor"
          transform={`rotate(-90 ${-7.5 * u} ${l.height / 2})`}
        >
          30
        </text>
      </g>
    </svg>
  );
}

/** Ejemplo de uso incorrecto: la marca alterada, con su rótulo. */
function Misuse({ label, children }: { label: string; children: ReactNode }) {
  return (
    <figure className="space-y-1.5">
      <div className="grid h-20 place-items-center overflow-hidden rounded-md border bg-card px-2">{children}</div>
      <figcaption className={CAPTION}>
        <span className="font-medium text-destructive">No.</span> {label}
      </figcaption>
    </figure>
  );
}

interface Swatch {
  name: string;
  hex: string;
  role: ReactNode;
  contrast?: string;
}

function ColorRows({ items }: { items: Swatch[] }) {
  return (
    <ul className="divide-y rounded-md border">
      {items.map((s) => (
        <li key={s.name} className="flex items-start gap-3 px-3 py-2">
          <span
            aria-hidden
            className="mt-0.5 size-8 shrink-0 rounded-md border border-foreground/10"
            style={{ background: s.hex }}
          />
          <div className="min-w-0 flex-1 text-[13px] leading-snug">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{s.name}</span>
              <code className="font-mono text-[12px] text-muted-foreground">{s.hex}</code>
              {s.contrast && <span className="text-[12px] text-muted-foreground">{s.contrast}</span>}
            </div>
            <div className="text-[12px] text-muted-foreground">{s.role}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

const GROUP_LABEL: Record<PictogramGroup, string> = {
  modo: 'Modos',
  lugar: 'Lugares',
  pago: 'Pago',
  atributo: 'Atributos de la micro',
  dato: 'Estado del dato',
  aviso: 'Avisos',
};
const GROUPS = Object.keys(GROUP_LABEL) as PictogramGroup[];
/** La escala de letras del visor, cada tamaño escrito en sí mismo. */
function TypeScaleTable() {
  return (
    <ul className="divide-y rounded-md border bg-card">
      {TYPE_SCALE.map((step) => (
        <li key={step.role} className="flex items-baseline gap-3 px-3 py-2">
          <span className="w-28 shrink-0 text-[12px] leading-snug tabular-nums text-muted-foreground">
            <span className="block">{step.px} px</span>
            <code className="block font-mono text-[11px]">text-{step.role}</code>
          </span>
          <span className="min-w-0">
            <span
              className={cn('block leading-tight', step.role === 'insignia' ? 'font-condensed font-bold' : 'font-medium')}
              style={{ fontSize: step.px }}
            >
              {step.role === 'insignia' ? '30Q' : step.label}
            </span>
            <span className="block text-[12px] leading-snug text-muted-foreground">{step.use}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const TILE = 'flex flex-col items-center gap-1.5 rounded-md border bg-card px-2 py-3 text-center';

function PictogramGrid() {
  return (
    <div className="space-y-3">
      {GROUPS.map((group) => (
        <div key={group} className="space-y-1.5">
          <h3 className="text-[13px] font-semibold">{GROUP_LABEL[group]}</h3>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {group === 'atributo' && (
              <li className={TILE}>
                <AccessSymbol className="size-8" />
                <span className="text-[12px] leading-tight">Acceso universal</span>
              </li>
            )}
            {PICTOGRAM_IDS.filter((id) => PICTOGRAMS[id].group === group).map((id) => (
              <li key={id} className={TILE}>
                <Pictogram kind={id} className="size-8" />
                <span className="text-[12px] leading-tight">{PICTOGRAMS[id].label}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Placa: el pictograma al 75 % sobre un cuadrado de esquinas al 22 %. */
function Plate({ kind, className, style }: { kind: PictogramId; className?: string; style?: CSSProperties }) {
  return (
    <span className={cn('grid size-10 shrink-0 place-items-center rounded-[22%]', className)} style={style}>
      <Pictogram kind={kind} className="size-[75%]" />
    </span>
  );
}

function StateChip({ kind, label, tone }: { kind: PictogramId; label: string; tone: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[13px] font-medium', tone)}>
      <Pictogram kind={kind} className="size-4" />
      {label}
    </span>
  );
}

function SampleRow({ sample, title, children }: { sample: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 px-3 py-2.5">
      <span className="grid w-[var(--sample,3.5rem)] shrink-0 place-items-center">{sample}</span>
      <div className="min-w-0 text-[13px] leading-snug">
        <div className="font-medium">{title}</div>
        <div className="text-[12px] text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

const DOWNLOADS: Array<{ href: string; label: string; note: string }> = [
  {
    href: '/brand/manual-sistema-grafico.pdf',
    label: 'Manual completo en PDF',
    note: 'Todas las partes de este manual en A4, para imprimir o presentar. Se rehace solo cuando el manual cambia.',
  },
  { href: '/brand/logotipo-corto-positivo.svg', label: 'Insignia, fondo claro', note: 'La versión principal: «conce · Gran Concepción» en turquesa.' },
  { href: '/brand/logotipo-corto-negativo.svg', label: 'Insignia, fondo oscuro', note: 'Turquesa claro con letras en tinta.' },
  { href: '/brand/logotipo-positivo.svg', label: 'Logotipo completo, fondo claro', note: 'La insignia con la dirección al lado, en gris.' },
  { href: '/brand/logotipo-negativo.svg', label: 'Logotipo completo, fondo oscuro', note: 'Para la tinta de la cabecera o el tema oscuro.' },
  { href: '/brand/logotipo-una-tinta.svg', label: 'Logotipo a una tinta', note: 'Insignia de tinta con letras caladas, para un solo color.' },
  { href: '/brand/isotipo-color.svg', label: 'Isotipo a color', note: 'La placa turquesa con la «C», en su caja con resguardo.' },
  { href: '/brand/isotipo-color-negativo.svg', label: 'Isotipo a color, fondo oscuro', note: 'Turquesa claro con la «C» en tinta.' },
  { href: '/brand/isotipo-positivo.svg', label: 'Isotipo a una tinta', note: 'Placa de tinta con la «C» calada.' },
  { href: '/brand/isotipo-negativo.svg', label: 'Isotipo a una tinta, negativo', note: 'Placa de papel, para fondos oscuros.' },
  { href: '/brand/icono-app.svg', label: 'Ícono de la app', note: 'Placa de tinta con el isotipo a color, para perfiles y accesos directos.' },
  { href: '/pwa-icon-512.png', label: 'Ícono de la app en PNG (512 px)', note: 'También en 192 px y 180 px (iPhone).' },
  { href: '/brand/tarjeta-redes.png', label: 'Tarjeta para redes (1200 × 630)', note: 'La que se ve al compartir un enlace.' },
];

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps the manual's order and copy review coherent.
export default function SistemaGrafico() {
  const g = ISOTIPO_GEOMETRY;
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <FactStrip
        items={[
          { label: 'Marca', value: 'Insignia «conce»' },
          { label: 'Pictogramas', value: `${PICTOGRAM_IDS.length} propios` },
          { label: 'Grilla', value: '24 × 24, trazo 2' },
          { label: 'Letra', value: 'Roboto Condensed, Inter y JetBrains Mono' },
          { label: 'Naturaleza', value: 'Propia, ciudadana' },
        ]}
        snapshot="23 dic 2026"
      />

      <ArticleSummary
        bullets={[
          <>
            Este es el manual de normas gráficas de{' '}
            <code className="font-mono">conce.patagua.dev</code>: la marca, los colores, la letra, los
            pictogramas y cómo se dibujan las micros, los paraderos y los estados del dato.
          </>,
          <>
            Es un sistema propio. Se inspira en el manual de Red de Santiago, en los manuales de la DTPR para
            regiones y en la norma ISO 7001, pero no usa sus logos, su letra ni sus archivos.
          </>,
          <>
            El visor es ciudadano y su marca no debe parecer del Estado: nada de logos del Ministerio, de Red ni
            de la DTPR junto a la marca.
          </>,
          <>
            Los íconos de acción (buscar, cerrar, centrar) siguen siendo los de Lucide. Los conceptos de
            transporte llevan pictogramas propios.
          </>,
          <>
            Cada muestra de esta página sale del mismo código que dibuja el visor. Los archivos se descargan al
            final.
          </>,
          <>
            Los fundamentos de la interfaz (espaciado, radios, superficies, movimiento) y los componentes están
            en la segunda parte,{' '}
            <a href="/wiki/sistema-grafico-interfaz" className={LINK}>
              Sistema gráfico · interfaz
            </a>
            , las piezas para redes en la tercera,{' '}
            <a href="/wiki/sistema-grafico-piezas" className={LINK}>
              Sistema gráfico · piezas para compartir
            </a>
            , y la guía paso a paso del planificador en la cuarta,{' '}
            <a href="/wiki/sistema-grafico-ir" className={LINK}>
              Sistema gráfico · Ir paso a paso
            </a>
            .
          </>,
        ]}
      />

      <Section title="Principios">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            <strong>Primero el dato.</strong> El color y los símbolos dicen algo: el color de una micro es el de
            su línea, el verde es «en vivo», el ámbar es «dato viejo». Nada se pinta por adorno.
          </li>
          <li>
            <strong>Nunca solo color.</strong> Cada estado lleva también una palabra o una forma: la micro con
            GPS va llena y la estimada, hueca; el código de línea siempre va escrito.
          </li>
          <li>
            <strong>Norma antes que invento.</strong> Los modos de transporte siguen las vistas de la norma
            ISO 7001 (micro y tren de frente, bicicleta de lado), para que se lean igual que en un aeropuerto o
            una estación.
          </li>
          <li>
            <strong>Propio y ciudadano.</strong> La marca nace de Concepción y de sus micros, no de la imagen
            del Estado. Quien la vea no debe pensar que el visor es de la Seremi, de la DTPR ni de un operador.
          </li>
          <li>
            <strong>Sobrio.</strong> Fondo papel o tinta, grises neutros, Roboto Condensed en los títulos e Inter
            en el resto. Sin brillos, degradados, sombras de adorno ni mayúsculas espaciadas.
          </li>
        </ul>
      </Section>

      <Section title="De dónde viene">
        <p>
          El punto de partida es el{' '}
          <SourceLink href="https://www.dtpm.cl/index.php/documentosce/manual-de-normas-graficas-2024-capitulo-buses">
            Manual de Normas Gráficas 2024 del DTPM, capítulo Buses
          </SourceLink>
          , el de Red en Santiago. De él se toman ideas, no piezas: los atributos del bus como pictogramas en
          una placa (entre ellos el rayo de los buses eléctricos), el Símbolo Internacional de Accesibilidad
          en azul Pantone 294C y el orden de la información (código de la línea primero, destino después).
        </p>
        <p>
          De los manuales de la DTPR para regiones, como el de{' '}
          <SourceLink href="https://dtpr.gob.cl/wp-content/uploads/2026/03/MNG_TalcaV4.pdf">Talca</SourceLink> y la
          señal de parada de{' '}
          <SourceLink href="https://dtpr.gob.cl/wp-content/uploads/2026/03/MNG-senales-paradas-PtoNatales-v_final-2026.pdf">
            Puerto Natales
          </SourceLink>
          , viene la idea de una familia de pictogramas cerrada (que no se reemplaza por símbolos parecidos) y
          el paradero como una placa con una micro sobre un poste.
        </p>
        <p>
          De Concepción vienen dos cosas. La primera, el turquesa: en 2016 la Seremi de Transportes consultó
          por nuevos colores para las micros (turquesa con blanco, azul con verde o dos tonos de verde),
          escogidos porque, según la consultora a cargo, «identifican a la región», y votaron casi 30 mil
          personas. Las micros llevaban entonces 14 años de azul y gris. La segunda, el letrero de las micros:
          el código grande y, al lado, el nombre del recorrido en dos renglones. El visor nombra así cada línea, y
          la marca es una insignia más de esa familia.
        </p>
        <p>Lo que no se toma, a propósito:</p>
        <ul className="ml-5 list-disc space-y-1">
          <li>
            Los logos de Red, del Ministerio de Transportes y de la DTPR, que son marcas del Estado, ni sus
            archivos de pictogramas.
          </li>
          <li>La letra TS Info del manual del DTPM, que tiene licencia propia.</li>
          <li>El rojo de Red ni los formatos de sus letreros.</li>
          <li>
            Los colores de seguridad de la norma ISO 3864 (rojo de prohibición, amarillo de advertencia) para
            cosas que no son seguridad.
          </li>
        </ul>
        <Sources>
          <SourceLink href="https://www.dtpm.cl/index.php/documentosce/manual-de-normas-graficas-2024-capitulo-buses">
            DTPM · Manual de Normas Gráficas 2024, capítulo Buses
          </SourceLink>
          <SourceLink href="https://dtpr.gob.cl/wp-content/uploads/2026/03/MNG_TalcaV4.pdf">
            DTPR · Manual de Normas Gráficas de Talca, versión 4
          </SourceLink>
          <SourceLink href="https://dtpr.gob.cl/wp-content/uploads/2026/03/MNG-senales-paradas-PtoNatales-v_final-2026.pdf">
            DTPR · Señal de paradas de Puerto Natales, 2025-2026
          </SourceLink>
          <SourceLink href="https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2016/08/05/buses-del-gran-concepcion-cambiaran-sus-colores-conoce-los-disenos-y-como-votar.shtml">
            BioBioChile · Buses del Gran Concepción cambiarán sus colores (05-08-2016)
          </SourceLink>
          <SourceLink href="https://www.soychile.cl/Concepcion/Sociedad/2016/09/30/421142/Asi-sera-la-nueva-imagen-de-los-buses-licitados-del-Gran-Concepcion.aspx">
            SoyChile · Así será la nueva imagen de los buses licitados del Gran Concepción (30-09-2016)
          </SourceLink>
          <SourceLink href="https://webstore.ansi.org/standards/iso/iso70012023">
            ISO 7001:2023 · Símbolos gráficos registrados de información pública
          </SourceLink>
        </Sources>
      </Section>

      <Section title="Marca">
        <p>
          La marca es una insignia, la misma pieza con que el visor nombra cada línea: un bloque de color con el
          código grande y el nombre en dos renglones al lado, como el letrero de una micro. Aquí el código es
          «conce» y el nombre, «Gran Concepción»: se lee como una línea más de la red, la que las junta a todas.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Figure caption="La insignia, la versión principal: turquesa Biobío con letras en papel.">
            <BrandPanel>
              <img src="/brand/logotipo-corto-positivo.svg" alt="Insignia conce · Gran Concepción" className="h-12 w-auto max-w-full" />
            </BrandPanel>
          </Figure>
          <Figure caption="Sobre fondo oscuro: el turquesa más claro y las letras en tinta.">
            <BrandPanel dark>
              <img
                src="/brand/logotipo-corto-negativo.svg"
                alt="Insignia conce · Gran Concepción sobre fondo oscuro"
                className="h-12 w-auto max-w-full"
              />
            </BrandPanel>
          </Figure>
          <Figure caption="Completo: la dirección al lado, en gris, como el destino junto a la insignia de una línea.">
            <BrandPanel>
              <img src="/brand/logotipo-positivo.svg" alt="Logotipo conce · Gran Concepción · conce.patagua.dev" className="h-8 w-auto max-w-full" />
            </BrandPanel>
          </Figure>
          <Figure caption="Completo, sobre fondo oscuro.">
            <BrandPanel dark>
              <img
                src="/brand/logotipo-negativo.svg"
                alt="Logotipo conce · Gran Concepción · conce.patagua.dev sobre fondo oscuro"
                className="h-8 w-auto max-w-full"
              />
            </BrandPanel>
          </Figure>
          <Figure caption="Una tinta: insignia de tinta con las letras caladas, para imprimir en un solo color.">
            <BrandPanel>
              <img src="/brand/logotipo-una-tinta.svg" alt="Logotipo a una tinta" className="h-8 w-auto max-w-full" />
            </BrandPanel>
          </Figure>
        </div>
        <p>
          Las letras son las de la insignia de línea: «conce» en Roboto Condensed 700 y el nombre y la dirección
          en Roboto Condensed 500, contorneadas (no dependen de tener la letra instalada). Es también la letra de
          los títulos del visor, así la marca, las líneas y los títulos hablan con la misma voz.
        </p>
        <p>
          La cabecera del visor y del wiki es de tinta en los dos temas, como el frente de una micro con su
          letrero: a la izquierda la insignia en turquesa claro y, al lado, el nombre de la vista («Visor
          ciudadano», «Wiki») con la dirección debajo, en gris.
        </p>

        <h3 className="pt-2 text-[14px] font-semibold">Isotipo</h3>
        <p>
          Donde la insignia no se alcanza a leer (el favicon, el ícono de la app, un perfil de redes) va el
          isotipo: la placa de la insignia reducida a su inicial, una «C» redonda que abre a la derecha.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Figure caption="A color, sobre fondo claro.">
            <BrandPanel>
              <img src="/brand/isotipo-color.svg" alt="Isotipo a color" className="size-20" />
            </BrandPanel>
          </Figure>
          <Figure caption="A color, sobre fondo oscuro.">
            <BrandPanel dark>
              <img src="/brand/isotipo-color-negativo.svg" alt="Isotipo a color sobre fondo oscuro" className="size-20" />
            </BrandPanel>
          </Figure>
          <Figure caption="Una tinta.">
            <BrandPanel>
              <img src="/brand/isotipo-positivo.svg" alt="Isotipo en tinta" className="size-20" />
            </BrandPanel>
          </Figure>
          <Figure caption="Ícono de la app: placa de tinta, como la cabecera, con el isotipo a color.">
            <BrandPanel>
              <img src="/brand/icono-app.svg" alt="Ícono de la app" className="size-20" />
            </BrandPanel>
          </Figure>
        </div>

        <h3 className="pt-2 text-[14px] font-semibold">Construcción</h3>
        <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,420px)_1fr]">
          <Figure caption="La insignia con las medidas de la de las líneas, en píxeles a 30 de alto. En gris, los márgenes.">
            <div className="rounded-md border bg-card p-3">
              <InsigniaConstruction />
            </div>
          </Figure>
          <KeyValueList
            items={[
              ['Alto', '30 (en la cabecera, 26 a 28 px)'],
              ['«conce»', 'Roboto Condensed 700 a 22, centrada por su altura de x'],
              ['«Gran Concepción»', 'Roboto Condensed 500 a 11, en dos renglones de 12'],
              ['Márgenes', '6 a la izquierda y entre «conce» y el nombre, 8 a la derecha; esquinas de 4'],
              [
                'Dirección',
                `Roboto Condensed 500 a ${num(Math.round(22 * INSIGNIA.addressScale))}, gris, a ${num(Math.round((INSIGNIA.addressGap * 30) / INSIGNIA.height))} de la insignia`,
              ],
            ]}
          />
        </div>
        <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,280px)_1fr]">
          <Figure caption="El isotipo en su grilla de 48. En turquesa, el eje de la «C» y su abertura; punteado, el centro de la placa.">
            <div className="rounded-md border bg-card p-3">
              <IsotipoConstruction />
            </div>
          </Figure>
          <KeyValueList
            items={[
              ['Grilla', `${g.grid} × ${g.grid} unidades`],
              ['Placa', `Cuadrado de ${g.plate} con esquinas de radio ${g.plateRadius}`],
              ['«C»', `Eje de radio ${num(g.radius)} y trazo de ${num(g.stroke)}, con puntas redondas`],
              ['Abertura', `${g.opening}°, hacia la derecha`],
              [
                'Centro',
                `${num(g.cx - g.grid / 2)} a la derecha del de la placa: la abertura pesa menos y así la «C» se ve centrada`,
              ],
              ['Resguardo', `${num((g.grid - g.plate) / 2)} por lado, ya dentro de la caja de 48`],
            ]}
          />
        </div>

        <h3 className="pt-2 text-[14px] font-semibold">Resguardo y tamaño mínimo</h3>
        <ul className="ml-5 list-disc space-y-1">
          <li>
            Alrededor de la insignia queda libre, como mínimo, su margen de la izquierda (x, un quinto del alto).
            Los archivos del logotipo vienen sin margen; los del isotipo ya lo traen.
          </li>
          <li>Insignia: 24 px de alto en pantalla y 8 mm impreso. Más chica, el isotipo.</li>
          <li>Isotipo: 16 px en pantalla (el favicon, de borde a borde) y 6 mm impreso.</li>
        </ul>

        <h3 className="pt-2 text-[14px] font-semibold">Usos incorrectos</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Misuse label="Estirarla o aplastarla.">
            <BrandInsignia className="h-6 w-auto" style={{ transform: 'scaleX(1.35)' }} />
          </Misuse>
          <Misuse label="Pintarla con el color de una línea: se confunde con una línea de verdad.">
            <BrandInsignia className="h-6 w-auto" style={{ filter: 'hue-rotate(130deg)' }} />
          </Misuse>
          <Misuse label="Girar la «C»: abre a la derecha.">
            <Isotipo className="size-12" style={{ transform: 'rotate(90deg)' }} />
          </Misuse>
          <Misuse label="Agregarle sombras, brillos o contornos.">
            <BrandInsignia className="h-6 w-auto" style={{ filter: 'drop-shadow(2px 3px 1px rgb(0 0 0 / 0.45))' }} />
          </Misuse>
        </div>
        <p className={CAPTION}>
          Tampoco: cambiar las palabras de la insignia (otro código, otra ciudad), rehacerla con otra letra,
          ponerla sobre una foto sin un fondo parejo, ni junto a logos del Estado o de un operador como si
          fueran una sola firma.
        </p>
      </Section>

      <Section title="Color">
        <p>
          Hay tres familias de color y no se mezclan: la de la marca, la de la interfaz (grises neutros y los
          estados) y la de las líneas, que sale del GTFS oficial.
        </p>
        <h3 className="text-[14px] font-semibold">Marca</h3>
        <ColorRows
          items={[
            {
              name: 'Tinta',
              hex: BRAND_COLORS.tinta,
              role: 'El texto del tema claro, la cabecera (en los dos temas) y la placa del ícono de la app.',
              contrast: '19,9:1 sobre papel',
            },
            { name: 'Papel', hex: BRAND_COLORS.papel, role: 'Fondo del tema claro y las letras de la insignia sobre turquesa.' },
            { name: 'Gris dominio', hex: BRAND_COLORS.dominio, role: 'La dirección junto a la insignia, sobre papel.', contrast: '4,8:1' },
            {
              name: 'Gris dominio negativo',
              hex: BRAND_COLORS.dominioNegativo,
              role: 'La dirección sobre tinta, como en la cabecera.',
              contrast: '7,8:1 sobre tinta',
            },
            {
              name: 'Turquesa Biobío',
              hex: BRAND_COLORS.turquesa,
              role: 'La insignia y la placa sobre tinta (cabecera, ícono de la app, tarjeta para redes), con letras en tinta.',
              contrast: '10,7:1 con tinta',
            },
            {
              name: 'Turquesa Biobío sobre papel',
              hex: BRAND_COLORS.turquesaPapel,
              role: 'La insignia y la placa sobre fondo claro, con letras en papel. Nunca para texto suelto.',
              contrast: '3,7:1 con papel',
            },
          ]}
        />
        <p>
          El turquesa es solo de la marca. No se usa en el mapa, en botones ni para estados: junto al verde de
          «en vivo» se confunde (1,5:1 entre los dos). La interfaz va en tinta, papel y grises neutros; la
          cabecera lleva adentro los colores del tema oscuro, así sus botones no necesitan colores propios.
        </p>

        <h3 className="pt-2 text-[14px] font-semibold">Estados y puntos del mapa</h3>
        <ColorRows
          items={[
            {
              name: 'En vivo',
              hex: '#047857',
              role: (
                <>
                  Dato del GPS al día. Token <code className="font-mono">--live</code>; en oscuro, #36d399.
                </>
              ),
              contrast: '5,5:1',
            },
            {
              name: 'Dato viejo',
              hex: '#b45309',
              role: (
                <>
                  Último GPS con más de 2 min. Token <code className="font-mono">--stale</code>; en oscuro, #fbbd23.
                </>
              ),
              contrast: '5,0:1',
            },
            {
              name: 'Origen',
              hex: '#157f3c',
              role: (
                <>
                  Punto A del planificador. Token <code className="font-mono">--origin</code>.
                </>
              ),
              contrast: '5,1:1',
            },
            {
              name: 'Destino',
              hex: '#dc2828',
              role: (
                <>
                  Punto B del planificador. Token <code className="font-mono">--destination</code>.
                </>
              ),
              contrast: '4,8:1',
            },
            { name: 'Mi ubicación', hex: '#2563eb', role: 'El punto azul de la ubicación del equipo.', contrast: '5,2:1' },
            {
              name: 'Acceso universal',
              hex: ACCESS_BLUE,
              role: 'Fondo del Símbolo Internacional de Accesibilidad (Pantone 294C). Solo para eso.',
              contrast: '11,6:1 con blanco',
            },
          ]}
        />
        <p className={CAPTION}>Contrastes medidos sobre blanco, salvo que se diga otra cosa (WCAG 2.2).</p>

        <h3 className="pt-2 text-[14px] font-semibold">Líneas</h3>
        <p>
          Cada línea lleva su color oficial del GTFS, ajustado por tema para que se lea sobre el mapa claro y
          el oscuro (mismo tono, luminosidad fija). El Biotrén y los interurbanos tienen un color curado. El
          color identifica, pero no basta: el código de la línea siempre va escrito.
        </p>
        <p>
          La insignia es un bloque de color lleno, no una raya sobre el mapa: en claro se oscurece lo justo para el
          texto blanco, y en oscuro va un poco menos luminosa que su línea, para que no brille más que el resto de la
          pantalla, siempre con texto negro sobre 4,5:1.
        </p>
        <div className="flex flex-wrap gap-1.5">
          <RouteBadge code="10A" color="#b10086" />
          <RouteBadge code="02A" color="#b38800" />
          <RouteBadge code="30Q" color="#0d7215" />
          <RouteBadge code="L1" color="#0284c7" />
          <RouteBadge code="L2" color="#075985" />
          <RouteBadge code="201" color="#0f766e" />
          <RouteBadge code="401" color="#0e7490" />
          <RouteBadge code="304" color="#126635" />
        </div>
        <p className={CAPTION}>
          Insignias del visor con el color de pantalla del tema activo. Cambia el tema de la página para ver
          la otra versión.
        </p>
      </Section>

      <Section title="Tipografía">
        <KeyValueList
          items={[
            [
              'Títulos',
              <>
                <span className="font-display font-bold">Roboto Condensed</span> en 700, la letra de la insignia: el
                título de una ficha, de un panel, de un diálogo y de cada sección, y el nombre de la vista en la
                cabecera. En oración, sin mayúsculas sostenidas.
              </>,
            ],
            [
              'Interfaz',
              <>
                <span className="font-sans">Inter</span> en 400, 500 y 600: todo lo demás (filas, datos, botones,
                rótulos).
              </>,
            ],
            [
              'Código de línea',
              <>
                <span className="font-condensed font-bold">Roboto Condensed</span> en 700, la letra de la insignia: 22 px en
                la insignia, 13 px en la chica y dentro de una micro en el mapa. Donde se escribe un código suelto
                (una tabla del wiki), la misma letra.
              </>,
            ],
            [
              'Nombre de línea',
              <>
                <span className="font-condensed font-medium">Roboto Condensed</span> en 500 a 11 px: el nombre de la línea al
                lado del código en la insignia, en los renglones con que va pintada la micro («San / Pedro»), y «Gran
                Concepción» en la de la marca. Nada más.
              </>,
            ],
            [
              'Otros códigos',
              <>
                <span className="font-mono">JetBrains Mono</span>: código de paradero, coordenadas y número de tarjeta.
                Nada más.
              </>,
            ],
            ['Logotipo', 'Roboto Condensed en 700 («conce») y 500 (el nombre y la dirección), contorneada en los archivos de marca.'],
            [
              'Tamaños',
              'Cinco tamaños con nombre, los mismos en los títulos y en Inter, más la letra de la insignia (abajo). Cada texto dice su papel, no un número: dos cosas del mismo rango se ven iguales en todas las pantallas. Ningún texto bajo 11 px, salvo los créditos del mapa.',
            ],
            [
              'Grosores',
              'Inter en 400 el texto, 500 filas y botones, 600 horas y cifras que mandan. El 700 es de Roboto Condensed: la letra de la insignia y los títulos.',
            ],
            [
              'Lectura (wiki)',
              'El texto de un artículo va a 16 px en el teléfono y 15 px en pantallas anchas, con interlínea amplia y renglones de hasta 760 px; títulos de sección a 20 px con filete. La ficha, las tablas y las notas siguen en 12 a 14 px.',
            ],
            ['Cifras', 'Tabulares solo donde se alinean en columna o cambian en vivo (minutos, horas de salida).'],
            ['Fechas', '«25 nov 2026» para leer; «28 feb» en rótulos cortos; «28-02-2027» en datos técnicos.'],
          ]}
        />
        <TypeScaleTable />
        <div className="space-y-1 rounded-md border bg-card px-3 py-3">
          <div className="font-display text-destacado font-bold">Próximas pasadas</div>
          <div className="text-cuerpo">
            <RouteBadge code="10A" color="#b10086" size="sm" /> <ToDestination destination="Centinela" /> ·{' '}
            <span className="tabular-nums">4 min</span>
          </div>
          <div className="text-detalle text-muted-foreground">Según horario · paradero P37477</div>
        </div>
      </Section>

      <Section title="Pictogramas">
        <p>
          Hay dos familias de íconos y cada una tiene su trabajo. Los de <strong>acción</strong> (buscar,
          cerrar, centrar el mapa, compartir) son de Lucide, de trazo. Los de <strong>transporte</strong>{' '}
          (modos, lugares, pago, atributos de la micro, estado del dato y avisos) son pictogramas propios,
          rellenos, para que se distingan de un botón y se lean chicos sobre el mapa.
        </p>
        <PictogramGrid />
        <KeyValueList
          items={[
            ['Grilla', '24 × 24, con 1 de margen; lo dibujado cabe en 22 × 22.'],
            ['Forma', 'Llena, con huecos donde hace falta (ventanas, ruedas). Esquinas redondeadas de 2.'],
            ['Trazo', 'Solo para detalles que no pueden ser llenos (rayos de la rueda, ondas): 2, puntas redondas.'],
            ['Vehículos', 'De frente, como la norma ISO 7001 (micro, tren, colectivo). La bicicleta, de lado.'],
            ['Color', 'Uno solo, el del texto que acompaña. Nunca dos colores en un pictograma.'],
            ['Tamaño', 'Mínimo 14 px en pantalla; 16 a 20 px junto a texto; 24 px o más solos.'],
          ]}
        />
        <DataTable columns={['Pictograma', 'Se usa en', 'Referencia']}>
          {PICTOGRAM_IDS.map((id) => (
            <tr key={id}>
              <td className="px-3 py-2">
                <span className="inline-flex items-center gap-2 font-medium">
                  <Pictogram kind={id} className="size-5 shrink-0" />
                  {PICTOGRAMS[id].label}
                </span>
              </td>
              <td className="px-3 py-2">{PICTOGRAMS[id].use}</td>
              <td className="px-3 py-2 text-muted-foreground">{PICTOGRAMS[id].reference}</td>
            </tr>
          ))}
        </DataTable>
        <p className={CAPTION}>
          El acceso universal no es un pictograma propio: es el Símbolo Internacional de Accesibilidad de la
          norma ISO 7001, con trazos propios en <code className="font-mono">src/lib/access-symbol.ts</code>.
        </p>

        <h3 className="pt-2 text-[14px] font-semibold">Placas</h3>
        <p>
          Cuando un pictograma va solo (en el mapa, en una lista sin texto al lado), va en una placa: un
          cuadrado de esquinas redondeadas al 22 % con el pictograma al 75 %, en blanco. El color de la placa
          dice qué es.
        </p>
        <ul className="divide-y rounded-md border">
          <SampleRow
            title="Modos y lugares: tinta"
            sample={<Plate kind="micro" className="bg-foreground text-background" />}
          >
            Del color del texto: tinta en el tema claro, papel en el oscuro.
          </SampleRow>
          <SampleRow title="Atributos de la micro: tinta" sample={<ElectricSymbol className="size-10" />}>
            Lo que tiene un bus en particular, como la micro eléctrica: según el modelo de esa micro en el
            Registro Nacional del MTT o la fuente en vivo. Va junto a la micro que lo es y junto a un recorrido
            que las tiene de forma recurrente. Nunca en una estimación de horario.
          </SampleRow>
          <SampleRow title="Acceso universal: azul 294C" sample={<AccessSymbol className="size-10 rounded-[22%]" />}>
            El Símbolo Internacional de Accesibilidad, con su azul y su forma de la norma. No se recolorea. Va
            junto a la micro que lo tiene y, tras el nombre o el destino, junto a un recorrido que lo tiene de
            forma recurrente.
          </SampleRow>
          <SampleRow
            title="Los dos juntos: uno sobre otro"
            sample={
              <SymbolStack>
                <ElectricSymbol className="size-5" />
                <AccessSymbol className="size-5" />
              </SymbolStack>
            }
          >
            Si una micro o un recorrido lleva los dos, van en una columna del mismo ancho, la eléctrica arriba y el
            acceso universal abajo, en el lugar donde iría uno solo: junto a la insignia, a la hora o al destino.
            En el mapa, el rayo va sobre el símbolo de accesibilidad, en la misma esquina de la insignia.
          </SampleRow>
          <SampleRow
            title="Pago: verde de recarga"
            sample={<Plate kind="recarga" className="text-white" style={{ background: '#017652' }} />}
          >
            Centros de atención y comercios de la tarjeta.
          </SampleRow>
        </ul>
      </Section>

      <Section title="Estados del dato">
        <p>
          El visor siempre dice de dónde viene lo que muestra. Hay tres estados, cada uno con pictograma,
          color y palabras; ninguno se muestra solo con el color.
        </p>
        <ul className="divide-y rounded-md border">
          <SampleRow sample={<VehicleSwatch kind="gps" size={28} />} title="En vivo">
            <StateChip kind="en-vivo" label="En vivo" tone="text-live" />
            <br />
            Posición del GPS de menos de 2 min. La micro va llena.
          </SampleRow>
          <SampleRow sample={<VehicleSwatch kind="gpsStale" size={28} />} title="Dato viejo">
            <StateChip kind="dato-viejo" label="Hace 6 min" tone="text-stale" />
            <br />
            El último GPS tiene más de 2 min: la señal se cortó. Desteñida, con un punto ámbar.
          </SampleRow>
          <SampleRow sample={<VehicleSwatch kind="estimate" size={28} />} title="Estimada">
            <StateChip kind="horario" label="Estimada con la frecuencia medida" tone="text-muted-foreground" />
            <br />
            Solo donde no hay GPS: según la frecuencia que midió el GPS, el programa o el itinerario. La micro
            va hueca.
          </SampleRow>
        </ul>
        <p>
          El mapa es uno solo: micros con GPS y, en los sentidos donde el GPS no está, estimadas. Un mismo
          sentido nunca lleva las dos, y una estimación nunca lleva atributos que solo sabe el GPS, como el
          acceso universal.
        </p>
        <p>
          La ficha del paradero tampoco tiene modos: arriba, las llegadas en vivo; debajo, «Más tarde», las
          líneas que no vienen en ellas, con cada cuánto pasan según el GPS. Una micro se dice una sola vez.
        </p>
      </Section>

      <Section title="En el mapa">
        <p>
          El mapa es la pieza principal del sistema. Lo que es de la red (líneas, paradas, micros) se dibuja
          en el canvas con el color de la línea; lo que es un lugar va en un pin con su pictograma.
        </p>
        <ul className="divide-y rounded-md border [--sample:6rem]">
          <SampleRow sample={<LineSwatch color="#0d7215" width={40} height={10} />} title="Línea">
            Trazado con su color de pantalla y un borde del color de la tierra, para despegarlo del mapa base.
          </SampleRow>
          <SampleRow
            sample={
              <span className="flex flex-col items-center gap-1">
                {[33, 26, 13].map((size) => (
                  <VehicleSwatch key={size} kind="gps" size={size} line={{ code: '24F', color: '#ce5504' }} />
                ))}
              </span>
            }
            title="Micro"
          >
            Una gota del color de su línea, con la punta hacia donde va. De cerca lleva su código; más lejos, el
            pictograma de su medio; con la ciudad entera va sola. Si dos no caben juntas, una se achica: nunca se
            tapan ni tapan el código de otra.
          </SampleRow>
          <SampleRow sample={<StopSwatch size={24} />} title="Paradero">
            Disco blanco con borde de la línea: el mismo paradero del isotipo.
          </SampleRow>
          <SampleRow sample={<StopSwatch station size={24} />} title="Estación del Biotrén">
            Más grande y con un borde más grueso.
          </SampleRow>
          <SampleRow
            sample={
              <span className="flex h-7 w-24 items-center pl-2.5">
                <PinSwatch html={lineEndDotHtml('#0d7215') + lineEndNameHtml('Higueras', '#0d7215', 'right')} scale={1} />
              </span>
            }
            title="Cabecera de la línea abierta"
          >
            El anillo del paradero, más grueso, y el nombre del letrero del lado que la línea deja libre. De lejos se
            ven solo las cabeceras; los paraderos aparecen cuando caben separados.
          </SampleRow>
          <SampleRow sample={<PinSwatch html={nearbyStopPinHtml(4)} scale={1} />} title="Paradero cerca de ti">
            Con los minutos a pie.
          </SampleRow>
          <SampleRow sample={<PinSwatch html={terminalPinHtml(false)} scale={1} />} title="Terminal de buses">
            Placa del color del fondo, con borde y pictograma «terminal» del color del texto.
          </SampleRow>
          <SampleRow sample={<PinSwatch html={airportPinHtml(false)} scale={1} />} title="Aeropuerto">
            El pin del terminal con el pictograma «aeropuerto». Su ficha lleva a su paradero de micros, con las
            líneas que pasan de verdad (comprobadas con el GPS), no las del programa.
          </SampleRow>
          <SampleRow sample={<PinSwatch html={corridorPinHtml('Florida', false)} scale={1} />} title="Corredor interurbano sin GTFS">
            Placa gris con el pictograma «interurbano» y el pueblo al que van los buses, donde llegan. El camino es
            una línea gris discontinua (trazado aproximado); nunca el color de una línea con recorrido oficial.
          </SampleRow>
          <SampleRow sample={<DetourSample />} title="Desvío">
            Con la ficha de avisos, la de una línea desviada o la de un paradero que se saltan: el tramo del
            recorrido por donde no pasan, en guiones grises sobre un borde ancho que tapa el color de la línea, con
            sus paraderos en discos grises llenos (los de las líneas son anillos); por dónde van, si el GPS lo
            muestra, en el ámbar de los avisos, y un punto ámbar donde dejan y retoman el recorrido.
          </SampleRow>
          <SampleRow sample={<PinSwatch html={rechargeCenterPinHtml()} scale={1} />} title="Centro de recarga">
            Placa verde con el pictograma «recarga».
          </SampleRow>
          <SampleRow
            sample={
              <span className="flex gap-1.5">
                <RechargePointSwatch sellsCard />
                <RechargePointSwatch sellsCard={false} />
              </span>
            }
            title="Comercio de recarga"
          >
            Cuadrado con borde gris, la forma de la placa en chico: lleno del verde de recarga si vende la tarjeta,
            verde claro si solo la recarga. Crece con el zoom; un círculo verde se leía como una micro chica.
          </SampleRow>
          <SampleRow sample={<PinSwatch html={poiPinHtml('hospital', false)} scale={1} />} title="Lugar que no es de transporte">
            Hospital, universidad, centro comercial: círculo de color con un ícono de Lucide. No son pictogramas
            del sistema porque no son transporte.
          </SampleRow>
          <SampleRow
            sample={
              <span className="flex gap-1">
                <PinSwatch html={plannerPinHtml('A')} scale={0.9} />
                <PinSwatch html={plannerPinHtml('B')} scale={0.9} />
              </span>
            }
            title="Planificador"
          >
            Gotas A (origen, verde) y B (destino, rojo), con la letra escrita.
          </SampleRow>
        </ul>
        <p>
          Los atributos de una micro con GPS van en la esquina de arriba a la derecha de su insignia, uno sobre
          otro: el acceso universal (a todo zoom) y, encima, el rayo de micro eléctrica (cuando se dibuja
          como insignia). En la ficha del paradero van junto a la hora de esa micro (como en Cerca de
          ti y en la isla del paradero seguido) y en el globo de la micro, junto a su destino, la eléctrica
          arriba y siempre con su nombre para lectores de pantalla.
        </p>
      </Section>

      <Section title="Accesibilidad">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>Texto con contraste de 4,5:1 o más; formas y bordes de 3:1 o más, en los dos temas.</li>
          <li>Nada se dice solo con color: siempre con una palabra, un código escrito o una forma distinta.</li>
          <li>
            Un pictograma junto a su palabra es mudo para lectores de pantalla. Si va solo, lleva su nombre
            (<code className="font-mono">aria-label</code>).
          </li>
          <li>
            Todo lo que se toca tiene una zona de 44 × 44 px o más en una pantalla táctil, aunque el dibujo sea más
            chico (una casilla, un interruptor, la × de una ficha). Los botones y las filas se dibujan de 40 px.
          </li>
          <li>
            El Símbolo Internacional de Accesibilidad sale junto a una micro solo cuando la fuente en vivo la
            marca con acceso universal, y junto a un recorrido solo cuando el GPS vio andar en él alguna así la
            mayoría de los días de las últimas dos semanas o si es del Biotrén, cuyos trenes lo tienen todos. Nunca en una estimación de horario, nunca por la
            marca o el modelo del bus ni por la empresa.
          </li>
          <li>
            El rayo de micro eléctrica sale junto a una micro cuando su modelo en el Registro Nacional del MTT es
            eléctrico (o la fuente en vivo la marca así), y junto a un recorrido con la misma regla de los días que
            el acceso universal o si es del Biotrén, cuyos trenes son todos eléctricos. Nunca en una estimación de
            horario ni por la empresa. Con el de acceso universal, va arriba.
          </li>
        </ul>
      </Section>

      <Section title="Redacción">
        <p>La voz del visor es la de alguien de Concepción que sabe de micros: clara, breve y sin vender nada.</p>
        <KeyValueList
          items={[
            ['Palabras', '«micro» (no «bus» en la interfaz), «paradero», «Biotrén», «colectivo», «recorrido» y «línea».'],
            ['Horas', '24 horas: «14:05». Minutos: «en 4 min», «hace 6 min».'],
            ['Frases', 'Completas y en oración. Sin signos de exclamación, sin mayúsculas para destacar.'],
            [
              'Origen del dato',
              'El estado, junto al dato: «en vivo», «estimado, sin GPS». La fuente, una vez: al pie de cada ficha, en «Sobre estos datos», y en Fuentes de datos; nunca en cada fila.',
            ],
            ['Lo que no se sabe', 'Se dice que no se sabe («sin GPS ahora»); no se rellena con una estimación.'],
            [
              'Nombrar, no explicar',
              'La interfaz nombra cada cosa y muestra su dato; no dice cómo usarla ni cómo se calcula. Sin instrucciones («Toca…», «Marca la casilla…»), sin paréntesis que aclaran y sin la misma nota en cada fila. La explicación va una sola vez: en «Sobre estos datos» de la ficha, en Fuentes de datos o en el wiki.',
            ],
            [
              'Palabras de oficio',
              '«GTFS», «la fuente», «el servidor», una dirección de API o un comando no van en pantalla. Sí en Fuentes de datos y en el wiki, que son para quien quiere el detalle.',
            ],
            [
              'Sentido',
              <>
                Junto a la insignia, como en un letrero: <RouteBadge code="201" color="#0f766e" size="sm" />{' '}
                <ToDestination destination="Santa Juana" className="font-medium" />. La «a» va en peso normal y gris
                secundario, el destino en el peso del renglón, y no lleva flecha. Dentro de una frase se dice
                «hacia»: «Paraderos hacia Santa Juana». «Hacia Mirador del Pacífico» solo como título de la ficha de un
                recorrido de un solo sentido.
              </>,
            ],
          ]}
        />

        <h3 className="pt-2 text-[14px] font-semibold">Hoja de estilo de textos</h3>
        <p>
          Cada cosa se escribe de una sola forma en todo el visor, y cada forma sale de una sola función del código: si
          cambia, cambia en todas partes.
        </p>
        <KeyValueList
          items={[
            [
              'Fechas',
              <>
                «1 dic 2026»: el día sin cero, el mes abreviado sin punto y el año. Sin día, «abr 2025». Nunca
                «01-12-2026» ni «1-dic-2026» (el wiki cita sus fuentes con la suya). No se cortan entre dos renglones.{' '}
                <code className="font-mono">formatIsoDate</code>.
              </>,
            ],
            [
              'Dos puntas',
              <>
                Con «↔»: «Concepción ↔ Santa Juana», «Chiguayante ↔ Talcahuano». Una línea que va en un solo sentido no
                tiene dos puntas: se escribe «a Mirador del Pacífico». <code className="font-mono">placePair</code>,{' '}
                <code className="font-mono">routeRowText</code>.
              </>,
            ],
            [
              'Lugares en orden',
              'Con «–» entre espacios: los pueblos por los que pasa un bus rural, en orden, y los nombres que la micro escribe así («Tomé – Dichato»). Nunca para las dos puntas de un recorrido.',
            ],
            ['Rangos de horas', 'Con «–» pegado: «06:30–22:30». Frecuencia: «cada ~5 min»; «~» es «más o menos».'],
            [
              'Separador',
              '«·» entre datos de un mismo renglón: «120 m · 2 min a pie». Nunca dos en seguida ni al final.',
            ],
            [
              'Empresa',
              <>
                Solo si la insignia no la dice: la 201 ya dice «Santa Juana»; la 411 «Tomé – Dichato» dice debajo
                «Transportes Tomé». Si no se sabe quién opera (la 302), no se dice nada.{' '}
                <code className="font-mono">routeOperatorNote</code>.
              </>,
            ],
            [
              'Medio',
              'No se repite si la insignia o la lista ya lo dicen: «Biotrén» no va sobre la insignia «L1 Biotrén», ni «Micro» en cada fila de una lista de micros. En el buscador, solo los interurbanos dicen que lo son.',
            ],
          ]}
        />

        <h3 className="pt-2 text-[14px] font-semibold">Mostrar antes que escribir</h3>
        <p>
          Lo que se puede ver no se escribe. Antes de poner una frase en pantalla se busca su forma: una insignia, una
          cifra, un chip con su pictograma, una fila o una gráfica. La frase queda para lo que no tiene forma, y la
          explicación, una sola vez, en «Sobre estos datos», Fuentes de datos o el wiki.
        </p>
        <DataTable columns={['El dato', 'En vez de la frase', 'Su forma']}>
          {SHOW_DONT_WRITE.map(([what, sentence, form]) => (
            <tr key={what}>
              <td className="px-3 py-2 font-medium">{what}</td>
              <td className="px-3 py-2 text-muted-foreground">{sentence}</td>
              <td className="px-3 py-2">{form}</td>
            </tr>
          ))}
        </DataTable>
        <p>Cuánto texto cabe en cada lugar, por bloque o párrafo:</p>
        <KeyValueList
          items={[
            ['Pantalla', '16 palabras y una oración: fichas, avisos, filas, controles y globos del mapa. Es un título o un dato.'],
            ['Para leer', '60 palabras y tres oraciones: lo plegado, «Sobre estos datos» y Fuentes de datos. Lo que enumera va en lista o tabla.'],
            ['Wiki', '90 palabras y cinco oraciones. Las cifras en serie van en tabla, ficha o gráfica.'],
          ]}
        />
        <p className={CAPTION}>
          Dos pruebas lo miden en cada cambio: los textos del código y cada pantalla ya armada en un teléfono. Lo que pasaba
          del tope el 14 dic 2026 se rehízo en piezas hasta el 15 dic 2026: hoy ningún texto pasa del tope.
        </p>
      </Section>

      <Section title="Descargas">
        <p>
          Los archivos de marca y los pictogramas están en la carpeta{' '}
          <code className="font-mono">/brand/</code> del sitio. Los SVG se escalan sin perder calidad.
        </p>
        <ul className="divide-y rounded-md border">
          {DOWNLOADS.map((d) => (
            <li key={d.href} className="px-3 py-2 text-[13px] leading-snug">
              <a href={d.href} download className={cn(LINK, 'font-medium')}>
                {d.label}
              </a>
              <div className="text-[12px] text-muted-foreground">{d.note}</div>
            </li>
          ))}
        </ul>
        <p className="text-[13px]">Pictogramas, uno por archivo, en tinta:</p>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
          {PICTOGRAM_IDS.map((id) => (
            <li key={id}>
              <a href={`/brand/pictogramas/${id}.svg`} download className={LINK}>
                {PICTOGRAMS[id].label}
              </a>
            </li>
          ))}
        </ul>
        <p className={CAPTION}>
          La marca identifica a conce.patagua.dev: no la uses para presentar otro servicio como si fuera este.
        </p>
      </Section>

      <CollapsibleSection title="Cómo cambiar el sistema" printable={false}>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Todo sale de <code className="font-mono">src/brand/</code>: la geometría del isotipo (
            <code className="font-mono">isotipo.ts</code>), las palabras contorneadas (
            <code className="font-mono">wordmark.ts</code>), el armado de la insignia, del logotipo y del ícono (
            <code className="font-mono">logo.ts</code>, con las medidas de la insignia de línea en{' '}
            <code className="font-mono">INSIGNIA</code>) y los pictogramas (
            <code className="font-mono">pictograms.ts</code>).
          </li>
          <li>
            Después de un cambio, <code className="font-mono">npm run brand:build</code> vuelve a escribir los
            SVG y PNG de <code className="font-mono">public/</code>. Una prueba falla si los archivos quedaron
            desactualizados. Los planos llevan el logotipo: después, <code className="font-mono">npm run diagram:build</code>{' '}
            y <code className="font-mono">npm run map:build</code>.
          </li>
          <li>
            Las palabras del logotipo salen de Roboto Condensed con{' '}
            <code className="font-mono">python3 scripts/outline-wordmark.py</code> (fontTools y uharfbuzz), que
            escribe <code className="font-mono">wordmark.ts</code>: para cambiar el grosor o el espaciado del
            logotipo, se cambia ahí y se vuelve a correr.
          </li>
          <li>
            Los colores de la interfaz son los tokens de <code className="font-mono">src/index.css</code>; el mapa
            los repite en <code className="font-mono">src/lib/map-theme.ts</code> y{' '}
            <code className="font-mono">basemap-style.ts</code> (las pruebas avisan si dejan de calzar).
          </li>
          <li>
            Un pictograma nuevo entra a <code className="font-mono">pictograms.ts</code> con su uso y su
            referencia, y aparece solo en esta página y en las descargas.
          </li>
          <li>
            Los pines del mapa están en <code className="font-mono">src/components/map/pin-html.ts</code> y las
            micros en <code className="font-mono">vehicle-symbol.ts</code>: esta página los muestra con el mismo
            código.
          </li>
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Referencias y licencias">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Inter, JetBrains Mono y Roboto Condensed: SIL Open Font License 1.1. Las palabras del logotipo están
            contorneadas desde Roboto Condensed.
          </li>
          <li>Íconos de acción: Lucide, licencia ISC.</li>
          <li>
            Símbolo Internacional de Accesibilidad: de uso libre; trazos propios que siguen las proporciones de
            la norma.
          </li>
          <li>
            Pictogramas de modos: dibujo propio con las vistas de la norma ISO 7001; no son copias de sus
            originales.
          </li>
          <li>Los manuales del DTPM y de la DTPR se citaron como referencia; no se usa ningún archivo suyo.</li>
        </ul>
        <Sources>
          <SourceLink href="https://rsms.me/inter/">Inter · Rasmus Andersson</SourceLink>
          <SourceLink href="https://www.jetbrains.com/lp/mono/">JetBrains Mono</SourceLink>
          <SourceLink href="https://github.com/googlefonts/RobotoCondensed">Roboto Condensed</SourceLink>
          <SourceLink href="https://lucide.dev/license">Lucide · licencia</SourceLink>
          <SourceLink href="https://www.w3.org/TR/WCAG22/">WCAG 2.2 · W3C</SourceLink>
        </Sources>
      </CollapsibleSection>
    </div>
  );
}
