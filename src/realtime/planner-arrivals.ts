// Llegadas en vivo para el planificador (src/lib/journey-live.ts): con
// «Ahora», los paraderos de subida de las primeras opciones (a lo más
// LIVE_OPTIONS), una consulta por paradero a /api/stop-arrivals, la misma
// intermediaria de la ficha del paradero, con su caché de 25 s y su freno si
// la fuente rechaza consultas. Una ronda por búsqueda: se repite solo si cambian los
// paraderos o, con el panel abierto y la pestaña a la vista, cuando el dato
// pasa de PLANNER_LIVE_REFRESH_MS. El paradero que ya consulta el visor (la
// ficha, la isla del paradero seguido o Cerca de ti) no se pide dos veces. Una
// falla deja ese paradero sin dato en vivo: queda la espera media del GPS.

import { useEffect, useMemo, useState } from 'react';
import { useCurrentLiveArrivals } from '@/hooks/use-live-arrivals';
import { parseStopInfo, type StopInfoSnapshot } from '@/realtime/live-arrivals';

export const PLANNER_LIVE_REFRESH_MS = 2 * 60_000;
const CHECK_MS = 20_000;
const REQUEST_TIMEOUT_MS = 12_000;

async function fetchStopInfo(stopCode: string, signal: AbortSignal): Promise<StopInfoSnapshot | null> {
  try {
    const res = await fetch(`/api/stop-arrivals?stop=${encodeURIComponent(stopCode)}`, { signal });
    if (!res.ok) return null;
    const body = (await res.json()) as { fetchedAt?: unknown; data?: unknown };
    if (typeof body.fetchedAt !== 'number') return null;
    const parsed = parseStopInfo(body.data, body.fetchedAt);
    return parsed.ok ? parsed.snapshot : null;
  } catch {
    return null;
  }
}

/** Lo último de cada paradero de `stopCodes` (por stopCode de la fuente); vacío sin paraderos. */
export function usePlannerArrivals(stopCodes: readonly string[]): ReadonlyMap<string, StopInfoSnapshot> {
  const current = useCurrentLiveArrivals();
  const sharedCode = current.state.snapshot ? current.stopCode : null;
  const sharedSnapshot = current.state.snapshot;
  const key = stopCodes.join(',');
  const [fetched, setFetched] = useState<{ key: string; snapshots: Map<string, StopInfoSnapshot> }>({ key: '', snapshots: new Map() });

  // react-doctor-disable-next-line react-doctor/no-fetch-in-effect -- Una ronda por búsqueda con AbortController y timeout; el proyecto no usa librería de data fetching.
  useEffect(() => {
    const codes = key ? key.split(',').filter((code) => code !== sharedCode) : [];
    if (codes.length === 0) return;
    let alive = true;
    const pending = new Set<AbortController>();
    const lastAt = new Map<string, number>();
    const load = (code: string) => {
      lastAt.set(code, Date.now());
      const ctrl = new AbortController();
      pending.add(ctrl);
      const timeout = window.setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
      void fetchStopInfo(code, ctrl.signal).then((snapshot) => {
        window.clearTimeout(timeout);
        pending.delete(ctrl);
        if (!snapshot || !alive) return;
        setFetched((prev) => {
          const snapshots = new Map(prev.key === key ? prev.snapshots : []);
          snapshots.set(code, snapshot);
          return { key, snapshots };
        });
      });
    };
    for (const code of codes) load(code);
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      for (const code of codes) if (Date.now() - (lastAt.get(code) ?? 0) >= PLANNER_LIVE_REFRESH_MS) load(code);
    }, CHECK_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
      for (const ctrl of pending) ctrl.abort();
    };
  }, [key, sharedCode]);

  return useMemo(() => {
    const snapshots = new Map(fetched.key === key ? fetched.snapshots : []);
    if (sharedCode && sharedSnapshot && key.split(',').includes(sharedCode)) snapshots.set(sharedCode, sharedSnapshot);
    return snapshots;
  }, [fetched, key, sharedCode, sharedSnapshot]);
}
