// Ventanas del programa de un paradero (gtfs-stop-services.generated, chunk
// aparte que se baja una vez). Las usan «Próximas pasadas» y «Últimas de hoy»
// y, los días que la 201 va por la lista del operador, «Programa por hora»,
// para que la tira salga de las mismas fuentes que las dos listas.

import { useEffect, useReducer } from 'react';
import type { StopServiceWindow } from '@/data/gtfs-stop-services.generated';

export interface StopWindowsState {
  loading: boolean;
  error: string | null;
  /** Sin ventanas (paradero sin micros del GTFS, o sin programa): undefined. */
  windows: StopServiceWindow[] | undefined;
}

interface State extends StopWindowsState {
  /** Paradero al que corresponde el estado. */
  stopId: string | null;
}

type Action =
  | { type: 'loading'; stopId: string }
  | { type: 'success'; stopId: string; windows: StopServiceWindow[] | undefined }
  | { type: 'error'; stopId: string; error: string };

const NONE: StopWindowsState = { loading: false, error: null, windows: undefined };
const LOADING: StopWindowsState = { loading: true, error: null, windows: undefined };

function reducer(_state: State, action: Action): State {
  if (action.type === 'loading') return { ...LOADING, stopId: action.stopId };
  if (action.type === 'success') return { loading: false, error: null, windows: action.windows, stopId: action.stopId };
  return { loading: false, error: action.error, windows: undefined, stopId: action.stopId };
}

/** `stopId` null: el paradero no necesita ventanas y no se baja el chunk. */
export function useStopServiceWindows(stopId: string | null): StopWindowsState {
  const [state, dispatch] = useReducer(reducer, { ...NONE, stopId: null });

  useEffect(() => {
    if (!stopId) return;
    let cancelled = false;
    dispatch({ type: 'loading', stopId });
    void import('@/data/gtfs-stop-services.generated')
      .then((mod) => {
        if (!cancelled) dispatch({ type: 'success', stopId, windows: mod.STOP_SERVICE_WINDOWS[stopId] });
      })
      .catch((err) => {
        if (cancelled) return;
        dispatch({ type: 'error', stopId, error: err instanceof Error ? err.message : 'No se pudo cargar el horario' });
      });
    return () => {
      cancelled = true;
    };
  }, [stopId]);

  if (!stopId) return NONE;
  // Hasta que corre el efecto, el estado es del paradero anterior.
  return state.stopId === stopId ? state : LOADING;
}
