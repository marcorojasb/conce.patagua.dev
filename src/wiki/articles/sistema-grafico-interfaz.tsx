// Segunda parte del manual de normas gráficas: fundamentos de la interfaz
// (espaciado, radios, superficies, foco, toque, movimiento, temas), los
// componentes con muestras vivas (los mismos de src/components/ui), la
// paleta del mapa base y de las capas, y las escalas de datos. La marca, los pictogramas y el mapa de
// la red están en sistema-grafico.tsx. Sin datos GTFS.

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Accessibility,
  ArrowDownToDot,
  ArrowRight,
  ArrowUpFromDot,
  BusFront,
  Clock,
  Gauge,
  Info,
  Navigation2,
  Plus,
  Radio,
  Ruler,
  Store,
  Ticket,
} from 'lucide-react';
import { AccessSymbol } from '@/components/access-symbol';
import { SymbolStack } from '@/components/symbol-stack';
import { JourneyBar, JourneyBarLegend } from '@/components/journey-bar';
import { ServiceDayAxis, ServiceDayStrip } from '@/components/route-detail/service-day-strip';
import { ElectricSymbol, Pictogram } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { PlacePair } from '@/components/place-pair';
import { CenterOnMapButton, SheetActions, TitleActions, WithMapButton } from '@/components/sheet-actions';
import { Button } from '@/components/ui/button';
import { Checkbox, type CheckboxState } from '@/components/ui/checkbox';
import { CompareBars } from '@/components/ui/compare-bars';
import { DataRows, SourceChip, TermList } from '@/components/ui/data-rows';
import { FactLine } from '@/components/ui/fact-line';
import { FigureRow } from '@/components/ui/figure-row';
import { FilterField } from '@/components/ui/filter-field';
import { LayerSwatch } from '@/components/map/layer-swatches';
import { CreditsText } from '@/components/map/map-credits';
import { BareSwatches } from '@/components/map/map-swatches';
import { StartPoints } from '@/components/start-points';
import type { StartActions } from '@/types/ui-contracts';
import { MAP_LAYER_BY_KEY, type MapLayerKey } from '@/lib/map-layers';
import { HeadwayTicks } from '@/components/ui/headway-ticks';
import { ScheduleGrid } from '@/components/ui/schedule-grid';
import { StageSteps } from '@/components/ui/stage-steps';
import { StopStrip } from '@/components/ui/stop-strip';
import { Timeline } from '@/components/ui/timeline';
import { WeekDays } from '@/components/ui/week-days';
import { Kbd } from '@/components/ui/kbd';
import { List } from '@/components/ui/list';
import { ScaleRamp } from '@/components/ui/scale-ramp';
import { ScrollRow } from '@/components/ui/scroll-row';
import { LineBadges, type BadgeLine } from '@/components/line-badges';
import { LineRow } from '@/components/line-row';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SelectChip } from '@/components/ui/select-chip';
import { StatTile } from '@/components/ui/stat-tile';
import { StatusChip } from '@/components/ui/status-chip';
import { StatusDot } from '@/components/ui/status-dot';
import { Switch } from '@/components/ui/switch';
import { useCurrentTheme } from '@/hooks/use-theme';
import { BASEMAP_PALETTE } from '@/lib/basemap-style';
import { barScale, type JourneyBar as Bar } from '@/lib/journey-bar';
import { POI_LABEL } from '@/components/map/pin-html';
import { tooltipRows, type MapTooltipContent } from '@/components/map/tooltip-content';
import { FUTURE_MODE_LABEL, type FutureProjectMode } from '@/data/future-projects';
import {
  COVERAGE_BINS,
  COVERAGE_OPACITY,
  FUTURE_LINE,
  FUTURE_PROJECT_COLOR,
  MAP_THEME,
  POI_COLOR,
  RECHARGE_COLOR,
  SCHOOL_COLOR,
  SEVERITY_COLOR,
  SEVERITY_LEVELS,
  TRAFFIC_COLOR,
  TRAFFIC_SEVERITY,
  type SchoolKindColor,
  type SeverityLevel,
} from '@/lib/map-theme';
import { blendOver, COLOR_VISION_LABEL, COLOR_VISIONS, colorDistance, minStepDistance, simulateColorVision } from '@/lib/color-vision';
import { SPEED_BREAKS, SPEED_LEVEL_LABEL, SPEED_LEVELS } from '@/lib/bus-speeds';
import { categorize } from '@/hooks/use-air-quality';
import type { PoiCategory, Theme } from '@/types/transport';
import { cn } from '@/lib/utils';
import { CollapsibleSection, FactStrip, KeyValueList, Lead, Section } from './_components';
import { RowsSection } from './_rows-manual';

const CAPTION = 'text-[12px] leading-snug text-muted-foreground';

/** Muestra viva con su nombre y la regla de uso. */
/**
 * El componente real y su regla debajo. Una regla de varias partes va como
 * lista, una por renglón, y no como un párrafo que las encadena.
 */
function Specimen({ name, rule, children, className }: { name: string; rule: ReactNode | readonly ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className="overflow-hidden rounded-md border">
      <div className={cn('flex min-h-16 flex-wrap items-center gap-2 bg-card px-3 py-3', className)}>{children}</div>
      <div className="border-t bg-muted/40 px-3 py-2 text-[12px] leading-snug">
        {Array.isArray(rule) ? (
          <>
            <span className="font-medium text-foreground">{name}</span>
            <ul className="mt-1 ml-4 list-disc space-y-0.5 text-muted-foreground marker:text-muted-foreground">
              {rule.map((part, i) => (
                <li key={i}>{part}</li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <span className="font-medium text-foreground">{name}.</span> <span className="text-muted-foreground">{rule}</span>
          </>
        )}
      </div>
    </div>
  );
}

/** El globo del mapa con su contenido real (tooltip-content.ts), fuera del mapa. */
function MapGlobe({ content }: { content: MapTooltipContent }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(content);
  useLayoutEffect(() => {
    ref.current?.replaceChildren(...tooltipRows(JSON.parse(key) as MapTooltipContent));
  }, [key]);
  return <div ref={ref} className="map-tooltip map-tooltip-sample" />;
}

/** Tres opciones de Talcahuano a la UdeC, como en el planificador (minutos de ejemplo). */
const BAR_SAMPLES: { label: string; badges: [string, string][]; bar: Bar }[] = [
  {
    label: '54–64 min',
    badges: [['80Z', '#0d7215']],
    bar: {
      pieces: [
        { kind: 'walk', minutes: 4 },
        { kind: 'wait', minutes: 1, leg: 0 },
        { kind: 'ride', minutes: 39, leg: 0, color: '#0d7215' },
        { kind: 'walk', minutes: 10 },
      ],
      minutes: 54,
      slowExtra: 10,
      unknownWait: false,
    },
  },
  {
    label: '57–68 min',
    badges: [
      ['12B', '#0071ca'],
      ['401', '#0f766e'],
    ],
    bar: {
      pieces: [
        { kind: 'walk', minutes: 3 },
        { kind: 'wait', minutes: 4, leg: 0 },
        { kind: 'ride', minutes: 25, leg: 0, color: '#0071ca' },
        { kind: 'walk', minutes: 1 },
        { kind: 'wait', minutes: 4, leg: 1 },
        { kind: 'ride', minutes: 15, leg: 1, color: '#0f766e' },
        { kind: 'walk', minutes: 5 },
      ],
      minutes: 57,
      slowExtra: 11,
      unknownWait: false,
    },
  },
  {
    label: '66–70 min',
    badges: [
      ['L1', '#0284c7'],
      ['401', '#0f766e'],
    ],
    bar: {
      pieces: [
        { kind: 'walk', minutes: 12 },
        { kind: 'wait', minutes: 9, leg: 0 },
        { kind: 'ride', minutes: 27, leg: 0, color: '#0284c7' },
        { kind: 'walk', minutes: 2 },
        { kind: 'wait', minutes: 4, leg: 1 },
        { kind: 'ride', minutes: 7, leg: 1, color: '#0f766e' },
        { kind: 'walk', minutes: 5 },
      ],
      minutes: 66,
      slowExtra: 4,
      unknownWait: false,
    },
  },
];

function JourneyBarSample() {
  const scale = barScale(BAR_SAMPLES.map((sample) => sample.bar));
  return (
    <ul className="w-[22rem] max-w-full divide-y">
      {BAR_SAMPLES.map((sample) => (
        <li key={sample.label} className="space-y-1.5 py-2">
          <span className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1">
              {sample.badges.map(([code, color]) => (
                <RouteBadge key={code} code={code} color={color} size="sm" />
              ))}
            </span>
            <span className="text-cuerpo font-semibold tabular-nums">{sample.label}</span>
          </span>
          <JourneyBar bar={sample.bar} scale={scale} />
        </li>
      ))}
    </ul>
  );
}

function Swatch({ hex, label, note }: { hex: string; label: string; note?: string }) {
  return (
    <li className="flex items-center gap-2.5 py-1.5">
      <span aria-hidden className="size-7 shrink-0 rounded-md border border-foreground/10" style={{ background: hex }} />
      <span className="min-w-0 text-[13px] leading-snug">
        {label} <code className="font-mono text-[12px] text-muted-foreground">{hex}</code>
        {note && <span className="block text-[12px] text-muted-foreground">{note}</span>}
      </span>
    </li>
  );
}

// Copia de SCHOOL_KIND_LABEL (schools-layer.tsx importa Leaflet, que el wiki no carga).
const SCHOOL_LABEL: Record<SchoolKindColor, string> = {
  kindergarten: 'Jardín infantil',
  school: 'Colegio o liceo',
  college: 'Instituto o CFT',
  university: 'Universidad',
};

function LayerColors({
  title,
  rule,
  items,
  dashed = false,
}: {
  title: string;
  rule: string;
  items: Array<[string, string]>;
  dashed?: boolean;
}) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold">{title}</h3>
      <ul className="py-1">
        {items.map(([label, hex]) => (
          <li key={label} className="flex items-center gap-2 py-1 text-[13px]">
            {dashed ? (
              <svg aria-hidden width="28" height="6" className="shrink-0">
                <line x1="0" y1="3" x2="28" y2="3" stroke={hex} strokeWidth="4" strokeDasharray={FUTURE_LINE.dash} />
              </svg>
            ) : (
              <span aria-hidden className="size-4 shrink-0 rounded-full border-2 border-white shadow-sm" style={{ background: hex }} />
            )}
            <span className="first-letter:uppercase">{label}</span>
            <code className="font-mono text-[12px] text-muted-foreground">{hex}</code>
          </li>
        ))}
      </ul>
      <p className={CAPTION}>{rule}</p>
    </div>
  );
}

const THEME_NAME: Record<Theme, string> = { light: 'claro', dark: 'oscuro' };
const fmt = (n: number, digits = 2) => n.toLocaleString('es-CL', { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Copia de TRAFFIC_LEVEL_LABEL de la leyenda (map-legend.tsx importa el mapa, que el wiki no carga).
const TRAFFIC_LABEL = { slower: 'Algo lenta', slow: 'Lenta', jammed: 'Muy lenta' } as const;
const TRAFFIC_STEPS = new Set<SeverityLevel>(Object.values(TRAFFIC_SEVERITY));

/** Qué dice cada paso de la escala en cada capa. */
const SEVERITY_USES: Record<SeverityLevel, { speed: string; traffic: string; coverage: string }> = Object.fromEntries(
  SEVERITY_LEVELS.map((level) => {
    const traffic = (Object.keys(TRAFFIC_SEVERITY) as Array<keyof typeof TRAFFIC_SEVERITY>).find((k) => TRAFFIC_SEVERITY[k] === level);
    return [
      level,
      {
        speed: SPEED_LEVEL_LABEL[level],
        traffic: traffic ? TRAFFIC_LABEL[traffic] : level === 0 ? 'Flujo libre: no se pinta' : 'Sin uso',
        coverage: COVERAGE_BINS[level].label,
      },
    ];
  }),
) as Record<SeverityLevel, { speed: string; traffic: string; coverage: string }>;

// La cobertura de antes (Tailwind 700/600/400/500/600, de verde a rojo), solo para mostrar por qué se cambió.
const OLD_COVERAGE = ['#15803d', '#65a30d', '#facc15', '#f97316', '#dc2626'];

/** Los cinco pasos sobre la tierra de un tema: como trazo (velocidad, tráfico) y como relleno (cobertura). */
function SeverityOnLand({ theme }: { theme: Theme }) {
  const land = MAP_THEME[theme].land;
  const ink = theme === 'dark' ? '#fafafa' : '#27272a';
  return (
    <figure className="overflow-hidden rounded-md border">
      <div className="space-y-2 px-3 py-3" style={{ background: land, color: ink }}>
        <svg viewBox="0 0 250 14" className="block h-auto w-full" role="img" aria-label={`Trazos de los cinco pasos sobre el mapa ${THEME_NAME[theme]}`}>
          {SEVERITY_COLOR[theme].map((hex, i) => (
            <line key={hex} x1={i * 50 + 6} x2={i * 50 + 44} y1="7" y2="7" stroke={hex} strokeWidth="5" strokeLinecap="round" />
          ))}
        </svg>
        <div className="grid grid-cols-5 gap-1.5" aria-hidden>
          {SEVERITY_COLOR[theme].map((hex) => (
            <span key={hex} className="h-6 rounded-sm" style={{ background: blendOver(hex, land, COVERAGE_OPACITY) }} />
          ))}
        </div>
        <div className="grid grid-cols-5 gap-1.5 text-center font-mono text-[11px]">
          {SEVERITY_COLOR[theme].map((hex, i) => (
            <span key={hex}>
              {i}
              <span className="block opacity-75">{hex}</span>
            </span>
          ))}
        </div>
      </div>
      <figcaption className="border-t bg-muted/40 px-3 py-2 text-[12px] leading-snug text-muted-foreground">
        Tema {THEME_NAME[theme]}: arriba el trazo, abajo el relleno al {Math.round(COVERAGE_OPACITY * 100)}{'\u00a0'}%, como
        la cobertura.
      </figcaption>
    </figure>
  );
}

/** Una fila de muestras tal como se verían con un tipo de visión, con la menor distancia entre dos de ellas. */
function VisionRow({ label, colors, distance }: { label: string; colors: readonly string[]; distance: number }) {
  return (
    <li className="grid grid-cols-[minmax(0,9.5rem)_1fr_3rem] items-center gap-2 py-1 text-[12px]">
      <span className="leading-tight">{label}</span>
      <span className="grid grid-cols-5 gap-1" aria-hidden>
        {colors.map((hex, i) => (
          <span key={i} className="h-4 rounded-sm" style={{ background: hex }} />
        ))}
      </span>
      <span className="text-right font-mono tabular-nums text-muted-foreground">{fmt(distance, 3)}</span>
    </li>
  );
}

function SeverityVisions({ theme }: { theme: Theme }) {
  const land = MAP_THEME[theme].land;
  const ramp = SEVERITY_COLOR[theme];
  const filled = ramp.map((hex) => blendOver(hex, land, COVERAGE_OPACITY));
  const oldFilled = OLD_COVERAGE.map((hex) => blendOver(hex, land, 0.4));
  const oldDeutan = oldFilled.map((hex) => simulateColorVision(hex, 'deutan'));
  return (
    // Cada bloque entero en una página del PDF.
    <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      <div className="break-inside-avoid">
        <h3 className="text-[13px] font-semibold">Trazo, tema {THEME_NAME[theme]}</h3>
        <ul>
          {COLOR_VISIONS.map((vision) => (
            <VisionRow
              key={vision}
              label={COLOR_VISION_LABEL[vision]}
              colors={ramp.map((hex) => simulateColorVision(hex, vision))}
              distance={minStepDistance(ramp, vision)}
            />
          ))}
        </ul>
      </div>
      <div className="break-inside-avoid">
        <h3 className="text-[13px] font-semibold">Relleno de cobertura, tema {THEME_NAME[theme]}</h3>
        <ul>
          {COLOR_VISIONS.map((vision) => (
            <VisionRow
              key={vision}
              label={COLOR_VISION_LABEL[vision]}
              colors={filled.map((hex) => simulateColorVision(hex, vision))}
              distance={minStepDistance(filled, vision)}
            />
          ))}
        </ul>
      </div>
      <div className="break-inside-avoid sm:col-span-2">
        <h3 className="text-[13px] font-semibold">Lo que no: verde a rojo</h3>
        <ul>
          <VisionRow label="Cobertura de antes, deuteranopía" colors={oldDeutan} distance={minStepDistance(oldFilled, 'deutan')} />
        </ul>
        <p className={CAPTION}>
          Así se veía la cobertura de antes (verde a rojo, al 40{'\u00a0'}%) con deuteranopía: el primer paso y el
          último quedan a {fmt(colorDistance(oldDeutan[0], oldDeutan[4]), 3)}, casi el mismo color, y el amarillo del
          medio es más claro que los dos. El número de la derecha es la menor distancia OKLab entre dos pasos: 0,02
          apenas se nota, y una escala del mapa pide 0,05 en el trazo y 0,04 en el relleno.
        </p>
      </div>
    </div>
  );
}

function AirQualityScale() {
  const categories = [10, 60, 90, 130, 200].map((pm) => categorize(pm));
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 py-1">
      {categories.map((c) => (
        <li key={c.level} className="flex items-center gap-1.5 text-[13px]">
          <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: c.color }} />
          {c.label}
        </li>
      ))}
    </ul>
  );
}

/** Escala de espaciado: barras de N × 4 px. */
function SpacingScale() {
  const steps: Array<[string, number, string]> = [
    ['1', 4, 'Entre ícono y texto en chips pequeños.'],
    ['1.5', 6, 'Entre pictograma y texto en títulos de sección y filas.'],
    ['2', 8, 'Entre elementos de una fila; alto de relleno de una fila de lista.'],
    ['3', 12, 'Relleno lateral de avisos, tablas y paneles.'],
    ['4', 16, 'Relleno de las fichas.'],
    ['6', 24, 'Entre secciones de una ficha.'],
  ];
  return (
    <ul className="space-y-1.5">
      {steps.map(([token, px, use]) => (
        <li key={token} className="grid grid-cols-[3.5rem_4rem_1fr] items-center gap-2 text-[13px]">
          <code className="font-mono text-[12px]">{token}</code>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 rounded-sm bg-foreground/70" style={{ width: px }} />
            <span className="text-[12px] text-muted-foreground">{px} px</span>
          </span>
          <span className="text-[12px] leading-snug text-muted-foreground">{use}</span>
        </li>
      ))}
    </ul>
  );
}

function SegmentedSample() {
  const [scope, setScope] = useState<'visible' | 'all'>('visible');
  return (
    <SegmentedControl
      label="Qué micros mostrar (muestra)"
      variant="radio"
      value={scope}
      onChange={setScope}
      className="w-full max-w-xs"
      options={[
        { value: 'visible', label: 'Mis líneas' },
        { value: 'all', label: 'Toda la red' },
      ]}
    />
  );
}

/** Los filtros del planificador: uno como viene y otro cambiado. */
const noop = () => {};
/** Las del teléfono, con «Líneas»: en el computador la barra de recorridos ya está a la vista. */
/** Tres tacos de la misma lista, contra la escala del más largo. */
const SCALE_SAMPLE = [
  { street: 'Avenida Los Carrera', today: 21, usual: 1 },
  { street: 'Colón', today: 9, usual: 3 },
  { street: 'Paicaví', today: 3, usual: 1 },
];

const BADGES_SAMPLE: BadgeLine[] = (
  [
  ['02A/D', '#b38800'], ['10J/L', '#4e0963'], ['13G/S', '#ce5504'], ['17M/C', '#0071ca'],
  ['20Z/W', '#0071ca'], ['22X/E', '#0071ca'], ['23N/T', '#ad0101'], ['30R/D', '#049684'],
  ['41C/R', '#ad0101'], ['44E/U', '#ce5504'], ['60Y/K', '#b38800'], ['63K/P', '#b38800'],
  ['71Z/I', '#ad0101'], ['80L/Z', '#0b7a1e'],
  ['81S/C', '#b38800'], ['30Q/E', '#0b7a1e'], ['56G/N', '#0071ca'],
  ] as const
).map(([code, color]) => ({ service: code, code, color, routeId: code, directionId: null }));

const START_SAMPLE: StartActions = {
  onOpenLines: noop,
  onShowStops: noop,
  onOpenPlanner: noop,
  onShowAll: noop,
  onSelectRoute: noop,
  onSelectStop: noop,
};

/** Una de cada forma: punto, pin, trazo, escala, puntos por tipo y áreas. */
const LAYER_SAMPLES: readonly MapLayerKey[] = ['paraderos', 'terminals', 'rural', 'speeds', 'health', 'greenspace'];

function FilterFieldSample() {
  const [query, setQuery] = useState('62');
  return (
    <div className="flex w-full max-w-xs">
      <FilterField value={query} onChange={setQuery} onClear={() => setQuery('')} placeholder="Línea o destino" aria-label="Filtro (muestra)" />
    </div>
  );
}

function SelectChipSample() {
  const [when, setWhen] = useState<'now' | 'arrive'>('now');
  const [kind, setKind] = useState<'adult' | 'student'>('student');
  return (
    <div className="flex flex-wrap gap-1.5">
      <SelectChip
        label="Cuándo (muestra)"
        icon={<Clock />}
        value={when}
        onChange={setWhen}
        changed={when !== 'now'}
        options={[
          { value: 'now', label: 'Ahora', option: 'Salir ahora' },
          { value: 'arrive', label: 'Llegar a las' },
        ]}
      />
      <SelectChip
        label="Pasaje de (muestra)"
        icon={<Ticket />}
        value={kind}
        onChange={setKind}
        changed={kind !== 'adult'}
        options={[
          { value: 'adult', label: 'Adulto' },
          { value: 'student', label: 'Estudiante', option: 'Estudiante (TNE)' },
        ]}
      />
    </div>
  );
}

/** Una línea con dos recorridos: la casilla del grupo queda a medias si hay uno solo marcado. */
function CheckboxSample() {
  const [on, setOn] = useState<readonly boolean[]>([true, false]);
  const group: CheckboxState = on.every(Boolean) ? true : on.some(Boolean) ? 'mixed' : false;
  const row = 'flex items-center justify-between gap-3 text-[13px]';
  return (
    <div className="w-full max-w-xs">
      <div className={cn(row, 'font-semibold')}>
        Línea 10 entera
        <Checkbox checked={group} onCheckedChange={(v) => setOn([v, v])} aria-label="Ver toda la línea 10 en el mapa (muestra)" />
      </div>
      {['10A/N', '10B/O'].map((code, i) => (
        <div key={code} className={cn(row, 'ml-2 border-l pl-2')}>
          <span className="font-mono">{code}</span>
          <Checkbox
            checked={on[i]}
            onCheckedChange={(v) => setOn(on.map((x, j) => (j === i ? v : x)))}
            aria-label={`Ver ${code} en el mapa (muestra)`}
          />
        </div>
      ))}
    </div>
  );
}

function ScaleRampSample({ theme }: { theme: Theme }) {
  // La misma regla de la leyenda de Velocidad: de la más lenta a la más rápida, con los km/h de cada corte.
  const steps = [...SPEED_LEVELS]
    .reverse()
    .map((level) => ({ color: SEVERITY_COLOR[theme][level], name: SPEED_LEVEL_LABEL[level] }));
  return (
    <ScaleRamp
      className="w-full max-w-[220px] text-[11px]"
      steps={steps}
      cuts={[null, ...[...SPEED_BREAKS].reverse().map(String), null]}
    />
  );
}

function SwitchSample() {
  const [on, setOn] = useState(true);
  return (
    <label className="flex w-full max-w-xs cursor-pointer items-center justify-between gap-3 text-[13px] font-medium">
      Velocidad de las micros
      <Switch checked={on} onCheckedChange={setOn} />
    </label>
  );
}

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps the manual's order and copy review coherent.
export default function SistemaGraficoInterfaz() {
  const theme = useCurrentTheme();
  const base = BASEMAP_PALETTE[theme];
  const mapTheme = MAP_THEME[theme];
  const future = FUTURE_PROJECT_COLOR[theme];
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Lead
        infobox={
          <FactStrip
            items={[
              { label: 'Radio base', value: '8 px' },
              { label: 'Toque mínimo', value: '44 × 44 px con el dedo' },
              { label: 'Superficies', value: '3, opacas' },
              { label: 'Texto mínimo', value: '11 px' },
              { label: 'Movimiento', value: '150 a 220 ms' },
            ]}
            snapshot="8 dic 2026"
          />
        }
      >
        <p>
          <strong>Sistema gráfico · interfaz</strong> es la segunda parte del manual de normas gráficas; la
          primera, <a href="/wiki/sistema-grafico">Sistema gráfico del visor</a>, trae la marca, el color, la letra y
          los pictogramas. Aquí van los fundamentos de la interfaz (espaciado, radios, superficies, foco, toque,
          movimiento y temas) y cada componente como aparece en el visor, con la regla de cuándo usarlo. Las muestras
          son los mismos componentes de <code className="font-mono">src/components/ui</code>.
        </p>
        <p>
          Al final van la paleta del mapa base y de las capas temáticas, en el tema que tengas puesto, y la escala
          única para los datos que van de bien a mal, probada con daltonismo. Las piezas para redes están en la
          tercera parte, <a href="/wiki/sistema-grafico-piezas">Sistema gráfico · piezas para compartir</a>, y «Ir»,
          la guía paso a paso del planificador, en la cuarta, <a href="/wiki/sistema-grafico-ir">Sistema gráfico · Ir
          paso a paso</a>.
        </p>
      </Lead>

      <Section title="Fundamentos">
        <h3 className="text-[14px] font-semibold">Espaciado</h3>
        <p>
          Todo se mide en pasos de 4 px (la escala de Tailwind). Dentro de un mismo bloque, el espacio crece
          con la distancia de significado: poco entre un ícono y su palabra, más entre filas, mucho entre
          secciones.
        </p>
        <SpacingScale />

        <h3 className="pt-2 text-[14px] font-semibold">Radios</h3>
        <KeyValueList
          items={[
            ['8 px (lg)', 'Superficies que flotan: controles sobre el mapa, fichas, paneles, leyenda.'],
            ['6 px (md)', 'Lo que va dentro: botones, insignias de línea, chips, avisos, campos.'],
            ['4 px (sm)', 'Detalles chicos: teclas, barras de progreso.'],
            ['22 %', 'Placas de pictograma (el manual de marca).'],
            ['Redondo', 'Solo lo que es un punto: paraderos, puntos de estado, mi ubicación, micro estimada.'],
          ]}
        />

        <h3 className="pt-2 text-[14px] font-semibold">Superficies</h3>
        <p>
          Hay tres, y todo lo que flota sobre el mapa es una de ellas. Son opacas y sin desenfoque: el
          desenfoque cuesta en cada cuadro al arrastrar el mapa en el teléfono, y con transparencia las líneas
          se veían a través del texto.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="surface-control px-3 py-3 text-[13px]">
            <div className="font-medium">Control</div>
            <div className={CAPTION}>Borde y sombra media. Micros en el mapa, leyenda, riel.</div>
          </div>
          <div className="surface-panel px-3 py-3 text-[13px]">
            <div className="font-medium">Panel</div>
            <div className={CAPTION}>Sombra grande. Fichas, buscador, herramientas.</div>
          </div>
          <div className="grid place-items-start">
            <div className="surface-tooltip">
              <div className="font-medium">Tooltip</div>
              <div className="text-muted-foreground">Una o dos líneas, 12 px. El del mapa, hasta tres.</div>
            </div>
          </div>
        </div>

        <h3 className="pt-2 text-[14px] font-semibold">Foco y toque</h3>
        <ul className="ml-5 list-disc space-y-1">
          <li>
            El foco del teclado es un anillo de 2 px separado por 2 px del color del fondo (
            <code className="font-mono">focus-ring</code>), en todo lo que se puede tocar.
          </li>
          <li>
            En el teléfono, lo que se toca se dibuja de 40 px de alto y tiene una zona de 44 × 44 px o más con el dedo,
            aunque el dibujo sea más chico: la pone una regla de <code className="font-mono">index.css</code> y un
            enlace que hace de botón no va dentro de un párrafo. En el escritorio, 32 a 36 px.
          </li>
          <li>
            Con el dedo, los campos de texto van en 16 px (<code className="font-mono">coarse:text-base</code>): con
            menos, el iPhone amplía la página al tocarlos y la deja así. Fuera del mapa, dos toques seguidos no
            amplían la página (<code className="font-mono">touch-action: manipulation</code> en todo) y, al cerrar
            el teclado, la página vuelve a su lugar. El zoom con dos dedos nunca se quita.
          </li>
          <li>La opción elegida se nota por forma y peso (fondo claro, sombra y negrita), no solo por color.</li>
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm">
            Tócame con Tab
          </Button>
          <span className={CAPTION}>Pasa con el tabulador para ver el anillo de foco.</span>
        </div>

        <h3 className="pt-2 text-[14px] font-semibold">Movimiento</h3>
        <KeyValueList
          items={[
            ['Aparecer', '150 ms, solo opacidad (avisos, menús).'],
            ['Ficha que entra', '220 ms, curva cubic-bezier(0.32, 0.72, 0, 1): rápida al empezar, suave al llegar.'],
            ['Ficha que sale', '200 ms, la misma curva.'],
            ['Hover y cambios de estado', '150 ms, solo color.'],
            [
              'Movimiento reducido',
              'Con la preferencia del sistema todo pasa al instante, incluido el vuelo del mapa. Los indicadores de carga quedan quietos y dicen en texto que cargan.',
            ],
          ]}
        />

        <h3 className="pt-2 text-[14px] font-semibold">Temas</h3>
        <p>
          Claro y oscuro, con los mismos tokens (variables de <code className="font-mono">src/index.css</code>).
          Ningún color se escribe a mano en un componente: se usa el token. Estas muestras siguen el tema que
          tienes puesto.
        </p>
        <ul className="grid gap-x-4 sm:grid-cols-2">
          {[
            ['background', 'bg-background', 'Fondo de página y de superficies.'],
            ['foreground', 'bg-foreground', 'Texto principal, placas de pictograma.'],
            ['muted', 'bg-muted', 'Rieles, chips neutros, cifras.'],
            ['muted-foreground', 'bg-muted-foreground', 'Texto secundario (4,5:1 o más).'],
            ['border', 'bg-border', 'Bordes y separadores de filas.'],
            ['control-selected', 'bg-control-selected', 'Opción elegida sobre el riel gris.'],
            ['live', 'bg-live', 'En vivo.'],
            ['stale', 'bg-stale', 'Dato viejo.'],
          ].map(([token, cls, use]) => (
            <li key={token} className="flex items-center gap-2.5 py-1.5">
              <span aria-hidden className={cn('size-7 shrink-0 rounded-md border border-foreground/15', cls)} />
              <span className="text-[13px] leading-snug">
                <code className="font-mono text-[12px]">--{token}</code>
                <span className="block text-[12px] text-muted-foreground">{use}</span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Componentes">
        <p>
          Cada muestra es el componente real. Si una regla dice «nunca», hay una razón en el código (un
          contraste, un lector de pantalla o una prueba que lo exige).
        </p>
        <div className="grid gap-3">
          <Specimen
            name="Insignia de línea"
            rule={[
              '«Como en la micro»: el código en Roboto Condensed 700 a 22 px sobre el color de pantalla de la línea, en negro o blanco según el fondo.',
              'Al lado, el nombre en Roboto Condensed 500 a 11 px, en los renglones con que va pintado («San / Pedro»), sin «Buses» y nunca cortado.',
              'Con nombre, a la izquierda como la placa; en una lista, todas del ancho de la más ancha, así el destino queda en la misma columna.',
              'Sin nombre, centrada: un sentido dentro de la ficha de su línea.',
              'La línea entera (encabezado en la barra), en gris y con borde: sus recorridos tienen colores distintos.',
              'La chica (13 px), en filas densas y solo con el código.',
            ]}
          >
            <RouteBadge code="22X" color="#0071ca" livery={['San', 'Pedro']} />
            <RouteBadge code="30Q" color="#0d7215" livery={['Ruta', 'Las Playas']} />
            <RouteBadge code="17A" color="#0d7215" livery={['Expresos', 'Chiguayante']} />
            <RouteBadge code="201" color="#0f766e" livery={['Santa', 'Juana']} />
            <RouteBadge code="L1" color="#0284c7" livery={['Biotrén']} />
            <RouteBadge code="10A" color="#b10086" />
            <RouteBadge code="02C-Y" color="#b38800" />
            <RouteBadge code="22" color="" livery={['San', 'Pedro']} neutral />
            <RouteBadge code="201" color="#0f766e" size="sm" />
            <RouteBadge code="30Q" color="#0d7215" size="sm" />
          </Specimen>

          <Specimen
            name="Globo del mapa"
            className="items-start gap-3"
            rule={[
              'Lo que se toca o se señala en el mapa, en tres niveles.',
              'Arriba, la línea principal en negrita con su marca delante: la insignia, la muestra del tramo o el pictograma del paradero.',
              'Al medio, a 12 px, el estado del dato con su pictograma; abajo, a 11 px y en el color secundario, lo demás.',
              <>
                En una micro, el destino como «a Concepción» (la «a» liviana y en gris) y sus atributos como símbolos con nombre.
              </>,
              'En un paradero, al medio las insignias de las líneas que se detienen, como en la fila de paradero: hasta 6 y «+N».',
              'Hasta 18 rem de ancho y, en una micro, tres filas: si algo no cabe, se acorta el texto.',
            ]}
          >
            <MapGlobe
              content={{
                mark: { kind: 'route', code: '201', color: '#0f766e' },
                primary: 'Concepción',
                to: true,
                universalAccess: true,
                middle: { text: 'GPS hace 50 s', tone: 'live', note: 'estimada ~1,1 km adelante' },
                secondary: 'Patente PRUE57',
              }}
            />
            <MapGlobe
              content={{
                mark: { kind: 'route', code: '30Z', color: '#0d7215' },
                primary: 'Hospital Higueras',
                to: true,
                electric: true,
                universalAccess: true,
                middle: { text: 'GPS hace 20 s', tone: 'live' },
                secondary: 'Patente PRUE56',
              }}
            />
            <MapGlobe
              content={{
                mark: { kind: 'route', code: '24F', color: '#1d4ed8' },
                primary: 'Candelaria',
                to: true,
                middle: { text: 'GPS hace 4 min', tone: 'stale' },
                secondary: 'Patente PRUE53',
              }}
            />
            <MapGlobe
              content={{
                mark: { kind: 'route', code: '30E', color: '#0d7215' },
                primary: 'Penco Chico',
                to: true,
                middle: { text: 'Estimada según el programa', tone: 'estimate' },
              }}
            />
            <MapGlobe
              content={{
                mark: { kind: 'swatch', color: SEVERITY_COLOR[theme][2] },
                primary: '17 km/h',
                aside: '6 micros en la última hora',
                middle: { text: 'Freire esq Castellon → Freire esq. Caupolicán' },
              }}
            />
            <MapGlobe
              content={{
                mark: { kind: 'pictogram', id: 'paradero' },
                primary: 'Av. Los Carrera esq Av. Paicavi',
                lines: [
                  { code: '10A', color: '#b10086' },
                  { code: '30Q', color: '#0d7215' },
                  { code: '62H', color: '#1d4ed8' },
                  { code: '13A', color: '#c2410c' },
                  { code: '18Q', color: '#7e22ce' },
                  { code: '41O', color: '#be123c' },
                  { code: '57B', color: '#0e7490' },
                ],
                secondary: 'Paradero · ver llegadas',
              }}
            />
          </Specimen>

          <Specimen
            name="Chip de estado"
            rule="Una o dos palabras sobre el estado de un dato, a 11 px y con AA en los dos temas. El tono dice el estado; la palabra también, siempre."
          >
            <StatusChip tone="live" icon={<Pictogram kind="en-vivo" />}>
              en vivo
            </StatusChip>
            <StatusChip tone="stale" icon={<Pictogram kind="dato-viejo" />}>
              hace 6 min
            </StatusChip>
            <StatusChip tone="estimate">estimado, sin GPS</StatusChip>
            <StatusChip tone="muted" icon={<Pictogram kind="tarjeta" />}>
              tarjeta o efectivo
            </StatusChip>
            <StatusChip tone="dashed" icon={<Accessibility />}>
              Acceso limitado
            </StatusChip>
          </Specimen>

          <Specimen
            name="Atributos de la micro"
            rule="Junto a la hora de esa micro en una llegada en vivo (en el globo del mapa, que no tiene hora, junto a su destino), nunca en una estimación del horario. Si lleva los dos, van uno sobre otro en el lugar de uno: la eléctrica arriba, el acceso universal abajo (SymbolStack). Lo mismo junto a la insignia de un recorrido. Cada uno lleva su nombre para lectores de pantalla."
          >
            <span className="flex items-center gap-1.5 text-[15px] font-semibold text-live">
              <AccessSymbol /> 4 min
            </span>
            <span className="flex items-center gap-1.5 text-[15px] font-semibold text-live">
              <ElectricSymbol /> llegando
            </span>
            <span className="flex items-center gap-1.5 text-[15px] font-semibold text-live">
              <SymbolStack>
                <ElectricSymbol className="size-3.5" />
                <AccessSymbol className="size-3.5" />
              </SymbolStack>{' '}
              6 min
            </span>
          </Specimen>

          <Specimen
            name="Punto de estado"
            rule="Marca la excepción en una fila de lista (una línea fuera de horario ahora): lo normal va sin punto. Lleva su texto en aria-label y title. No va junto a un texto que ya dice el estado."
          >
            <span className="flex items-center gap-1.5 text-[13px]">
              <StatusDot on={false} label="Fuera de horario ahora" /> Fuera de horario
            </span>
          </Specimen>

          <Specimen
            name="Aviso"
            rule="Una nota que la persona tiene que leer. Texto siempre en el color principal; el tono va en el borde, el fondo y el ícono. Uno por motivo, no uno por párrafo."
            className="block space-y-2"
          >
            <Notice icon={<Info />}>Nota neutra: de dónde sale un dato o qué falta.</Notice>
            <Notice tone="warning" icon={<Pictogram kind="dato-viejo" />}>
              Dato viejo: la fuente no entrega nada nuevo desde hace 6 min.
            </Notice>
            <Notice tone="success" icon={<Pictogram kind="en-vivo" />}>
              Llegadas en vivo activadas.
            </Notice>
            <Notice tone="danger" icon={<Info />}>
              No se pudo consultar la fuente.
            </Notice>
          </Specimen>

          <Specimen
            name="Título de sección"
            rule="En oración, 15 px («destacado») y seminegrita, con un pictograma solo si es un concepto de transporte. A la derecha, un dato corto (cuándo se actualizó, cuántos hay)."
            className="block"
          >
            <SectionLabel icon={<Pictogram kind="en-vivo" className="text-live" />} aside="recién">
              Llegadas en vivo
            </SectionLabel>
          </Specimen>

          <Specimen
            name="Lista"
            rule="Filas separadas por líneas, no una tarjeta por fila. Con acción, toda la fila es el botón; sin acción, no parece tocable."
            className="block"
          >
            <List>
              <LineRow code="62H" color="#1d4ed8" destination="Lirquén" detail="a 211 m · patente PRUE20" arrival={{ minutes: 1, live: true }} onClick={() => {}} />
              <LineRow code="30Q" color="#0d7215" destination="Higueras" detail={<StatusChip tone="estimate">estimado, sin GPS</StatusChip>} arrival={{ minutes: 6, live: false }} />
            </List>
          </Specimen>

          <Specimen
            name="Barra de tiempo"
            rule={[
              'Compara de una mirada las opciones del planificador: cada trecho es tan largo como sus minutos.',
              'Piezas de 8 px de alto, con las puntas redondas y 2 px entre ellas: a pie en puntos, la espera en gris y cada micro o tren en el color de su insignia.',
              'Al final, una línea delgada con tope hasta donde termina el viaje un día lento (desde 2 min, como el rango del total).',
              'Todas las barras de una lista en la misma escala: la más larga, con su día lento, ocupa el ancho.',
              'Una espera que no se sabe no se dibuja; una opción sin minutos del GPS va sin barra.',
              'Es para el ojo: debajo van las cifras con su pictograma (peatón 990 m, reloj de arena ~1 min, micro 39 min); el lector de pantalla oye las cifras y no la barra.',
              'El paso a paso de la opción abierta repite los trazos de arriba abajo, con los minutos a la derecha; el mapa dibuja el viaje con ellos.',
            ]}
            className="block"
          >
            <JourneyBarSample />
            <JourneyBarLegend className="mt-2 w-[22rem] max-w-full text-detalle text-muted-foreground" />
          </Specimen>

          <Specimen
            name="Cifra"
            rule="Un número que importa, con su rótulo arriba y, si hace falta, un detalle abajo. Cifras tabulares."
          >
            <StatTile label="Tarifa adulto" value="$580" detail="tarjeta o efectivo" className="w-36" />
            <StatTile label="Frecuencia" value="cada 5 min" compact className="w-36" />
          </Specimen>

          <Specimen
            name="Botones"
            rule="En la fila de acciones de una ficha, hasta tres con borde, del mismo ancho y en una fila, con textos de una o dos palabras («Centrar», «Desde aquí»): el nombre accesible dice el resto («Centrar en el mapa»). Relleno, a lo más uno por herramienta, para la acción que la completa («Ir» en el planificador, «Consultar saldo» en la tarjeta). Sin fondo, para ir a otra parte de la misma ficha. Un ícono de acción es de Lucide; si el botón lleva a un concepto de transporte, su pictograma."
            className="flex-col items-stretch"
          >
            <div className="w-[21rem] max-w-full">
              <SheetActions>
                <Button type="button" size="sm" variant="outline">
                  <Radio className="size-3.5 shrink-0" />
                  <span className="truncate">Seguir</span>
                </Button>
                <Button type="button" size="sm" variant="outline">
                  <ArrowUpFromDot className="size-3.5 shrink-0 text-origin" />
                  <span className="truncate">Desde aquí</span>
                </Button>
                <Button type="button" size="sm" variant="outline">
                  <ArrowDownToDot className="size-3.5 shrink-0 text-destination" />
                  <span className="truncate">Hasta aquí</span>
                </Button>
              </SheetActions>
            </div>
            <div className="flex w-[21rem] max-w-full items-center gap-3">
              <span className="min-w-0 flex-1 text-balance text-titulo font-semibold leading-tight tracking-tight">
                <PlacePair>Las Higueras ↔ Quiñenco</PlacePair>
              </span>
              <TitleActions>
                <Button type="button" size="sm" variant="outline" className="px-2.5">
                  <Plus className="size-3.5 shrink-0" />
                  Agregar
                </Button>
                <CenterOnMapButton iconOnly onClick={() => {}} />
              </TitleActions>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm">
                <Navigation2 className="size-3.5 shrink-0 fill-current" />
                Ir
              </Button>
              <Button type="button" size="sm">
                Consultar saldo
              </Button>
              <Button type="button" size="sm" variant="ghost">
                Ver horario
                <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </Specimen>

          <Specimen
            name="Selector"
            rule="Opciones que se excluyen en un riel gris; la elegida en el color de control, con sombra y negrita. Se maneja con las flechas."
          >
            <SegmentedSample />
          </Specimen>

          <Specimen
            name="Botón de menú"
            rule="Una elección que se cambia poco: muestra lo elegido y abre sus opciones en la lista del teléfono. Varios van en una fila. Con borde oscuro y fondo si no es lo de siempre. Si las opciones se comparan entre sí, va el selector."
          >
            <SelectChipSample />
          </Specimen>

          <Specimen
            name="Puertas del mapa vacío"
            rule="El visor abre sin líneas: en vez de decir que no hay nada, la barra del mapa ofrece por dónde partir, con ícono y una o dos palabras. En el teléfono, debajo, los favoritos en una sola fila y los avisos al final. Dos filas bajas como máximo: lo que mida de más se le quita al mapa. Con líneas en el mapa vuelve a contar micros, y con una ficha abierta y nada que contar no va."
            className="items-stretch"
          >
            <div className="surface-control w-full max-w-xs p-1">
              <StartPoints actions={START_SAMPLE} />
            </div>
          </Specimen>

          <Specimen
            name="Fila que se desliza"
            rule="Cosas cortas que no caben a lo ancho y que en varios renglones taparían el mapa, como los favoritos en el teléfono. El borde por donde sigue se difumina; si cabe entera, nada. Nunca para lo que hay que ver completo, como una lista de paraderos."
            className="items-stretch"
          >
            <div className="surface-control w-full max-w-xs">
              <ScrollRow className="gap-2 px-2 py-1.5" role="group" aria-label="Líneas (muestra)" tabIndex={0}>
                {BADGES_SAMPLE.slice(0, 10).map(({ code, color }) => (
                  <RouteBadge key={code} code={code} color={color} />
                ))}
              </ScrollRow>
            </div>
          </Specimen>

          <Specimen
            name="Filtro de una lista"
            rule="Busca dentro de lo que ya está a la vista: la barra de recorridos, un paradero con 12 líneas o más. Lupa a la izquierda, «×» a la derecha. En una ficha se abre desde la lupa de su cabecera, con el foco puesto, y no ocupa lugar mientras no se usa."
            className="items-stretch"
          >
            <FilterFieldSample />
          </Specimen>

          <Specimen
            name="Casilla"
            rule="Elegir varias cosas de una lista: qué líneas van en el mapa, en la barra de recorridos. La casilla de un grupo queda a medias si solo algunas de sus filas están marcadas, y marcarla marca todas. Marcada en el color del texto, con el visto: nunca en el color de la línea ni en el de la marca. Va a la derecha de la fila, siempre en la misma columna; tocar el resto de la fila hace otra cosa (abre la ficha)."
            className="items-start"
          >
            <CheckboxSample />
          </Specimen>

          <Specimen
            name="Interruptor"
            rule="Prender o apagar una capa del mapa o un ajuste, en un panel de ajustes (Capas). Con su nombre a la izquierda; todo el renglón lo cambia. Junto a un buscador, donde no hay renglón para él, un botón que queda apretado («Ahora»)."
          >
            <SwitchSample />
          </Specimen>

          <Specimen name="Tecla" rule="Atajos de teclado, en mono a 11 px. Solo en el escritorio.">
            <span className="flex items-center gap-1 text-[13px]">
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd>
              <span className="ml-1 text-muted-foreground">Buscar recorrido o paradero</span>
            </span>
          </Specimen>

          <Specimen
            name="Muestra de capa"
            rule="Lo que una capa va a dibujar, con el mismo trazo, punto, pin o escala del mapa. Va delante de su nombre en Capas, prendida o apagada, y es la misma de la leyenda. No se arma otra a mano ni se cambia por un ícono gris."
          >
            <BareSwatches>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                {LAYER_SAMPLES.map((key) => (
                  <li key={key} className="flex items-center gap-2">
                    <LayerSwatch layer={key} />
                    {MAP_LAYER_BY_KEY[key].label}
                  </li>
                ))}
              </ul>
            </BareSwatches>
          </Specimen>

          <Specimen
            name="Regla de escala"
            rule="Una escala de datos en la leyenda del mapa (velocidad, tráfico, distancia al paradero): un paso de color por nivel, en el orden del eje, y debajo los cortes entre un paso y el siguiente. Reemplaza a una fila por nivel. Los colores salen de la escala de severidad, nunca de otra."
          >
            <ScaleRampSample theme={theme} />
          </Specimen>

          <Specimen
            name="Rayas de frecuencia"
            rule="Cada cuánto pasa una línea: una hora de largo y una raya por micro, separadas como las micros. Junto a la cifra, que es la que se lee: en una lista se ve de un vistazo cuál pasa más seguido. Solo con lo que midió el GPS, nunca con el programa."
          >
            <div className="flex flex-wrap gap-x-6 gap-y-3 text-[13px]">
              {[5, 13, 23].map((minutes) => (
                <span key={minutes} className="flex flex-col items-end gap-1">
                  <span className="font-semibold tabular-nums">cada ~{minutes} min</span>
                  <HeadwayTicks minutes={minutes} />
                </span>
              ))}
            </div>
          </Specimen>

          <Specimen
            name="Tira del día"
            rule="La jornada de un sentido en los Horarios de una línea, de las 04:00 a las 02:00 y a la misma escala en todos los sentidos: una barra de la primera a la última salida si pasa a intervalo fijo, una marca por salida si las salidas están publicadas una a una, y una raya en la hora de ahora. En una línea sin frecuencia, una tira por tipo de día junto a sus horas. En el color de la línea. No lleva números: los dice la fila."
          >
            <div className="w-full max-w-xs">
              <ServiceDayStrip color="#0f766e" spans={[[6 * 60, 22 * 60]]} nowMinutes={8 * 60 + 30} />
              <ServiceDayStrip
                color="#0f766e"
                departures={[380, 416, 450, 480, 510, 555, 600, 700, 820, 905, 960, 1000, 1040, 1075, 1110, 1150, 1200, 1260, 1312]}
                nowMinutes={8 * 60 + 30}
              />
              <ServiceDayAxis />
            </div>
          </Specimen>

          <Specimen
            name="Barras comparadas"
            rule="Una cifra contra su referencia: hoy contra lo común en un taco, el programa contra la flota real. Cada barra mide lo que su cifra, desde cero, contra la mayor; la que importa va en su tono y con la cifra grande, la referencia en gris. La cifra y su rótulo van escritos al lado: la barra es de adorno. En vez de «toma 21 min en vez de 1»."
          >
            <CompareBars
              className="w-full max-w-xs"
              bars={[
                { key: 'hoy', label: 'hoy', value: 21, display: '21 min', tone: 'stale', emphasis: true },
                { key: 'comun', label: 'lo común', value: 1, display: '1 min' },
              ]}
            />
            <CompareBars
              className="w-full max-w-xs"
              bars={[
                { key: 'programa', label: 'programa', value: 85, display: '85', tone: 'stale', emphasis: true },
                { key: 'flota', label: 'flota real', value: 23, display: '23', tone: 'foreground' },
              ]}
            />
          </Specimen>

          <Specimen
            name="Escala compartida"
            rule="Varias comparaciones seguidas usan una sola escala, la de la cifra más alta de la lista, y sus barras parten del mismo lugar: el taco de 21 minutos se ve siete veces el de 3. Cada una contra sí misma, todas parecían iguales."
            className="items-stretch"
          >
            {SCALE_SAMPLE.map(({ street, today, usual }) => (
              <div key={street} className="grid w-full max-w-xs gap-1">
                <span className="text-cuerpo font-semibold leading-tight">{street}</span>
                <CompareBars
                  max={21}
                  columns="grid-cols-[3.125rem_3.25rem_1fr]"
                  bars={[
                    { key: 'hoy', label: 'hoy', value: today, display: `${today} min`, tone: 'stale', emphasis: true },
                    { key: 'comun', label: 'lo común', value: usual, display: `${usual} min` },
                  ]}
                />
              </div>
            ))}
          </Specimen>

          <Specimen
            name="Datos con ícono"
            rule="Los datos sueltos de una fila en un renglón: el ícono dice qué mide y el dato va al lado, en gris y sin fondo. El chip queda para un estado o una causa: con cada dato en su pastilla, todo pesaba lo mismo."
          >
            <FactLine
              facts={[
                { key: 'desde', icon: <Clock />, value: 'desde las 18:05' },
                { key: 'velocidad', icon: <Gauge />, value: '4 km/h' },
                { key: 'largo', icon: <Ruler />, value: '1,4 km' },
                { key: 'micros', icon: <BusFront />, value: '6 de 6 lentas', spoken: '6 de 6 micros lentas' },
              ]}
            />
            <StatusChip tone="stale" icon={<Store />}>
              Feria libre
            </StatusChip>
          </Specimen>

          <Specimen
            name="Lugar con su mapa"
            rule="Un lugar que se puede mirar en el mapa lleva el botón a su derecha, en su ícono y con «Ver en el mapa» para quien no lo ve. En una lista, escrito bajo cada lugar, el botón pesaba más que el dato."
            className="items-stretch"
          >
            <WithMapButton className="w-full max-w-xs" onShow={() => {}}>
              <span className="block text-cuerpo font-semibold leading-tight">Avenida Los Carrera</span>
              <span className="block text-detalle text-muted-foreground">de Caupolicán a Tucapel</span>
            </WithMapButton>
          </Specimen>

          <Specimen
            name="Líneas en insignias"
            rule="Las líneas de un aviso o de un operador, solo con su código: cada una abre su ficha. Con más de catorce van las doce primeras y «+N», que muestra las demás. Con el dedo cada una se toca en 32 px de alto sin verse más grande."
          >
            <LineBadges lines={BADGES_SAMPLE} onSelectRoute={() => {}} max={12} expandable />
          </Specimen>

          <Specimen
            name="Dos lugares"
            rule="«↔» une las dos puntas de un recorrido. Cada lugar va entero a su renglón mientras quepa y el corte es siempre después de la flecha; el «·» cierra el renglón, nunca lo abre."
          >
            <span className="w-44 rounded-md border bg-card px-2.5 py-1.5 text-cuerpo font-medium">
              <PlacePair>Hualqui ↔ Mercado Talcahuano</PlacePair>
            </span>
            <span className="rounded-md border bg-card px-2.5 py-1.5 text-cuerpo font-medium">
              <PlacePair>Coronel ↔ Concepción</PlacePair>
            </span>
          </Specimen>

          <Specimen
            name="Línea de tiempo"
            rule="La historia de un contrato, un proyecto o un servicio: una fecha por hito, con su nombre y, debajo, chips o enlaces (un decreto, una empresa). Lo hecho con punto lleno; lo que falta, punteado y en gris. En vez de un párrafo con fechas."
          >
            <Timeline
              className="w-full max-w-xs"
              events={[
                {
                  key: 'bases',
                  when: '20 ago 2025',
                  title: 'Bases',
                  detail: <StatusChip tone="muted">D.Ex. 3720/2025</StatusChip>,
                  state: 'done',
                },
                {
                  key: 'adjudicado',
                  when: '30 oct 2025',
                  title: 'Adjudicado',
                  detail: <StatusChip tone="muted">D.Ex. 4805/2025</StatusChip>,
                  state: 'done',
                },
                { key: 'inicio', when: 'sin fecha', title: 'Inicio', state: 'next' },
              ]}
            />
          </Specimen>

          <Specimen
            name="Etapas"
            rule="Dónde va un proyecto que todavía no existe: hecha, en curso o por venir, con su plazo debajo en dos o tres palabras. Hasta cinco etapas, en una fila también en el teléfono."
          >
            <StageSteps
              className="w-full max-w-sm"
              stages={[
                { key: 'licitacion', label: 'Licitación', detail: 'adjudicada', state: 'done' },
                { key: 'eia', label: 'Ingeniería y EIA', detail: 'hasta 2028', state: 'now' },
                { key: 'obras', label: 'Obras', detail: 'sin financiamiento', state: 'next' },
                { key: 'servicio', label: 'Servicio', detail: 'sin año', state: 'next' },
              ]}
            />
          </Specimen>

          <Specimen
            name="Tira de paradas"
            rule="Un recorrido corto de arriba abajo, en el color de su capa: las puntas llenas y en negrita, una parada que no está en el mapa con el punto punteado y un tramo que todavía no existe con la línea punteada. Con cifras por parada (la tarifa a cada punta) es una tabla; sin ellas, una lista. En vez de «Lota – Coronel – Quetra…» y de una cadena de precios."
            className="items-start gap-6"
          >
            <StopStrip
              className="w-full max-w-xs"
              label="Tarifa adulto máxima"
              color="#8a5a1a"
              columns={['a Coronel', 'a Santa Juana']}
              stops={[
                { key: 'coronel', name: 'Coronel' },
                { key: 'quetra', name: 'Quetra', cells: ['$500', '$1.000'] },
                { key: 'santa-rosa', name: 'Santa Rosa', unplaced: true, tag: <StatusChip tone="dashed">sin ubicar</StatusChip>, cells: ['$600', '$900'] },
                { key: 'patagual', name: 'El Patagual', cells: ['$700', '$900'] },
                { key: 'santa-juana', name: 'Santa Juana' },
              ]}
            />
            <StopStrip
              className="w-full max-w-[14rem]"
              label="Estaciones"
              color="#0b5cad"
              stops={[
                { key: 'coronel', name: 'Coronel', tag: <StatusChip tone="muted">L2 hoy</StatusChip> },
                { key: 'playa-blanca', name: 'Playa Blanca', planned: true },
                { key: 'cousino', name: 'Cousiño', planned: true },
                { key: 'lota', name: 'Lota', planned: true },
              ]}
            />
          </Specimen>

          <Specimen
            name="Tabla de salidas"
            rule="Salidas de hora fija de un servicio con pocas: una fila por tipo de día, una columna por cabecera, cada hora en su chip. La fila de hoy va marcada con chips llenos y no se repite aparte. Con muchas salidas, la tira del día."
          >
            <ScheduleGrid
              className="w-full max-w-sm"
              label="Salidas"
              columns={['desde Lota', 'desde Santa Juana']}
              rows={[
                { key: 'lv', label: 'L a V', cells: [['06:40', '13:00', '17:40'], ['08:30', '14:45', '19:30']], today: true },
                { key: 'sab', label: 'Sáb', cells: [['06:40', '14:00'], ['08:30', '15:45']] },
                { key: 'dom', label: 'Dom', cells: [['14:00'], ['15:45']] },
              ]}
            />
          </Specimen>

          <Specimen
            name="Días de la semana"
            rule="Qué días corre algo, en la tira L M M J V S D: los días marcados llenos y los demás en gris; hoy, subrayado en verde. En vez de «martes, viernes y sábado», y como rótulo de la fila en una tabla de salidas cuando los días no son seguidos. El lector de pantalla lee los días dichos."
            className="items-start gap-6"
          >
            <WeekDays days={[1, 4, 5]} label="martes, viernes y sábado" today={4} />
            <ScheduleGrid
              className="w-full max-w-sm"
              label="Salidas con días sueltos"
              columns={['desde Lo Martínez', 'desde Santa Juana']}
              rows={[
                { key: 'lv', label: <WeekDays days={[0, 4]} label="lunes y viernes" today={4} />, cells: [['09:00'], ['15:00']], today: true },
                { key: 'mj', label: <WeekDays days={[1, 3]} label="martes y jueves" />, cells: [['06:15'], ['18:30']] },
                { key: 'dom', label: <WeekDays days={[6]} label="domingo" />, cells: [['17:30'], ['16:30']] },
              ]}
            />
          </Specimen>

          <Specimen
            name="Filas de datos"
            rule="«Sobre estos datos» y «Cómo pagar»: una fila por dato con su pictograma, la fuente o el valor en chips y, si hace falta, una nota corta debajo. Un chip con enlace lleva a la fuente; uno punteado marca un dato aproximado o viejo. Los rótulos de la ficha se explican aparte, término y significado en una línea."
          >
            <div className="w-full max-w-sm space-y-2 text-detalle text-muted-foreground">
              <DataRows
                rows={[
                  {
                    key: 'red',
                    icon: <Pictogram kind="paradero" />,
                    what: 'Trazado y paraderos',
                    value: <SourceChip href="#">Transapp · 30 nov 2026</SourceChip>,
                  },
                  {
                    key: 'frecuencia',
                    icon: <Pictogram kind="en-vivo" />,
                    what: 'Frecuencia',
                    value: (
                      <>
                        <SourceChip>GPS · 6 días hábiles</SourceChip>
                        <SourceChip tone="stale">donde no midió: programa 2025</SourceChip>
                      </>
                    ),
                    note: 'Cada cuánto pasa, medido con las micros en la calle.',
                  },
                ]}
              />
              <TermList terms={[{ term: 'cada 9 min', meaning: 'lo que midió el GPS en esa hora' }]} />
            </div>
          </Specimen>

          <Specimen
            name="Fila de cifras"
            rule="Dos a cuatro números que cuentan un hecho, cada uno con su rótulo chico debajo, en vez de la oración que los encadena. La cifra que avisa va en ámbar. Un dato que no es cifra, como el último día, va en un chip al lado."
          >
            <FigureRow
              figures={[
                { key: 'micros', value: '43', label: 'micros por otra calle' },
                { key: 'dias', value: '2', label: 'días' },
                { key: 'pasaron', value: '0', label: 'pasaron por aquí', tone: 'stale' },
              ]}
            />
          </Specimen>
        </div>

        <h3 className="pt-2 text-[14px] font-semibold">Anatomía de una ficha</h3>
        <p>
          Paradero, recorrido, lugar, terminal, aeropuerto, corredor, bus rural o proyecto: todas las fichas tienen el
          mismo orden y las mismas piezas, para que se lean sin pensar.
        </p>
        <ol className="ml-5 list-decimal space-y-1">
          <li>
            Sobretítulo: pictograma y tipo («Paradero», «Estación Biotrén», «Terminal / Estación intermodal»).
          </li>
          <li>
            Título: el nombre, en 18 px («título») y seminegrita. Debajo, en 13 px («cuerpo»), el código en mono y un
            dato corto.
          </li>
          <li>
            Acciones: lo que se hace con el mapa o el viaje («Seguir», «Desde aquí», «Hasta aquí», «Agregar al mapa»,
            «Centrar»), hasta tres botones con borde, iguales y en una sola fila; uno solo ocupa la mitad. Bajo 390 px
            cada uno mide lo que su texto y, bajo 300, van sin ícono: nunca se parten en dos filas ni se cortan. En una
            ficha con pestañas (la de una línea) son dos y van al lado del título: «Agregar» y el ícono de centrar.
          </li>
          <li>
            Junto a la «×», lo que no es una acción del viaje, en íconos: la estrella de favoritos (en la ficha de una
            línea y en la de un paradero; llena cuando está guardada), Compartir, el wiki y OpenStreetMap. Reportar un
            problema va al pie, como enlace.
            <ul className="mt-1 ml-4 list-disc space-y-0.5">
              <li>Miden lo mismo que la «×»: 40 px en el teléfono, 36 en el computador y 44 con el dedo.</li>
              <li>Van uno junto al otro, centrados en la primera línea de la cabecera: el eyebrow, la insignia o «Volver».</li>
              <li>Si el medio («Micro») no cabe junto a la insignia, se omite antes de empujar el título.</li>
            </ul>
          </li>
          <li>
            Arriba del contenido, a lo más una nota de una línea, y solo si cambia el viaje: «Todavía no existe.», «Sin
            paraderos publicados», un servicio sin contrato vigente.
          </li>
          <li>Contenido en secciones separadas por 24 px, cada una con su título de sección.</li>
          <li>
            Al pie, plegado, «Sobre estos datos»: cerrado dice de dónde sale todo en una línea (la fuente y su fecha);
            abierto, cómo se armó el dibujo y las fuentes con su enlace, en 12 px y en el color secundario. La
            explicación técnica va ahí, nunca arriba.
          </li>
        </ol>
        <p>
          El dato primero: en el teléfono, con la hoja a media altura, al menos cuatro décimas de la hoja son contenido. La
          manija va sobre el borde y no en un renglón propio, y un control que repite lo que ya está más abajo sobra: en
          Info los sentidos de una línea son filas que se tocan, así que el selector de sentido va solo en Recorrido y
          Horarios.
        </p>
        <p>
          En el teléfono, al bajar por la ficha la cabecera se encoge al sobretítulo y el título; la descripción y las
          acciones vuelven al subir hasta arriba. Así el contenido gana el alto que ocupaban.
        </p>
        <p>
          Asomada, con la hoja abajo y solo la cabecera a la vista, la ficha suma bajo el título un renglón con el dato
          de ahora: en una línea, lo mismo que «Ahora» en Info («En servicio · próxima salida 08:35»); en un paradero, la
          próxima micro en vivo. Sin dato de ahora no se agrega nada.
        </p>
        <p>
          En el teléfono, «Cerca de ti» también es una hoja de abajo: recogida muestra el paradero más cercano y su
          próxima micro, sin tapar el punto azul; subida, los demás paraderos, la estación, la recarga y «Salir desde
          aquí». La leyenda, el zoom y «Mi ubicación» se apoyan sobre cualquier hoja de abajo; si no caben entre la hoja y
          los botones de la derecha, se esconden. Nunca quedan a medias debajo.
        </p>

        <h3 className="pt-2 text-[14px] font-semibold">Anatomía de la barra de recorridos</h3>
        <p>
          La barra de la izquierda sirve para dos cosas: elegir qué líneas se dibujan y abrir la ficha de una línea.
          Sin título: se explica por lo que tiene. De arriba abajo:
        </p>
        <ol className="ml-5 list-decimal space-y-1">
          <li>
            El buscador de la lista («Línea o paradero»: número, empresa, destino o paradero) y, a su lado, el botón
            «Ahora», que queda apretado para mostrar solo lo que opera ahora (en la lista y en el mapa). Debajo, el
            selector de medio con sus pictogramas. Al buscar, después de los recorridos van hasta 5 paraderos como
            filas de paradero, y «+12 paraderos» abre el buscador del visor con lo escrito.
          </li>
          <li>
            «Favoritos», solo si hay: las líneas que la persona marcó con la estrella de su ficha, como filas del
            catálogo (con su casilla), y después sus paraderos, como filas de paradero que abren la ficha. A la derecha
            del título, «Quitar todos» (con Deshacer). Se guardan en el navegador, no en una cuenta.
          </li>
          <li>
            Un renglón con lo que está dibujado: «9 en el mapa» y, a la derecha, «Quitar todo».
            <ul className="mt-1 ml-4 list-disc space-y-0.5">
              <li>
                «9 en el mapa» es un filtro, como «Ahora»: apretado, el catálogo muestra solo esas líneas, cada una en su
                fila con la casilla marcada (también las que «Ahora» saca del dibujo).
              </li>
              <li>Las líneas dibujadas no se repiten en insignias aparte: antes salían dos veces.</li>
              <li>Si hay líneas fuera de horario, debajo dice cuántas no se dibujan; sin líneas, dice cómo agregar una.</li>
            </ul>
          </li>
          <li>
            El catálogo, por medio: Biotrén, interurbanos y micros por línea. Cada recorrido es una fila de línea:
            la insignia «como en la micro», su nombre corto o «a destino» en hasta tres renglones (sin «…»), el punto
            gris de «Fuera de horario ahora» (lo normal, que opere, va sin punto) y la casilla del mapa. Un interurbano dice debajo su operador solo si la insignia no lo dice. Las insignias de una lista miden lo que la más
            ancha, así el texto de todas las filas empieza en la misma columna.
          </li>
          <li>
            Cada línea de micros es un grupo que se abre (la flecha, a la derecha): la insignia de la línea entera
            en gris, «22 San Pedro» como en la micro (sus recorridos tienen colores distintos), de qué comuna a qué
            comuna llega y, junto a la flecha, cuántos recorridos tiene, en número como la cuenta de cada medio. Abierta, sus recorridos van solo con el código: la línea ya
            está nombrada. Su casilla pone o saca la línea entera, a medias si solo algunos recorridos están en el
            mapa.
          </li>
          <li>
            Pie: Planificador, Fuentes de datos, Wiki y Código abierto (el repositorio en GitHub; no va en la
            cabecera, ni en el visor ni en el wiki).
          </li>
        </ol>
        <p>
          En el teléfono la barra es un diálogo sobre el mapa: lo de atrás queda oscurecido y no se alcanza con el
          teclado ni el lector de pantalla. Se cierra tocando fuera, con Atrás o Escape, y el foco vuelve al botón de
          la barra.
        </p>

        <h3 className="pt-2 text-[14px] font-semibold">Anatomía del índice del wiki</h3>
        <p>
          El índice del wiki es su barra de recorridos: las mismas piezas en el mismo orden, así pasar del visor al
          wiki no cambia la manera de buscar. De arriba abajo:
        </p>
        <ol className="ml-5 list-decimal space-y-1">
          <li>
            El buscador, fijo arriba: no se va al bajar por la lista. Busca en el título, el resumen, la categoría y
            las palabras clave de cada artículo («tne» lleva a BusPay); mientras tiene texto, los resultados
            reemplazan a la lista, con el título entero, lo que calza en seminegrita y la categoría debajo. Enter
            abre el primero, las flechas pasan del campo a los resultados y Escape vacía el campo. En el computador,{' '}
            <Kbd>⌘</Kbd> <Kbd>K</Kbd> o <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> lleva a él, como al buscador del visor.
          </li>
          <li>
            Portada, Cambios recientes y Artículo al azar, como filas sueltas con su ícono. Cambios recientes lleva a
            la derecha la fecha del último cambio, donde una categoría lleva su cuenta.
          </li>
          <li>
            Las categorías, como los grupos de la barra: el nombre en 15 px («destacado») y seminegrita, cuántos
            artículos tiene y la flecha. La del artículo que se lee viene abierta, con ese artículo marcado como la
            fila elegida de la barra y a la vista aunque esté al final de la lista; las demás quedan como las dejó
            la persona. Abierta, sus artículos cuelgan de la línea guía, con el pictograma del medio en una columna
            propia: los títulos empiezan a la misma altura aunque no todos lo tengan.
          </li>
          <li>
            Cada artículo, en un renglón: si su título no cabe, el índice usa un nombre corto que se entiende bajo
            su categoría («Perímetro de Tomé», «Concepción ↔ Florida»). El título entero va en el artículo, en el
            buscador y en la portada.
          </li>
          <li>Pie: Visor, Planificador y Fuentes de datos; Contacto y Código abierto, como el de la barra.</li>
        </ol>
        <ul className="ml-5 list-disc space-y-1">
          <li>
            Desde 1024 px, acoplado a la izquierda con 288 px; el botón de la cabecera, donde está el de la barra en el
            visor, lo oculta y lo vuelve a mostrar.
          </li>
          <li>
            Antes, el mismo botón lo abre en un panel desde la izquierda, sobre el artículo: elegir un artículo lo cierra,
            y Atrás también.
          </li>
          <li>
            Abierto con ese botón, el foco va a la «×» y no al buscador, para que el teléfono no saque el teclado; la lupa
            de la cabecera lo abre con el foco en el buscador.
          </li>
        </ul>

        <h3 className="pt-2 text-[14px] font-semibold">Columna del mapa</h3>
        <p>
          A la derecha del mapa, dos bloques de botones de 40 px. Arriba, lo del mapa: pantalla completa, Capas y
          «Cómo empezar». Abajo, las herramientas: a la vista solo las de todos los días, el planificador y la
          tarjeta BusApp; las de nicho (Operadores, Calidad de datos, Descargar datos y Fondo de pantalla) van en el
          menú «Más herramientas», en el teléfono y en el computador. Una herramienta abierta deja su botón (o
          «Más herramientas») encendido.
        </p>
        <h3 className="pt-2 text-[14px] font-semibold">Créditos del mapa</h3>
        <p>
          De quién son el mapa y los datos va plegado en un (i) en la esquina de abajo a la derecha. Al abrir el visor se
          ven en una fila gris y se pliegan a los 5 s o al primer gesto sobre el mapa, como permite la guía de OpenStreetMap;
          el (i) los vuelve a desplegar. Con el mapa de respaldo de Esri no se pliegan solos.
        </p>
        <div inert className="flex flex-col items-end gap-2 rounded-md bg-[hsl(var(--map-land))] p-3">
          <div className="leaflet-control-attribution map-credits">
            <span className="map-credits-toggle">
              <Info />
            </span>
          </div>
          <div className="leaflet-control-attribution map-credits" data-open="">
            <span className="map-credits-text">
              <CreditsText kind="vector" traffic={false} />
            </span>
            <span className="map-credits-toggle">
              <Info />
            </span>
          </div>
        </div>
        <h3 className="pt-2 text-[14px] font-semibold">Anchos de pantalla</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Teléfono chico (bajo 360 px; se prueba en 320): las insignias van solo con el código, la cabecera deja
            menos aire para que el nombre del sitio quepa entero y todo título largo pasa de renglón. Nada se corta
            con «…».
          </li>
          <li>Teléfono (bajo 768 px): la barra se abre encima del mapa y las fichas son una hoja que sube desde abajo.</li>
          <li>
            Tableta (768 a 1023 px): la barra va acoplada, pero al abrir una ficha se pliega y vuelve sola al
            cerrarla. Juntas dejaban una tira de mapa. Abierta a mano sobre una ficha, se queda hasta que se abre
            otra.
          </li>
          <li>Computador (desde 1024 px): barra y ficha a la vez; la leyenda parte abierta.</li>
        </ul>
      </Section>

      <RowsSection />

      <Section title="Mapa base y capas">
        <p>
          El mapa base es gris a propósito: el color es de las líneas. La tierra está medida para que cada
          línea y cada micro llegue a 3:1 encima; si cambia, se vuelven a medir los contrastes (
          <code className="font-mono">map-theme.test.ts</code>). Las etiquetas del mapa van en Noto Sans, la letra
          que sirve OpenFreeMap.
        </p>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <h3 className="text-[13px] font-semibold">Mapa base · tema {theme === 'dark' ? 'oscuro' : 'claro'}</h3>
            <ul>
              <Swatch hex={base.land} label="Tierra" note="El fondo de todo: líneas y micros se miden contra él." />
              <Swatch hex={base.water} label="Agua" note="El Biobío, el Andalién y la bahía." />
              <Swatch hex={base.park} label="Parques" />
              <Swatch hex={base.building} label="Edificios" />
              <Swatch hex={base.road} label="Calles" />
              <Swatch hex={base.roadCasing} label="Borde de calles" />
              <Swatch hex={base.rail} label="Vía férrea" />
              <Swatch hex={base.place} label="Nombres de comunas y lugares" />
            </ul>
          </div>
          <div>
            <h3 className="text-[13px] font-semibold">Sobre el mapa</h3>
            <ul>
              <Swatch hex={mapTheme.live} label="En vivo" />
              <Swatch hex={mapTheme.stale} label="Dato viejo" />
              <Swatch hex={mapTheme.neutralStop} label="Paradero sin línea elegida" />
              <Swatch hex={mapTheme.cycleway} label="Ciclovías" />
              <Swatch hex={RECHARGE_COLOR} label="Recarga de la tarjeta" note="El verde del buscador de mibusapp.cl." />
            </ul>
          </div>
        </div>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
          <LayerColors
            title="Centros de atracción"
            rule="Un color por categoría, con el croma acotado para no competir con las líneas."
            items={(Object.keys(POI_COLOR) as PoiCategory[]).map((k) => [POI_LABEL[k], POI_COLOR[k]])}
          />
          <LayerColors
            title="Educación"
            rule="La universidad lleva el mismo azul en las dos capas, y el liceo técnico el violeta del instituto."
            items={(Object.keys(SCHOOL_COLOR) as SchoolKindColor[]).map((k) => [SCHOOL_LABEL[k], SCHOOL_COLOR[k]])}
          />
          <LayerColors
            title="Proyectos futuros"
            rule="Siempre con guiones de 10 y 7 px: lo que no existe todavía nunca se dibuja como una línea en servicio."
            dashed
            items={(Object.keys(future) as FutureProjectMode[]).map((k) => [FUTURE_MODE_LABEL[k], future[k]])}
          />
        </div>
        <h3 className="pt-2 text-[14px] font-semibold">El viaje abierto del planificador</h3>
        <p>
          Al abrir una opción del planificador, el mapa se acerca a todo el viaje y lo dibuja en su propia capa, sobre los
          recorridos y bajo las micros y los pines:
        </p>
        <ul className="ml-5 list-disc space-y-1">
          <li>Cada micro o tren en su color y con borde, solo entre donde se sube y donde se baja.</li>
          <li>Donde se sube y se baja, un punto en el color de la línea; donde se cambia, un anillo en el color del texto.</li>
          <li>
            Lo que se camina, punteado en el color del texto y en línea recta entre sus puntas: los metros por calles los dice
            el paso a paso, y A y B no salen a ningún servicio para trazarlo.
          </li>
          <li>
            «Por calles» en el pase hace que el punteado siga las calles y acerca el mapa al trecho más largo; tocar un
            «Camina …» lleva el mapa a ese trecho.
          </li>
          <li>El dibujo no se toca (los recorridos y paraderos de debajo siguen respondiendo) y se va al cerrar la opción.</li>
          <li>
            Con «Ir», el viaje sigue dibujado con el planificador cerrado y, en el teléfono, el mapa te sigue: ver{' '}
            <a href="/wiki/sistema-grafico-ir" className="underline underline-offset-2">
              Ir paso a paso
            </a>
            .
          </li>
        </ul>
      </Section>

      <Section title="Escalas de datos">
        <p>
          Cuando una capa ordena algo de bien a mal (qué tan rápido van las micros, cuánto se frena una calle, qué tan
          lejos queda el paradero), usa una sola escala de severidad: cinco pasos de un arena apagado a un granate. Es
          la misma en las tres capas, así lo que se aprende en una sirve en las otras.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <SeverityOnLand theme="light" />
          <SeverityOnLand theme="dark" />
        </div>
        <ol className="ml-5 list-decimal space-y-1.5">
          <li>
            <span className="font-medium">Lo bueno se apaga, lo malo se marca.</span> El mejor paso es el menos saturado
            y pasa a segundo plano; el peor es el que salta a la vista.
          </li>
          <li>
            <span className="font-medium">Cada paso peor es más oscuro, en los dos temas.</span> Al menos 0,06 de
            claridad OKLCH entre vecinos. El orden lo lleva la claridad, no solo el tono: por eso se lee con daltonismo
            y en una fotocopia en blanco y negro.
          </li>
          <li>
            <span className="font-medium">Sin verdes ni azules.</span> Son de los recorridos y del GPS en vivo. Tampoco
            el turquesa, que es solo de la marca.
          </li>
          <li>
            <span className="font-medium">Menos niveles, pasos de la misma escala.</span> Tráfico tiene tres y usa el 1,
            el 3 y el 4: se saltea el 2 para que «algo lenta» se separe más. No se inventan colores para una capa.
          </li>
          <li>
            <span className="font-medium">Contraste contra la tierra.</span> Todo trazo llega a 2:1 (son colores
            saturados, que el tono también separa del gris). La cobertura es un relleno al{' '}
            {Math.round(COVERAGE_OPACITY * 100)}{'\u00a0'}% y se mide ya mezclada con la tierra; la leyenda muestra esa mezcla.
          </li>
          <li>
            <span className="font-medium">Nunca solo el color.</span> Cada paso tiene su nombre en la leyenda, y la
            velocidad da el km/h exacto al pasar el puntero.
          </li>
        </ol>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full min-w-[28rem] text-[13px]">
            <thead className="bg-muted/40 text-left text-[12px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Paso</th>
                <th className="px-3 py-2 font-medium">Velocidad de las micros</th>
                <th className="px-3 py-2 font-medium">Tráfico</th>
                <th className="px-3 py-2 font-medium">Distancia al paradero</th>
              </tr>
            </thead>
            <tbody>
              {SEVERITY_LEVELS.map((level) => {
                const use = SEVERITY_USES[level];
                return (
                  <tr key={level} className="border-t">
                    <td className="px-3 py-1.5">
                      <span className="flex items-center gap-2">
                        <span aria-hidden className="h-1.5 w-6 shrink-0 rounded-full" style={{ background: SEVERITY_COLOR[theme][level] }} />
                        <span className="font-mono text-[12px]">{level}</span>
                      </span>
                    </td>
                    <td className="px-3 py-1.5">{use.speed}</td>
                    <td className={cn('px-3 py-1.5', !TRAFFIC_STEPS.has(level) && 'text-muted-foreground')}>{use.traffic}</td>
                    <td className="px-3 py-1.5">{use.coverage}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={CAPTION}>
          La calle cortada de Tráfico no es un paso: va a trazos en gris neutro ({TRAFFIC_COLOR[theme].closed}), porque
          es un estado y no una medida.
        </p>

        <h3 className="text-[14px] font-semibold">Probada con daltonismo</h3>
        <p>
          Cada escala se simula con las tres formas fuertes de daltonismo (Machado, Oliveira y Fernandes, 2009) y se
          mide en OKLab la distancia entre cada par de pasos, porque en el mapa un color se compara con todos los de la
          leyenda. Un color nuevo no entra si baja de 0,05 en el trazo o de 0,04 en el relleno, en cualquiera de los dos
          temas. Estas son las muestras del tema que tienes puesto:
        </p>
        <SeverityVisions theme={theme} />

        <h3 className="text-[14px] font-semibold">La excepción: calidad del aire</h3>
        <AirQualityScale />
        <p>
          Sus cinco categorías (de Buena a Emergencia, por PM2,5) se quedan con los colores de semáforo con que se avisan
          los episodios, de verde a morado: la gente ya los conoce y cambiarlos confundiría.
        </p>
        <p>
          Como el rojo y el verde están en la misma escala, el color nunca va solo: cada estación lleva su valor de PM2,5
          en el mapa y la leyenda nombra las cinco categorías con su rango. Simuladas con daltonismo quedan a 0,04 o más
          entre sí, menos que la escala de severidad: por eso el nombre es obligatorio.
        </p>
      </Section>

      <CollapsibleSection title="Cómo usar las escalas en el código" printable={false}>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Los colores están en <code className="font-mono">SEVERITY_COLOR</code> de{' '}
            <code className="font-mono">src/lib/map-theme.ts</code>, por tema. La velocidad los usa tal cual (
            <code className="font-mono">SPEED_COLOR</code>).
          </li>
          <li>
            Una capa con menos niveles declara qué paso usa cada uno, como{' '}
            <code className="font-mono">TRAFFIC_SEVERITY</code>; no escribe colores propios.
          </li>
          <li>
            La cobertura usa los cortes de <code className="font-mono">COVERAGE_BINS</code> y se pinta a{' '}
            <code className="font-mono">COVERAGE_OPACITY</code>. La distancia se interpola entre los centros de celda y
            de ahí salen las curvas de cada corte (<code className="font-mono">coverage-bands.ts</code>): zonas de
            borde nítido, no cuadros, pintadas dentro del mapa base, bajo el agua, las calles y los rótulos. Su color
            en el mapa y en la leyenda es <code className="font-mono">blendOver</code> sobre la tierra del tema.
          </li>
          <li>
            Las pruebas están en <code className="font-mono">map-theme.test.ts</code>, con la simulación de{' '}
            <code className="font-mono">src/lib/color-vision.ts</code>. Si cambia la tierra del mapa base, se vuelven a
            correr.
          </li>
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Cómo agregar un componente" printable={false}>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Antes de crear uno, busca en <code className="font-mono">src/components/ui</code>: casi siempre ya hay
            uno que sirve (chip, aviso, fila, cifra).
          </li>
          <li>Usa los tokens del tema, no colores escritos a mano, y mide el contraste en los dos temas.</li>
          <li>
            Si nombra un concepto de transporte, lleva su pictograma de{' '}
            <code className="font-mono">src/brand/pictograms.ts</code>; si es una acción, un ícono de Lucide.
          </li>
          <li>Si se toca, 40 px de alto en el teléfono (44 × 44 de zona con el dedo) y el anillo de foco.</li>
          <li>Agrega su muestra a esta página, con la regla de cuándo usarlo.</li>
        </ul>
      </CollapsibleSection>
    </div>
  );
}
