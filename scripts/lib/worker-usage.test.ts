import { describe, expect, it } from 'vitest';
import { overThreshold, summarize, usageMarkdown, usageSql } from './worker-usage.ts';

const rows = [
  { day: '2026-12-08', route: '/api/stop-arrivals', cache: 'hit', calls: '30000', avg_ms: '5' },
  { day: '2026-12-08', route: '/api/stop-arrivals', cache: 'miss', calls: 10000, avg_ms: 300 },
  { day: '2026-12-08', route: '/', cache: 'none', calls: 35000, avg_ms: 20 },
  { day: '2026-12-07', route: '/', cache: 'none', calls: 900, avg_ms: 20 },
];

describe('resumen de llamadas al Worker', () => {
  it('suma por día UTC, del más nuevo al más viejo, con la parte del tope', () => {
    const [today, yesterday] = summarize(rows);
    expect(today.day).toBe('2026-12-08');
    expect(today.calls).toBe(75_000);
    expect(today.share).toBeCloseTo(0.75);
    expect(yesterday.calls).toBe(900);
  });

  it('la caché solo entre lo que se puede guardar, y ms promedio por ruta', () => {
    const [today] = summarize(rows);
    expect(today.cacheHitShare).toBeCloseTo(0.75);
    expect(today.routes[0]).toEqual({ route: '/api/stop-arrivals', calls: 40_000, avgMs: 78.75 });
    expect(summarize(rows)[1].cacheHitShare).toBeNull();
  });

  it('avisa desde el 70 % del tope', () => {
    expect(overThreshold(summarize(rows)).map((d) => d.day)).toEqual(['2026-12-08']);
  });

  it('la consulta pide solo el dataset del contador y un número de días', () => {
    expect(usageSql(14)).toContain("INTERVAL '14' DAY");
    expect(usageSql(-3)).toContain("INTERVAL '1' DAY");
    expect(usageSql(7)).toContain('FROM conce_uso');
  });

  it('tabla en markdown con el día más nuevo primero', () => {
    const md = usageMarkdown(summarize(rows));
    expect(md.split('\n')[2]).toMatch(/^\| 2026-12-08 \| 75\.000 \| 75 % \| 75 % \| \/api\/stop-arrivals \(40\.000\) \|$/);
    expect(usageMarkdown([])).toMatch(/Sin llamadas/);
  });
});
