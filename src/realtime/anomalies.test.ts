import { describe, expect, it } from 'vitest';
import { ANOMALIES_MAX_AGE_MS, ANOMALIES_REFRESH_MS } from '@/realtime/anomalies';

describe('cada cuánto se relee lo que no anda como lo común', () => {
  it('cada vez que evalúa el recolector, y una evaluación vale hasta la consulta siguiente aunque falte una', () => {
    expect(ANOMALIES_REFRESH_MS).toBe(5 * 60_000);
    // Hasta ~6 min de edad al llegar, más la espera a la siguiente (con el reloj de cada minuto) y una que falte.
    expect(ANOMALIES_MAX_AGE_MS).toBeGreaterThanOrEqual(6 * 60_000 + ANOMALIES_REFRESH_MS + 60_000 + ANOMALIES_REFRESH_MS);
  });
});
