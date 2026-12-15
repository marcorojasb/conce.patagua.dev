import { describe, expect, it } from 'vitest';
import { ANOMALIES_IDLE_REFRESH_MS, ANOMALIES_REFRESH_MS, anomaliesRefreshMs, parseAnomalies, type Anomalies } from '@/realtime/anomalies';
import { anomaliesFixture } from '@/realtime/anomalies.fixtures';

const NOW = Date.parse('2026-12-14T18:45:00-03:00');
const quiet: Anomalies = { at: NOW, outage: false, tacos: [], lines: [] };

describe('cada cuánto se relee lo que no anda como lo común', () => {
  it('con el chip solo y nada que decir, cada 10 min', () => {
    expect(anomaliesRefreshMs(ANOMALIES_IDLE_REFRESH_MS, quiet)).toBe(ANOMALIES_IDLE_REFRESH_MS);
    expect(anomaliesRefreshMs(ANOMALIES_IDLE_REFRESH_MS, null)).toBe(ANOMALIES_IDLE_REFRESH_MS);
  });

  it('con tacos, líneas que no pasan o la fuente sin GPS, cada vez que evalúa el recolector', () => {
    const speaking = parseAnomalies(anomaliesFixture(NOW))!;
    expect(speaking.tacos.length).toBeGreaterThan(0);
    expect(anomaliesRefreshMs(ANOMALIES_IDLE_REFRESH_MS, speaking)).toBe(ANOMALIES_REFRESH_MS);
    expect(anomaliesRefreshMs(ANOMALIES_IDLE_REFRESH_MS, { ...quiet, outage: true })).toBe(ANOMALIES_REFRESH_MS);
    const noPass = speaking.lines.filter((l) => l.kind === 'no-pasa' && !l.universal);
    expect(noPass.length).toBeGreaterThan(0);
    expect(anomaliesRefreshMs(ANOMALIES_IDLE_REFRESH_MS, { ...quiet, lines: noPass })).toBe(ANOMALIES_REFRESH_MS);
  });

  it('una línea sin GPS o los buses 201 AU solos no cuentan: el visor no los muestra', () => {
    const speaking = parseAnomalies(anomaliesFixture(NOW))!;
    const hidden = speaking.lines.filter((l) => l.kind !== 'no-pasa' || l.universal);
    expect(hidden.some((l) => l.kind === 'sin-gps') && hidden.some((l) => l.universal)).toBe(true);
    expect(anomaliesRefreshMs(ANOMALIES_IDLE_REFRESH_MS, { ...quiet, lines: hidden })).toBe(ANOMALIES_IDLE_REFRESH_MS);
  });
});
