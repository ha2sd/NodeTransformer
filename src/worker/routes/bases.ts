import { Hono } from "hono";
import { z } from "zod";
import { Repository } from "../db/repositories";
import { type AppBindings, requireAdminAuth } from "../security/auth";
import { sha256Hex } from "../security/crypto";
import { validateUpstreamUrl } from "../security/sanitize";
import { syncBaseById } from "../services/sync";

const baseSchema = z.object({
  name: z.string().min(1).max(120),
  format: z.enum(["loon", "mihomo"]),
  source_type: z.enum(["remote", "inline"]),
  url: z.string().max(2048).default(""),
  is_active: z.boolean().default(false),
  inline_content: z.string().max(5 * 1024 * 1024).optional(),
});

export const baseRoutes = new Hono<AppBindings>();
baseRoutes.use("*", requireAdminAuth);

baseRoutes.get("/", async (c) => {
  const repo = new Repository(c.env.DB);
  return c.json(await repo.listBaseConfigs());
});

baseRoutes.get("/:id/content", async (c) => {
  const repo = new Repository(c.env.DB);
  const id = c.req.param("id");
  const base = await repo.getBaseConfig(id);
  if (!base) return c.json({ error: "基座配置不存在" }, 404);
  const content = await repo.getBaseContent(id);
  return c.json({ id, content });
});

baseRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = baseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "请求参数无效", details: parsed.error.issues }, 400);
  }
  const d = parsed.data;
  if (d.source_type === "remote" && d.url.trim()) {
    try {
      validateUpstreamUrl(d.url);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : "URL 无效" }, 400);
    }
  }

  const repo = new Repository(c.env.DB);
  const id = crypto.randomUUID();
  const contentHash = d.inline_content !== undefined ? await sha256Hex(d.inline_content) : undefined;
  await repo.createBaseConfig({
    id,
    name: d.name.trim(),
    format: d.format,
    source_type: d.source_type,
    url: d.url.trim(),
    is_active: d.is_active ? 1 : 0,
    inlineContent: d.inline_content,
    contentHash,
  });

  return c.json(await repo.getBaseConfig(id), 201);
});

baseRoutes.put("/:id", async (c) => {
  const id = c.req.param("id");
  const repo = new Repository(c.env.DB);
  const existing = await repo.getBaseConfig(id);
  if (!existing) return c.json({ error: "基座配置不存在" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = baseSchema.omit({ format: true }).partial().safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "请求参数无效", details: parsed.error.issues }, 400);
  }
  const d = parsed.data;
  if (d.url !== undefined && d.url.trim()) {
    try {
      validateUpstreamUrl(d.url);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : "URL 无效" }, 400);
    }
  }

  const contentHash = d.inline_content !== undefined ? await sha256Hex(d.inline_content) : undefined;
  await repo.updateBaseConfig(id, {
    name: d.name?.trim(),
    source_type: d.source_type,
    url: d.url?.trim(),
    is_active: d.is_active === undefined ? undefined : d.is_active ? 1 : 0,
    inlineContent: d.inline_content,
    contentHash,
  });

  return c.json(await repo.getBaseConfig(id));
});

baseRoutes.delete("/:id", async (c) => {
  const repo = new Repository(c.env.DB);
  await repo.deleteBaseConfig(c.req.param("id"));
  return c.json({ deleted: true });
});

baseRoutes.post("/:id/sync", async (c) => {
  const res = await syncBaseById(c.env.DB, c.req.param("id"), "manual");
  return c.json(res, res.ok ? 200 : 502);
});
