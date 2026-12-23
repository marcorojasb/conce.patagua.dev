// Créditos del mapa: un botón (i) chico en la esquina de abajo a la derecha
// que despliega a su izquierda, en la misma fila, de quién son el mapa y los
// datos. Reemplaza la atribución de Leaflet, que ocupaba todo el borde.
//
// Qué piden las licencias al plegarlos (guía de atribución de la OSMF, que
// siguen OpenMapTiles y OpenFreeMap):
// - Al abrir el visor se ven desplegados. Se pliegan solos a los 5 s o con la
//   primera vez que la persona toca, arrastra o acerca el mapa (no cuando el
//   visor lo mueve solo, como al abrir un enlace a una línea).
// - Plegados, el (i) queda siempre en la esquina y "Fuentes de datos" trae el
//   crédito y la licencia completos de cada fuente.
// - Con el mapa de respaldo de Esri no se pliegan solos: Esri pide los nombres
//   de sus datos siempre a la vista (en una pantalla chica, desplegables).
// - El aviso de TomTom (capa Tráfico) va dentro, como pide su página de
//   derechos ("en el sitio o en su pantalla Acerca de").
//
// El control lleva la clase de la atribución de Leaflet: index.css apoya el
// zoom y "Mi ubicación" sobre ella, BasemapLayer mide su alto
// (--map-attribution-block) y las hojas del teléfono se apoyan encima.

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Cuánto quedan desplegados al abrir el visor (la guía de la OSMF dice 5 s). */
export const CREDITS_OPEN_MS = 5000;

const YEAR = new Date().getFullYear();

function Credit({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

type CreditItem = { key: string; node: ReactNode; only?: 'wide' | 'mid' };

/**
 * El texto de los créditos. En un teléfono va lo que piden las licencias y
 * las fuentes de la red; desde 640 px, también Leaflet y los itinerarios de
 * EFE. Bajo 360 px OpenFreeMap (opcional según sus términos) cede su lugar
 * para que quepa en una fila. Cada crédito va entero en su renglón, con el
 * punto que lo separa del anterior.
 */
export function CreditsText({ kind, traffic }: { kind: 'vector' | 'raster'; traffic: boolean }) {
  const items: CreditItem[] = [
    { key: 'osm', node: <Credit href="https://www.openstreetmap.org/copyright">© OpenStreetMap</Credit> },
    ...(kind === 'vector'
      ? [
          { key: 'openmaptiles', node: <Credit href="https://www.openmaptiles.org/">© OpenMapTiles</Credit> },
          { key: 'openfreemap', node: <Credit href="https://openfreemap.org/">OpenFreeMap</Credit>, only: 'mid' as const },
        ]
      : [
          {
            key: 'esri',
            node: (
              <>
                <Credit href="https://www.esri.com/">Esri</Credit>, HERE, Garmin
              </>
            ),
          },
        ]),
    {
      key: 'network',
      node: (
        <>
          Transapp y <Credit href="https://dtpr.gob.cl/">DTPR</Credit>
        </>
      ),
    },
    { key: 'efe', node: 'itinerarios EFE', only: 'wide' },
    ...(traffic
      ? [
          {
            key: 'tomtom',
            node: (
              <>
                <span className="credit-wide">Tráfico </span>© 1992-{YEAR} <Credit href="https://www.tomtom.com/">TomTom</Credit>
              </>
            ),
          },
        ]
      : []),
    { key: 'leaflet', node: <Credit href="https://leafletjs.com/">Leaflet</Credit>, only: 'wide' },
  ];
  return items.map((item, index) => (
    <Fragment key={item.key}>
      {index > 0 && ' '}
      <span className={cn('credit', item.only && `credit-${item.only}`)}>
        {index > 0 && <span aria-hidden="true">· </span>}
        {item.node}
      </span>
    </Fragment>
  ));
}

/**
 * Si los créditos están desplegados. Parten abiertos y, con `autoCollapse`,
 * se pliegan a los 5 s o al primer gesto de la persona sobre el mapa. Al
 * desplegarlos con el (i) quedan abiertos hasta otro toque al (i), Escape o
 * un gesto sobre el mapa.
 */
export function useCreditsOpen(mapEl: HTMLElement | null, controlEl: HTMLElement | null, autoCollapse: boolean) {
  const [open, setOpen] = useState(true);
  const [byUser, setByUser] = useState(false);

  useEffect(() => {
    if (!open || byUser || !autoCollapse) return undefined;
    const timer = window.setTimeout(() => setOpen(false), CREDITS_OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [open, byUser, autoCollapse]);

  useEffect(() => {
    if (!open || !autoCollapse || !mapEl) return undefined;
    // Un gesto de la persona: tocar, arrastrar, la rueda o una tecla sobre el
    // mapa (fuera de los créditos). Que el visor mueva el mapa no cuenta.
    const onGesture = (event: Event) => {
      if (controlEl && event.target instanceof Node && controlEl.contains(event.target)) return;
      setOpen(false);
    };
    const events = ['pointerdown', 'wheel', 'keydown'] as const;
    for (const type of events) mapEl.addEventListener(type, onGesture, { passive: true, capture: true });
    return () => {
      for (const type of events) mapEl.removeEventListener(type, onGesture, { capture: true });
    };
  }, [open, autoCollapse, mapEl, controlEl]);

  const toggle = () => {
    setByUser(true);
    setOpen((value) => !value);
  };
  const close = () => setOpen(false);
  return { open, toggle, close };
}

function Credits({ kind, traffic, controlEl }: { kind: 'vector' | 'raster'; traffic: boolean; controlEl: HTMLElement }) {
  const map = useMap();
  const textId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { open, toggle, close } = useCreditsOpen(map.getContainer(), controlEl, kind === 'vector');

  useLayoutEffect(() => {
    controlEl.toggleAttribute('data-open', open);
  }, [controlEl, open]);

  return (
    <>
      <span
        id={textId}
        className="map-credits-text"
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          close();
          buttonRef.current?.focus();
        }}
      >
        <CreditsText kind={kind} traffic={traffic} />
      </span>
      <button
        ref={buttonRef}
        type="button"
        className="map-credits-toggle"
        aria-label="Créditos del mapa"
        aria-expanded={open}
        aria-controls={textId}
        title={open ? 'Plegar los créditos del mapa' : 'Créditos del mapa'}
        onClick={toggle}
      >
        <Info aria-hidden="true" />
      </button>
    </>
  );
}

/**
 * El control de los créditos, abajo a la derecha. Va último en la esquina,
 * bajo el zoom y "Mi ubicación", aunque Leaflet ponga arriba los controles
 * de abajo que se agregan después.
 */
export function MapCredits({ kind, traffic }: { kind: 'vector' | 'raster'; traffic: boolean }) {
  const map = useMap();
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const control = new L.Control({ position: 'bottomright' });
    control.onAdd = () => {
      const div = L.DomUtil.create('div', 'leaflet-control leaflet-control-attribution map-credits');
      L.DomEvent.disableClickPropagation(div);
      L.DomEvent.disableScrollPropagation(div);
      return div;
    };
    control.addTo(map);
    const div = control.getContainer() ?? null;
    div?.parentElement?.appendChild(div);
    setContainer(div);
    return () => {
      control.remove();
      setContainer(null);
    };
  }, [map]);
  // Las hojas del teléfono y Capas se apoyan sobre los créditos (--sheet-bottom
  // en index.css). Plegados o en una fila miden 14 px, pero desplegados en un
  // teléfono angosto o con Tráfico pasan a dos: se miden en vez de suponerlos.
  useEffect(() => {
    if (!container) return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--map-attribution-block', `${container.offsetHeight}px`);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--map-attribution-block');
    };
  }, [container]);
  return container ? createPortal(<Credits kind={kind} traffic={traffic} controlEl={container} />, container) : null;
}
