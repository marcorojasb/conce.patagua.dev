// Estilo del mapa base vectorial (MapLibre) sobre las teselas de OpenFreeMap:
// esquema OpenMapTiles con datos de OpenStreetMap, sin clave ni cuota. El
// estilo es propio y corto: tierra, agua, parques, edificios, calles por
// jerarquía, vía férrea y rótulos (comunas, barrios, calles, agua y números de
// casa al acercarse). Nada de íconos ni puntos de interés: los lugares que
// importan los dibuja el visor encima, y las líneas siguen mandando.
//
// La tierra es la misma de antes (--map-land y MAP_THEME.land): los contrastes
// de líneas, paradas y micros contra el fondo están medidos sobre ese color.
//
// Las teselas llegan hasta z14 y desde ahí se sobreescalan como vector, así
// que de cerca el mapa queda nítido sin pedir nada más. Ojo con el zoom: el
// puente con Leaflet usa teselas de 512 px, así que zoom MapLibre = zoom
// Leaflet − 1 (el zoom 13 de inicio del visor es el 12 de aquí).
//
// Con la capa Tráfico encendida se suma la fuente `traffic` (teselas de flujo
// de TomTom por el Worker, src/lib/traffic-tiles.ts): calles más lentas que
// lo normal, sobre las calles y bajo los rótulos (y bajo todo lo del visor).
//
// Con la capa Distancia al paradero encendida se suma la fuente `coverage`:
// las zonas ya calculadas (src/lib/coverage-bands.ts), una por paso de la
// escala, pintadas sobre la tierra y los parques y bajo el agua, las calles
// y los rótulos. El mapa se sigue leyendo encima del dato. La capa Áreas
// verdes entra igual (fuente `greenspace`), sobre esas zonas.

import type {
  ExpressionSpecification,
  FilterSpecification,
  LayerSpecification,
  StyleSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { blendOver } from '@/lib/color-vision';
import { COVERAGE_BINS, COVERAGE_OPACITY, MAP_THEME, SEVERITY_COLOR, TRAFFIC_BELOW, TRAFFIC_COLOR } from '@/lib/map-theme';
import { TRAFFIC_BOUNDS, TRAFFIC_ZOOM } from '@/lib/traffic-tiles';
import { parseColor } from '@/lib/utils';
import type { Theme } from '@/types/transport';

export const BASEMAP_HOST = 'tiles.openfreemap.org';
/** TileJSON del planeta: la URL de las teselas cambia con cada versión semanal. */
const TILEJSON_URL = `https://${BASEMAP_HOST}/planet`;
const GLYPHS_URL = `https://${BASEMAP_HOST}/fonts/{fontstack}/{range}.pbf`;

/** Tipografías que sirve OpenFreeMap (no hay otras). */
export const BASEMAP_FONTS: Record<'regular' | 'bold' | 'italic', string[]> = {
  regular: ['Noto Sans Regular'],
  bold: ['Noto Sans Bold'],
  italic: ['Noto Sans Italic'],
};

interface BasemapPalette {
  land: string;
  water: string;
  waterLabel: string;
  park: string;
  wood: string;
  building: string;
  buildingLine: string;
  road: string;
  roadMinor: string;
  roadCasing: string;
  path: string;
  rail: string;
  boundary: string;
  place: string;
  suburb: string;
  roadLabel: string;
  housenumber: string;
  halo: string;
}

export const BASEMAP_PALETTE: Record<Theme, BasemapPalette> = {
  light: {
    land: MAP_THEME.light.land,
    water: '#d3dbe0',
    waterLabel: '#5f7686',
    park: '#e3e8e0',
    wood: '#e9ebe6',
    building: '#e4e4e4',
    buildingLine: '#d9d9d9',
    road: '#ffffff',
    roadMinor: '#fbfbfb',
    roadCasing: '#d7d7d7',
    path: '#cfcfcf',
    rail: '#c2c2c2',
    boundary: '#b4b4b8',
    place: '#3f3f46',
    suburb: '#6b6b72',
    roadLabel: '#6b6b72',
    housenumber: '#8a8a90',
    halo: MAP_THEME.light.land,
  },
  dark: {
    land: MAP_THEME.dark.land,
    water: '#35383d',
    waterLabel: '#9fb2bf',
    park: '#434944',
    wood: '#454846',
    building: '#505052',
    buildingLine: '#59595c',
    road: '#5f5f63',
    roadMinor: '#575759',
    roadCasing: '#3d3d3f',
    path: '#5c5c5f',
    rail: '#5e5e61',
    boundary: '#6e6e73',
    place: '#ececee',
    suburb: '#b9b9bf',
    roadLabel: '#b1b1b7',
    housenumber: '#9a9aa0',
    halo: '#3b3b3d',
  },
};

const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:es'], ['get', 'name']];

const isLine: ExpressionSpecification = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const isPolygon: ExpressionSpecification = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false];

/** Ancho que crece con el zoom (exponencial, como crece el terreno en pantalla). */
function grow(stops: Array<[zoom: number, px: number]>, base = 1.5): ExpressionSpecification {
  return ['interpolate', ['exponential', base], ['zoom'], ...stops.flat()];
}

interface RoadClass {
  id: string;
  classes: string[];
  minzoom: number;
  width: Array<[number, number]>;
  /** Zoom desde el que lleva borde gris (en claro, la calle blanca necesita borde). */
  casingFrom: number;
  minor?: boolean;
}

const ROADS: RoadClass[] = [
  {
    id: 'minor',
    classes: ['minor', 'service', 'track', 'raceway'],
    minzoom: 11,
    width: [[11, 0.4], [13, 1], [14, 1.8], [16, 5], [18, 16]],
    casingFrom: 15,
    minor: true,
  },
  {
    id: 'tertiary',
    classes: ['tertiary'],
    minzoom: 10,
    width: [[10, 0.5], [12, 1.2], [14, 2.8], [16, 7.5], [18, 22]],
    casingFrom: 13,
  },
  {
    id: 'major',
    classes: ['primary', 'secondary'],
    minzoom: 8,
    width: [[8, 0.5], [10, 0.9], [12, 1.8], [14, 4], [16, 10], [18, 27]],
    casingFrom: 12,
  },
  {
    id: 'motorway',
    classes: ['motorway', 'trunk'],
    minzoom: 6,
    width: [[6, 0.5], [9, 1], [12, 2.4], [14, 5], [16, 12], [18, 30]],
    casingFrom: 11,
  },
];

function roadLayers(p: BasemapPalette, brunnel: 'tunnel' | 'surface' | 'bridge'): LayerSpecification[] {
  const brunnelFilter: ExpressionSpecification =
    brunnel === 'surface'
      ? ['!', ['match', ['get', 'brunnel'], ['bridge', 'tunnel'], true, false]]
      : ['==', ['get', 'brunnel'], brunnel];
  const layers: LayerSpecification[] = [];
  const casings: LayerSpecification[] = [];
  for (const road of ROADS) {
    const filter: FilterSpecification = ['all', isLine, brunnelFilter, ['match', ['get', 'class'], road.classes, true, false]];
    const opacity = brunnel === 'tunnel' ? 0.5 : 1;
    casings.push({
      id: `road-${brunnel}-${road.id}-casing`,
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: road.casingFrom,
      filter,
      layout: { 'line-cap': brunnel === 'surface' ? 'round' : 'butt', 'line-join': 'round' },
      paint: {
        'line-color': p.roadCasing,
        'line-opacity': opacity,
        'line-width': grow(road.width.map(([z, w]) => [z, w + (z >= 16 ? 2 : 1.2)])),
      },
    });
    layers.push({
      id: `road-${brunnel}-${road.id}`,
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: road.minzoom,
      filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': road.minor ? p.roadMinor : p.road,
        'line-opacity': opacity,
        'line-width': grow(road.width),
      },
    });
  }
  // Todos los bordes bajo todos los rellenos: así los cruces no se cortan.
  return [...casings, ...layers];
}

export const TRAFFIC_SOURCE = 'traffic';
/** Capa de las teselas de flujo de TomTom. */
const TRAFFIC_SOURCE_LAYER = 'Traffic flow';
/** Velocidad respecto del flujo libre (0 a 1); sin dato, como libre. */
const RELATIVE_SPEED: ExpressionSpecification = ['coalesce', ['get', 'relative_speed'], 1];
const TRAFFIC_WIDTH: Array<[number, number]> = [[10, 1.2], [12, 1.8], [14, 3], [16, 5], [18, 9]];

/**
 * Cada sentido de una calle de doble sentido viene aparte sobre el mismo eje:
 * se corre a su derecha (en Chile se maneja por la derecha) para que se vean
 * los dos. Las de un sentido van al centro.
 */
function trafficOffset(): ExpressionSpecification {
  return [
    'interpolate',
    ['exponential', 1.5],
    ['zoom'],
    ...TRAFFIC_WIDTH.flatMap(([z, w]): [number, ExpressionSpecification] => [
      z,
      ['case', ['has', 'part_of_two_way_road'], w * 0.6, 0],
    ]),
  ] as ExpressionSpecification;
}

function trafficLayers(theme: Theme): LayerSpecification[] {
  const c = TRAFFIC_COLOR[theme];
  const base = {
    type: 'line',
    source: TRAFFIC_SOURCE,
    'source-layer': TRAFFIC_SOURCE_LAYER,
  } as const;
  return [
    {
      ...base,
      id: 'traffic-flow',
      filter: [
        'all',
        isLine,
        ['!', ['has', 'road_closure']],
        ['<', RELATIVE_SPEED, TRAFFIC_BELOW.slower],
        ['!', ['match', ['get', 'road_category'], ['service', 'track'], true, false]],
      ],
      // Lo más lento encima.
      layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['-', 1, RELATIVE_SPEED] },
      paint: {
        'line-color': ['step', RELATIVE_SPEED, c.jammed, TRAFFIC_BELOW.jammed, c.slow, TRAFFIC_BELOW.slow, c.slower],
        'line-width': grow(TRAFFIC_WIDTH),
        'line-offset': trafficOffset(),
      },
    },
    {
      ...base,
      id: 'traffic-closed',
      filter: ['all', isLine, ['has', 'road_closure']],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': c.closed,
        'line-width': grow(TRAFFIC_WIDTH),
        'line-dasharray': [1.5, 1],
      },
    },
  ];
}

export const COVERAGE_SOURCE = 'coverage';

/** Distancia al paradero dentro del mapa base. */
export interface BasemapCoverage {
  /** Una entidad por paso de la escala, con su número en `level`; la del paso k cubre todo lo que está a más distancia que su corte. */
  zones: FeatureCollection;
  /** Primer paso que se pinta: 0 para todos, el de «mal servidas» para solo esos. */
  fromLevel: number;
}

/**
 * Las zonas van anidadas, cada una sobre la anterior, y opacas: su color es
 * el del paso ya mezclado con la tierra a COVERAGE_OPACITY, el mismo de la
 * leyenda. Translúcidas se sumarían unas sobre otras.
 */
function coverageLayers(theme: Theme, fromLevel: number): LayerSpecification[] {
  return COVERAGE_BINS.filter((bin) => bin.level >= fromLevel).map((bin) => ({
    id: `coverage-${bin.level}`,
    type: 'fill',
    source: COVERAGE_SOURCE,
    filter: ['==', ['get', 'level'], bin.level],
    paint: { 'fill-color': blendOver(SEVERITY_COLOR[theme][bin.level], MAP_THEME[theme].land, COVERAGE_OPACITY) },
  }));
}

/**
 * El velo negro o blanco que sobre `under` da `color`. Sobre una zona de
 * Distancia al paradero la oscurece o aclara lo mismo: los edificios se
 * siguen viendo sin tapar el dato.
 */
function veil(color: string, under: string): string {
  const mean = (hex: string) => {
    const [r, g, b] = parseColor(hex) ?? [0, 0, 0];
    return (r + g + b) / 3;
  };
  const top = mean(color);
  const base = mean(under);
  return top < base
    ? `rgba(0, 0, 0, ${(1 - top / base).toFixed(3)})`
    : `rgba(255, 255, 255, ${((top - base) / (1 - base)).toFixed(3)})`;
}

export const GREENSPACE_SOURCE = 'greenspace';

/**
 * Áreas verdes dentro del mapa base: una entidad por área, con `woodland` en
 * los bosques y reservas. Rellenos planos, sin borde, bajo el agua y las calles.
 */
function greenspaceLayers(theme: Theme): LayerSpecification[] {
  const colors = MAP_THEME[theme];
  return [
    {
      id: 'greenspace',
      type: 'fill',
      source: GREENSPACE_SOURCE,
      paint: { 'fill-color': ['case', ['boolean', ['get', 'woodland'], false], colors.woodland, colors.park] },
    },
  ];
}

function label(
  id: string,
  sourceLayer: string,
  filter: FilterSpecification,
  minzoom: number,
  layout: SymbolLayerSpecification['layout'],
  color: string,
  halo: string,
  maxzoom?: number,
): SymbolLayerSpecification {
  return {
    id,
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': sourceLayer,
    minzoom,
    ...(maxzoom != null ? { maxzoom } : {}),
    filter,
    layout: { 'text-field': NAME, 'text-font': BASEMAP_FONTS.regular, 'text-max-width': 8, ...layout },
    paint: { 'text-color': color, 'text-halo-color': halo, 'text-halo-width': 1.4, 'text-halo-blur': 0.4 },
  };
}

/**
 * Estilo del mapa base. Con `trafficTiles` (la plantilla de URL de
 * trafficTilesUrl) suma la capa Tráfico; sin ella no se pide nada a TomTom.
 * Con `coverage`, las zonas de Distancia al paradero; con `greenspace`, las
 * áreas verdes.
 */
export function basemapStyle(
  theme: Theme,
  trafficTiles: string | null = null,
  coverage: BasemapCoverage | null = null,
  greenspace: FeatureCollection | null = null,
): StyleSpecification {
  const p = BASEMAP_PALETTE[theme];
  const b = TRAFFIC_BOUNDS;
  return {
    version: 8,
    name: `conce-${theme}`,
    glyphs: GLYPHS_URL,
    sources: {
      openmaptiles: { type: 'vector', url: TILEJSON_URL },
      ...(trafficTiles
        ? {
            [TRAFFIC_SOURCE]: {
              type: 'vector',
              tiles: [trafficTiles],
              minzoom: TRAFFIC_ZOOM.min,
              maxzoom: TRAFFIC_ZOOM.max,
              bounds: [b.west, b.south, b.east, b.north],
            },
          }
        : {}),
      // Sin simplificar: las zonas comparten borde punto por punto y ya vienen con los vértices justos.
      ...(coverage ? { [COVERAGE_SOURCE]: { type: 'geojson' as const, data: coverage.zones, tolerance: 0 } } : {}),
      ...(greenspace ? { [GREENSPACE_SOURCE]: { type: 'geojson' as const, data: greenspace } } : {}),
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': p.land } },
      {
        id: 'wood',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['all', isPolygon, ['match', ['get', 'class'], ['wood', 'forest'], true, false]],
        paint: { 'fill-color': p.wood, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.6, 13, 1] },
      },
      {
        id: 'park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'park',
        filter: isPolygon,
        paint: { 'fill-color': p.park },
      },
      {
        id: 'landuse-green',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landuse',
        minzoom: 11,
        filter: ['all', isPolygon, ['match', ['get', 'class'], ['cemetery', 'stadium', 'pitch', 'playground'], true, false]],
        paint: { 'fill-color': p.park },
      },
      ...(coverage ? coverageLayers(theme, coverage.fromLevel) : []),
      ...(greenspace ? greenspaceLayers(theme) : []),
      {
        id: 'water',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'water',
        filter: ['all', isPolygon, ['!=', ['get', 'brunnel'], 'tunnel']],
        paint: { 'fill-color': p.water },
      },
      {
        id: 'waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        minzoom: 10,
        filter: ['all', isLine, ['!=', ['get', 'brunnel'], 'tunnel']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.water,
          'line-width': grow([[10, 0.6], [13, 1.2], [16, 3], [18, 6]], 1.4),
        },
      },
      {
        id: 'aeroway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'aeroway',
        minzoom: 10,
        filter: ['all', isLine, ['match', ['get', 'class'], ['runway', 'taxiway'], true, false]],
        paint: {
          'line-color': p.roadMinor,
          'line-width': grow([[10, 1], [13, 4], [16, 24], [18, 80]], 1.6),
        },
      },
      {
        id: 'building',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 14,
        paint: {
          'fill-color': coverage ? veil(p.building, p.land) : p.building,
          'fill-outline-color': coverage ? veil(p.buildingLine, p.building) : p.buildingLine,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1],
        },
      },
      {
        id: 'path',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 15,
        filter: ['all', isLine, ['match', ['get', 'class'], ['path', 'pedestrian'], true, false]],
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': p.path,
          'line-width': grow([[15, 0.8], [18, 2]], 1.4),
          'line-dasharray': [2, 1.5],
        },
      },
      ...roadLayers(p, 'tunnel'),
      ...roadLayers(p, 'surface'),
      {
        id: 'rail',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 10,
        filter: ['all', isLine, ['match', ['get', 'class'], ['rail', 'transit'], true, false], ['!', ['has', 'service']]],
        paint: { 'line-color': p.rail, 'line-width': grow([[10, 0.6], [14, 1.2], [18, 2.4]], 1.3) },
      },
      ...roadLayers(p, 'bridge'),
      ...(trafficTiles ? trafficLayers(theme) : []),
      {
        id: 'boundary-comuna',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'boundary',
        minzoom: 9,
        filter: [
          'all',
          ['==', ['get', 'admin_level'], 8],
          ['!=', ['get', 'maritime'], 1],
        ],
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': p.boundary,
          'line-width': grow([[9, 0.6], [14, 1.2]], 1.2),
          'line-dasharray': [3, 2],
          'line-opacity': 0.7,
        },
      },
      label(
        'water-name',
        'water_name',
        ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false],
        10,
        { 'text-font': BASEMAP_FONTS.italic, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 14, 13] },
        p.waterLabel,
        p.halo,
      ),
      label(
        'waterway-name',
        'waterway',
        ['all', isLine, ['match', ['get', 'class'], ['river', 'canal'], true, false]],
        11,
        {
          'symbol-placement': 'line',
          'text-font': BASEMAP_FONTS.italic,
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10.5, 15, 12.5],
          'symbol-spacing': 400,
        },
        p.waterLabel,
        p.halo,
      ),
      label(
        'road-name-minor',
        'transportation_name',
        ['all', isLine, ['match', ['get', 'class'], ['minor', 'service'], true, false]],
        14,
        {
          'symbol-placement': 'line',
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.5, 17, 12.5],
          'symbol-spacing': 300,
        },
        p.roadLabel,
        p.road,
      ),
      label(
        'road-name-major',
        'transportation_name',
        ['all', isLine, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], true, false]],
        11.5,
        {
          'symbol-placement': 'line',
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.5, 15, 12.5, 17, 13.5],
          'symbol-spacing': 350,
        },
        p.roadLabel,
        p.road,
      ),
      label(
        'housenumber',
        'housenumber',
        ['has', 'housenumber'],
        17,
        { 'text-field': ['get', 'housenumber'], 'text-size': 10.5 },
        p.housenumber,
        p.halo,
      ),
      label(
        'place-suburb',
        'place',
        ['match', ['get', 'class'], ['suburb', 'quarter', 'neighbourhood'], true, false],
        11.5,
        {
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 15, 13],
          'text-max-width': 7,
          'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
        },
        p.suburb,
        p.halo,
      ),
      label(
        'place-village',
        'place',
        ['match', ['get', 'class'], ['village', 'hamlet', 'locality', 'isolated_dwelling'], true, false],
        10,
        {
          'text-size': ['interpolate', ['linear'], ['zoom'], 10, 10.5, 14, 12.5],
          'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
        },
        p.suburb,
        p.halo,
      ),
      label(
        'place-town',
        'place',
        ['match', ['get', 'class'], ['city', 'town'], true, false],
        6,
        {
          'text-font': BASEMAP_FONTS.bold,
          'text-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            7,
            ['match', ['get', 'class'], 'city', 12, 10.5],
            12,
            ['match', ['get', 'class'], 'city', 16, 13.5],
          ],
          'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
        },
        p.place,
        p.halo,
        // Pasado el nivel barrio la comuna ya no ubica y tapa calles.
        15,
      ),
    ],
  };
}
