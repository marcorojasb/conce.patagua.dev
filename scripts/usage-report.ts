// Llamadas al Worker por día, del contador `USO` (Workers Analytics Engine).
//
//   CLOUDFLARE_ACCOUNT_ID=… CF_ANALYTICS_TOKEN=… npm run usage [-- --days=14] [-- --alert]
//
// El token se crea en el panel de Cloudflare (Mi perfil › Tokens de API) con un
// solo permiso: Cuenta › Account Analytics › Read. Con --alert termina con
// error si algún día pasó el 70 % del tope de 100.000 llamadas; el workflow
// usage.yml lo corre cada día y GitHub avisa por correo cuando falla.
// En GitHub Actions el resumen queda también en la página de la corrida.

import { appendFileSync } from 'node:fs';
import { ALERT_SHARE, overThreshold, summarize, usageMarkdown, usageSql, type UsageRow } from './lib/worker-usage.ts';

const args = process.argv.slice(2);
const days = Number(args.find((a) => a.startsWith('--days='))?.split('=')[1] ?? 7);
const alert = args.includes('--alert');
const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
const token = process.env.CF_ANALYTICS_TOKEN?.trim();

if (!account || !token) {
  console.error('Faltan CLOUDFLARE_ACCOUNT_ID y CF_ANALYTICS_TOKEN (ver el comentario al comienzo de este archivo).');
  process.exit(2);
}

const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}` },
  body: usageSql(days),
});
const text = await res.text();
if (!res.ok) {
  // Antes del primer punto el dataset no existe todavía.
  if (/unknown table|does not exist/i.test(text)) {
    console.log('Todavía no hay puntos: el dataset se crea con la primera llamada después del despliegue.');
    process.exit(0);
  }
  console.error(`Cloudflare respondió ${res.status}: ${text.slice(0, 500)}`);
  process.exit(1);
}

const rows = (JSON.parse(text) as { data?: UsageRow[] }).data ?? [];
const summary = summarize(rows);
const markdown = usageMarkdown(summary);
console.log(markdown);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Llamadas al Worker\n\n${markdown}`);

const over = overThreshold(summary);
if (alert && over.length > 0) {
  console.error(
    `Pasó el ${ALERT_SHARE * 100} % del tope diario: ${over.map((d) => `${d.day} (${d.calls.toLocaleString('es-CL')})`).join(', ')}.`,
  );
  process.exit(1);
}
