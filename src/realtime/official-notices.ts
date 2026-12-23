// Cortes de tránsito y eventos que avisan la Seremi de Transportes y la UOCT
// del Biobío en Transporte Informa Biobío y en X (/api/official-notices: el
// recolector mira el sitio cada hora y las cuentas @TTIBiobio y @MTTBiobio
// cada 5 min): título, tipo («Evento», «Trabajos», «Choque»), comuna, calles,
// desde y hasta, dónde (los puntos y líneas del mapa de su ficha o, sin mapa,
// los de las calles o el puente que nombra) y el enlace a su ficha o a su
// post. Los leen las fichas de avisos, de línea y de paradero para decir
// junto a un desvío o un taco que hay un aviso oficial (src/lib/official-notices.ts),
// y para mostrar solos los cortes de hoy, con el chip del mapa que los cuenta.
// De X, solo los que cortan una calle salen solos (`blocks`); un choque o
// semáforos apagados, solo junto a lo que ve el GPS.
//
// Como los desvíos del GPS (src/realtime/gps-detours.ts), todos los que los
// leen comparten una sola copia y una sola consulta (`enabled` en false: no
// los pide ese lector). Por los cortes de hoy se piden siempre, una vez al
// abrir y de nuevo pasados OFFICIAL_NOTICES_REFRESH_MS con la pestaña a la
// vista. Si falla, no hay avisos oficiales: todo se ve como antes.

import { useEffect, useSyncExternalStore } from 'react';

/** El recolector lee X cada 5 min y el Worker guarda la respuesta otros 5. */
export const OFFICIAL_NOTICES_REFRESH_MS = 5 * 60_000;
/** Las fichas de Transporte Informa Biobío: el enlace nunca va a otra parte. */
export const OFFICIAL_NOTICE_PAGE = 'https://biobio.transporteinforma.cl/estado-de-la-movilidad/';
/** Los posts de X: el enlace se arma con la cuenta y el id. */
export const X_POST_PAGE = 'https://x.com/';
/** Las cuentas que lee el recolector, para Fuentes de datos. */
export const X_NOTICE_ACCOUNTS = ['TTIBiobio', 'MTTBiobio'] as const;

/** Un aviso oficial, como lo manda /api/official-notices. */
export interface OfficialNoticeItem {
  /** El final de la dirección de su ficha, único; los de X, «x-» y el id de su primer post. */
  id: string;
  /** De dónde sale: una ficha de Transporte Informa o un post en X. */
  source: 'transporte-informa' | 'x';
  /** Su ficha en Transporte Informa Biobío o su post en X. */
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
  /** Si corta una calle: se muestra solo entre los cortes de hoy, aunque el GPS no vea nada. */
  blocks: boolean;
  /** Desde y hasta, según su texto; null si el recolector no lo entendió. */
  from: string | null;
  to: string | null;
  /** Si nadie dijo hasta cuándo y `to` es lo que suele durar (solo en X): se dice «desde». */
  estimatedEnd: boolean;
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

/** Su dirección, armada aquí con el id (y la cuenta, en X); null si no calzan. */
function noticeUrl(r: Record<string, unknown>): string | null {
  if (typeof r.id !== 'string') return null;
  if (r.source === 'x') {
    const post = /^x-(\d{5,25})$/.exec(r.id)?.[1];
    return post && typeof r.author === 'string' && /^[A-Za-z0-9_]{1,15}$/.test(r.author) ? `${X_POST_PAGE}${r.author}/status/${post}` : null;
  }
  if (r.source != null && r.source !== 'transporte-informa') return null;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.id) && r.id.length <= 240 ? `${OFFICIAL_NOTICE_PAGE}${r.id}/` : null;
}

function parseNotice(raw: unknown): OfficialNoticeItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const url = noticeUrl(r);
  if (!url || typeof r.id !== 'string') return null;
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
    source: r.source === 'x' ? 'x' : 'transporte-informa',
    url,
    title: r.title.trim(),
    kind: isText(r.kind, 40) ? r.kind : '',
    comuna: isText(r.comuna, 60) ? r.comuna : '',
    streets: Array.isArray(r.streets) ? r.streets.filter((s): s is string => isText(s, 80) && s.trim() !== '').slice(0, 8) : [],
    publishedAt: r.publishedAt,
    closes: r.closes,
    // Sin la marca (el Worker de antes): corta la calle si corta el tránsito.
    blocks: r.closes && r.blocks !== false,
    from: timed ? (r.from as string) : null,
    to: timed ? (r.to as string) : null,
    estimatedEnd: timed && r.estimatedEnd === true,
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
