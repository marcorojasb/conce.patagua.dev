// La muestra de cada capa: el mismo trazo, punto, pin o mancha con que se
// dibuja en el mapa. La usan el panel Capas (una por fila: se ve qué va a
// aparecer antes de prenderla) y la leyenda (las que comparten símbolo), así
// que no se arma otra a mano.

import type { ReactNode } from 'react';
import { CYCLEWAY_KIND_STYLE } from '@/components/cycleways-layer';
import { feriaPinHtml } from '@/components/ferias-layer';
import { HEALTH_KINDS, healthMarkerStyle } from '@/components/health-layer';
import { poiPinHtml, terminalPinHtml } from '@/components/map/map-markers';
import { CircleMarkerSwatch, LineSwatch, PinSwatch, StopSwatch } from '@/components/map/map-swatches';
import { rechargeCenterPinHtml } from '@/components/recharge-layer';
import { schoolMarkerStyle } from '@/components/schools-layer';
import { FUTURE_PROJECTS, type FutureProjectMode } from '@/data/future-projects';
import { categorize } from '@/hooks/use-air-quality';
import { useCurrentTheme } from '@/hooks/use-theme';
import { SPEED_LEVELS } from '@/lib/bus-speeds';
import { blendOver } from '@/lib/color-vision';
import type { MapLayerKey } from '@/lib/map-layers';
import {
  CORRIDOR_COLOR,
  CORRIDOR_LINE,
  COVERAGE_BINS,
  COVERAGE_OPACITY,
  FUTURE_LINE,
  futureLineColor,
  MAP_THEME,
  RURAL_COLOR,
  RURAL_LINE,
  SEVERITY_COLOR,
  SPEED_COLOR,
  TRAFFIC_COLOR,
} from '@/lib/map-theme';
import type { Theme } from '@/types/transport';

/** Ancho de toda muestra de línea: 24 px de trazo, lo que necesitan dos guiones del más largo. */
export const LINE_SWATCH_PX = 32;

/** Muestra de una capa de áreas: un rectángulo del color con que se pinta en el mapa. */
export function AreaSwatch({ color }: { color: string }) {
  return <span aria-hidden className="h-3 w-5 shrink-0 rounded-sm" style={{ background: color }} />;
}

/** Una escala en chico, sin rótulos: los pasos de la regla de la leyenda (`ScaleRamp`), del menor al mayor. */
function RampSwatch({ colors }: { colors: readonly string[] }) {
  return (
    <span aria-hidden className="flex h-2 w-8 shrink-0 gap-px overflow-hidden rounded-full">
      {colors.map((color) => (
        <span key={color} className="min-w-0 flex-1" style={{ background: color }} />
      ))}
    </span>
  );
}

/** Los tipos de punto de una capa, uno al lado del otro. */
function Dots({ children }: { children: ReactNode }) {
  return <span className="flex items-center -space-x-0.5">{children}</span>;
}

export function CorridorSwatch({ theme }: { theme: Theme }) {
  return <LineSwatch color={CORRIDOR_COLOR[theme]} dash={CORRIDOR_LINE.dash} weight={CORRIDOR_LINE.weight} cap="butt" casing={false} width={LINE_SWATCH_PX} />;
}

export function RuralSwatch({ theme }: { theme: Theme }) {
  return <LineSwatch color={RURAL_COLOR[theme]} dash={RURAL_LINE.dash} weight={RURAL_LINE.weight} cap="round" casing={false} width={LINE_SWATCH_PX} />;
}

export function FutureSwatch({ mode, theme }: { mode: FutureProjectMode; theme: Theme }) {
  return <LineSwatch color={futureLineColor(mode, theme)} dash={FUTURE_LINE.dash} weight={FUTURE_LINE.weight} cap="butt" casing={false} width={LINE_SWATCH_PX} />;
}

/** El color de un paso de la distancia al paradero, mezclado con la tierra: como se ve en el mapa. */
export const coverageColor = (level: (typeof COVERAGE_BINS)[number]['level'], theme: Theme) =>
  blendOver(SEVERITY_COLOR[theme][level], MAP_THEME[theme].land, COVERAGE_OPACITY);

/** Un PM2,5 de cada tramo que de verdad se ve en la ciudad: bueno, regular y alerta. */
const AIR_SWATCH_PM = [25, 60, 90];
/** La capa de Salud pinta un punto por tipo; tres bastan para reconocerla. */
const HEALTH_SWATCH_KINDS = HEALTH_KINDS.slice(0, 3);

const SWATCH: Record<MapLayerKey, (theme: Theme) => ReactNode> = {
  paraderos: () => <StopSwatch layer />,
  terminals: () => <PinSwatch html={terminalPinHtml(false)} />,
  corridors: (theme) => <CorridorSwatch theme={theme} />,
  rural: (theme) => <RuralSwatch theme={theme} />,
  future: (theme) => <FutureSwatch mode={FUTURE_PROJECTS[0].mode} theme={theme} />,
  speeds: (theme) => <RampSwatch colors={[...SPEED_LEVELS].reverse().map((level) => SPEED_COLOR[theme][level])} />,
  traffic: (theme) => <RampSwatch colors={[TRAFFIC_COLOR[theme].jammed, TRAFFIC_COLOR[theme].slow, TRAFFIC_COLOR[theme].slower]} />,
  ferias: () => <PinSwatch html={feriaPinHtml()} />,
  airQuality: () => (
    <Dots>
      {AIR_SWATCH_PM.map((pm) => (
        <span key={pm} aria-hidden className="size-3 shrink-0 rounded-full ring-1 ring-background" style={{ background: categorize(pm).color }} />
      ))}
    </Dots>
  ),
  coverage: (theme) => <RampSwatch colors={COVERAGE_BINS.map((bin) => coverageColor(bin.level, theme))} />,
  recharge: () => <PinSwatch html={rechargeCenterPinHtml()} />,
  cycleways: (theme) => {
    const kind = Object.values(CYCLEWAY_KIND_STYLE)[0];
    return <LineSwatch color={MAP_THEME[theme].cycleway} dash={kind.dash} weight={kind.weight} width={LINE_SWATCH_PX} casing={false} />;
  },
  health: () => (
    <Dots>
      {HEALTH_SWATCH_KINDS.map((kind) => (
        <CircleMarkerSwatch key={kind} style={healthMarkerStyle(kind)} />
      ))}
    </Dots>
  ),
  schools: () => (
    <Dots>
      <CircleMarkerSwatch style={schoolMarkerStyle('kindergarten')} />
      <CircleMarkerSwatch style={schoolMarkerStyle('school')} />
      <CircleMarkerSwatch style={schoolMarkerStyle('university')} />
    </Dots>
  ),
  pois: () => <PinSwatch html={poiPinHtml('university', false)} />,
  greenspace: (theme) => (
    <span className="flex items-center gap-0.5">
      <AreaSwatch color={MAP_THEME[theme].park} />
      <AreaSwatch color={MAP_THEME[theme].woodland} />
    </span>
  ),
};

/** Lo que va a dibujar la capa, en 40 px de ancho como la columna de muestras de la leyenda. */
export function LayerSwatch({ layer }: { layer: MapLayerKey }) {
  const theme = useCurrentTheme();
  return (
    <span aria-hidden data-layer-swatch className="flex w-10 shrink-0 items-center justify-center">
      {SWATCH[layer](theme)}
    </span>
  );
}
