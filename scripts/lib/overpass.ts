// Tiny Overpass helper used by all sync:* scripts.
//
// Why curl? Node's built-in fetch (undici) intermittently hangs with
// ETIMEDOUT against Overpass endpoints on this machine, while plain
// curl works fine to the same hosts. Until that resolves, we shell out.

import { spawn } from 'node:child_process';

// Solo servidores con datos de Chile (lista en wiki.openstreetmap.org/wiki/Overpass_API).
// Uno regional fuera de su zona responde 200 con una lista vacía: pasó con
// overpass.osm.ch (solo Suiza), que dejó el sync en rojo desde noviembre de
// 2026. ovp.dresel.systems tiene una base por continente: /api-sa/ es la de
// Sudamérica (su /api/ es la de Europa). overpass.private.coffee es el
// antiguo overpass.kumi.systems.
const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://ovp.dresel.systems/api-sa/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const UA = 'conce-patagua-dev/0.1 (https://github.com/marcorojasb/conce.patagua.dev)';

/** GET con curl y el User-Agent del proyecto (lo usan también otros sync con APIs JSON). */
export function curlGet(url: string, timeoutSec = 30): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('curl', [
      '-sS',
      '-f',
      '-L',
      '-m', String(timeoutSec),
      '-H', `User-Agent: ${UA}`,
      '-H', 'Accept: application/json',
      url,
    ]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (b: Buffer) => { stdout += b.toString('utf8'); });
    child.stderr.on('data', (b: Buffer) => { stderr += b.toString('utf8'); });
    child.on('close', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`curl exited ${code}: ${stderr.trim()}`));
    });
    child.on('error', reject);
  });
}

export interface OverpassResponse<E = unknown> {
  elements: E[];
}

/**
 * Pregunta a cada espejo en orden hasta que uno responda con elementos. Todas
 * las queries del visor cubren parte del Gran Concepción y siempre tienen
 * datos: una lista vacía es un espejo sin datos de Chile o degradado, y se
 * pasa al siguiente. Cada falla queda en el log de Actions.
 */
export async function overpass<E = unknown>(
  query: string,
  { timeoutSec = 30 }: { timeoutSec?: number } = {},
): Promise<OverpassResponse<E>> {
  const encoded = encodeURIComponent(query);
  const failures: string[] = [];
  for (const mirror of OVERPASS_MIRRORS) {
    const host = new URL(mirror).host;
    try {
      console.log(`  → ${host}`);
      // react-doctor-disable-next-line react-doctor/async-await-in-loop -- Overpass mirrors are fallbacks; querying all public mirrors in parallel is wasteful and can trip rate limits.
      const body = await curlGet(`${mirror}?data=${encoded}`, timeoutSec);
      let parsed: OverpassResponse<E> & { remark?: string };
      try {
        parsed = JSON.parse(body) as OverpassResponse<E> & { remark?: string };
      } catch {
        // Algunos espejos responden 200 con una página de error en HTML.
        throw new Error(`no es JSON: ${body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)}`);
      }
      if (!Array.isArray(parsed.elements)) {
        throw new Error('unexpected response shape');
      }
      // Overpass responde 200 con un `remark` cuando el query falla o viene
      // parcial (runtime timeout, rate limit). Sin esto el mirror siguiente
      // no se intenta y el dataset se escribe degradado.
      if (parsed.remark) {
        throw new Error(`Overpass remark: ${parsed.remark}`);
      }
      if (parsed.elements.length === 0) {
        throw new Error('0 elementos (¿espejo sin datos de Chile?)');
      }
      return parsed;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(`    ✗ ${host}: ${reason}`);
      failures.push(`${host}: ${reason}`);
    }
  }
  throw new Error(`All Overpass mirrors failed:\n  ${failures.join('\n  ')}`);
}

/**
 * Corta el sync cuando una query de bbox devuelve 0 elementos. `overpass` ya
 * descarta los espejos que responden vacío; esta guarda queda en cada script
 * por si una respuesta llega por otro camino: sin ella el script reescribe el
 * dataset con una lista vacía (pasó con greenspace).
 */
export function assertOverpassElements<E>(elements: E[], label: string): void {
  if (elements.length === 0) {
    throw new Error(
      `Overpass devolvió 0 elementos para ${label}; se aborta sin tocar el dataset.`,
    );
  }
}
