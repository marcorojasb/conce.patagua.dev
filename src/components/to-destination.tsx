import { cn } from '@/lib/utils';

/**
 * Sentido de un recorrido como en un letrero: «a Santa Juana». La «a» va en
 * peso normal y en el gris secundario de donde esté (`.to-word`, index.css); el
 * destino, en el peso del renglón. Reemplaza a la flecha sola delante del
 * destino, que no se entendía. Dentro de una frase sigue «hacia» («Paraderos
 * hacia Santa Juana»).
 */
export function ToDestination({ destination, className }: { destination: string; className?: string }) {
  return (
    <span className={cn('min-w-0 truncate', className)}>
      <span className="to-word">a</span> {destination}
    </span>
  );
}
