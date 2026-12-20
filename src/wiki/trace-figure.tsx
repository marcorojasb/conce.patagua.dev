// Figura del trazado de un tramo futuro para los artículos del wiki: el mismo
// dibujo de la capa "Tramos futuros" (geometría, color del modo y trazo
// discontinuo), en SVG y sin mapa base, porque la wiki no carga teselas. La
// geometría se pide con el mismo import() que el mapa, así no pesa en la carga
// del artículo. scripts/validate-map-links.ts revisa que cada project= exista.
//
//   <TraceFigure project="biotren-extension-coronel-lota" ends={['Coronel', 'Lota']} />

import { useEffect, useState } from 'react';
import {
  FUTURE_PRECISION_LABEL,
  FUTURE_PROJECT_BY_ID,
  loadFutureProjectGeometry,
  loadedFutureProjectGeometry,
} from '@/data/future-projects';
import type { FutureProjectGeometry } from '@/data/future-projects-geometry';
import { useCurrentTheme } from '@/hooks/use-theme';
import { FUTURE_LINE, futureLineColor } from '@/lib/map-theme';
import type { LatLngTuple } from '@/types/transport';
import { MapLink } from '@/wiki/map-link';

const WIDTH = 600;
const PAD = 36;
const MIN_HEIGHT = 200;
const MAX_HEIGHT = 380;
const KM_PER_DEGREE = 111.32;
const SCALE_STEPS_KM = [0.5, 1, 2, 5, 10, 20];

interface Props {
  project: string;
  /** Rótulos del inicio de la primera línea y del fin de la última. */
  ends?: [string, string];
}

type Point = [number, number];

function layout(geometry: FutureProjectGeometry) {
  const all = [...geometry.lines.flat(), ...geometry.stations.map((s) => s.at)];
  const lats = all.map((p) => p[0]);
  const lngs = all.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  // Equirectangular con el coseno de la latitud media: a esta escala (unos
  // km) la deformación no se nota y 1 unidad vale lo mismo en x que en y.
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = Math.max((maxLng - minLng) * kx, 1e-4);
  const spanY = Math.max(maxLat - minLat, 1e-4);
  const inner = WIDTH - 2 * PAD;
  const height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round((inner * spanY) / spanX + 2 * PAD)));
  const scale = Math.min(inner / spanX, (height - 2 * PAD) / spanY);
  const offX = (WIDTH - spanX * scale) / 2;
  const offY = (height - spanY * scale) / 2;
  const toPoint = ([lat, lng]: LatLngTuple): Point => [offX + (lng - minLng) * kx * scale, offY + (maxLat - lat) * scale];
  const pxPerKm = scale / KM_PER_DEGREE;
  const barKm = [...SCALE_STEPS_KM].reverse().find((km) => km * pxPerKm <= WIDTH * 0.3) ?? SCALE_STEPS_KM[0];
  return { height, toPoint, barKm, barPx: barKm * pxPerKm };
}

function lengthKm(line: LatLngTuple[]): number {
  let km = 0;
  for (let i = 1; i < line.length; i++) {
    const [lat1, lng1] = line[i - 1];
    const [lat2, lng2] = line[i];
    const rad = Math.PI / 180;
    const a =
      Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
    km += 2 * 6371.0088 * Math.asin(Math.sqrt(a));
  }
  return km;
}

const pathOf = (points: Point[]) =>
  points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

export function TraceFigure({ project: id, ends }: Props) {
  const project = FUTURE_PROJECT_BY_ID.get(id);
  const theme = useCurrentTheme();
  const [geometry, setGeometry] = useState<FutureProjectGeometry | null>(() => loadedFutureProjectGeometry()?.[id] ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (geometry) return;
    let cancelled = false;
    loadFutureProjectGeometry().then(
      (all) => {
        if (!cancelled) setGeometry(all[id] ?? null);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, geometry, attempt]);

  if (!project) return null;

  const title = `${FUTURE_PRECISION_LABEL[project.precision]} de ${project.title}${ends ? `, de ${ends[0]} a ${ends[1]}` : ''}; proyecto, todavía no existe`;

  let body;
  if (geometry && geometry.lines.length > 0) {
    const { height, toPoint, barKm, barPx } = layout(geometry);
    const color = futureLineColor(project.mode, theme);
    const lines = geometry.lines.map((line) => line.map(toPoint));
    const start = lines[0][0];
    const lastLine = lines[lines.length - 1];
    const end = lastLine[lastLine.length - 1];
    const km = geometry.lines.reduce((sum, line) => sum + lengthKm(line), 0);
    const pct = ([x, y]: Point) => ({ left: `${(x / WIDTH) * 100}%`, top: `${(y / height) * 100}%` });
    const side = ([x]: Point) => (x > WIDTH / 2 ? '-translate-x-full -ml-2' : 'ml-2');
    body = (
      <>
        <div className="relative">
          <svg viewBox={`0 0 ${WIDTH} ${height}`} className="block h-auto w-full" role="img" aria-label={title}>
            {lines.map((points, i) => (
              <path
                key={i}
                d={pathOf(points)}
                fill="none"
                stroke={color}
                strokeWidth={FUTURE_LINE.weight}
                strokeDasharray={FUTURE_LINE.dash}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {geometry.stations.map((station) => {
              const [x, y] = toPoint(station.at);
              return (
                <circle key={station.name} cx={x} cy={y} r={5} fill="hsl(var(--card))" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              );
            })}
            {ends &&
              [start, end].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4} fill={color} />)}
            <g stroke="currentColor" className="text-muted-foreground" strokeWidth={1.5}>
              <path d={`M${PAD} ${height - 14} v6 h${barPx.toFixed(1)} v-6`} fill="none" vectorEffect="non-scaling-stroke" />
              <path d={`M${WIDTH - 18} ${PAD + 4} v-22 m-5 7 l5 -7 l5 7`} fill="none" vectorEffect="non-scaling-stroke" />
            </g>
          </svg>
          <div aria-hidden className="pointer-events-none absolute inset-0 text-[11px] leading-tight">
            {ends &&
              [start, end].map((point, i) => (
                <span
                  key={i}
                  className={`absolute -translate-y-1/2 whitespace-nowrap rounded-sm bg-card/85 px-1 ${side(point)}`}
                  style={pct(point)}
                >
                  {ends[i]}
                </span>
              ))}
            <span className="absolute text-muted-foreground tabular-nums" style={{ ...pct([PAD, height - 18]), transform: 'translateY(-100%)' }}>
              {barKm.toLocaleString('es-CL')} km
            </span>
            <span className="absolute -translate-x-1/2 text-muted-foreground" style={pct([WIDTH - 18, PAD + 18])}>
              N
            </span>
          </div>
        </div>
        <p className="tabular-nums">
          Largo del dibujo: {km.toLocaleString('es-CL', { maximumFractionDigits: 1 })} km
          {project.precision === 'osm' && ' · © colaboradores de OpenStreetMap (ODbL)'}
        </p>
      </>
    );
  } else if (failed) {
    body = (
      <p className="flex h-[200px] items-center justify-center gap-2 text-muted-foreground">
        No se pudo cargar el trazado.
        <button
          type="button"
          className="rounded-sm underline underline-offset-2 focus-ring hover:text-foreground"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          Reintentar
        </button>
      </p>
    );
  } else {
    body = <p className="flex h-[200px] items-center justify-center text-muted-foreground">Cargando el trazado…</p>;
  }

  return (
    <figure className="space-y-2 rounded-md border bg-card p-3 text-[12px]">
      {body}
      <figcaption className="space-y-1 text-muted-foreground">
        <p>
          <span className="font-medium text-foreground">Proyecto: todavía no existe.</span>{' '}
          {FUTURE_PRECISION_LABEL[project.precision]}: {project.precisionAbout}
        </p>
        <MapLink project={project.id}>Ver en el mapa</MapLink>
      </figcaption>
    </figure>
  );
}
