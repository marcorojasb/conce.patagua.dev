// La estrella de la ficha de una línea o de un paradero, junto a las demás
// herramientas del encabezado (Compartir, wiki): guarda o quita el favorito en
// este navegador (src/lib/favorites.ts). Llena cuando está guardado; el
// nombre accesible dice lo que hará el toque (por eso sin aria-pressed).

import { useSyncExternalStore } from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SHEET_TOOL } from '@/components/sheet-context';
import {
  getFavorites,
  subscribeFavorites,
  toggleFavoriteLine,
  toggleFavoriteStop,
  type Favorites,
} from '@/lib/favorites';
import { cn } from '@/lib/utils';

export function useFavorites(): Favorites {
  return useSyncExternalStore(subscribeFavorites, getFavorites, getFavorites);
}

type Props = { line: string; stop?: never } | { stop: string; line?: never };

export function FavoriteButton(props: Props) {
  const favorites = useFavorites();
  const saved = props.line != null ? favorites.lines.includes(props.line) : favorites.stops.includes(props.stop);
  const label = saved ? 'Quitar de favoritos' : 'Guardar en favoritos';
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      // Del mismo tamaño que los demás íconos de la cabecera; guardada, en el color del texto.
      className={cn(SHEET_TOOL, saved && 'text-foreground')}
      aria-label={label}
      title={saved ? 'Quitar de favoritos (en este equipo)' : 'Guardar en favoritos (en este equipo)'}
      onClick={() => (props.line != null ? toggleFavoriteLine(props.line) : toggleFavoriteStop(props.stop))}
      data-favorite={saved ? 'saved' : 'off'}
    >
      <Star className={cn('size-[18px]', saved && 'fill-current')} aria-hidden />
    </Button>
  );
}
