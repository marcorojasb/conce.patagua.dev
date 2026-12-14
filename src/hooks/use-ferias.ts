// Las ferias libres de ODEPA (src/data/ferias.generated.ts) en un chunk
// diferido: las piden los avisos solo si hay un desvío o un taco que mirar, y
// la capa «Ferias libres» al encenderse (ferias-layer.tsx). Mientras no llegan, la lista está
// vacía: un desvío sin su feria se ve como siempre.

import { useEffect, useSyncExternalStore } from 'react';
import type { Feria } from '@/data/ferias.generated';

const NONE: readonly Feria[] = [];
let ferias: readonly Feria[] = NONE;
let pending: Promise<readonly Feria[]> | null = null;
const listeners = new Set<() => void>();

export function loadFerias(): Promise<readonly Feria[]> {
  pending ??= import('@/data/ferias.generated')
    .then((mod) => {
      ferias = mod.FERIAS;
      for (const listener of listeners) listener();
      return ferias;
    })
    .catch((error: unknown) => {
      // Se puede volver a pedir más tarde (un chunk que no bajó por la red).
      pending = null;
      throw error;
    });
  return pending;
}

/** Las ferias si ya bajaron; null si todavía no. */
export function feriasNow(): readonly Feria[] | null {
  return ferias === NONE ? null : ferias;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const current = () => ferias;

/** Las ferias libres, vacío hasta que bajan; con `enabled` en false no se piden (queda lo que ya llegó). */
export function useFerias(enabled = true): readonly Feria[] {
  const list = useSyncExternalStore(subscribe, current, current);
  useEffect(() => {
    if (enabled) loadFerias().catch(() => {});
  }, [enabled]);
  return list;
}
