// Las horas en que el GPS ve correr cada línea, para «Operando ahora»
// (src/lib/operating-hours.ts): salen de la frecuencia del recolector ya
// cargada (/api/frequency, la pide el mapa y cada ficha), de la primera a la
// última micro de cada sentido (src/lib/measured-edges.ts), y se arman una vez
// por medición.

import { measuredRouteSpans } from '@/lib/measured-edges';
import { SERVICE_GAP_TOLERANCE_MIN, setMeasuredServiceSpans } from '@/lib/operating-hours';
import { gtfsStopPlace } from '@/lib/stop-index';
import { loadedFrequency, serviceMoment, useMeasuredFrequency, type MeasuredFrequency } from '@/realtime/frequency';

const built = new WeakMap<MeasuredFrequency, Map<string, [number, number][]>>();

export function installMeasuredServiceSpans(): void {
  setMeasuredServiceSpans((dayType) => {
    const frequency = loadedFrequency(dayType);
    if (!frequency) return null;
    let spans = built.get(frequency);
    if (!spans) {
      spans = measuredRouteSpans(frequency, gtfsStopPlace, SERVICE_GAP_TOLERANCE_MIN);
      built.set(frequency, spans);
    }
    return spans;
  });
}

/**
 * Para quien muestra «Operando ahora»: vuelve a dibujar cuando llega la
 * frecuencia de hoy (y con ella las horas medidas) y la pide si nadie lo hizo.
 */
export function useMeasuredServiceToday(): MeasuredFrequency | null {
  return useMeasuredFrequency(serviceMoment(new Date()).dayType);
}
