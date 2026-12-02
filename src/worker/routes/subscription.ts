import { Hono } from "hono";
import { z } from "zod";
import { Repository } from "../db/repositories";
import { runConfigPipeline } from "../engine/pipeline";
import { type AppBindings, requireAdminAuth } from "../security/auth";
import { generateRandomToken } from "../security/crypto";
import { syncAllEnabled } from "../services/sync";

const settingsSchema = z.object({
  default_loon_mode: z.enum(["hybrid", "inline"]).optional(),
  userinfo_mode: z.enum(["primary", "aggregate"]).optional(),
  public_base_url: z.string().max(512).optional(),
  placeholder_cleanup_regex: z.string().max(1000).optional(),
  loon_chain_template: z.string().max(256).optional(),
});

export const adminSubRoutes = new Hono<AppBindings>();
adminSubRoutes.use("*", requireAdminAuth);

adminSubRoutes.get("/overview", async (c) => {
  const repo = new Repository(c.env.DB);
  return c.json(await repo.getOverviewStats());
});

adminSubRoutes.get("/subscription", async (c) => {
  const repo = new Repository(c.env.DB);
  return c.json(await repo.getSubscriptionSettings());
});

adminSubRoutes.put("/subscription", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "设置参数无效", details: parsed.error.issues }, 400);
  }
  const repo = new Repository(c.env.DB);
  const updated = await repo.updateSubscriptionSettings({
    default_loon_mode: parsed.data.default_loon_mode,
    userinfo_mode: parsed.data.userinfo_mode,
    public_base_url: parsed.data.public_base_url?.trim(),
    placeholder_cleanup_regex: parsed.data.placeholder_cleanup_regex,
    loon_chain_template: parsed.data.loon_chain_template,
  });
  return c.json(updated);
});

adminSubRoutes.post("/subscription/reset-token", async (c) => {
  const repo = new Repository(c.env.DB);
  const nextToken = generateRandomToken(16);
  const updated = await repo.updateSubscriptionSettings({ token: nextToken });
  return c.json(updated);
});

adminSubRoutes.post("/sync-all", async (c) => {
  const result = await syncAllEnabled(c.env.DB, "manual");
  return c.json(result);
});

adminSubRoutes.get("/logs", async (c) => {
  const limit = Number(c.req.query("limit") || "50");
  const repo = new Repository(c.env.DB);
  return c.json(await repo.listSyncLogs(Number.isFinite(limit) ? limit : 50));
});

adminSubRoutes.get("/preview", async (c) => {
  const repo = new Repository(c.env.DB);
  const settings = await repo.getSubscriptionSettings();
  if (!settings) return c.json({ error: "系统尚未初始化" }, 500);

  const target = c.req.query("target") === "mihomo" ? "mihomo" : "loon";
  const modeParam = c.req.query("mode");
  const mode =
    modeParam === "inline" || modeParam === "hybrid"
      ? modeParam
      : settings.default_loon_mode;

  const [snapshots, landingRecords, frontGroups, chains, baseContent] = await Promise.all([
    repo.getEnabledAirportSnapshots(),
    repo.listLandingNodes(),
    repo.listFrontGroups(),
    repo.listChains(),
    repo.getActiveBaseContent(target),
  ]);

  if (target === "loon" && !baseContent.trim()) {
    return c.json(
      {
        error: "当前激活的 Loon 基座配置尚未同步内容，请先在「上游源」同步可莉配置或粘贴本地基座文本",
      },
      400
    );
  }

  const origin = new URL(c.req.url).origin;
  const output = runConfigPipeline({
    target,
    mode,
    baseContent,
    airportBundles: snapshots.map((s) => ({
      airportId: s.airport.id,
      rawCount: s.airport.raw_node_count,
      nodes: s.nodes,
    })),
    landingRecords,
    frontGroups,
    chains,
    settings,
    requestOrigin: origin,
  });

  return c.json(output);
});
