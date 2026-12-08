// Ficha de avisos de servicio (`?panel=avisos`): la abre el chip del mapa
// (ServiceNoticeChip). Una fila por aviso vigente, con su detalle al tocarla;
// en chunk aparte, como las demás fichas.

import { useSyncExternalStore } from 'react';
import { AlertTriangle } from 'lucide-react';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import {
  CLOCK_MS,
  countLines,
  DetourDetails,
  dismissNotices,
  getDismissed,
  GPS_ID,
  GPS_TITLE,
  GpsDetourDetails,
  NoticeSummary,
  subscribeDismissed,
  useActiveNotices,
  type SelectRoute,
} from '@/components/service-notice';
import { Button } from '@/components/ui/button';
import { useClock } from '@/hooks/use-clock';
import { noticeWhenLabel } from '@/lib/service-notices';
import type { SurfaceChrome } from '@/types/ui-contracts';

export function ServiceNoticesSheet({
  chrome,
  onSelectRoute,
  onSelectStop,
}: {
  chrome: SurfaceChrome;
  onSelectRoute: SelectRoute;
  onSelectStop: (stopId: string) => void;
}) {
  const now = useClock(CLOCK_MS);
  const closed = useSyncExternalStore(subscribeDismissed, getDismissed, getDismissed);
  const { notices, gps, ids } = useActiveNotices(now);
  // Con un solo aviso, abierto: no hay lista que recorrer.
  const single = ids.length === 1;
  const onMap = ids.filter((id) => !closed.has(id));
  return (
    <FloatingInfoPanel
      chrome={chrome}
      title="Avisos de servicio"
      eyebrow={
        <>
          <AlertTriangle />
          Desvíos
        </>
      }
      description={
        ids.length === 0
          ? 'No hay desvíos vigentes ahora.'
          : 'Los que rigen hoy: anunciados por la autoridad y comprobados con el GPS, o vistos solo por el GPS.'
      }
    >
      {ids.length > 0 && (
        <div className="divide-y border-y" data-service-notices>
          {notices.map((notice) => (
            <details key={notice.id} className="group py-2" open={single} data-service-notice={notice.id}>
              <NoticeSummary title={notice.title} lead={`${noticeWhenLabel(notice, now)}.`} detail={notice.summary} />
              <DetourDetails notice={notice} now={now} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />
            </details>
          ))}
          {gps.length > 0 && (
            <details className="group py-2" open={single} data-service-notice={GPS_ID}>
              <NoticeSummary
                title={GPS_TITLE}
                lead={`${countLines(gps) === 1 ? 'Una línea se salta' : `${countLines(gps)} líneas se saltan`} paraderos de su recorrido.`}
                detail="Puede no haber aviso oficial."
              />
              <GpsDetourDetails detours={gps} now={now} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />
            </details>
          )}
        </div>
      )}
      {onMap.length > 0 ? (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => dismissNotices(onMap)}>
          Quitar los avisos del mapa
        </Button>
      ) : (
        ids.length > 0 && <p className="mt-3 text-detalle text-muted-foreground">Quitados del mapa en esta visita.</p>
      )}
    </FloatingInfoPanel>
  );
}
