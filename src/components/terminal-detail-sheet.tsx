// Ficha de una terminal o estación intermodal: como la de un lugar, con los
// paraderos y recorridos cerca (nearby-service.tsx). Las coordenadas, la red
// y el ID de OSM se fueron de la ficha: el enlace «Ver en OSM» lleva a ellos.

import { TerminalPictogram } from '@/components/brand/pictogram';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { NearbyService } from '@/components/nearby-service';
import { PlanHereButtons } from '@/components/plan-here-buttons';
import { CenterOnMapButton, OsmLinkTool, SheetActions } from '@/components/sheet-actions';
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
      headerTools={
        <>
          <WikiLinkButton kind="terminal" terminalId={terminal.id} iconOnly />
          <OsmLinkTool href={osmUrl} />
        </>
      }
      actions={
        <SheetActions>
          <PlanHereButtons point={terminal} place="esta terminal" onPlanFrom={onPlanFrom} onPlanTo={onPlanTo} />
          <CenterOnMapButton onClick={onFocus} />
        </SheetActions>
      }
    >
      <NearbyService point={terminal} onSelectStop={onSelectStop} onSelectRoute={onSelectRoute} />
    </FloatingInfoPanel>
  );
}
