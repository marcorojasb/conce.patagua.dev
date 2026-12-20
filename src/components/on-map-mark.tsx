import { MapPinned } from 'lucide-react';

/**
 * Marca de una llegada cuya micro dibuja el mapa: dice, sin texto, que la fila
 * lleva el mapa a esa micro. Va en línea, dentro del primer dato del detalle
 * (así no mueve la línea de base del renglón ni empuja lo que sigue a la
 * hora), y en el gris del detalle: el verde queda para el dato en vivo.
 */
export function OnMapMark() {
  return <MapPinned className="mr-1 inline size-3 align-[-2px]" role="img" aria-label="Ver en el mapa" data-on-map-mark />;
}
