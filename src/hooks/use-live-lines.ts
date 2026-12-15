import { ROUTES, useRoutesVersion } from '@/data/routes';
import { indexLiveLines, type LiveLineLook } from '@/realtime/live-arrivals';

let cache: { version: number; lines: Map<string, LiveLineLook> } | null = null;

/** Las líneas que pintan un servicio en vivo que el visor no tiene (indexLiveLines), armadas una vez por versión de la red. */
export function useLiveLines(): ReadonlyMap<string, LiveLineLook> {
  const version = useRoutesVersion();
  if (cache?.version !== version) cache = { version, lines: indexLiveLines(ROUTES) };
  return cache.lines;
}
