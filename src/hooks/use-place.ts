// El lugar de `?poi=`: al tiro si ya está cargado; si es de Salud o Educación
// y su capa no bajó, después de cargar su dato. `missing` dice que se cargó y
// no está (un enlace viejo); `failed`, que no se pudo cargar.

import { useEffect, useState } from 'react';
import { loadPlace, placeNow, type Place } from '@/lib/places';

export interface PlaceState {
  place: Place | null;
  missing: boolean;
  failed: boolean;
  /** Llegó después de cargar su dato, no estaba a la mano. */
  loaded: boolean;
}

export function usePlace(id: string): PlaceState {
  const [state, setState] = useState<PlaceState & { id: string }>(() => ({ id, place: placeNow(id), missing: false, failed: false, loaded: false }));
  const current = state.id === id ? state : { id, place: placeNow(id), missing: false, failed: false, loaded: false };

  useEffect(() => {
    if (placeNow(id)) return undefined;
    let cancelled = false;
    loadPlace(id)
      .then((place) => {
        if (!cancelled) setState({ id, place, missing: !place, failed: false, loaded: true });
      })
      .catch(() => {
        if (!cancelled) setState({ id, place: null, missing: false, failed: true, loaded: true });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return current;
}
