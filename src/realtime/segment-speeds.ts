// Velocidades de la última hora por tramo (/api/speeds), compartidas por la
// capa "Velocidad de las micros" y el modo GPS (que con ellas hace avanzar
// cada micro entre reportes, src/realtime/gps-ahead.ts). El recolector cierra
// un ciclo cada 15 min y el Worker guarda la respuesta 60 s: se pide de nuevo
// recién pasados REFRESH_MS, y dos pedidos a la vez quedan en uno.

import { useEffect, useState } from 'react';
import { parseSpeeds, type BusSpeeds } from '@/lib/bus-speeds';

export const SPEEDS_REFRESH_MS = 5 * 60_000;

let cached: { speeds: BusSpeeds; at: number } | null = null;
let inFlight: Promise<BusSpeeds> | null = null;

/** Las velocidades: las guardadas si tienen menos de `maxAgeMs`, si no las pide. */
export function loadBusSpeeds(maxAgeMs = 0): Promise<BusSpeeds> {
  if (cached && Date.now() - cached.at < maxAgeMs) return Promise.resolve(cached.speeds);
  inFlight ??= fetch('/api/speeds', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseSpeeds(await res.json());
      if (!parsed) throw new Error('respuesta ilegible');
      cached = { speeds: parsed, at: Date.now() };
      return parsed;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Solo para pruebas: olvida lo guardado. */
export function resetBusSpeedsCache(): void {
  cached = null;
  inFlight = null;
}

/**
 * Las velocidades mientras `enabled`, al prender y cada SPEEDS_REFRESH_MS con
 * la pestaña a la vista; null mientras no hay ninguna. Si falla, queda la
 * última que llegó (o null): quien las usa sigue sin ellas.
 */
export function useBusSpeeds(enabled: boolean): BusSpeeds | null {
  const [speeds, setSpeeds] = useState<BusSpeeds | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: number | undefined;
    let lastLoad = 0;
    const refresh = () => {
      lastLoad = Date.now();
      loadBusSpeeds(SPEEDS_REFRESH_MS)
        .then((next) => {
          if (!cancelled) setSpeeds(next);
        })
        .catch(() => {})
        .finally(() => {
          if (cancelled) return;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            if (document.visibilityState === 'visible') refresh();
          }, SPEEDS_REFRESH_MS);
        });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoad >= SPEEDS_REFRESH_MS) refresh();
    };
    refresh();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled]);
  return enabled ? speeds : null;
}
