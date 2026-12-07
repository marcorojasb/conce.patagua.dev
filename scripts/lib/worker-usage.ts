// Resumen de las llamadas al Worker que cuenta `USO` (Workers Analytics
// Engine, recordUse en worker/index.ts): por día UTC, que es cuando Cloudflare
// reinicia el tope de 100.000 llamadas del plan gratis.

/** Tope diario de llamadas al Worker en el plan gratis. */
export const DAILY_LIMIT = 100_000;
/** Desde aquí `npm run usage -- --alert` termina con error (y el workflow avisa). */
export const ALERT_SHARE = 0.7;

export const DATASET = 'conce_uso';

export function usageSql(days: number): string {
  return [
    "SELECT formatDateTime(toStartOfInterval(timestamp, INTERVAL '1' DAY), '%Y-%m-%d') AS day,",
    '  blob1 AS route, blob2 AS cache,',
    '  SUM(_sample_interval) AS calls,',
    '  SUM(_sample_interval * double1) / SUM(_sample_interval) AS avg_ms',
    `FROM ${DATASET}`,
    `WHERE timestamp > NOW() - INTERVAL '${Math.max(1, Math.floor(days))}' DAY`,
    'GROUP BY day, route, cache',
    'ORDER BY day DESC, calls DESC',
    'FORMAT JSON',
  ].join('\n');
}

export interface UsageRow {
  day: string;
  route: string;
  cache: string;
  calls: number | string;
  avg_ms: number | string;
}

export interface DayUsage {
  day: string;
  calls: number;
  share: number;
  /** De las llamadas que se pueden guardar en caché, cuántas salieron de ella. */
  cacheHitShare: number | null;
  routes: { route: string; calls: number; avgMs: number }[];
}

export function summarize(rows: readonly UsageRow[]): DayUsage[] {
  const byDay = new Map<string, UsageRow[]>();
  for (const row of rows) byDay.set(row.day, [...(byDay.get(row.day) ?? []), row]);
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, dayRows]) => {
      const calls = dayRows.reduce((sum, r) => sum + Number(r.calls), 0);
      const routes = new Map<string, { calls: number; ms: number }>();
      let hits = 0;
      let cacheable = 0;
      for (const r of dayRows) {
        const n = Number(r.calls);
        const entry = routes.get(r.route) ?? { calls: 0, ms: 0 };
        entry.calls += n;
        entry.ms += n * Number(r.avg_ms);
        routes.set(r.route, entry);
        if (r.cache === 'hit') hits += n;
        if (r.cache === 'hit' || r.cache === 'miss') cacheable += n;
      }
      return {
        day,
        calls,
        share: calls / DAILY_LIMIT,
        cacheHitShare: cacheable > 0 ? hits / cacheable : null,
        routes: [...routes.entries()]
          .map(([route, v]) => ({ route, calls: v.calls, avgMs: v.calls ? v.ms / v.calls : 0 }))
          .sort((a, b) => b.calls - a.calls),
      };
    });
}

/** Días que pasan del umbral de aviso. */
export function overThreshold(days: readonly DayUsage[], share = ALERT_SHARE): DayUsage[] {
  return days.filter((d) => d.share >= share);
}

const pct = (x: number) => `${(x * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })} %`;
const int = (x: number) => Math.round(x).toLocaleString('es-CL');

export function usageMarkdown(days: readonly DayUsage[]): string {
  if (days.length === 0) return 'Sin llamadas registradas en el período.\n';
  const lines = [
    `| Día (UTC) | Llamadas | Del tope de ${int(DAILY_LIMIT)} | Desde la caché | Más usada |`,
    '|---|---:|---:|---:|---|',
  ];
  for (const d of days) {
    const top = d.routes[0];
    lines.push(
      `| ${d.day} | ${int(d.calls)} | ${pct(d.share)} | ${d.cacheHitShare == null ? '–' : pct(d.cacheHitShare)} | ${top ? `${top.route} (${int(top.calls)})` : '–'} |`,
    );
  }
  const latest = days[0];
  lines.push('', `Por ruta, ${latest.day}:`, '', '| Ruta | Llamadas | ms promedio |', '|---|---:|---:|');
  for (const r of latest.routes) lines.push(`| ${r.route} | ${int(r.calls)} | ${int(r.avgMs)} |`);
  return `${lines.join('\n')}\n`;
}
