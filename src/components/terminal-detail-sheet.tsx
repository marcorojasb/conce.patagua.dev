import { Crosshair, ExternalLink } from 'lucide-react';
import { TerminalPictogram } from '@/components/brand/pictogram';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { PLACE_ACTIONS_ROW, PlanHereButtons } from '@/components/plan-here-buttons';
import { WikiLinkButton } from '@/components/wiki-link';
import type { TerminalDetailSheetProps } from '@/types/ui-contracts';

const TERMINAL_EYEBROW = (
  <>
    <TerminalPictogram className="size-3.5" />
    Terminal / Estación intermodal
  </>
);

export function TerminalDetailSheet({ chrome, terminal, onFocus, onPlanFrom, onPlanTo }: TerminalDetailSheetProps) {
  // IDs del dataset son `osm-node-…` o `osm-way-…`; el deep-link OSM
  // debe respetar el tipo del elemento, no asumir siempre node.
  const osmElement = terminal.id.startsWith('osm-way-') ? 'way' : 'node';
  const osmUrl = `https://www.openstreetmap.org/${osmElement}/${terminal.osmId}`;

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title={terminal.name}
      eyebrow={TERMINAL_EYEBROW}
      description={
        <span className="font-mono text-xs">
          {terminal.lat.toFixed(5)}, {terminal.lng.toFixed(5)}
        </span>
      }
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
      <dl className="divide-y text-sm">
        <Row label="Red">
          {terminal.network ? (
            <Badge variant="secondary" className="font-mono">{terminal.network}</Badge>
          ) : (
            <span className="text-muted-foreground">Sin dato</span>
          )}
        </Row>
        <Row label="Operador">
          <span className="text-foreground">{terminal.operator ?? 'No informado'}</span>
        </Row>
        <Row label="OSM ID">
          <span className="font-mono text-[11px] text-muted-foreground">{terminal.osmId}</span>
        </Row>
      </dl>

      <Notice>
        Datos extraídos de OpenStreetMap. La cobertura depende de los aportes
        de la comunidad; algunos nodos aún no publican operador verificable.
      </Notice>
    </FloatingInfoPanel>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-[12px] text-muted-foreground">{label}</dt>
      <dd className="text-right text-sm">{children}</dd>
    </div>
  );
}
