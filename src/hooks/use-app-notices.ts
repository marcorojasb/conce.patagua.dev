// Avisos sobre el mapa: los que piden las acciones (Deshacer, capas), los de
// "Mi ubicación" (sin permiso, fuera del Gran Concepción) y los de enlaces con
// referencias que no existen.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getMyLocation, inGranConcepcion, MY_LOCATION_ERROR_TEXT, subscribeMyLocation, type MyLocationState } from '@/lib/my-location';
import type { InvalidRef } from '@/lib/view-state';
import type { MapNotice } from '@/types/ui-contracts';

const NOTICE_MS = 8_000;

const INVALID_NOUN: Record<InvalidRef['kind'], string> = {
  route: 'el recorrido',
  stop: 'el paradero',
  terminal: 'el terminal',
  poi: 'el lugar',
  corridor: 'el corredor',
  project: 'el proyecto',
  rural: 'el bus rural',
  lines: '',
};

export function invalidNoticeText(ref: InvalidRef): string {
  if (ref.kind !== 'lines') return `No encontramos ${INVALID_NOUN[ref.kind]} «${ref.ref}»`;
  const count = ref.ref.split(',').length;
  return count === 1 ? `1 línea del enlace no existe («${ref.ref}»)` : `${count} líneas del enlace no existen`;
}

/**
 * Avisos sobre el mapa, uno a la vez y por 8 s. Un aviso con "Deshacer"
 * reemplaza a los otros con acción, así nunca queda a la vista un deshacer
 * de un estado que ya cambió. Uno con el mismo texto que el que está a la
 * vista (otro intento de ubicación sin permiso) lo reemplaza: vuelve a contar
 * los 8 s y a anunciarse ahora, no cuando se cierre el primero. Si el mismo
 * texto espera en la cola, se queda solo el nuevo, al final.
 */
function useNotices() {
  const [queue, setQueue] = useState<MapNotice[]>([]);
  const nextId = useRef(0);
  const push = useCallback((text: string, action?: MapNotice['action']) => {
    nextId.current += 1;
    const notice: MapNotice = { id: nextId.current, text, action };
    setQueue((q) => {
      const kept = action ? q.filter((n) => !n.action) : q;
      const rest = kept.filter((n) => n.text !== text);
      return kept[0]?.text === text ? [notice, ...rest] : [...rest, notice];
    });
  }, []);
  // Con el id del que se cerró: si el de 8 s ya se fue y llegó otro, no se lo lleva.
  const dismiss = useCallback((id: number) => setQueue((q) => (q[0]?.id === id ? q.slice(1) : q)), []);
  const current = queue[0] ?? null;
  useEffect(() => {
    if (!current) return undefined;
    const id = window.setTimeout(() => setQueue((q) => (q[0]?.id === current.id ? q.slice(1) : q)), NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [current]);
  return { notice: current, push, dismiss };
}

function myLocationOn(): boolean {
  return getMyLocation().status === 'on';
}

/**
 * Lo que "Mi ubicación" le dice a la persona fuera del botón: el error (sin
 * permiso, sin señal) como aviso sobre el mapa, y que está fuera del Gran
 * Concepción cuando el mapa no la sigue por eso. Al encenderla se esconde la
 * tarjeta de inicio. Devuelve si está encendida (no cambia con cada posición).
 */
function useMyLocationNotices(pushNotice: (text: string) => void, hideWelcome: () => void): boolean {
  useEffect(() => {
    let prev: MyLocationState = getMyLocation();
    let warnedSession = 0;
    return subscribeMyLocation(() => {
      const next = getMyLocation();
      if (next.status === 'error' && prev.status !== 'error' && next.error) pushNotice(MY_LOCATION_ERROR_TEXT[next.error]);
      if (next.status === 'locating' && prev.status !== 'locating') hideWelcome();
      if (next.fix && next.follow && warnedSession !== next.session && !inGranConcepcion(next.fix.lat, next.fix.lng)) {
        warnedSession = next.session;
        pushNotice('Estás fuera del Gran Concepción: el mapa no te sigue');
      }
      prev = next;
    });
  }, [pushNotice, hideWelcome]);
  return useSyncExternalStore(subscribeMyLocation, myLocationOn, myLocationOn);
}

export function useAppNotices(invalid: readonly InvalidRef[], hideWelcome: () => void) {
  const notices = useNotices();
  const { push } = notices;
  const locationOn = useMyLocationNotices(push, hideWelcome);
  // Cada referencia de un enlace que no existe se avisa una vez.
  const shownInvalid = useRef(0);
  useEffect(() => {
    const fresh = invalid.slice(shownInvalid.current);
    shownInvalid.current = invalid.length;
    for (const ref of fresh) push(invalidNoticeText(ref));
  }, [invalid, push]);
  return { ...notices, locationOn };
}
