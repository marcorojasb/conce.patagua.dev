// Ficha de avisos de servicio (`?panel=avisos`): la abre la fila de avisos de
// la barra «Ahora en el mapa» (ServiceNoticeRow). Una fila por aviso vigente,
// con su detalle al tocarla. Los cortes que avisa la autoridad para hoy
// (Transporte Informa Biobío) van en una fila, con las líneas que pasan por
// cada uno;
// los desvíos que ve el GPS van en una sola fila, también los que se repiten
// otros días a la misma hora (el chip no los cuenta) y los que terminaron
// hace poco. Después, lo que no anda como lo común a esta hora
// (anomaly-notice.tsx): una fila para los tacos fuera de lo común y otra para
// las líneas que no pasan, y una nota arriba si la fuente no manda el GPS de
// la mayoría de las líneas. En chunk aparte, como las demás fichas.

import { useSyncExternalStore } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AnomalyRows, anomalyRowCount, OutageNotice } from '@/components/anomaly-notice';
import { OfficialChip } from '@/components/detour-parts';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import type { SelectRoute } from '@/components/line-badges';
import {
  CLOCK_MS,
  CortesDetails,
  cortesLead,
  cortesTitle,
  DetourDetails,
  dismissNotices,
  getDismissed,
  GPS_ID,
  GPS_TITLE,
  GpsDetourDetails,
  gpsSummary,
  GpsSummaryCauses,
  NoticeKindIcon,
  NoticeSummary,
  OFFICIAL_ID,
  subscribeDismissed,
  useActiveNotices,
} from '@/components/service-notice';
import { Button } from '@/components/ui/button';
import { useClock } from '@/hooks/use-clock';
import { noticeWhenLabel } from '@/lib/service-notices';
import { ANOMALIES_REFRESH_MS } from '@/realtime/anomalies';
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
  const { notices, cortes, gps, anomalies, ids } = useActiveNotices(now, ANOMALIES_REFRESH_MS);
  // Con un solo aviso, abierto: no hay lista que recorrer. Los desvíos del GPS que terminaron también son una fila.
  const rows = notices.length + (cortes.length > 0 ? 1 : 0) + (gps.length > 0 ? 1 : 0) + anomalyRowCount(anomalies);
  const single = rows === 1;
  const summary = gps.length > 0 ? gpsSummary(gps, now) : null;
  // Sin filas ni la nota de la fuente sin GPS, lo dice; con algo, las filas hablan solas.
  const empty = rows === 0 && !anomalies.outage;
  const onMap = ids.filter((id) => !closed.has(id));
  return (
    <FloatingInfoPanel
      chrome={chrome}
      title="Avisos de servicio"
      eyebrow={
        <>
          <AlertTriangle />
          Hoy
        </>
      }
      description={empty ? 'Sin avisos ahora.' : undefined}
    >
      <OutageNotice anomalies={anomalies} className="mb-3" />
      {rows > 0 && (
        <div className="divide-y border-b [&>:first-child]:pt-0" data-service-notices>
          {notices.map((notice) => (
            <details key={notice.id} className="group py-2" open={single} data-service-notice={notice.id}>
              <NoticeSummary icon={<NoticeKindIcon kind={GPS_ID} />} title={notice.title} lead={`${noticeWhenLabel(notice, now)}.`} detail={notice.summary} />
              <DetourDetails notice={notice} now={now} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />
            </details>
          ))}
          {cortes.length > 0 && (
            <details className="group py-2" open={single} data-service-notice={OFFICIAL_ID}>
              <NoticeSummary
                icon={<NoticeKindIcon kind={OFFICIAL_ID} />}
                title={cortesTitle(cortes.length)}
                lead={cortesLead(cortes)}
                causes={cortes.length === 1 ? <OfficialChip notice={cortes[0].notice} now={now} /> : undefined}
                causesInDetails
              />
              <CortesDetails cortes={cortes} now={now} onSelectRoute={onSelectRoute} />
            </details>
          )}
          {summary && (
            <details className="group py-2" open={single} data-service-notice={GPS_ID}>
              <NoticeSummary
                icon={<NoticeKindIcon kind={GPS_ID} />}
                title={GPS_TITLE}
                lead={summary.lead}
                detail={summary.detail}
                causes={summary.causes.length > 0 ? <GpsSummaryCauses causes={summary.causes} now={now} /> : undefined}
                causesInDetails={summary.causes[0]?.section != null}
              />
              <GpsDetourDetails sections={gps} now={now} onSelectRoute={onSelectRoute} onSelectStop={onSelectStop} />
            </details>
          )}
          <AnomalyRows anomalies={anomalies} now={now} open={single} onSelectRoute={onSelectRoute} />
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
