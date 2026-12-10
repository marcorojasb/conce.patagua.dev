import { MapPinned } from 'lucide-react';

/**
 * Marca de una llegada cuya micro dibuja el mapa: va delante de su distancia
 * y dice, sin texto, que la fila lleva el mapa a esa micro. En el gris del
 * detalle: el verde queda para el dato en vivo, y esta marca no es un estado.
 */
export function OnMapMark() {
  return (
    <MapPinned
      className="size-3 shrink-0 self-center"
      role="img"
      aria-label="Ver en el mapa"
      data-on-map-mark
    />
  );
}
