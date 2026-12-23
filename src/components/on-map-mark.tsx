import { BellOff, MapPinned } from 'lucide-react';

/**
 * Marca de una llegada cuya micro dibuja el mapa: dice, sin texto, que la fila
 * lleva el mapa a esa micro. Va en línea, dentro del primer dato del detalle
 * (así no mueve la línea de base del renglón ni empuja lo que sigue a la
 * hora), y en el gris del detalle: el verde queda para el dato en vivo.
 */
export function OnMapMark() {
  return <MapPinned className="mr-1 inline size-3 align-[-2px]" role="img" aria-label="Ver en el mapa" data-on-map-mark />;
}

/**
 * Marca de una micro que la app no anuncia y su GPS ve venir (stop-gps.ts):
 * una campana tachada tras sus datos. Qué es lo dice una vez la cabecera de la
 * lista, con cuántas hay («4 sin anunciar»): en palabras tomaba un renglón de
 * cada una, y las primeras son las que más la llevan.
 */
export function UnlistedMark() {
  return (
    <span title="La app no la anuncia; su GPS la ve venir y el visor estima los minutos." data-unlisted-mark>
      <BellOff aria-hidden className="ml-1 inline size-3 align-[-1.5px]" />
      <span className="sr-only">, no la anuncia la app</span>
    </span>
  );
}
