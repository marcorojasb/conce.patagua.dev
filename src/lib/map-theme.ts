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
  /** Áreas verdes: parques, plazas y jardines. */
  park: string;
  /** Áreas verdes: bosques y reservas, más suave (son grandes y no son un destino del día a día). */
  woodland: string;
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
    park: '#a9d4a3',
    woodland: '#c9dfc3',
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
    park: '#4f7f5b',
    woodland: '#465c4c',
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

// Capa Salud (hospitales, urgencias y atención primaria del Minsal): un solo
// tono para los tres grupos, que se separan por tamaño. Tailwind pink 600
// (#db2777) con el croma acotado como los de arriba: fuera de los rojos de
// colegios y hospitales de Centros de atracción.
export const HEALTH_COLOR = '#9f395f';

// Capa Recarga BusApp (comercios y centros de atención del pago electrónico):
// el verde de "Recarga" del buscador de mibusapp.cl (Tailwind emerald 600,
// #059669) con el croma acotado como los de arriba.
export const RECHARGE_COLOR = '#017652';

// Ferias libres (capa Ferias libres y la feria junto a su desvío): el verde de
// la fruta y la verdura (Tailwind lime 600, #65a30d) pasado por
// displayRouteColor en cada tema, fuera de los ámbar de los desvíos, del rojo
// de los tacos y del verde azulado del GPS en vivo; ≥ 4,5:1 contra la tierra
// en los dos temas, y el blanco se lee encima del de claro (el pin, igual en
// los dos temas, como los de lugares). Es --feria de index.css: el ícono de la
// feria en las fichas va del mismo verde que el mapa.
export const FERIA_COLOR: Record<Theme, string> = { light: '#487706', dark: '#94c765' };

/**
 * Una feria de hoy (capa Ferias libres y desvíos): el tramo de calle que
 * ocupa, con bloques cortos como una fila de puestos sobre un borde del color
 * de la tierra; junto a su desvío, sin tramo, un disco de su color (`point`).
 * Una de otro día, un punto chico `muted`.
 */
export const FERIA_STYLE = {
  street: { casing: 9, weight: 6, dash: '5 3' },
  point: { radius: 6, weight: 2 },
  otherDay: { radius: 3.5, weight: 1.2 },
} as const;

// Avisos oficiales de cortes y eventos (Transporte Informa Biobío) junto a
// su desvío: el índigo de Tailwind (indigo 600, #4f46e5) pasado por
// displayRouteColor en cada tema, fuera de los ámbar de los desvíos, del verde
// de las ferias, del rojo de los tacos y del verde azulado del GPS en vivo;
// ≥ 3:1 contra la tierra y AA contra el fondo de las fichas en los dos temas.
// Es --official de index.css: el ícono del aviso en las fichas va del mismo
// índigo que el mapa.
export const OFFICIAL_COLOR: Record<Theme, string> = { light: '#4b50a9', dark: '#96a2ff' };

/**
 * Un aviso oficial junto a su desvío (detour-layer.tsx y la leyenda): sus
 * calles, en puntos sobre un borde del color de la tierra (el punteado de una
 * calle cortada, distinto de los puestos de la feria y de los guiones del
 * tramo saltado), y sus lugares sueltos, discos de su color.
 */
export const OFFICIAL_STYLE = {
  line: { casing: 10, weight: 6, dash: '0.1 10' },
  point: { radius: 6, weight: 2 },
} as const;

// Tramos futuros (proyectos que todavía no existen): un tono apagado por modo,
// fuera de las familias de las líneas, oscuro en claro y claro en oscuro (al
// menos 4,5:1 contra la tierra, map-theme.test.ts). Que no existe lo dice el
// trazo discontinuo, igual para todos los modos.
export const FUTURE_PROJECT_COLOR: Record<Theme, Record<FutureProjectMode, string>> = {
  light: { tren: '#6d3b5e', corredor: '#2f5d73', vialidad: '#6b5523', bus: '#3d5c3a' },
  dark: { tren: '#e3b3d2', corredor: '#a9cfe0', vialidad: '#e0cc9a', bus: '#b5d6ad' },
};

// Buses rurales subsidiados: sin GTFS ni recorrido oficial, van en el neutro
// de los corredores interurbanos (zinc-600 en claro, zinc-300 en oscuro, más de
// 4,5:1 contra la tierra), con un punteado fino que dice «aproximado».
export const RURAL_COLOR: Record<Theme, string> = { light: '#52525b', dark: '#d4d4d8' };
export const RURAL_LINE = { weight: 3, selectedWeight: 4.5, dash: '1 6' } as const;

// Corredores interurbanos privados (Florida, Yumbel): el mismo neutro, con
// guiones cortos en vez del punteado de los rurales. Los dos dicen «trazado
// aproximado»; el guion distingue un servicio del otro en la leyenda.
export const CORRIDOR_COLOR = RURAL_COLOR;
export const CORRIDOR_LINE = { weight: 3.5, selectedWeight: 5, dash: '7 6' } as const;

/** Trazo de todo tramo futuro (mapa, leyenda y figuras del wiki): guiones planos, el mismo para todos los modos. */
export const FUTURE_LINE = { weight: 4, selectedWeight: 6, dash: '10 7' } as const;

/**
 * Un desvío (detour-layer.tsx, la leyenda y el manual): el tramo por donde no
 * pasan, guiones `muted` sobre un borde ancho que tapa la línea (6 px
 * enfocada); por dónde van, `stale` (el ámbar de los avisos); los paraderos
 * saltados, discos `muted` llenos (los de la capa Paraderos y los de las
 * líneas son anillos), y las dos puntas, discos `stale`.
 */
export const DETOUR_STYLE = {
  skipped: { casing: 10, weight: 4, dash: '5 7' },
  street: { casing: 9, weight: 5 },
  stop: { radius: 4.5, weight: 2 },
  end: { radius: 5, weight: 2 },
} as const;

/**
 * Un taco fuera de lo común (anomaly-layer.tsx y la leyenda): el trecho en el
 * paso más oscuro de SEVERITY_COLOR, del ancho de una línea enfocada, sobre un
 * borde que lo separa de ella y de la capa de velocidad de debajo.
 */
export const TACO_STYLE = { casing: 10, weight: 6 } as const;

export function futureLineColor(mode: FutureProjectMode, theme: Theme): string {
  return FUTURE_PROJECT_COLOR[theme][mode];
}

/**
 * Escala de severidad: la única rampa para datos ordenados de bien a mal
 * (velocidad de las micros, Tráfico y distancia al paradero). Va de un arena
 * apagado (lo bueno, que pasa a segundo plano) por ámbar, naranja y rojo
 * hasta el granate (lo peor, que salta a la vista). Fuera de los azules y
 * verdes de los recorridos y del verde del GPS en vivo.
 *
 * La regla, igual en los dos temas: cada paso peor es más oscuro (≥ 0,06 de
 * claridad OKLCH entre vecinos) y el mejor es el menos saturado. Que el orden
 * lo lleve la claridad y no solo el tono es lo que hace que se lea también
 * con daltonismo: simulados con Machado et al. (2009), dos pasos cualesquiera
 * quedan a ≥ 0,05 en OKLab (map-theme.test.ts). No es de un solo tono a
 * propósito: un violeta y un naranja de un solo tono se probaron sobre el
 * mapa y sus cinco pasos no se distinguían. Todos ≥ 2:1 contra la tierra.
 * Una escala con menos niveles toma pasos de esta (Tráfico: 1, 3 y 4).
 *
 * La calidad del aire no la usa: sus categorías (Buena a Emergencia) llevan
 * los colores de semáforo con que se avisan los episodios, siempre con nombre.
 */
export type SeverityLevel = 0 | 1 | 2 | 3 | 4;

export const SEVERITY_LEVELS: readonly SeverityLevel[] = [0, 1, 2, 3, 4];

export const SEVERITY_COLOR: Record<Theme, readonly [string, string, string, string, string]> = {
  light: ['#b8a786', '#c68427', '#c45b00', '#b3260e', '#861118'],
  dark: ['#decfb4', '#e4af71', '#ee8545', '#e7624b', '#d24c49'],
};

/** Velocidad de las micros por tramo (src/lib/bus-speeds.ts): nivel 0 = 30 km/h o más, 4 = menos de 10. */
export const SPEED_COLOR = SEVERITY_COLOR;

/**
 * Capa Tráfico (TomTom, src/lib/basemap-style.ts): calles más lentas que con
 * flujo libre, por velocidad relativa (`relative_speed`): algo lenta bajo 0,8,
 * lenta bajo 0,6 y muy lenta bajo 0,3. A 0,8 o más no se pinta. Los tres
 * niveles son pasos de la escala de severidad, salteando el 2 para que el
 * primero se separe más; la calle cortada va a trazos en gris neutro (≥ 3:1).
 */
export type TrafficLevel = 'slower' | 'slow' | 'jammed' | 'closed';

export const TRAFFIC_SEVERITY: Record<Exclude<TrafficLevel, 'closed'>, SeverityLevel> = { slower: 1, slow: 3, jammed: 4 };

function trafficColors(theme: Theme, closed: string): Record<TrafficLevel, string> {
  const s = SEVERITY_COLOR[theme];
  return { slower: s[TRAFFIC_SEVERITY.slower], slow: s[TRAFFIC_SEVERITY.slow], jammed: s[TRAFFIC_SEVERITY.jammed], closed };
}

export const TRAFFIC_COLOR: Record<Theme, Record<TrafficLevel, string>> = {
  light: trafficColors('light', '#52525b'),
  dark: trafficColors('dark', '#e4e4e7'),
};

/**
 * Cobertura (src/components/coverage-layer.tsx): distancia de cada celda al
 * paradero más cercano, en los cinco pasos de la escala de severidad. Va
 * debajo de todo a COVERAGE_OPACITY, así que se ve mezclada con la tierra;
 * la leyenda pinta la mezcla (blendOver) para que la muestra sea igual al
 * mapa. Con esa opacidad los pasos siguen a ≥ 0,04 entre sí en OKLab en las
 * cuatro visiones simuladas (map-theme.test.ts). `bucket` es el nombre que
 * llevan las celdas en el GeoJSON descargable.
 */
export type CoverageBucket = 'excelente' | 'buena' | 'marginal' | 'pobre' | 'muy-pobre';

export interface CoverageBin {
  min: number;
  max: number;
  level: SeverityLevel;
  bucket: CoverageBucket;
  label: string;
}

export const COVERAGE_BINS: readonly CoverageBin[] = [
  { min: 0, max: 200, level: 0, bucket: 'excelente', label: '≤ 200 m' },
  { min: 200, max: 400, level: 1, bucket: 'buena', label: '200–400 m' },
  { min: 400, max: 600, level: 2, bucket: 'marginal', label: '400–600 m' },
  { min: 600, max: 1000, level: 3, bucket: 'pobre', label: '600 m–1 km' },
  { min: 1000, max: Infinity, level: 4, bucket: 'muy-pobre', label: '> 1 km' },
];

/** Paso de la grilla de Distancia al paradero (scripts/extract-coverage-grid.ts), en grados: ~170 × 130 m. */
export const COVERAGE_STEP_DEG = 0.0015;

/** Con el umbral "mal servidas" solo se dibujan las celdas desde esta distancia. */
export const UNDERSERVED_MIN_M = 600;

/** Opacidad de la grilla de cobertura sobre el mapa (y en los fondos de pantalla). */
export const COVERAGE_OPACITY = 0.6;

/** Tramo de cobertura de una distancia al paradero (m); el borde superior entra en el tramo. */
export function coverageBin(distance: number): CoverageBin {
  return COVERAGE_BINS.find((b) => distance <= b.max) ?? COVERAGE_BINS[COVERAGE_BINS.length - 1];
}

/** Velocidad relativa bajo la que empieza cada nivel (de más lento a menos). */
export const TRAFFIC_BELOW: Record<Exclude<TrafficLevel, 'closed'>, number> = { jammed: 0.3, slow: 0.6, slower: 0.8 };
