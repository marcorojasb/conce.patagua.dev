// "Cerca de ti": con "Mi ubicación" encendida, los paraderos más cercanos (a
// un toque de sus llegadas en vivo), la estación del Biotrén a una caminata
// con sus próximos trenes (nearby-station.tsx), el punto de recarga BusApp más
// cercano y planificar desde aquí. Los paraderos salen de src/lib/nearby.ts, el mismo
// estado con que el mapa los marca y destaca las micros que vienen (la
// leyenda lo explica); cambia solo al moverse unos 25 m. Las distancias son en
// línea recta.
//
// Bajo el paradero más cercano van sus próximas micros según el GPS, en la
// fila con hora de la ficha del paradero: App consulta ese paradero (uno
// solo, como al abrir su ficha) mientras la tarjeta está a la vista y no hay
// ficha abierta. Sin dato en vivo no se muestra una estimación en su lugar.
//
// Desde 640 px es una tarjeta de la columna del mapa. En el teléfono es una
// hoja de abajo (NearbySheet), como las fichas: como tarjeta tapaba el 62 %
// de la pantalla y el punto azul. Recogida muestra el paradero más cercano y
// su próxima micro; al subirla, lo demás. La altura vive en el estado de
// React: nada a la URL ni a localStorage.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { NearbyStation } from '@/components/nearby-station';
import { NextArrivals } from '@/components/next-arrivals';
import { StopRow } from '@/components/stop-row';
import { List, ListRow } from '@/components/ui/list';
import type { LiveArrivalsSnapshot } from '@/hooks/use-live-arrivals';
import { useMapSheetInset } from '@/hooks/use-map-sheet-inset';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useSheetDrag } from '@/hooks/use-sheet-drag';
import { matchesMedia, SM_QUERY } from '@/lib/breakpoints';
import { SNAP_DRAG_PX } from '@/lib/sheet-snap';
import { liveStopCode } from '@/realtime/live-arrivals';
import { getMyLocation, setMyLocationFollow, subscribeMyLocation } from '@/lib/my-location';
import { dismissNearby, getNearby, NEARBY_RADIUS_M, subscribeNearby, walkLabel } from '@/lib/nearby';
import { linesAtStop, stopCode } from '@/lib/stop-lines';
import { nearestPoints } from '@/lib/nearest-stop';
import { loadRechargeData, rechargeDataNow, tidyAddress, type RechargeData } from '@/lib/recharge-points';
import type { LatLng } from '@/types/ui-contracts';
import { cn } from '@/lib/utils';

const RECHARGE_RADIUS_M = 3_000;
/** Filas (línea y sentido) que caben bajo el paradero más cercano. */
const LINES_SHOWN = 3;

function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

interface Props {
  /** Llegadas en vivo que consulta App; solo cuentan si son del paradero más cercano. */
  live: LiveArrivalsSnapshot;
  onSelectStop: (id: string) => void;
  onShowRecharge: (point: LatLng) => void;
  onPlanFrom: (point: LatLng) => void;
}

export function NearbyCard({ live, onSelectStop, onShowRecharge, onPlanFrom }: Props) {
  const nearbyState = useSyncExternalStore(subscribeNearby, getNearby, getNearby);
  const loc = useSyncExternalStore(subscribeMyLocation, getMyLocation, getMyLocation);
  const [recharge, setRecharge] = useState<RechargeData | null>(rechargeDataNow);
  const fix = loc.status === 'on' ? loc.fix : null;
  const visible = !!nearbyState;
  const sheet = !useMediaQuery(SM_QUERY, false);
  // Solo en el teléfono: la hoja recogida o subida. Se olvida al cerrarse la tarjeta.
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!visible || recharge) return undefined;
    let cancelled = false;
    // Sin el chunk de recarga la tarjeta igual sirve: solo falta esa fila.
    loadRechargeData()
      .then((data) => {
        if (!cancelled) setRecharge(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [visible, recharge]);

  const nearby = useMemo(() => {
    if (!nearbyState) return null;
    const { at } = nearbyState;
    const stops = nearbyState.stops.map(({ stop, meters }) => ({ item: stop, meters }));
    const places = recharge
      ? [
          ...recharge.centers.map((c) => ({ lat: c.lat, lng: c.lng, label: c.name, sellsCard: true })),
          ...recharge.points.map((p) => ({ lat: p.lat, lng: p.lng, label: tidyAddress(p.address), sellsCard: p.sellsCard })),
        ]
      : [];
    const [rechargeHit] = nearestPoints(at, places, RECHARGE_RADIUS_M, 1);
    return { stops, recharge: rechargeHit ?? null };
  }, [nearbyState, recharge]);

  if (!visible || !fix || !nearby) return null;
  const rechargeHit = nearby.recharge;
  const nearestCode = nearby.stops[0] ? liveStopCode(nearby.stops[0].item.id) : null;
  const liveHere = nearestCode != null && live.stopCode === nearestCode;
  const planFrom = () => onPlanFrom({ lat: round5(fix.lat), lng: round5(fix.lng) });

  const title = (
    <h2 id="nearby-title" className="font-display font-bold">
      Cerca de ti
    </h2>
  );
  const close = (
    <button
      type="button"
      onClick={dismissNearby}
      aria-label="Cerrar Cerca de ti"
      className="grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring md:size-8"
    >
      <X className="size-4" />
    </button>
  );
  const planButton = (
    <button
      type="button"
      onClick={planFrom}
      className="inline-flex min-h-10 shrink-0 items-center rounded-md px-2 text-cuerpo font-medium text-foreground transition-colors hover:bg-accent focus-ring md:min-h-8"
    >
      Salir desde aquí
    </button>
  );
  const precision = (
    <span className="truncate text-detalle tabular-nums text-muted-foreground">Precisión ±{Math.round(fix.accuracy)} m</span>
  );
  // Recogida, el paradero más cercano sin sus insignias: su próxima micro ya dice cuál viene.
  const collapsed = sheet && !expanded;
  const body = (phoneColumn: boolean) => (
    <div className="px-1 pb-1">
      {nearby.stops.length === 0 ? (
        <p className="px-2 pb-1 text-muted-foreground">No hay paraderos a {NEARBY_RADIUS_M} m o menos.</p>
      ) : (
        <List
          data-nearby-stops
          // En la columna de un teléfono apaisado o una tableta angosta, dos paraderos (uno si va la estación): la tarjeta no tapa medio mapa.
          className={cn('px-2', phoneColumn && (nearbyState.station ? 'max-sm:[&>li:nth-child(n+2)]:hidden' : 'max-sm:[&>li:nth-child(3)]:hidden'))}
        >
          {nearby.stops.map(({ item, meters }, index) => (
            <StopRow
              key={item.id}
              name={item.name ?? 'Paradero'}
              code={stopCode(item.id)}
              meters={meters}
              lines={collapsed && index === 0 ? [] : linesAtStop(item.id)}
              maxBadges={5}
              onClick={() => {
                setMyLocationFollow(false);
                onSelectStop(item.id);
              }}
              after={index === 0 && liveHere ? <NextArrivals live={live} stopId={item.id} lines={LINES_SHOWN} className="pb-1" listClassName="border-t" /> : undefined}
            />
          ))}
        </List>
      )}
      {nearbyState.station && (
        <List className="mt-1 border-t px-2">
          <NearbyStation
            nearby={nearbyState.station}
            onSelect={() => {
              setMyLocationFollow(false);
              onSelectStop(nearbyState.station!.station.id);
            }}
          />
        </List>
      )}
      {rechargeHit && (
        <List className="mt-1 border-t px-2">
          <ListRow
            className="items-start"
            data-nearby-recharge
            onClick={() => {
              setMyLocationFollow(false);
              onShowRecharge({ lat: rechargeHit.item.lat, lng: rechargeHit.item.lng });
            }}
          >
            <Pictogram kind="recarga" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="break-words text-balance text-cuerpo font-medium leading-5">{rechargeHit.item.label}</span>
              <span className="text-detalle leading-4 tabular-nums text-muted-foreground">
                Recarga BusApp · <span className="whitespace-nowrap">{walkLabel(rechargeHit.meters)}</span>
                {rechargeHit.item.sellsCard ? ' · vende la tarjeta' : ''}
              </span>
            </span>
          </ListRow>
        </List>
      )}
    </div>
  );

  const footer = (
    <div className="flex items-center justify-between gap-2 border-t py-0.5 pl-3 pr-1">
      {precision}
      {planButton}
    </div>
  );

  if (sheet) {
    return (
      <NearbySheet title={title} close={close} footer={footer} expanded={expanded} onExpandedChange={setExpanded}>
        {body(false)}
      </NearbySheet>
    );
  }

  return (
    <section
      aria-labelledby="nearby-title"
      data-nearby-card
      className="surface-control w-[min(20rem,calc(100vw-4.5rem))] text-cuerpo animate-fade-in"
    >
      <div className="flex items-center justify-between gap-2 pl-3 pr-1 pt-1">
        {title}
        {close}
      </div>
      {body(true)}
      {footer}
    </section>
  );
}

/** Lo que mide recogida a lo más, como la ficha asomada: el mapa queda a la vista. */
const PEEK_MAX_PX = 150;
/** Lo que deja a la vista sobre la hoja subida: la cabecera del visor y el control de micros. */
const OPEN_TOP_PX = 132;

/**
 * «Cerca de ti» como hoja de abajo del teléfono. Recogida llega hasta la
 * primera micro del paradero más cercano (o el paradero, sin micros en
 * vivo); arrastrada hacia arriba deja ver lo que sigue, sin saltos al soltar.
 * Hacia abajo, recogida, se cierra como con la «×».
 */
function NearbySheet({
  title,
  close,
  footer,
  expanded,
  onExpandedChange,
  children,
}: {
  title: ReactNode;
  close: ReactNode;
  footer: ReactNode;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLElement>(null);
  const [peekPx, setPeekPx] = useState<number | null>(null);

  // Alto recogida: hasta el borde de abajo de la primera micro del paradero más cercano.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return undefined;
    const measure = () => {
      const top = sheet.getBoundingClientRect().top;
      const first = sheet.querySelector('[data-nearby-stops] > li');
      const end =
        first?.querySelector('[data-next-live] li') ??
        first?.querySelector('[data-next-live]') ??
        first ??
        sheet.querySelector('[data-nearby-body] > div > :first-child');
      if (!end) return;
      // El arrastre cambia el alto en línea: se mide desde arriba, no hasta el borde de abajo.
      // Justo hasta el borde de la fila: la raya de la que sigue queda fuera.
      const px = Math.round(end.getBoundingClientRect().bottom - top);
      setPeekPx((was) => (was === px ? was : Math.min(px, PEEK_MAX_PX)));
    };
    measure();
    const resize = new ResizeObserver(measure);
    const body = sheet.querySelector('[data-nearby-body]');
    if (body) resize.observe(body);
    return () => resize.disconnect();
  }, []);

  useMapSheetInset(sheetRef, true);
  const drag = useSheetDrag({
    sheetRef,
    enabled: () => !matchesMedia(SM_QUERY),
    maxHeight: (sheet) => window.innerHeight - OPEN_TOP_PX - parseFloat(getComputedStyle(sheet).bottom),
    onRelease: (dy) => {
      if (Math.abs(dy) < SNAP_DRAG_PX) return false;
      if (dy < 0) {
        if (expanded) return false;
        onExpandedChange(true);
        return true;
      }
      if (expanded) onExpandedChange(false);
      else dismissNearby();
      return true;
    },
  });

  return (
    <section
      ref={sheetRef}
      aria-labelledby="nearby-title"
      data-nearby-card
      data-placement="bottom"
      data-map-sheet
      data-expanded={expanded}
      // El alto recogida va en una variable: el arrastre escribe y borra `height` en línea.
      style={peekPx == null ? undefined : ({ '--nearby-peek': `${peekPx}px` } as CSSProperties)}
      className={cn(
        'surface-panel pointer-events-auto fixed inset-x-2 bottom-[var(--sheet-bottom)] z-30 flex flex-col overflow-hidden text-cuerpo animate-fade-in',
        'transition-[height] duration-300 ease-out motion-reduce:transition-none',
        expanded ? 'h-auto max-h-[calc(100dvh-8.25rem-var(--sheet-bottom))]' : 'h-[var(--nearby-peek,140px)]',
      )}
    >
      {/* Manija y cabecera: la zona de arrastre, como en las fichas. */}
      <div
        className="relative shrink-0 touch-pan-x"
        onPointerDown={drag.onPointerDown}
        onPointerMove={drag.onPointerMove}
        onPointerUp={drag.onPointerUp}
        onPointerCancel={drag.onPointerCancel}
        onClickCapture={drag.onClickCapture}
      >
        <button
          type="button"
          onClick={() => onExpandedChange(!expanded)}
          aria-label={expanded ? 'Reducir Cerca de ti' : 'Expandir Cerca de ti'}
          aria-expanded={expanded}
          className="absolute left-1/2 top-0 flex h-6 w-24 -translate-x-1/2 items-center justify-center rounded-md focus-ring"
        >
          <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
        </button>
        <div className="flex items-center justify-between gap-2 pl-3 pr-1 pt-1">
          {title}
          {close}
        </div>
      </div>
      <div data-nearby-body className={cn('min-h-0 flex-1', expanded ? 'overflow-y-auto' : 'overflow-hidden')}>
        {children}
        {footer}
      </div>
    </section>
  );
}
