// Lo poco que usa worker/ del módulo del runtime de Workers (sin instalar
// @cloudflare/workers-types). En las pruebas (Node) lo reemplaza
// worker/cloudflare-workers.stub.ts (alias en vite.config.ts).
declare module 'cloudflare:workers' {
  export abstract class WorkerEntrypoint<Env = unknown> {
    protected readonly ctx: unknown;
    protected readonly env: Env;
    constructor(ctx: unknown, env: Env);
  }
}
