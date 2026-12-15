// Un tramo de calle dibujado, en vez de «Gran Bretaña, de Edyce a Bb» o
// «Entre … y …» escrito. Si los nombres de sus paraderos dicen la calle: la
// calle y, debajo, las que cruza en sus puntas unidas por la marca del tramo
// (el punto, la raya y la punta, en el color del taco, como en el mapa). Si
// no: los dos paraderos de las puntas, uno sobre otro, unidos por la raya,
// como la tira de un desvío. El lector de pantalla oye «Gran Bretaña, de
// Edyce a Bb» o «Entre <primer paradero> y <último>» (trechoLabel), y el
// dibujo queda fuera de su lectura.

import { trechoLabel, trechoPlace } from '@/lib/anomalies';
import { cn } from '@/lib/utils';

/** La marca del tramo: de dónde sale (el punto) hacia dónde va (la punta). */
function StretchMark() {
  return (
    <svg viewBox="0 0 28 10" width={28} height={10} className="mr-1.5 inline-block align-[-0.05em] text-stale" data-stretch-mark>
      <circle cx="4" cy="5" r="3" fill="currentColor" />
      <path d="M7 5H21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M20 1.5L26.5 5L20 8.5Z" fill="currentColor" />
    </svg>
  );
}

/** El medio del primer renglón (letra de 12 px a 1,375), donde van el punto y de donde sale la raya. */
const CENTER = 8;
const DOT = 8;

export function StreetStretch({
  names,
  heading = false,
  className,
}: {
  /** Los nombres de los paraderos del tramo, en el orden en que se recorre. */
  names: readonly string[];
  /** Título de una sección: la calle (o las puntas, sin calle) en seminegrita. */
  heading?: boolean;
  className?: string;
}) {
  const place = trechoPlace(names);
  const label = trechoLabel(names);
  const spoken = <span className="sr-only">{label.charAt(0).toUpperCase() + label.slice(1)}</span>;
  const strong = heading ? 'font-semibold text-foreground' : 'font-medium text-foreground';
  if (place) {
    const [head, ...rest] = place.to.split(' ');
    const tail = rest.join(' ');
    return (
      <span className={cn('block leading-snug', className)} data-street-stretch="calle">
        {spoken}
        <span aria-hidden className="block">
          <span className={cn('block', strong)}>{place.street}</span>
          <span className="block font-normal text-muted-foreground">
            {place.from}{' '}
            {/* La marca va pegada a la primera palabra de la otra punta: nunca queda colgando al final del renglón. */}
            <span className="whitespace-nowrap">
              <StretchMark />
              {head}
            </span>
            {tail && ` ${tail}`}
          </span>
        </span>
      </span>
    );
  }
  const ends = [names[0], names[names.length - 1]];
  return (
    <span className={cn('block leading-snug', strong, className)} data-street-stretch="puntas">
      {spoken}
      {ends.map((name, i) => (
        <span key={i} aria-hidden className={cn('relative block pl-4', i > 0 && 'pt-1')}>
          <span
            className="absolute left-[3px] w-0.5 bg-stale"
            style={i === 0 ? { top: CENTER, bottom: 0 } : { top: 0, height: CENTER + 4 }}
          />
          <span
            className={cn('absolute left-0 bg-stale', i === 0 ? 'rounded-full' : '[clip-path:polygon(0_0,100%_0,50%_100%)]')}
            style={{ top: (i > 0 ? 4 : 0) + CENTER - DOT / 2, width: DOT, height: DOT }}
          />
          {name}
        </span>
      ))}
    </span>
  );
}
