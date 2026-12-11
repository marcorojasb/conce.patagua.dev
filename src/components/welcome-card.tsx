import { useSyncExternalStore } from 'react';
import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { SEARCH_MODIFIER_KEY } from '@/lib/platform';
import type { WelcomeCardProps } from '@/types/ui-contracts';
import { Pictogram } from '@/components/brand/pictogram';

// Si la tarjeta de inicio está a la vista. Se guarda en localStorage
// ('conce.welcome' = 'hidden') para no volver a mostrarla tras el primer uso;
// el botón "?" de la columna del mapa la vuelve a mostrar. Sin almacenamiento
// (modo privado) vale solo para la visita. `requested` marca que la pidió el
// "?": entonces se muestra aunque haya una ficha abierta (si no, el botón
// parecería no hacer nada).
const STORAGE_KEY = 'conce.welcome';

function readVisible(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'hidden';
  } catch {
    return true;
  }
}

let state = { visible: typeof window === 'undefined' ? false : readVisible(), requested: false };
const listeners = new Set<() => void>();

function setVisible(next: boolean, requested = false): void {
  if (next === state.visible && requested === state.requested) return;
  state = { visible: next, requested };
  try {
    if (next) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, 'hidden');
  } catch {
    // Sin almacenamiento: queda solo en memoria.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getState = () => state;
const hide = () => setVisible(false);
const show = () => setVisible(true, true);

export function useWelcomeCard(): { visible: boolean; requested: boolean; hide: () => void; show: () => void } {
  const { visible, requested } = useSyncExternalStore(subscribe, getState, getState);
  return { visible, requested, hide, show };
}

/**
 * Tarjeta de inicio: qué es el visor en un renglón y las dos formas de
 * empezar (buscar, o ver los paraderos con sus llegadas en vivo). No explica
 * la interfaz ni da cifras: los controles se nombran solos.
 */
export function WelcomeCard({ onSearch, onShowStops, onDismiss }: WelcomeCardProps) {
  const dismiss = () => {
    // La tarjeta se desmonta con el botón pulsado: el foco pasa al mapa.
    document.querySelector<HTMLElement>('.leaflet-container')?.focus();
    onDismiss();
  };

  return (
    <section aria-label="Cómo empezar" className="surface-control w-[min(20rem,calc(100vw-4.5rem))] p-2 sm:p-3 md:w-80">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-cuerpo leading-snug">Micros, Biotrén y paraderos del Gran Concepción, con llegadas en vivo.</p>
        <Button
          type="button"
          variant="ghost"
          size="iconSm"
          onClick={dismiss}
          aria-label="Ocultar guía de inicio"
          className="-mr-1.5 -mt-1.5 shrink-0 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </Button>
      </div>

      <div className="mt-2 grid gap-1.5 sm:mt-2.5">
        <Button type="button" variant="outline" size="sm" className="h-auto min-h-10 justify-start gap-2 whitespace-normal py-1.5 text-left md:min-h-8" onClick={onSearch}>
          <Search className="size-3.5 shrink-0" />
          Buscar recorrido o paradero
          <span className="ml-auto hidden items-center gap-0.5 md:flex">
            <Kbd>{SEARCH_MODIFIER_KEY}</Kbd>
            <Kbd>K</Kbd>
          </span>
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-auto min-h-10 justify-start gap-2 whitespace-normal py-1.5 text-left md:min-h-8" onClick={onShowStops}>
          <Pictogram kind="en-vivo" className="size-3.5 shrink-0 text-live" />
          Ver paraderos y llegadas en vivo
        </Button>
      </div>
    </section>
  );
}
