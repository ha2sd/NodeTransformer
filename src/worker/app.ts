import { Hono } from "hono";
import { ensureBootstrapped } from "./db/bootstrap";
import { airportRoutes } from "./routes/airports";
import { authRoutes } from "./routes/auth";
import { baseRoutes } from "./routes/bases";
import { chainRoutes } from "./routes/chains";
import { frontGroupRoutes } from "./routes/front-groups";
import { landingNodeRoutes } from "./routes/landing-nodes";
import { publicSubRoutes } from "./routes/public-sub";
import { adminSubRoutes } from "./routes/subscription";
import type { AppBindings } from "./security/auth";
import { logJson } from "./security/sanitize";

export const app = new Hono<AppBindings>();

// Idempotent D1 bootstrap on first API/Sub request
app.use("*", async (c, next) => {
  if (c.req.path.startsWith("/api/") || c.req.path.startsWith("/sub/")) {
    await ensureBootstrapped(c.env.DB);
  }
  await next();
});

app.get("/api/health", (c) => c.json({ ok: true }));

app.route("/api/auth", authRoutes);
app.route("/api/airports", airportRoutes);
app.route("/api/bases", baseRoutes);
app.route("/api/landing-nodes", landingNodeRoutes);
app.route("/api/front-groups", frontGroupRoutes);
app.route("/api/chains", chainRoutes);
app.route("/api", adminSubRoutes);
app.route("/sub", publicSubRoutes);

app.onError((err, c) => {
  const message = err instanceof Error ? err.message : "Internal server error";
  logJson("error", "unhandled worker error", {
    path: new URL(c.req.url).pathname,
    method: c.req.method,
    error: message,
  });
  return c.json({ error: message }, 500);
});
