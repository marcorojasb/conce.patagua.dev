// "Tarjeta BusApp": el número de la tarjeta, los enlaces al sitio oficial y
// cuántos pasajes alcanzan. mibusapp.cl no deja consultar el saldo desde otro
// sitio (sin CORS) ni mostrarse dentro de él (frame-ancestors 'self'), pero su
// página de recarga acepta el número en el enlace (`?c=` en Base64, el mismo
// que arma su botón "Recargar esta tarjeta") y muestra el saldo antes de
// pagar. Visto en el código de mibusapp.cl el 3-12-2026.
//
// El número es un dato personal: vive en la memoria de la pestaña y solo se
// guarda en el equipo si la persona lo pide ("Recordar en este equipo"). Nunca
// va a la URL, al historial ni a logs.

export const BUSAPP_BALANCE_PAGE = 'https://mibusapp.cl/consultar-saldo/';
const RECHARGE_PAGE = 'https://mibusapp.cl/recargar/';
export const BUSAPP_APP_LINKS = {
  android: 'https://play.google.com/store/apps/details?id=com.busmatick.busapp_v2',
  ios: 'https://apps.apple.com/cl/app/busapp/id6468486390',
} as const;

/** Como lo acepta mibusapp.cl: letras y números, de 6 a 20. */
const CARD_NUMBER = /^[A-Z0-9]{6,20}$/;
const STORAGE_KEY = 'conce.busapp-card';

/** Mayúsculas y sin espacios, puntos ni guiones; null si no tiene la forma de un número de tarjeta. */
export function normalizeCardNumber(input: string): string | null {
  const card = input.toUpperCase().replace(/[\s.-]/g, '');
  return CARD_NUMBER.test(card) ? card : null;
}

/** La página de recarga con el número ya escrito (y el saldo a la vista). */
export function rechargeUrl(card: string): string {
  return `${RECHARGE_PAGE}?c=${encodeURIComponent(btoa(card))}`;
}

/** Los últimos 4 caracteres: basta para reconocerla en pantalla. */
export function maskCardNumber(card: string): string {
  return `•••• ${card.slice(-4)}`;
}

export type FareKind = 'adult' | 'senior' | 'student';

/** Tarifa urbana desde el 23-feb-2025; el pago electrónico no la cambió (ver la ficha del recorrido). */
export const URBAN_FARES: Record<FareKind, { label: string; amount: number }> = {
  adult: { label: 'Adulto', amount: 580 },
  senior: { label: 'Persona mayor', amount: 290 },
  student: { label: 'Estudiante (TNE)', amount: 190 },
};

export function tripsFor(balance: number, fare: number): number {
  return balance > 0 && fare > 0 ? Math.floor(balance / fare) : 0;
}

export function formatClp(amount: number): string {
  return `$${Math.round(amount).toLocaleString('es-CL')}`;
}

// ── Store: la tarjeta elegida ─────────────────────────────────────────────

export interface BusappCardState {
  card: string | null;
  /** Guardada en este equipo (localStorage), solo si se pidió. */
  remembered: boolean;
  fare: FareKind;
}

const FARE_KINDS = Object.keys(URBAN_FARES) as FareKind[];
const EMPTY: BusappCardState = { card: null, remembered: false, fare: 'adult' };

let state: BusappCardState | null = null;
const listeners = new Set<() => void>();

function readStored(): BusappCardState {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return EMPTY;
    const { card, fare } = raw as Record<string, unknown>;
    const normalized = typeof card === 'string' ? normalizeCardNumber(card) : null;
    if (!normalized) return EMPTY;
    const kind = FARE_KINDS.find((k) => k === fare) ?? 'adult';
    return { card: normalized, remembered: true, fare: kind };
  } catch {
    return EMPTY;
  }
}

function write(next: BusappCardState): void {
  state = next;
  try {
    if (next.remembered && next.card) localStorage.setItem(STORAGE_KEY, JSON.stringify({ card: next.card, fare: next.fare }));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sin almacenamiento (modo privado, bloqueado): queda solo en memoria.
  }
  for (const listener of listeners) listener();
}

export function getBusappCard(): BusappCardState {
  state ??= readStored();
  return state;
}

export function subscribeBusappCard(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Elige la tarjeta (ya normalizada); recordarla la guarda en el equipo, no recordarla la borra de ahí. */
export function setBusappCard(card: string, remember: boolean): void {
  write({ ...getBusappCard(), card, remembered: remember });
}

/** Olvida la tarjeta: de la memoria y del equipo. */
export function forgetBusappCard(): void {
  write({ ...EMPTY, fare: getBusappCard().fare });
}

export function setBusappFare(fare: FareKind): void {
  write({ ...getBusappCard(), fare });
}
