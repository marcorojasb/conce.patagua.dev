// Llamadas al Worker por día, del contador `USO` (Workers Analytics Engine).
//
//   CLOUDFLARE_ACCOUNT_ID=… CF_ANALYTICS_TOKEN=… npm run usage [-- --days=14]
//
// El token se crea en el panel de Cloudflare (Mi perfil › Tokens de API) con un
// solo permiso: Cuenta › Account Analytics › Read. Se corre a mano: no hay
// aviso automático, porque en el plan gratis pasar el tope solo deja al Worker
// sin responder hasta las 00:00 UTC (no cobra).

import { summarize, usageMarkdown, usageSql, type UsageRow } from './lib/worker-usage.ts';

const args = process.argv.slice(2);
const days = Number(args.find((a) => a.startsWith('--days='))?.split('=')[1] ?? 7);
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
console.log(usageMarkdown(summarize(rows)));
