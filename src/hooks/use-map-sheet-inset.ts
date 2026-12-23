import { useEffect, type RefObject } from 'react';

// Lo que tapa una hoja de abajo del teléfono (una ficha o «Cerca de ti") sobre
// la atribución: el mapa (<main id="mapa">) lo recibe en --map-sheet-inset y
// la leyenda, «Mi ubicación» y el zoom se apoyan sobre la hoja en vez de quedar
// a medias debajo. Si entre la hoja y los botones de la derecha no caben, se
// esconden (`data-map-controls` en el mismo <main>): primero el zoom, que con
// dos dedos se reemplaza, después «Mi ubicación» y la leyenda. Un botón
// cortado por el borde de la hoja se veía tocable y no lo era entero.

/** Aire entre la hoja y lo que se apoya en ella, y bajo los botones de la derecha. */
const GAP_PX = 10;

export type MapControlsFit = 'all' | 'no-zoom' | 'none';

/**
 * Qué controles de abajo a la derecha caben entre el riel (`railBottom`) y la
 * hoja (`sheetTop`), con sus alturas y el aire entre ellos.
 */
export function mapControlsFit(sheetTop: number, railBottom: number, locateHeight: number, zoomHeight: number): MapControlsFit {
  const room = sheetTop - railBottom - 2 * GAP_PX;
  if (room >= locateHeight + GAP_PX + zoomHeight) return 'all';
  if (room >= locateHeight) return 'no-zoom';
  return 'none';
}

/** Mientras `active`, el mapa sabe lo que tapa la hoja de `ref` (se mide en cada cambio de alto, también al arrastrarla). */
export function useMapSheetInset(ref: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const sheet = ref.current;
    const main = document.getElementById('mapa');
    if (!active || !sheet || !main) return undefined;
    // Con el control escondido su alto es 0: se usa el último que se midió.
    const heights = { locate: 42, zoom: 82 };
    let frame = 0;
    const apply = () => {
      frame = 0;
      const box = sheet.getBoundingClientRect();
      const inset = box.height > 0 ? Math.round(box.height) : 0;
      main.style.setProperty('--map-sheet-inset', `${inset}px`);
      const locate = main.querySelector<HTMLElement>('.my-location-control');
      const zoom = main.querySelector<HTMLElement>('.leaflet-control-zoom');
      if (locate?.offsetHeight) heights.locate = locate.offsetHeight;
      if (zoom?.offsetHeight) heights.zoom = zoom.offsetHeight;
      const rail = main.querySelector('[data-map-rail]')?.getBoundingClientRect();
      const railBottom = rail && rail.height > 0 ? rail.bottom : main.getBoundingClientRect().top;
      const fit = inset > 0 ? mapControlsFit(box.top, railBottom, heights.locate, heights.zoom) : 'all';
      if (main.dataset.mapControls !== fit) main.dataset.mapControls = fit;
    };
    const update = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const resize = new ResizeObserver(update);
    resize.observe(sheet);
    window.addEventListener('resize', update);
    apply();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('resize', update);
      main.style.removeProperty('--map-sheet-inset');
      delete main.dataset.mapControls;
    };
  }, [ref, active]);
}
