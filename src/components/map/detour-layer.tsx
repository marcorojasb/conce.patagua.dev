// Los desvíos dibujados en el mapa (src/lib/detour-map.ts): el tramo del
// recorrido por donde las micros no están pasando, gris y cortado sobre un
// borde que tapa el color de la línea; por dónde van, en ámbar (el color de
// los avisos), si el recolector lo pudo ajustar a las calles; los paraderos
// por donde no pasan, grises y rellenos (los de la capa Paraderos y los de las
// líneas son anillos), y las dos puntas, ámbar. Si el desvío es por una feria
// libre de hoy, la feria va encima del tramo saltado con el trazo de puestos
// de la capa Ferias libres (o, sin tramo, un disco de su color). Si hay un
// aviso oficial de un corte o un evento ahí, sus calles van debajo de todo,
// punteadas en índigo, y sus lugares, discos índigo bajo los paraderos. Qué desvíos depende de
// lo que se mira (la ficha de avisos, la de una línea o la de un paradero:
// App.tsx). Va en su propio panel, sobre los recorridos y paraderos (400) y
// bajo el viaje del planificador (420), las micros (450) y los pines (600).
// Como el del viaje, queda montado aunque no haya nada que dibujar (Leaflet
// guarda un canvas por panel) y no recibe toques: los recorridos y paraderos
// de debajo se siguen tocando.

import { useEffect, useState } from 'react';
import { CircleMarker, Pane, Polyline } from 'react-leaflet';
import type L from 'leaflet';
import { useDetourDrawings } from '@/components/service-notice';
import type { DetourDrawing, DetourView } from '@/lib/detour-map';
import { DETOUR_STYLE, FERIA_COLOR, FERIA_STYLE, MAP_THEME, OFFICIAL_COLOR, OFFICIAL_STYLE } from '@/lib/map-theme';
import type { Theme } from '@/types/transport';

export const DETOUR_PANE = 'detourPane';
/** Sobre los recorridos y paraderos (overlayPane, 400), bajo el viaje del planificador (420). */
const DETOUR_PANE_Z = 410;

const FIXED: L.PathOptions = { interactive: false, lineCap: 'round', lineJoin: 'round' };

export function DetourLayer({ view, theme }: { view: DetourView | null; theme: Theme }) {
  const drawings = useDetourDrawings(view);
  const [pane, setPane] = useState<HTMLElement | null>(null);
  // Para las pruebas: cuántos desvíos, calles, paraderos saltados, ferias y avisos hay dibujados (en el canvas no se distinguen).
  useEffect(() => {
    if (!pane) return;
    if (drawings.length > 0) {
      pane.dataset.detourMap = String(drawings.length);
      pane.dataset.detourStreets = String(drawings.reduce((sum, d) => sum + d.streets.length, 0));
      pane.dataset.detourStops = String(drawings.reduce((sum, d) => sum + d.stops.length, 0));
      pane.dataset.detourFerias = String(new Set(drawings.flatMap((d) => (d.feria ? [d.feria.id] : []))).size);
      pane.dataset.detourNotices = String(new Set(drawings.flatMap((d) => (d.notice ? [d.notice.id] : []))).size);
    } else {
      delete pane.dataset.detourMap;
      delete pane.dataset.detourStreets;
      delete pane.dataset.detourStops;
      delete pane.dataset.detourFerias;
      delete pane.dataset.detourNotices;
    }
  }, [pane, drawings]);
  // Leaflet pinta en el orden en que se agregan: si cambia lo dibujado se rehace entero, así los bordes quedan bajo los trazos.
  const version = drawings.map((d) => `${d.id}:${d.bounds.length}`).join('|');
  return (
    <Pane name={DETOUR_PANE} ref={setPane} style={{ zIndex: String(DETOUR_PANE_Z), pointerEvents: 'none' }}>
      {drawings.length > 0 && <DetourShapes key={version} drawings={drawings} theme={theme} />}
    </Pane>
  );
}

function DetourShapes({ drawings, theme }: { drawings: readonly DetourDrawing[]; theme: Theme }) {
  const colors = MAP_THEME[theme];
  const { skipped, street, stop, end } = DETOUR_STYLE;
  const skippedPaths = drawings.flatMap((d) => d.skipped.map((path, i) => ({ key: `${d.id}-${i}`, path })));
  const streets = drawings.flatMap((d) => d.streets.map((path, i) => ({ key: `${d.id}-${i}`, path })));
  // Una feria por la que hay varios tramos (los dos sentidos de una calle) se dibuja una vez.
  const ferias = [...new Map(drawings.flatMap((d) => (d.feria ? [[d.feria.id, d.feria] as const] : []))).values()];
  const feriaStreets = ferias.flatMap((f) => (f.path ? [{ key: f.id, path: f.path }] : []));
  const feriaPoints = ferias.flatMap((f) => (f.path ? [] : [{ key: f.id, at: f.point }]));
  // Un aviso junto a varios tramos, también una vez.
  const notices = [...new Map(drawings.flatMap((d) => (d.notice ? [[d.notice.id, d.notice] as const] : []))).values()];
  const noticeLines = notices.flatMap((n) => n.lines.map((path, i) => ({ key: `${n.id}-${i}`, path })));
  const noticePoints = notices.flatMap((n) => n.points.map((at, i) => ({ key: `${n.id}-${i}`, at })));
  return (
    <>
      {noticeLines.map(({ key, path }) => (
        <Polyline
          key={`notice-casing-${key}`}
          positions={path}
          pathOptions={{ ...FIXED, color: colors.casing, opacity: 0.9, weight: OFFICIAL_STYLE.line.casing }}
        />
      ))}
      {noticeLines.map(({ key, path }) => (
        <Polyline
          key={`notice-${key}`}
          positions={path}
          pathOptions={{ ...FIXED, color: OFFICIAL_COLOR[theme], opacity: 1, weight: OFFICIAL_STYLE.line.weight, dashArray: OFFICIAL_STYLE.line.dash }}
        />
      ))}
      {skippedPaths.map(({ key, path }) => (
        <Polyline key={`skipped-casing-${key}`} positions={path} pathOptions={{ ...FIXED, color: colors.casing, opacity: 0.9, weight: skipped.casing }} />
      ))}
      {skippedPaths.map(({ key, path }) => (
        <Polyline
          key={`skipped-${key}`}
          positions={path}
          pathOptions={{ ...FIXED, lineCap: 'butt', color: colors.muted, opacity: 1, weight: skipped.weight, dashArray: skipped.dash }}
        />
      ))}
      {feriaStreets.map(({ key, path }) => (
        <Polyline
          key={`feria-casing-${key}`}
          positions={path}
          pathOptions={{ ...FIXED, color: colors.casing, opacity: 0.9, weight: FERIA_STYLE.street.casing }}
        />
      ))}
      {feriaStreets.map(({ key, path }) => (
        <Polyline
          key={`feria-${key}`}
          positions={path}
          pathOptions={{
            ...FIXED,
            lineCap: 'butt',
            color: FERIA_COLOR[theme],
            opacity: 1,
            weight: FERIA_STYLE.street.weight,
            dashArray: FERIA_STYLE.street.dash,
          }}
        />
      ))}
      {feriaPoints.map(({ key, at }) => (
        <CircleMarker
          key={`feria-point-${key}`}
          center={at}
          radius={FERIA_STYLE.point.radius}
          pathOptions={{ ...FIXED, color: colors.casing, weight: FERIA_STYLE.point.weight, fillColor: FERIA_COLOR[theme], fillOpacity: 1 }}
        />
      ))}
      {streets.map(({ key, path }) => (
        <Polyline key={`street-casing-${key}`} positions={path} pathOptions={{ ...FIXED, color: colors.casing, opacity: 0.9, weight: street.casing }} />
      ))}
      {streets.map(({ key, path }) => (
        <Polyline key={`street-${key}`} positions={path} pathOptions={{ ...FIXED, color: colors.stale, opacity: 1, weight: street.weight }} />
      ))}
      {noticePoints.map(({ key, at }) => (
        <CircleMarker
          key={`notice-point-${key}`}
          center={at}
          radius={OFFICIAL_STYLE.point.radius}
          pathOptions={{ ...FIXED, color: colors.casing, weight: OFFICIAL_STYLE.point.weight, fillColor: OFFICIAL_COLOR[theme], fillOpacity: 1 }}
        />
      ))}
      {drawings.flatMap((d) =>
        d.stops.map((at, i) => (
          <CircleMarker
            key={`stop-${d.id}-${i}`}
            center={at}
            radius={stop.radius}
            pathOptions={{ ...FIXED, color: colors.casing, weight: stop.weight, fillColor: colors.muted, fillOpacity: 1 }}
          />
        )),
      )}
      {drawings.flatMap((d) =>
        d.ends.map((at, i) => (
          <CircleMarker
            key={`end-${d.id}-${i}`}
            center={at}
            radius={end.radius}
            pathOptions={{ ...FIXED, color: colors.casing, weight: end.weight, fillColor: colors.stale, fillOpacity: 1 }}
          />
        )),
      )}
    </>
  );
}
