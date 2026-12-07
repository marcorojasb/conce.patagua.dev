import { ArrowDownToDot, ArrowUpFromDot } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { LatLng } from '@/types/ui-contracts';

/**
 * Fila de acciones de una ficha de lugar (paradero, centro de atracción,
 * terminal). En el teléfono los botones crecen hasta llenar la fila y bajan
 * a otra si no caben: en una fila que se deslizaba, «Ir hasta aquí» quedaba
 * cortado a 390 px. Bajo 360 px van más juntos para que Seguir, Desde aquí y
 * Hasta aquí quepan en una fila: en dos, la ficha media de un teléfono de
 * 320 × 568 no alcanzaba a mostrar ninguna llegada (estudio de usuarios, 7-dic-2026).
 */
export const PLACE_ACTIONS_ROW =
  'flex flex-wrap gap-1.5 [&>*]:min-w-0 max-sm:[&>*]:flex-auto max-sm:[&>*]:gap-1 max-sm:[&>*]:px-2 max-[359px]:gap-1 max-[359px]:[&>*]:px-1';

/**
 * «Salir desde aquí» e «Ir hasta aquí»: abren el planificador con el lugar
 * como A o B. En el teléfono dicen «Desde aquí» y «Hasta aquí»; el nombre
 * accesible sigue siendo el largo (lo contiene).
 */
export function PlanHereButtons({
  point,
  place,
  onPlanFrom,
  onPlanTo,
}: {
  point: LatLng;
  /** Para el title: «este paradero», «este lugar». */
  place: string;
  onPlanFrom: (point: LatLng) => void;
  onPlanTo: (point: LatLng) => void;
}) {
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0"
        title={`Abrir el planificador con ${place} como origen (A)`}
        aria-label="Salir desde aquí"
        onClick={() => onPlanFrom({ lat: point.lat, lng: point.lng })}
      >
        <ArrowUpFromDot className="size-4 shrink-0 text-origin" />
        <span className="truncate sm:hidden">Desde aquí</span>
        <span className="max-sm:hidden">Salir desde aquí</span>
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0"
        title={`Abrir el planificador con ${place} como destino (B)`}
        aria-label="Ir hasta aquí"
        onClick={() => onPlanTo({ lat: point.lat, lng: point.lng })}
      >
        <ArrowDownToDot className="size-4 shrink-0 text-destination" />
        <span className="truncate sm:hidden">Hasta aquí</span>
        <span className="max-sm:hidden">Ir hasta aquí</span>
      </Button>
    </>
  );
}
