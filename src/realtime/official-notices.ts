// Cortes de tránsito y eventos que avisan la Seremi de Transportes y la UOCT
// del Biobío en Transporte Informa Biobío (/api/official-notices, que arma el
// recolector mirando el sitio cada hora): título, tipo («Evento»,
// «Trabajos»), comuna, calles, desde y hasta, dónde (los puntos y líneas del
// mapa de su ficha o, sin mapa, los de las calles que nombra) y el enlace a
// su ficha. Los leen las fichas de avisos, de línea y de paradero para decir
// junto a un desvío o un taco que hay un aviso oficial (src/lib/official-notices.ts),
// y para mostrar solos los cortes de hoy, con el chip del mapa que los cuenta.
//
// Como los desvíos del GPS (src/realtime/gps-detours.ts), todos los que los
// leen comparten una sola copia y una sola consulta (`enabled` en false: no
// los pide ese lector). Por los cortes de hoy se piden siempre, una vez al
// abrir y de nuevo pasados OFFICIAL_NOTICES_REFRESH_MS con la pestaña a la
// vista. Si falla, no hay avisos oficiales: todo se ve como antes.

import { useEffect, useSyncExternalStore } from 'react';

/** El recolector mira el sitio una vez por hora y el Worker guarda la respuesta 5 min. */
export const OFFICIAL_NOTICES_REFRESH_MS = 30 * 60_000;
/** Las fichas de Transporte Informa Biobío: el enlace nunca va a otra parte. */
export const OFFICIAL_NOTICE_PAGE = 'https://biobio.transporteinforma.cl/estado-de-la-movilidad/';

/** Un aviso oficial, como lo manda /api/official-notices. */
export interface OfficialNoticeItem {
  /** El final de la dirección de su ficha, único. */
  id: string;
  /** Su ficha en Transporte Informa Biobío. */
  url: string;
  title: string;
  /** Como lo clasifica la fuente: «Evento», «Trabajos»; vacío si no lo dice. */
  kind: string;
  comuna: string;
  /** La calle cortada primero y, si la hay, la que la cruza, como las escribe la fuente. */
  streets: string[];
  publishedAt: string;
  /** Si corta o cambia el tránsito; false si avisa que vuelve a la normalidad. */
  closes: boolean;
  /** Desde y hasta, según su texto; null si el recolector no lo entendió. */
  from: string | null;
  to: string | null;
  /** Dónde: puntos [lat, lng] y líneas. */
  points: [number, number][];
  lines: [number, number][][];
  /** De dónde salen los puntos: el mapa de su ficha o las calles que nombra; null si no se sabe dónde es. */
  placed: 'mapa' | 'calles' | null;
}

const EMPTY: readonly OfficialNoticeItem[] = [];

let notices: readonly OfficialNoticeItem[] = EMPTY;
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

const isTime = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;

function point(raw: unknown): [number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 2) return null;
  const [lat, lng] = raw as unknown[];
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? [lat, lng]
    : null;
}

function parseNotice(raw: unknown): OfficialNoticeItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.id) || r.id.length > 240) return null;
  if (!isText(r.title, 400) || r.title.trim() === '' || !isTime(r.publishedAt) || typeof r.closes !== 'boolean') return null;
  // Los dos o ninguno, en orden.
  const timed = isTime(r.from) && isTime(r.to) && Date.parse(r.to) > Date.parse(r.from);
  const points = Array.isArray(r.points)
    ? r.points.flatMap((p) => {
        // Envuelto: flatMap aplanaría el par [lat, lng].
        const at = point(p);
        return at ? [at] : [];
      })
    : [];
  const lines = Array.isArray(r.lines)
    ? r.lines.flatMap((line) => {
        if (!Array.isArray(line)) return [];
        const at = line.map(point);
        return at.length >= 2 && at.every((p) => p != null) ? [at as [number, number][]] : [];
      })
    : [];
  const somewhere = points.length > 0 || lines.length > 0;
  return {
    id: r.id,
    url: `${OFFICIAL_NOTICE_PAGE}${r.id}/`,
    title: r.title.trim(),
    kind: isText(r.kind, 40) ? r.kind : '',
    comuna: isText(r.comuna, 60) ? r.comuna : '',
    streets: Array.isArray(r.streets) ? r.streets.filter((s): s is string => isText(s, 80) && s.trim() !== '').slice(0, 8) : [],
    publishedAt: r.publishedAt,
    closes: r.closes,
    from: timed ? (r.from as string) : null,
    to: timed ? (r.to as string) : null,
    points,
    lines,
    placed: !somewhere ? null : r.placed === 'calles' ? 'calles' : 'mapa',
  };
}

/** Lo que llega, validado: lo que no calza se deja fuera; null si no es una lista de avisos. */
export function parseOfficialNotices(raw: unknown): OfficialNoticeItem[] | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const list = (raw as { notices?: unknown }).notices;
  if (!Array.isArray(list)) return null;
  const seen = new Set<string>();
  return list.flatMap((item) => {
    const notice = parseNotice(item);
    if (!notice || seen.has(notice.id)) return [];
    seen.add(notice.id);
    return [notice];
  });
}

function load(): Promise<void> {
  inFlight ??= fetch('/api/official-notices', { headers: { accept: 'application/json' } })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseOfficialNotices(await res.json());
      if (!parsed) throw new Error('respuesta ilegible');
      notices = parsed.length > 0 ? parsed : EMPTY;
      emit();
    })
    .catch(() => {})
    .finally(() => {
      loadedAt = Date.now();
      inFlight = null;
    });
  return inFlight;
}

function refreshIfOld(): void {
  if (!document.hidden && Date.now() - loadedAt >= OFFICIAL_NOTICES_REFRESH_MS) void load();
}

let users = 0;
let timer: number | undefined;

function startRefreshing(): () => void {
  users += 1;
  if (users === 1) {
    refreshIfOld();
    timer = window.setInterval(refreshIfOld, 60_000);
    document.addEventListener('visibilitychange', refreshIfOld);
  }
  return () => {
    users -= 1;
    if (users === 0) {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfOld);
    }
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const current = () => notices;

/**
 * Los avisos oficiales, vacío mientras no llegan o si falla. Con `enabled`
 * en false este lector no los pide (queda lo que ya llegó).
 */
export function useOfficialNotices(enabled = true): readonly OfficialNoticeItem[] {
  useEffect(() => (enabled ? startRefreshing() : undefined), [enabled]);
  return useSyncExternalStore(subscribe, current, current);
}

/** Solo para pruebas: olvida lo guardado. */
export function resetOfficialNotices(): void {
  notices = EMPTY;
  loadedAt = 0;
  inFlight = null;
}
