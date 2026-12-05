// Reemplazo de `cloudflare:workers` para las pruebas en Node (alias en
// vite.config.ts, solo con mode "test"). En Cloudflare lo pone el runtime.
export abstract class WorkerEntrypoint<Env = unknown> {
  constructor(
    protected readonly ctx: unknown,
    protected readonly env: Env,
  ) {}
}
