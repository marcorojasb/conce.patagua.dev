// Colores fijos del canvas del mapa por tema. `land` es la tierra del mapa
// base (basemap-style.ts la pinta con este color; es la que se midió en las
// teselas Esri Light/Dark Gray Base, que quedan de respaldo); `live`, `stale` y `land`
// repiten --live, --stale y --map-land de src/index.css, porque el canvas no
// lee variables CSS (map-theme.test.ts comprueba que sigan iguales). En
// oscuro son el color exacto de las tripletas enteras de index.css
// (≈ emerald-400 y amber-400 de Tailwind, a 2 unidades por canal).

import type { FutureProjectMode } from '@/data/future-projects';
import type { PoiCategory, Theme } from '@/types/transport';

export interface MapThemeColors {
  /** Fondo de las muestras de la leyenda; hacia él se destiñe el GPS viejo. */
  land: string;
  /** Borde de las líneas. */
  casing: string;
  /** Opacidad del borde en estado normal. */
  casingAlpha: number;
  /** Relleno de paradas y del nivel `dot`. */
  stopFill: string;
  /** Paraderos GTFS sin línea visible; respaldo. */
  neutralStop: string;
  /** Anillo GPS y punto en vivo. */
  live: string;
  /** Anillo del GPS viejo. */
  stale: string;
  /** Lengüeta de las micros. */
  surface: string;
  tabBorder: string;
  /** Texto de la lengüeta. */
  text: string;
  /** Texto de la lengüeta con dato viejo. */
  muted: string;
  /** Paradero elegido en el canvas. */
  selection: string;
  /** Línea de ejemplo de la leyenda ("Recorrido"). */
  sample: string;
  /** Ciclovías: 6,63:1 y 6,22:1 contra la tierra. */
  cycleway: string;
}

export const MAP_THEME: Record<Theme, MapThemeColors> = {
  light: {
    land: '#efefef',
    casing: '#ffffff',
    casingAlpha: 0.35,
    stopFill: '#ffffff',
    neutralStop: '#71717a',
    live: '#047857',
    stale: '#b45309',
    surface: '#ffffff',
    tabBorder: '#d4d4d8',
    text: '#09090b',
    muted: '#71717a',
    selection: '#09090b',
    sample: '#52525b',
    cycleway: '#57534e',
  },
  dark: {
    land: '#474749',
    casing: '#020617',
    casingAlpha: 0.5,
    stopFill: '#09090b',
    neutralStop: '#a1a1aa',
    live: '#36d399',
    stale: '#fbbd23',
    surface: '#18181b',
    tabBorder: '#52525b',
    text: '#fafafa',
    muted: '#a1a1aa',
    selection: '#fafafa',
    sample: '#a1a1aa',
    cycleway: '#d6d3d1',
  },
};

/** Tinta de las insignias de ejemplo de la leyenda, igual en ambos temas. */
export const MAP_SAMPLE_INK = '#52525b';

// Lugares (capa Centros de atracción) y educación: un color por categoría para
// el mapa, la leyenda y el fondo de pantalla (antes cada uno tenía los suyos).
// Son los Tailwind 600 de siempre (#dc2626, #2563eb, #7c3aed, #ea580c,
// #f59e0b) pasados por displayRouteColor en claro: mismo tono con el croma
// acotado, para que no compitan con las líneas, y el ícono o el borde blanco
// se lee encima (map-theme.test.ts lo comprueba).
export const POI_COLOR: Record<PoiCategory, string> = {
  hospital: '#a23a32',
  university: '#335bad',
  college: '#644ba5',
  mall: '#a7451b',
};

export type SchoolKindColor = 'kindergarten' | 'school' | 'college' | 'university';

export const SCHOOL_COLOR: Record<SchoolKindColor, string> = {
  kindergarten: '#9d6304',
  school: '#a23a32',
  college: '#644ba5',
  university: '#335bad',
};

// Capa Recarga BusApp (comercios y centros de atención del pago electrónico):
// el verde de "Recarga" del buscador de mibusapp.cl (Tailwind emerald 600,
// #059669) con el croma acotado como los de arriba.
export const RECHARGE_COLOR = '#017652';

// Tramos futuros (proyectos que todavía no existen): un tono apagado por modo,
// fuera de las familias de las líneas, oscuro en claro y claro en oscuro (al
// menos 4,5:1 contra la tierra, map-theme.test.ts). Que no existe lo dice el
// trazo discontinuo, igual para todos los modos.
export const FUTURE_PROJECT_COLOR: Record<Theme, Record<FutureProjectMode, string>> = {
  light: { tren: '#6d3b5e', corredor: '#2f5d73', vialidad: '#6b5523', bus: '#3d5c3a' },
  dark: { tren: '#e3b3d2', corredor: '#a9cfe0', vialidad: '#e0cc9a', bus: '#b5d6ad' },
};

/** Trazo de todo tramo futuro (mapa, leyenda y figuras del wiki): guiones planos, el mismo para todos los modos. */
export const FUTURE_LINE = { weight: 4, selectedWeight: 6, dash: '10 7' } as const;

export function futureLineColor(mode: FutureProjectMode, theme: Theme): string {
  return FUTURE_PROJECT_COLOR[theme][mode];
}

/**
 * Capa Tráfico (TomTom, src/lib/basemap-style.ts): calles más lentas que con
 * flujo libre, por velocidad relativa (`relative_speed`): algo lenta bajo 0,8,
 * lenta bajo 0,6 y muy lenta bajo 0,3; la cortada va a trazos. A 0,8 o más no
 * se pinta. Todos ≥ 3:1 contra la tierra (map-theme.test.ts).
 */
export type TrafficLevel = 'slower' | 'slow' | 'jammed' | 'closed';

export const TRAFFIC_COLOR: Record<Theme, Record<TrafficLevel, string>> = {
  light: { slower: '#bf7200', slow: '#d93025', jammed: '#8c1d18', closed: '#52525b' },
  dark: { slower: '#f5b83d', slow: '#ff8a50', jammed: '#ff5a5a', closed: '#e4e4e7' },
};

/**
 * Velocidad de las micros por tramo (src/lib/bus-speeds.ts), de más rápido a
 * más lento: la misma idea que Tráfico (ámbar, naranja, rojo = más lento),
 * fuera de los azules y verdes de los recorridos. El rápido es un arena
 * apagado que pasa a segundo plano y la saturación sube hasta el rojo, que
 * salta a la vista. En el tema claro además se oscurece paso a paso (≥ 0,06
 * de claridad OKLCH entre vecinos). En el oscuro el rojo no puede ser el más
 * claro sin volverse rosado, así que el orden lo lleva la saturación, como en
 * Tráfico; el km/h exacto sale al pasar el puntero. No es de un solo tono a
 * propósito: un violeta y un naranja de un solo tono se probaron sobre el
 * mapa y sus cinco pasos no se distinguían. Todos ≥ 2:1 contra la tierra.
 */
export const SPEED_COLOR: Record<Theme, readonly [string, string, string, string, string]> = {
  light: ['#b8a786', '#c68427', '#c45b00', '#b3260e', '#861118'],
  dark: ['#93846b', '#c39553', '#ed8735', '#f56333', '#fe4c4c'],
};

/** Velocidad relativa bajo la que empieza cada nivel (de más lento a menos). */
export const TRAFFIC_BELOW: Record<Exclude<TrafficLevel, 'closed'>, number> = { jammed: 0.3, slow: 0.6, slower: 0.8 };
