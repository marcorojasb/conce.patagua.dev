// Recorridos con micros de acceso universal de forma recurrente (pedido de
// quien administra el sitio, 14-12-2026): llevan el Símbolo Internacional de
// Accesibilidad al lado de su insignia en la barra, la ficha del recorrido,
// «Más tarde» del paradero, el buscador y el planificador.
//
// No basta con que el GPS haya visto una vez una micro con el símbolo en un
// recorrido: una que lo hizo un día (prestada de otro recorrido de la empresa,
// por ejemplo) no dice que se pueda contar con ella. La cuenta
// del recolector (/api/fleet, `access`) dice, de los días de servicio
// completos de las últimas dos semanas en que el recorrido anduvo con GPS, en
// cuántos anduvo además alguna micro con acceso universal (según la fuente en
// vivo, o por andar como 201 AU), y en cuántos bloques de 15 min. La regla es
// una sola, para todos los recorridos y todos los días juntos:
//
//   alguna micro con acceso universal más de la mitad de esos días,
//   y al menos RECURRENT_ACCESS.minDays días.
//
// El mínimo de días es para que se repita: con la cuenta recién empezada, o un
// recorrido que anda pocos días, uno o dos días no bastan. Los días van en el
// nombre del símbolo; lo que la regla no dice (cuánto rato anduvo, qué tipos de
// día no), en la tabla del artículo «Micros de alto estándar». Nunca se marca
// un recorrido de micros por su empresa, sus buses o una lista a mano: solo por
// lo que vio el GPS.
//
// La excepción es un medio en que todos los vehículos tienen acceso universal
// (MODE_ACCESS): el Biotrén, cuyos trenes lo tienen todos (pedido del
// 15-12-2026). Sus líneas lo llevan siempre, como dato del medio; el GPS no ve
// los trenes, así que no hay días que contar.
//
// Recorridos con micros eléctricas (pedido del 15-12-2026): la misma regla,
// con los días en que anduvo alguna micro eléctrica (`power` de /api/fleet;
// eléctrica = el modelo de su chasis en el Registro Nacional del MTT es
// eléctrico, lo pregunta el recolector por cada micro). Llevan el símbolo de
// eléctrica junto a la insignia, sobre el de acceso universal si tienen los
// dos (RouteSymbols). El Biotrén es eléctrico entero (MODE_ELECTRIC: sus
// trenes son eléctricos, EMU de CRRC Sifang; Railway Gazette, 2019).

import type { AccessDays, GpsFleet, RouteAccessDays } from '@/realtime/gps-fleet';
import { routeMode, type RouteMode } from '@/lib/route-labels';
import type { Route } from '@/types/transport';

export const RECURRENT_ACCESS = {
  /** Días con alguna micro con acceso universal que hacen falta como mínimo. */
  minDays: 3,
} as const;

export interface RouteAccess extends AccessDays {
  byDayType: RouteAccessDays;
  /** Cumple la regla: alguna micro con acceso universal más de la mitad de los días, y al menos `minDays`. */
  recurrent: boolean;
}

/** Los días de todos los tipos juntos. */
function total(byType: RouteAccessDays): AccessDays {
  return byType.reduce(
    (sum, d) => ({
      days: sum.days + d.days,
      withAccess: sum.withAccess + d.withAccess,
      blocks: sum.blocks + d.blocks,
      blocksWithAccess: sum.blocksWithAccess + d.blocksWithAccess,
    }),
    { days: 0, withAccess: 0, blocks: 0, blocksWithAccess: 0 },
  );
}

export function isRecurrentAccess({ days, withAccess }: Pick<AccessDays, 'days' | 'withAccess'>): boolean {
  return withAccess >= RECURRENT_ACCESS.minDays && 2 * withAccess > days;
}

const caches = { access: new WeakMap<GpsFleet, Map<string, RouteAccess>>(), power: new WeakMap<GpsFleet, Map<string, RouteAccess>>() };

/** Los días por recorrido de la cuenta: con acceso universal (`access`) o con eléctricas (`power`; `withAccess` = días con alguna eléctrica). */
function accessOfFleet(fleet: GpsFleet, field: 'access' | 'power' = 'access'): Map<string, RouteAccess> {
  let out = caches[field].get(fleet);
  if (!out) {
    out = new Map();
    for (const [code, byDayType] of fleet[field] ?? []) {
      const sum = total(byDayType);
      if (sum.days === 0) continue;
      out.set(code, { ...sum, byDayType, recurrent: isRecurrentAccess(sum) });
    }
    caches[field].set(fleet, out);
  }
  return out;
}

/** Los días con acceso universal del recorrido (`route.code`); null sin cuenta o si el GPS no lo vio andar. */
export function routeAccessOf(fleet: GpsFleet | null, code: string): RouteAccess | null {
  return fleet ? (accessOfFleet(fleet).get(code) ?? null) : null;
}

/** Si el recorrido tiene micros con acceso universal de forma recurrente. */
export function hasRecurrentAccess(fleet: GpsFleet | null, code: string): boolean {
  return routeAccessOf(fleet, code)?.recurrent ?? false;
}

/** Parte del tiempo con GPS en que anduvo alguna con acceso universal, en %. */
export function accessTimePercent(access: Pick<AccessDays, 'blocks' | 'blocksWithAccess'>): number {
  return access.blocks > 0 ? Math.round((100 * access.blocksWithAccess) / access.blocks) : 0;
}

const DAY_TYPE_NAMES = ['los días hábiles', 'los sábados', 'los domingos y festivos'] as const;

/**
 * Los tipos de día en que el recorrido anduvo con GPS pero nunca con una con
 * acceso universal, como se dicen tras «ninguna»: «los sábados», «los domingos
 * y festivos». Vacío si en todos los tipos hubo alguna.
 */
export function daysWithoutAccess(access: Pick<RouteAccess, 'byDayType'>): string[] {
  return access.byDayType.flatMap((d, i) => (d.days > 0 && d.withAccess === 0 ? [DAY_TYPE_NAMES[i]] : []));
}

/** «8 de 8 días»: días con alguna micro con acceso universal, de los que anduvo con GPS. */
export function accessDaysLabel({ days, withAccess }: Pick<AccessDays, 'days' | 'withAccess'>): string {
  return `${withAccess} de ${days} ${days === 1 ? 'día' : 'días'}`;
}

/** El nombre del símbolo junto a un recorrido: qué dice y con qué cifra. */
export function recurrentAccessLabel(access: Pick<AccessDays, 'days' | 'withAccess'>): string {
  return `Con micros de acceso universal: alguna anduvo ${accessDaysLabel(access)}`;
}

/**
 * Medios en que todos los vehículos tienen acceso universal, con el nombre del
 * símbolo junto a sus líneas: lo llevan siempre, sin la cuenta del GPS.
 */
export const MODE_ACCESS: Partial<Record<RouteMode, string>> = {
  biotren: 'Con acceso universal: todos los trenes del Biotrén',
};

/**
 * El nombre del símbolo de acceso universal junto a un recorrido: el de su
 * medio si todos sus vehículos lo tienen; si no, el de la regla de los días.
 * null si no lo lleva (o no hay cuenta del GPS).
 */
export function routeAccessLabel(fleet: GpsFleet | null, route: Pick<Route, 'code' | 'type' | 'network'>): string | null {
  const byMode = MODE_ACCESS[routeMode(route)];
  if (byMode) return byMode;
  const access = routeAccessOf(fleet, route.code);
  return access?.recurrent ? recurrentAccessLabel(access) : null;
}

/** Los días con micros eléctricas del recorrido (`withAccess` = días con alguna eléctrica); null sin cuenta. */
export function routeElectricOf(fleet: GpsFleet | null, code: string): RouteAccess | null {
  return fleet ? (accessOfFleet(fleet, 'power').get(code) ?? null) : null;
}

/** El nombre del símbolo de eléctrica junto a un recorrido: qué dice y con qué cifra. */
export function recurrentElectricLabel(power: Pick<AccessDays, 'days' | 'withAccess'>): string {
  return `Con micros eléctricas: alguna anduvo ${accessDaysLabel(power)}`;
}

/** Medios eléctricos enteros, con el nombre del símbolo junto a sus líneas: lo llevan siempre. */
export const MODE_ELECTRIC: Partial<Record<RouteMode, string>> = {
  biotren: 'Eléctrico: todos los trenes del Biotrén',
};

/**
 * El nombre del símbolo de eléctrica junto a un recorrido: el de su medio si
 * es eléctrico entero; si no, el de la regla de los días con `power`. null si
 * no lo lleva (o no hay cuenta del GPS).
 */
export function routeElectricLabel(fleet: GpsFleet | null, route: Pick<Route, 'code' | 'type' | 'network'>): string | null {
  const byMode = MODE_ELECTRIC[routeMode(route)];
  if (byMode) return byMode;
  const power = routeElectricOf(fleet, route.code);
  return power?.recurrent ? recurrentElectricLabel(power) : null;
}
