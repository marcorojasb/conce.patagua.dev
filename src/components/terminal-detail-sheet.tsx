// Ficha de una terminal o estación intermodal: como la de un lugar, con los
// paraderos y recorridos cerca (nearby-service.tsx). Las coordenadas, la red
// y el ID de OSM se fueron de la ficha: el enlace «Ver en OSM» lleva a ellos.

import { Crosshair, ExternalLink } from 'lucide-react';
import { TerminalPictogram } from '@/components/brand/pictogram';
import { Button } from '@/components/ui/button';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { NearbyService } from '@/components/nearby-service';
import { PLACE_ACTIONS_ROW, PlanHereButtons } from '@/components/plan-here-buttons';
import { WikiLinkButton } from '@/components/wiki-link';
import type { TerminalDetailSheetProps } from '@/types/ui-contracts';

const TERMINAL_EYEBROW = (
  <>
    <TerminalPictogram className="size-3.5" />
    Terminal / Estación intermodal
  </>
);

export function TerminalDetailSheet({
  chrome,
  terminal,
  onFocus,
  onSelectStop,
  onSelectRoute,
  onPlanFrom,
  onPlanTo,
}: TerminalDetailSheetProps) {
  // IDs del dataset son `osm-node-…` o `osm-way-…`; el deep-link OSM
  // debe respetar el tipo del elemento, no asumir siempre node.
  const osmElement = terminal.id.startsWith('osm-way-') ? 'way' : 'node';
  const osmUrl = `https://www.openstreetmap.org/${osmElement}/${terminal.osmId}`;

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={terminal.name}
      eyebrow={TERMINAL_EYEBROW}
      description={terminal.operator ? `Operador: ${terminal.operator}` : undefined}
      actions={
        <div className={PLACE_ACTIONS_ROW}>
          <PlanHereButtons point={terminal} place="esta terminal" onPlanFrom={onPlanFrom} onPlanTo={onPlanTo} />
          <Button size="sm" variant="outline" onClick={onFocus}>
            <Crosshair className="size-3.5" />
            Centrar en el mapa
          </Button>
          <Button asChild size="sm" variant="outline">
            <a href={osmUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5" aria-hidden />
              Ver en OSM
              <span className="sr-only"> (abre en otra pestaña)</span>
            </a>
          </Button>
          <WikiLinkButton kind="terminal" terminalId={terminal.id} />
        </div>
      }
    >
      <NearbyService point={terminal} onSelectStop={onSelectStop} onSelectRoute={onSelectRoute} />
    </FloatingInfoPanel>
  );
}
