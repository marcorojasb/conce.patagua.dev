// «Hualqui ↔ Mercado Talcahuano» en una fila o un título: cada lugar va entero
// a su renglón mientras quepa, y si el par se parte, el corte es siempre
// después de la flecha. El «·» de un título también cierra el renglón, nunca
// lo abre.

import { Fragment } from 'react';

const PAIR = ' ↔ ';

/** Lo que se lee es lo mismo: solo cambia dónde se parte. */
export function PlacePair({ children }: { children: string }) {
  const places = children.replaceAll(' · ', '\u00a0· ').split(PAIR);
  if (places.length < 2) return <>{places[0]}</>;
  return places.map((place, i) => {
    const last = i === places.length - 1;
    return (
      <Fragment key={`${i}-${place}`}>
        <span className="inline-block max-w-full">
          {place}
          {!last && '\u00a0↔'}
        </span>
        {!last && ' '}
      </Fragment>
    );
  });
}
