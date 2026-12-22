import { headwayTicks } from '@/lib/headway-ticks';
import { cn } from '@/lib/utils';

const WIDTH = 60;
const HEIGHT = 8;

/**
 * Cada cuánto pasa, dibujado: una hora de largo (un px por minuto) con una
 * raya por micro, separadas lo mismo que las micros. Va junto a la cifra
 * («cada ~13 min»), que es la que se lee; solo para lo que midió el GPS: el
 * programa reparte a intervalo fijo y dibujado parecería un hecho.
 */
export function HeadwayTicks({ minutes, className }: { minutes: number; className?: string }) {
  const ticks = headwayTicks(minutes);
  return (
    <svg aria-hidden viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width={WIDTH} height={HEIGHT} className={cn('shrink-0', className)} data-headway-ticks={ticks.length}>
      <rect x="0" y={HEIGHT - 1} width={WIDTH} height="1" className="fill-foreground/25" />
      {ticks.map((x) => (
        <rect key={x} x={x - 0.75} y="0" width="1.5" height={HEIGHT} className="fill-foreground/70" />
      ))}
    </svg>
  );
}
