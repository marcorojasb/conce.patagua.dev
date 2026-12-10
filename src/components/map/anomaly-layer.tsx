// Los tacos fuera de lo común dibujados en el mapa (src/lib/anomalies.ts): el
// trecho sobre el recorrido, de punta a punta, en el paso más oscuro de la
// escala de severidad sobre un borde que lo separa de la línea de debajo. Qué
// tacos depende de lo que se mira (tacoView): con la capa de velocidad, todos;
// si no, como los desvíos, los de la ficha de avisos, de una línea o de un
// paradero. Va en su propio panel, sobre los recorridos y paraderos (400) y
// bajo los desvíos (410), el viaje del planificador (420) y las micros (450);
// queda montado aunque no haya nada que dibujar (Leaflet guarda un canvas por
// panel) y no recibe toques.

import { useEffect, useState } from 'react';
import { Pane, Polyline } from 'react-leaflet';
import type L from 'leaflet';
import { useTacoDrawings } from '@/hooks/use-anomalies';
import type { TacoDrawing } from '@/lib/anomalies';
import type { DetourView } from '@/lib/detour-map';
import { MAP_THEME, SEVERITY_COLOR, TACO_STYLE } from '@/lib/map-theme';
import type { Theme } from '@/types/transport';

export const ANOMALY_PANE = 'anomalyPane';
/** Sobre los recorridos y paraderos (overlayPane, 400), bajo los desvíos (410). */
const ANOMALY_PANE_Z = 405;

const FIXED: L.PathOptions = { interactive: false, lineCap: 'round', lineJoin: 'round' };

export function AnomalyLayer({ view, theme }: { view: DetourView | null; theme: Theme }) {
  const drawings = useTacoDrawings(view);
  const [pane, setPane] = useState<HTMLElement | null>(null);
  // Para las pruebas: cuántos tacos hay dibujados (en el canvas no se distinguen).
  useEffect(() => {
    if (!pane) return;
    if (drawings.length > 0) pane.dataset.tacoMap = String(drawings.length);
    else delete pane.dataset.tacoMap;
  }, [pane, drawings]);
  // Leaflet pinta en el orden en que se agregan: si cambia lo dibujado se rehace entero, así los bordes quedan bajo los trazos.
  const version = drawings.map((d) => `${d.id}:${d.path.length}`).join('|');
  return (
    <Pane name={ANOMALY_PANE} ref={setPane} style={{ zIndex: String(ANOMALY_PANE_Z), pointerEvents: 'none' }}>
      {drawings.length > 0 && <TacoShapes key={version} drawings={drawings} theme={theme} />}
    </Pane>
  );
}

function TacoShapes({ drawings, theme }: { drawings: readonly TacoDrawing[]; theme: Theme }) {
  const color = SEVERITY_COLOR[theme][4];
  const casing = MAP_THEME[theme].casing;
  return (
    <>
      {drawings.map((d) => (
        <Polyline key={`casing-${d.id}`} positions={d.path} pathOptions={{ ...FIXED, color: casing, opacity: 0.95, weight: TACO_STYLE.casing }} />
      ))}
      {drawings.map((d) => (
        <Polyline key={`taco-${d.id}`} positions={d.path} pathOptions={{ ...FIXED, color, opacity: 1, weight: TACO_STYLE.weight }} />
      ))}
    </>
  );
}
