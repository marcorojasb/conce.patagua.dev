// Entrada interna "SourceIdentity": le presta al recolector de velocidades
// (Worker privado "conce-velocidad") el TRANSAPP_PHONE_ID del visor, para que
// el identificador de la fuente viva en un solo lugar. Un secreto de Cloudflare
// no se puede leer de vuelta, y copiarlo a mano en otro Worker es fácil de
// errar: la fuente responde 404 a un identificador que no conoce.
//
// Es una entrada con nombre (RPC de service bindings): no tiene URL ni pasa por
// `fetch`, así que desde internet no se alcanza. Solo la llama un Worker de
// esta misma cuenta que la declare en su wrangler.jsonc:
//   "services": [{ "binding": "VISOR", "service": "conce-patagua-dev", "entrypoint": "SourceIdentity" }]
// El valor nunca se escribe en registros ni respuestas HTTP.

import { WorkerEntrypoint } from 'cloudflare:workers';

export interface SourceIdentityEnv {
  TRANSAPP_PHONE_ID?: string;
}

export function sourceIdFromEnv(env: SourceIdentityEnv): string | null {
  const id = env.TRANSAPP_PHONE_ID?.trim();
  return id ? id : null;
}

export class SourceIdentity extends WorkerEntrypoint<SourceIdentityEnv> {
  /** El identificador de la fuente del visor, sin espacios, o null si no tiene. */
  sourceId(): string | null {
    return sourceIdFromEnv(this.env);
  }
}
