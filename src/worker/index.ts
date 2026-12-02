import { app } from "./app";
import { ensureBootstrapped } from "./db/bootstrap";
import { logJson } from "./security/sanitize";
import { syncAllEnabled } from "./services/sync";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return app.fetch(request, env, ctx);
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        await ensureBootstrapped(env.DB);
        const summary = await syncAllEnabled(env.DB, "cron");
        logJson("info", "cron sync completed", {
          cron: controller.cron,
          ...summary,
        });
      })()
    );
  },
} satisfies ExportedHandler<Env>;
