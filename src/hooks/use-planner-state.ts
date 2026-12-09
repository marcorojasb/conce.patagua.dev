// Planificador: A y B viven en las preferencias (URL `a=`/`b=`, replace) y
// elegir un punto es la capa transitoria `pick-a`/`pick-b` sobre el panel, así
// cerrar el planificador o volver con Atrás termina la elección sin dejar el
// mapa "pegado" capturando toques. El trazado por calles (punto medio) es
// estado local y se descarta solo si cambian A o B.
//
// Las opciones salen del motor (src/lib/journeys.ts) con los minutos del GPS
// del tipo de día de la salida: se piden solo con el panel abierto y A y B
// elegidos. «Salir a las» y «Llegar a las» (src/lib/journey-when.ts) buscan a
// esa hora, solo en memoria. Con «Ahora» se recalculan al cambiar la hora
// (franja del GPS) y, si alguna opción va en tren o en la 201, cada minuto
// (su espera es hasta la próxima salida). Con «Ahora» entra además lo de hoy:
// el taco de la última hora (/api/speeds), los paraderos saltados (desvíos del
// GPS y avisos vigentes) y las llegadas en vivo de las primeras opciones
// (src/lib/journey-live.ts), que mueven las esperas cada minuto.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROUTES, ROUTES_BY_ID } from '@/data/routes';
import {
  closeOverlay,
  flyMapTo,
  getNavState,
  openOverlay,
  openPanel,
  setPrefs,
} from '@/hooks/use-view-state';
import { inGranConcepcion, nextMyLocationFix } from '@/lib/my-location';
import type { FareKind } from '@/lib/fares';
import type { JourneyOrder } from '@/lib/journey-order';
import { journeyGeometry } from '@/lib/journey-geometry';
import { applyLiveArrivals, liveStopsFor } from '@/lib/journey-live';
import { defaultWhen, planWhen, whenInstant, type PlannerWhen, type WhenPlan } from '@/lib/journey-when';
import type { Journey, JourneyLive } from '@/lib/journeys';
import { noticeSkippedStops } from '@/lib/service-notices';
import { routeBetween, type RoutingResult } from '@/lib/routing';
import { useStreetWalk } from '@/lib/street-walk';
import { pickStep } from '@/lib/view-state';
import { useGpsDetourItems } from '@/realtime/gps-detours';
import { usePlannerArrivals } from '@/realtime/planner-arrivals';
import { useBusSpeeds } from '@/realtime/segment-speeds';
import { travelDayType, useTravelTimes } from '@/realtime/travel-times';
import type { Route } from '@/types/transport';
import type { DirectionId, LatLng, Overlay, PlannerMeasurement, PlannerPanelProps } from '@/types/ui-contracts';

interface Options {
  a: LatLng | null;
  b: LatLng | null;
  /** El panel del planificador está abierto. */
  open: boolean;
  overlay: Overlay;
  /** Líneas en el mapa (ya con el filtro de horario): donde se buscan coincidencias. */
  networkIds: readonly string[];
  /** No hay líneas en el mapa: nadie eligió, así que se busca en todas. Con líneas elegidas, solo en esas. */
  noLines: boolean;
  routesVersion: number;
  onSelectRoute: (id: string, dir?: DirectionId) => void;
  onSelectStop: (id: string) => void;
  /** Avisos sobre el mapa (ubicación fuera del Gran Concepción). */
  onNotice: (text: string) => void;
}

interface MidpointState {
  key: string;
  result: RoutingResult | null;
  loading: boolean;
  error: string | null;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * El minuto (o la hora) en curso mientras `active`: cambia solo al pasar al
 * siguiente, así el visor no vuelve a dibujarse cada minuto si no hace falta.
 * Con la pestaña oculta no avanza; al volver se pone al día.
 */
function usePlanTick(active: boolean, everyMinute: boolean): number {
  const unit = everyMinute ? MINUTE_MS : HOUR_MS;
  const [tick, setTick] = useState(() => Math.floor(Date.now() / unit) * unit);
  useEffect(() => {
    if (!active) return undefined;
    const update = () => {
      if (!document.hidden) setTick(Math.floor(Date.now() / unit) * unit);
    };
    update();
    const id = window.setInterval(update, MINUTE_MS / 4);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', update);
    };
  }, [active, unit]);
  return tick;
}

function pointsKey(a: LatLng | null, b: LatLng | null): string | null {
  return a && b ? `${a.lat},${a.lng};${b.lat},${b.lng}` : null;
}

export interface PlannerState {
  panel: PlannerPanelProps;
  pick: 'a' | 'b' | null;
  midpoint: RoutingResult | null;
  /** La opción con el pase abierto, que se dibuja en el mapa (solo con el planificador abierto). */
  openJourney: Journey | null;
  /** Toque en el mapa eligiendo un punto. */
  onMapPick: (point: LatLng) => void;
  /** "Salir desde aquí": A en el paradero, abre el planificador y pide B si falta. */
  onPlanFrom: (point: LatLng) => void;
  /** "Ir hasta aquí": lo mismo con B. */
  onPlanTo: (point: LatLng) => void;
}

interface ChosenPoint {
  point: LatLng;
  label: string;
}

/** El nombre elegido si el punto sigue siendo ese (a 5 decimales, como en la URL). */
function labelFor(chosen: ChosenPoint | null, point: LatLng | null): string | null {
  if (!chosen || !point) return null;
  const same = (x: number, y: number) => x.toFixed(5) === y.toFixed(5);
  return same(chosen.point.lat, point.lat) && same(chosen.point.lng, point.lng) ? chosen.label : null;
}

export function usePlannerState({
  a,
  b,
  open,
  overlay,
  networkIds,
  noLines,
  routesVersion,
  onSelectRoute,
  onSelectStop,
  onNotice,
}: Options): PlannerState {
  // null: sin elección, manda `noLines`. Buscar solo en las líneas de entrada
  // (cuando el visor abría con el Biotrén y los interurbanos) respondía
  // «Ninguno va» a viajes que hacen 16 micros urbanas (estudio de usuarios, 7-dic-2026).
  const [searchAllChoice, setSearchAll] = useState<boolean | null>(null);
  const searchAll = searchAllChoice ?? noLines;
  // Cómo se ordenan las opciones y para qué pasajero es el pasaje: solo en memoria, como `searchAll`.
  const [order, setOrder] = useState<JourneyOrder>('tiempo');
  const [fareKind, setFareKind] = useState<FareKind>('adult');
  // El pase abierto es de estos A y B: con otros puntos se cierra solo.
  const [openTripState, setOpenTripState] = useState<{ key: string | null; trip: string } | null>(null);
  // El nombre de lo que se eligió escribiendo («Av. Collao esq. Maipú»), solo en
  // memoria y mientras el punto siga siendo ese (la URL lleva solo las coordenadas).
  const [chosen, setChosen] = useState<{ a: ChosenPoint | null; b: ChosenPoint | null }>({ a: null, b: null });
  // Cuándo: «Ahora» (sin día ni hora) o una salida o llegada elegida.
  const [when, setWhen] = useState<PlannerWhen>(() => ({ ...defaultWhen('depart', new Date()), mode: 'now' }));
  const [midpointState, setMidpointState] = useState<MidpointState | null>(null);
  const midpointAbortRef = useRef<AbortController | null>(null);
  const key = pointsKey(a, b);
  const midpoint = midpointState && midpointState.key === key ? midpointState : null;
  const pick = overlay === 'pick-a' ? 'a' : overlay === 'pick-b' ? 'b' : null;
  const openTrip = openTripState && openTripState.key === key ? openTripState.trip : null;
  const pointLabels = useMemo(
    () => ({ a: labelFor(chosen.a, a), b: labelFor(chosen.b, b) }),
    [chosen, a, b],
  );

  // Las caminatas por calles bajan al abrir el planificador (antes de elegir A y B) o con un enlace que los trae.
  const walk = useStreetWalk(open || (a != null && b != null));
  const ready = open && a != null && b != null;
  // Con un tren o la 201 en las opciones, la espera cambia cada minuto; si no, con la hora.
  const [everyMinute, setEveryMinute] = useState(false);
  const live = when.mode === 'now';
  const tick = usePlanTick(ready && live, everyMinute);
  const travel = useTravelTimes(ready ? travelDayType(live ? new Date(tick) : whenInstant(when)) : null);
  const pool = useMemo<Route[]>(() => {
    // ROUTES crece al llegar el chunk GTFS: routesVersion invalida la lista.
    void routesVersion;
    if (searchAll) return [...ROUTES];
    return networkIds.flatMap((id) => ROUTES_BY_ID.get(id) ?? []);
  }, [searchAll, networkIds, routesVersion]);
  // Lo de hoy, solo con «Ahora»: el taco de la última hora y los paraderos saltados.
  const speeds = useBusSpeeds(ready && live);
  const gpsDetours = useGpsDetourItems();
  const today = useMemo<JourneyLive | null>(() => {
    if (!live) return null;
    void tick;
    return { speeds, detours: [...gpsDetours, ...noticeSkippedStops(pool, Date.now())] };
  }, [live, speeds, gpsDetours, pool, tick]);
  const searched = useMemo<WhenPlan>(() => {
    // `tick` decide cuándo se recalcula con «Ahora»; la hora es la de ese momento.
    void tick;
    if (!a || !b || !ready) {
      const empty = { journeys: [], oppositeOnly: [], notRunning: [], skipping: [], streets: walk.streets, timed: false };
      return { plan: empty, start: new Date(), clocks: new Map() };
    }
    return planWhen({ origin: [a.lat, a.lng], destination: [b.lat, b.lng], routes: pool, walk, travel, live: today }, when, Date.now());
  }, [a, b, ready, pool, walk, travel, tick, when, today]);
  // Las llegadas en vivo de los paraderos de subida de las primeras opciones (los de la búsqueda, no los de
  // después de corregir: así una ronda no lleva a otra), y la espera hasta la micro que se alcanza, cada minuto.
  const liveStops = useMemo(() => (live ? liveStopsFor(searched.plan.journeys) : []), [live, searched]);
  const arrivals = usePlannerArrivals(liveStops);
  const liveTick = usePlanTick(ready && live && arrivals.size > 0, true);
  const planned = useMemo<WhenPlan>(() => {
    void liveTick;
    return live ? applyLiveArrivals(searched, arrivals, Date.now()) : searched;
  }, [live, searched, arrivals, liveTick]);
  const { plan } = planned;
  const measurement = useMemo<PlannerMeasurement | null>(
    () => (travel ? { generatedAt: travel.generatedAt, dayType: travel.dayType, days: travel.days, serviceDays: travel.serviceDays } : null),
    [travel],
  );
  const scheduled = live && plan.journeys.some((journey) => journey.legs.some((leg) => leg.time.source === 'horario'));
  useEffect(() => setEveryMinute(scheduled), [scheduled]);
  // La opción abierta se dibuja en el mapa; al abrirla, el mapa la encuadra.
  const openJourney = openTrip ? (plan.journeys.find((journey) => journey.key === openTrip) ?? null) : null;
  const onOpenTripChange = useCallback(
    (trip: string | null) => {
      setOpenTripState(trip ? { key, trip } : null);
      const journey = trip ? plan.journeys.find((candidate) => candidate.key === trip) : null;
      if (journey && a && b) flyMapTo({ kind: 'bounds', path: journeyGeometry(journey, [a.lat, a.lng], [b.lat, b.lng]).bounds });
    },
    [key, plan, a, b],
  );

  const abortMidpoint = useCallback(() => {
    midpointAbortRef.current?.abort();
    midpointAbortRef.current = null;
  }, []);

  const onClearMidpoint = useCallback(() => {
    abortMidpoint();
    setMidpointState(null);
  }, [abortMidpoint]);

  const onComputeMidpoint = useCallback(async () => {
    if (!a || !b || !key) return;
    abortMidpoint();
    const ctrl = new AbortController();
    midpointAbortRef.current = ctrl;
    setMidpointState({ key, result: null, loading: true, error: null });
    try {
      const result = await routeBetween([a.lat, a.lng], [b.lat, b.lng], { signal: ctrl.signal });
      if (!ctrl.signal.aborted) setMidpointState({ key, result, loading: false, error: null });
    } catch (err) {
      if (!ctrl.signal.aborted) {
        setMidpointState({
          key,
          result: null,
          loading: false,
          error: err instanceof Error ? `No se pudo calcular: ${err.message}` : 'No se pudo calcular el trazado',
        });
      }
    }
  }, [a, b, key, abortMidpoint]);

  const onPick = useCallback((target: 'a' | 'b') => {
    openOverlay(target === 'a' ? 'pick-a' : 'pick-b');
  }, []);

  const onCancelPick = useCallback(() => {
    const current = getNavState().overlay;
    if (current === 'pick-a' || current === 'pick-b') closeOverlay();
  }, []);

  const onClear = useCallback(() => {
    abortMidpoint();
    setPrefs({ planner: { a: null, b: null } });
    const current = getNavState().overlay;
    if (current === 'pick-a' || current === 'pick-b') closeOverlay();
  }, [abortMidpoint]);

  const onChoosePoint = useCallback(
    (target: 'a' | 'b', point: LatLng, label: string) => {
      abortMidpoint();
      const { planner } = getNavState().prefs;
      const next = target === 'a' ? { ...planner, a: point } : { ...planner, b: point };
      setPrefs({ planner: next });
      setChosen((prev) => ({ ...prev, [target]: { point, label } }));
      const current = getNavState().overlay;
      if (current === 'pick-a' || current === 'pick-b') closeOverlay();
      // Escrito, no tocado en el mapa: el mapa va a mostrarlo (con el otro, si ya está).
      if (next.a && next.b) flyMapTo({ kind: 'bounds', path: [[next.a.lat, next.a.lng], [next.b.lat, next.b.lng]] });
      else flyMapTo({ kind: 'point', lat: point.lat, lng: point.lng, zoom: 16 });
    },
    [abortMidpoint],
  );

  const onSwap = useCallback(() => {
    abortMidpoint();
    const { planner } = getNavState().prefs;
    setPrefs({ planner: { a: planner.b, b: planner.a } });
    setChosen((prev) => ({ a: prev.b, b: prev.a }));
  }, [abortMidpoint]);

  const onMapPick = useCallback(
    (point: LatLng) => {
      const { overlay: current, prefs } = getNavState();
      if (current !== 'pick-a' && current !== 'pick-b') return;
      abortMidpoint();
      const step = pickStep(current, point, prefs.planner);
      setPrefs({ planner: step.planner });
      if (step.done) closeOverlay();
      else if (step.overlay) openOverlay(step.overlay);
    },
    [abortMidpoint],
  );

  const planWith = useCallback(
    (target: 'a' | 'b', point: LatLng) => {
      abortMidpoint();
      const { planner } = getNavState().prefs;
      const next = target === 'a' ? { ...planner, a: point } : { ...planner, b: point };
      setPrefs({ planner: next });
      openPanel('planner');
      if (target === 'a' && !next.b) openOverlay('pick-b');
      if (target === 'b' && !next.a) openOverlay('pick-a');
    },
    [abortMidpoint],
  );
  const onPlanFrom = useCallback((point: LatLng) => planWith('a', point), [planWith]);
  const onPlanTo = useCallback((point: LatLng) => planWith('b', point), [planWith]);
  // Mi ubicación como A o B. Si falla (sin permiso, sin señal) el aviso lo da
  // quien vigila la ubicación en App; aquí solo lo que es del planificador.
  const onUseMyLocation = useCallback(
    (target: 'a' | 'b') => {
      nextMyLocationFix()
        .then((fix) => {
          if (!inGranConcepcion(fix.lat, fix.lng)) {
            onNotice('Tu ubicación está fuera del Gran Concepción: elige el punto en el mapa');
            return;
          }
          planWith(target, { lat: Math.round(fix.lat * 1e5) / 1e5, lng: Math.round(fix.lng * 1e5) / 1e5 });
        })
        .catch(() => undefined);
    },
    [planWith, onNotice],
  );

  const panel = useMemo<PlannerPanelProps>(
    () => ({
      a,
      b,
      pick,
      plan,
      measurement,
      when,
      onWhenChange: setWhen,
      clocks: planned.clocks,
      searchAll,
      onSearchAllChange: setSearchAll,
      order,
      onOrderChange: setOrder,
      fareKind,
      onFareKindChange: setFareKind,
      linesOnMap: networkIds.length,
      onPick,
      onUseMyLocation,
      onCancelPick,
      onClear,
      onChoosePoint,
      pointLabels,
      onSwap,
      onSelectRoute,
      onSelectStop,
      openTrip,
      onOpenTripChange,
      midpoint: midpoint?.result ?? null,
      midpointLoading: midpoint?.loading ?? false,
      midpointError: midpoint?.error ?? null,
      onComputeMidpoint: () => void onComputeMidpoint(),
      onClearMidpoint,
    }),
    [
      a,
      b,
      pick,
      plan,
      measurement,
      when,
      planned.clocks,
      searchAll,
      order,
      fareKind,
      networkIds.length,
      onPick,
      onUseMyLocation,
      onCancelPick,
      onClear,
      onChoosePoint,
      pointLabels,
      onSwap,
      onSelectRoute,
      onSelectStop,
      openTrip,
      onOpenTripChange,
      midpoint,
      onComputeMidpoint,
      onClearMidpoint,
    ],
  );

  return { panel, pick, midpoint: midpoint?.result ?? null, openJourney, onMapPick, onPlanFrom, onPlanTo };
}
