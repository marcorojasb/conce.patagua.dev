// Piezas del artículo «Cómo calcula el planificador»: lo que el artículo
// contaba en párrafos largos, dibujado. El costo de una opción en cajas, dos
// opciones de ejemplo en barras con su costo, con cuántos de los juegos de
// pesos gana cada una, las franjas del día, el orden de respaldo de un tramo
// sin muestras, las etapas de «Ir» y dónde avisa antes de bajar. Los pesos
// salen del código (journey-cost.ts): si cambia uno, cambia el dibujo; las
// cifras del ejemplo son inventadas y el artículo lo dice. Las distancias de
// «Ir» llegan del artículo, que las prueba su test (trip-guide.ts y
// ride-progress.ts traen el GPS de las micros y no se cargan en el wiki).

import type { CSSProperties, ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { RouteBadge } from '@/components/route-badge';
import { StatusChip } from '@/components/ui/status-chip';
import { formatClp, URBAN_FARES } from '@/lib/fares';
import {
  CENTRAL_WEIGHTS,
  COST_WEIGHTS,
  journeyCost,
  OUTSIDE_WEIGHTS,
  TRANSFER_PENALTIES_MIN,
  VALUE_OF_TIME_CLP_PER_HOUR,
  type CostParts,
} from '@/lib/journey-cost';
import { JOURNEY_LABEL_TEXT } from '@/lib/journey-order';
import { cn } from '@/lib/utils';

const num = (value: number, digits = 1) => value.toLocaleString('es-CL', { maximumFractionDigits: digits }).replace('-', '−');

/** El costo de una opción: cuatro cajas sumadas, con los rangos de journey-cost.ts. */
export function CostFormula() {
  const terms = [
    { key: 'ride', label: 'Arriba de la micro', value: '× 1' },
    { key: 'outside', label: 'A pie y esperando', value: `× ${num(OUTSIDE_WEIGHTS[0])} a ${num(OUTSIDE_WEIGHTS.at(-1)!)}` },
    { key: 'transfer', label: 'Cada cambio', value: `+ ${TRANSFER_PENALTIES_MIN[0]} a ${TRANSFER_PENALTIES_MIN.at(-1)} min` },
    { key: 'fare', label: 'Pasaje', value: `${formatClp(VALUE_OF_TIME_CLP_PER_HOUR)} = 60 min` },
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-2 gap-y-2" aria-label="El costo de una opción, en minutos arriba de la micro" data-cost-formula>
      {terms.map((term, i) => (
        <li key={term.key} className="flex items-center gap-2">
          {i > 0 && (
            <span aria-hidden className="text-[17px] text-muted-foreground">
              +
            </span>
          )}
          <span className="flex flex-col rounded-md border bg-muted/40 px-3 py-1.5">
            <span className="text-[12px] leading-tight text-muted-foreground">{term.label}</span>
            <span className="text-[17px] font-semibold leading-snug tabular-nums">{term.value}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// Las piezas de la barra de costo, con la forma de la barra de tiempo del
// planificador (src/components/journey-bar.tsx): la micro llena, a pie en
// puntos y la espera en gris; el cambio y el pasaje, que no son minutos del
// viaje, en naranjo y en rayas. Se distinguen por la forma, no solo por el color.
type CostPiece = 'ride' | 'walk' | 'wait' | 'transfer' | 'fare';

const PIECE_LABEL: Record<CostPiece, string> = {
  ride: 'micro',
  walk: 'a pie',
  wait: 'espera',
  transfer: 'cambio',
  fare: 'pasaje',
};

const PIECE_CLASS: Record<CostPiece, string> = {
  ride: 'rounded-full bg-foreground/70',
  walk: 'walk-dots-x',
  wait: 'rounded-full bg-muted-foreground/35',
  transfer: 'rounded-full bg-stale',
  fare: 'rounded-full bg-[repeating-linear-gradient(135deg,hsl(var(--foreground)/0.7)_0_3px,transparent_3px_6px)] ring-1 ring-inset ring-foreground/50',
};

export interface ExampleOption {
  key: string;
  name: string;
  rideMin: number;
  walkMin: number;
  waitMin: number;
  /** Lo que se atrasa un día lento. */
  slowExtraMin: number;
  rides: number;
}

/** Dos opciones inventadas para el ejemplo, con pasaje adulto: una directa que camina más y una más rápida con un cambio. */
export const EXAMPLE: readonly ExampleOption[] = [
  { key: 'directa', name: 'Directa', rideMin: 20, walkMin: 9, waitMin: 5, slowExtraMin: 8, rides: 1 },
  { key: 'cambio', name: 'Con un cambio', rideMin: 18, walkMin: 3, waitMin: 5, slowExtraMin: 4, rides: 2 },
];

const fareOf = (option: ExampleOption) => option.rides * URBAN_FARES.adult.amount;
const totalOf = (option: ExampleOption) => option.rideMin + option.walkMin + option.waitMin;

function partsOf(option: ExampleOption): CostParts {
  const totalMin = totalOf(option);
  return {
    totalMin,
    slowTotalMin: totalMin + option.slowExtraMin,
    walkMin: option.walkMin,
    waitMin: option.waitMin,
    rides: option.rides,
    fare: fareOf(option),
    fareUnknown: false,
  };
}

/** Lo que suma cada pieza con los pesos del medio; juntas dan journeyCost con CENTRAL_WEIGHTS. */
export function examplePieces(option: ExampleOption): { piece: CostPiece; minutes: number }[] {
  const w = CENTRAL_WEIGHTS;
  return [
    { piece: 'ride' as const, minutes: option.rideMin },
    { piece: 'walk' as const, minutes: option.walkMin * w.outside },
    { piece: 'wait' as const, minutes: option.waitMin * w.outside },
    { piece: 'transfer' as const, minutes: w.transfer * (option.rides - 1) },
    { piece: 'fare' as const, minutes: w.perPeso * fareOf(option) },
  ].filter((p) => p.minutes > 0);
}

export const EXAMPLE_COSTS = EXAMPLE.map((option) => journeyCost(partsOf(option), CENTRAL_WEIGHTS));

/** Con cuáles de COST_WEIGHTS gana cada opción del ejemplo (índice en EXAMPLE, en el orden de COST_WEIGHTS). */
export const EXAMPLE_WINNERS = COST_WEIGHTS.map((weights) => {
  const costs = EXAMPLE.map((option) => journeyCost(partsOf(option), weights));
  return costs.indexOf(Math.min(...costs));
});

function PieceSwatch({ piece }: { piece: CostPiece }) {
  return <span aria-hidden className={cn('inline-block h-2.5 w-5 shrink-0', PIECE_CLASS[piece])} />;
}

/**
 * Las dos opciones del ejemplo, cada una en una barra tan larga como su costo
 * (en la misma escala), con sus minutos de viaje y su costo escritos al lado.
 */
export function CostExample() {
  const max = Math.max(...EXAMPLE_COSTS);
  return (
    <figure className="space-y-3" data-cost-example>
      <ul className="space-y-3">
        {EXAMPLE.map((option, i) => {
          const pieces = examplePieces(option);
          const cost = EXAMPLE_COSTS[i];
          return (
            <li key={option.key} className="space-y-1" data-cost-option={option.key}>
              <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px] leading-snug">
                <span>
                  <span className="font-semibold">{option.name}</span>{' '}
                  <span className="text-muted-foreground">
                    · {totalOf(option)} min · {option.rides === 1 ? '1 micro' : `${option.rides} micros`} · {formatClp(fareOf(option))}
                  </span>
                </span>
                <span className="ml-auto tabular-nums">
                  <span className="text-[15px] font-semibold">{num(cost)}</span> <span className="text-muted-foreground">min de costo</span>
                </span>
              </span>
              <span className="sr-only">
                {pieces.map((p) => `${PIECE_LABEL[p.piece]} ${num(p.minutes)}`).join(', ')}.
              </span>
              <span aria-hidden className="flex h-2.5 items-center gap-0.5" style={{ width: `${(cost / max) * 100}%` }}>
                {pieces.map((p) => (
                  <span
                    key={p.piece}
                    className={cn('h-2.5 min-w-[6px] basis-0', PIECE_CLASS[p.piece])}
                    style={{ flexGrow: p.minutes } as CSSProperties}
                    data-cost-piece={p.piece}
                  />
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      <ul aria-hidden className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
        {(Object.keys(PIECE_LABEL) as CostPiece[]).map((piece) => (
          <li key={piece} className="inline-flex items-center gap-1.5">
            <PieceSwatch piece={piece} />
            {PIECE_LABEL[piece]}
          </li>
        ))}
      </ul>
    </figure>
  );
}

/**
 * Los juegos de pesos, uno por cuadro: lleno si con ese juego gana la primera
 * opción del ejemplo y claro si gana la otra, en dos grupos (día normal y día
 * lento). Debajo, la opción recomendada como la rotula el planificador.
 */
export function WeightsGrid() {
  const half = COST_WEIGHTS.length / 2;
  const groups = [
    { key: 'normal', label: 'día normal', cells: EXAMPLE_WINNERS.slice(0, half) },
    { key: 'lento', label: 'día lento', cells: EXAMPLE_WINNERS.slice(half) },
  ];
  const wins = EXAMPLE.map((_, i) => EXAMPLE_WINNERS.filter((w) => w === i).length);
  const best = wins.indexOf(Math.max(...wins));
  const fastest = EXAMPLE.reduce((a, b) => (totalOf(b) < totalOf(a) ? b : a));
  const recommended = EXAMPLE[best];
  const extra = totalOf(recommended) - totalOf(fastest);
  const saved = fareOf(fastest) - fareOf(recommended);
  return (
    <figure className="space-y-2" data-weights-grid={wins.join('-')}>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {groups.map((group) => (
          <div key={group.key} className="space-y-1">
            <span aria-hidden className="grid grid-cols-9 gap-1">
              {group.cells.map((winner, i) => (
                <span
                  key={i}
                  className={cn('size-3.5 rounded-[3px]', winner === 0 ? 'bg-foreground/70' : 'bg-muted-foreground/30')}
                />
              ))}
            </span>
            <span aria-hidden className="block text-[12px] text-muted-foreground">
              {group.label}
            </span>
          </div>
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
        {EXAMPLE.map((option, i) => (
          <span key={option.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cn('size-3.5 rounded-[3px]', i === 0 ? 'bg-foreground/70' : 'bg-muted-foreground/30')} />
            <span>
              {option.name}: <span className="font-semibold tabular-nums">{wins[i]}</span> de {COST_WEIGHTS.length}
            </span>
          </span>
        ))}
      </p>
      {recommended !== fastest && (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-muted-foreground" data-weights-why>
          <span className="font-medium text-foreground">{recommended.name}</span>
          <StatusChip tone="muted">{JOURNEY_LABEL_TEXT.recomendada}</StatusChip>
          contra la más rápida:
          <span className="font-semibold tabular-nums text-foreground">+{extra} min</span>
          {recommended.rides === 1 && <span className="font-semibold text-foreground">sin cambios</span>}
          {saved > 0 && <span className="font-semibold tabular-nums text-foreground">−{formatClp(saved)}</span>}
        </p>
      )}
    </figure>
  );
}

/** Rótulos de las que ganan algo, con lo que piden ganar. */
export function WinChips({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5" data-win-chips>
      {items.map((item) => (
        <li key={item}>
          <StatusChip tone="muted">{item}</StatusChip>
        </li>
      ))}
    </ul>
  );
}

/**
 * Las franjas del día en una regla de 0 a 24 h, cada una tan ancha como sus
 * horas y con su hora de comienzo debajo: «0–6, 6–7, 7–9…» se ve de una vez,
 * con las puntas cortas de la mañana y la tarde.
 */
export function DayBands({ starts, label }: { starts: readonly number[]; label: string }) {
  const bounds = [...starts, 24];
  return (
    <figure className="space-y-1" data-day-bands={starts.length}>
      <span className="sr-only">
        {label}: {starts.map((h, i) => `${h} a ${bounds[i + 1]} h`).join(', ')}.
      </span>
      <span aria-hidden className="flex gap-0.5">
        {starts.map((h, i) => (
          <span key={h} className="h-3 rounded-[3px] bg-foreground/15" style={{ flexGrow: bounds[i + 1] - h, flexBasis: 0 }} />
        ))}
      </span>
      <span aria-hidden className="relative block h-4 text-[12px] tabular-nums text-muted-foreground">
        {bounds.map((h, i) => (
          <span
            key={h}
            className={cn('absolute', i === 0 ? '' : i === bounds.length - 1 ? '-translate-x-full' : '-translate-x-1/2')}
            style={{ left: `${(h / 24) * 100}%` }}
          >
            {h}
          </span>
        ))}
      </span>
    </figure>
  );
}

/** Un orden de respaldo: cada paso en su caja, con una flecha al siguiente. */
export function FallbackChain({ steps, label }: { steps: readonly ReactNode[]; label: string }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-1.5 text-[13px]" aria-label={label} data-fallback-chain={steps.length}>
      {steps.map((step, i) => (
        <li key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
          <span className="rounded-md border px-2 py-1 leading-snug">
            <span className="mr-1 font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
            {step}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Insignias chicas de un tramo con líneas juntas, como en el planificador: «[10A] [11E] [16H] +12». */
export function SharedLegBadges({ routes, more, extraMin }: { routes: readonly { code: string; color: string }[]; more?: number; extraMin?: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
      {routes.map((route) => (
        <RouteBadge key={route.code} code={route.code} color={route.color} size="sm" />
      ))}
      {more != null && <span className="tabular-nums">+{more}</span>}
      {extraMin != null && <span className="tabular-nums">+{extraMin} min</span>}
    </span>
  );
}

/**
 * Las etapas de «Ir» en orden, con su pictograma, y entre una y otra, cuándo
 * pasa sola a la siguiente: a `atStopM` del paradero, `boardedM` por el
 * recorrido más allá de la subida y a `arrivedM` de la bajada.
 */
export function GuideStagesRule({ atStopM, boardedM, arrivedM }: { atStopM: number; boardedM: number; arrivedM: number }) {
  const stages = [
    { key: 'walk', icon: <Pictogram kind="peaton" className="size-4" />, label: 'Camina', next: `a ${atStopM} m del paradero` },
    { key: 'wait', icon: <Pictogram kind="paradero" className="size-4" />, label: 'Espera', next: `${boardedM} m por el recorrido` },
    { key: 'ride', icon: <Pictogram kind="micro" className="size-4" />, label: 'Arriba', next: `a ${arrivedM} m de la bajada` },
    { key: 'off', icon: <span className="inline-flex size-4 items-center justify-center rounded-full bg-destination text-[10px] font-semibold text-white">B</span>, label: 'Bajas o llegas', next: null },
  ];
  return (
    <ol className="flex flex-wrap items-start gap-x-1 gap-y-3" aria-label="Las etapas de «Ir» y cuándo pasa a la siguiente" data-guide-stages-rule>
      {stages.map((stage) => (
        <li key={stage.key} className="flex items-start gap-1">
          <span className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[13px] font-medium">
            <span aria-hidden className="inline-flex">{stage.icon}</span>
            {stage.label}
          </span>
          {stage.next && (
            <span className="flex flex-col items-center px-1 pt-0.5 text-[12px] leading-tight text-muted-foreground">
              <ChevronRight aria-hidden className="size-4" />
              <span className="max-w-[7rem] text-center tabular-nums">{stage.next}</span>
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * Dónde avisa antes de bajar, en una regla hasta la parada: el aviso a `warnM`
 * y «llegaste» a `arrivedM`, en metros de verdad (la regla va de 0 a un poco
 * más que el aviso).
 */
export function RideAlertRule({ warnM, arrivedM }: { warnM: number; arrivedM: number }) {
  const span = Math.ceil((warnM * 1.2) / 50) * 50;
  const at = (m: number) => `${(1 - m / span) * 100}%`;
  const marks = [
    { key: 'warn', m: warnM, label: `${warnM} m · avisa` },
    { key: 'arrived', m: arrivedM, label: `${arrivedM} m · llegaste` },
  ];
  return (
    <figure className="space-y-1 pr-12" data-ride-alert-rule>
      <span className="sr-only">
        Avisa a {warnM} m de la parada y dice que llegaste a {arrivedM} m.
      </span>
      <span aria-hidden className="relative block h-5">
        <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-foreground/60" />
        {marks.map((mark) => (
          <span
            key={mark.key}
            className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-background"
            style={{ left: at(mark.m) }}
          />
        ))}
        <span className="absolute right-0 top-1/2 size-3.5 -translate-y-1/2 translate-x-1/2 rounded-full border-[3px] border-foreground bg-background" />
      </span>
      <span aria-hidden className="relative block h-4 text-[12px] tabular-nums text-muted-foreground">
        {marks.map((mark, i) => (
          <span key={mark.key} className={cn('absolute whitespace-nowrap', i === 0 ? '-translate-x-1/2' : '-translate-x-full')} style={{ left: at(mark.m) }}>
            {mark.label}
          </span>
        ))}
        <span className="absolute left-full ml-1 whitespace-nowrap font-medium text-foreground">parada</span>
      </span>
    </figure>
  );
}

/**
 * Qué tan parejas pasan las micros, en una regla de 0 (un reloj) a 1 (al azar)
 * con la marca de lo medido en Concepción.
 */
export function RegularityScale({ value, label }: { value: number; label: string }) {
  return (
    <figure className="max-w-sm space-y-1" data-regularity={value}>
      <span className="sr-only">
        Variación de los intervalos: {label}, {num(value, 2)}; 0 sería un reloj y 1, el azar.
      </span>
      <span aria-hidden className="relative block h-4 text-[12px] tabular-nums">
        <span
          className={cn('absolute whitespace-nowrap font-medium', value < 0.25 ? '-translate-x-1' : value > 0.75 ? '-translate-x-full' : '-translate-x-1/2')}
          style={{ left: `${value * 100}%` }}
        >
          {label} · {num(value, 2)}
        </span>
      </span>
      <span aria-hidden className="relative block h-4">
        <span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-gradient-to-r from-foreground/10 to-foreground/40" />
        <span
          className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-background"
          style={{ left: `${value * 100}%` }}
        />
      </span>
      <span aria-hidden className="relative block h-4 text-[12px] tabular-nums text-muted-foreground">
        <span className="absolute left-0">0 · un reloj</span>
        <span className="absolute right-0">al azar · 1</span>
      </span>
    </figure>
  );
}
