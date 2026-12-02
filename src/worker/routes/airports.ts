import { Hono } from "hono";
import { z } from "zod";
import { Repository } from "../db/repositories";
import { convertNodesToFormat, parseAndCleanAirportContent } from "../engine/airport-parser";
import { type AppBindings, requireAdminAuth } from "../security/auth";
import { validateUpstreamUrl } from "../security/sanitize";
import { DEFAULT_AIRPORT_UA, fetchBoundedText, syncAirportById } from "../services/sync";

const airportSchema = z.object({
  name: z.string().min(1).max(120),
  url: z.string().max(2048).default(""),
  user_agent: z.string().min(1).max(256).default(DEFAULT_AIRPORT_UA),
  proxy_prefix: z.string().max(512).default(""),
  exclude_regex: z.string().max(1000).default(""),
  include_regex: z.string().max(1000).default(""),
  name_prefix: z.string().max(60).default(""),
  is_primary: z.boolean().default(false),
  enabled: z.boolean().default(true),
});

const snapshotSchema = z.object({
  raw_content: z.string().min(1).max(5 * 1024 * 1024),
  userinfo_header: z.string().max(512).optional(),
});

const convertSchema = z.object({
  url: z.string().max(2048).optional(),
  raw_content: z.string().max(5 * 1024 * 1024).optional(),
  user_agent: z.string().max(256).default(DEFAULT_AIRPORT_UA),
  target_format: z.enum(["loon", "mihomo", "uri", "base64"]).default("loon"),
  exclude_regex: z.string().max(1000).optional(),
});

export const airportRoutes = new Hono<AppBindings>();
airportRoutes.use("*", requireAdminAuth);

airportRoutes.get("/", async (c) => {
  const repo = new Repository(c.env.DB);
  return c.json(await repo.listAirports());
});

airportRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = airportSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "请求参数无效", details: parsed.error.issues }, 400);
  }
  const data = parsed.data;
  if (data.url.trim()) {
    try {
      validateUpstreamUrl(data.url);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : "URL 无效" }, 400);
    }
  }
  if (data.proxy_prefix.trim()) {
    try {
      validateUpstreamUrl(data.proxy_prefix);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : "代理前缀 URL 无效" }, 400);
    }
  }

  const repo = new Repository(c.env.DB);
  const id = crypto.randomUUID();
  await repo.createAirport({
    id,
    name: data.name.trim(),
    url: data.url.trim(),
    user_agent: data.user_agent.trim(),
    proxy_prefix: data.proxy_prefix.trim(),
    exclude_regex: data.exclude_regex,
    include_regex: data.include_regex,
    name_prefix: data.name_prefix,
    is_primary: data.is_primary ? 1 : 0,
    enabled: data.enabled ? 1 : 0,
  });

  const created = await repo.getAirport(id);
  return c.json(created, 201);
});

airportRoutes.put("/:id", async (c) => {
  const id = c.req.param("id");
  const repo = new Repository(c.env.DB);
  const existing = await repo.getAirport(id);
  if (!existing) return c.json({ error: "机场不存在" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = airportSchema.partial().safeParse(body);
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

  await repo.updateAirport(id, {
    name: d.name?.trim(),
    url: d.url?.trim(),
    user_agent: d.user_agent?.trim(),
    proxy_prefix: d.proxy_prefix?.trim(),
    exclude_regex: d.exclude_regex,
    include_regex: d.include_regex,
    name_prefix: d.name_prefix,
    is_primary: d.is_primary === undefined ? undefined : d.is_primary ? 1 : 0,
    enabled: d.enabled === undefined ? undefined : d.enabled ? 1 : 0,
  });

  return c.json(await repo.getAirport(id));
});

airportRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const repo = new Repository(c.env.DB);
  await repo.deleteAirport(id);
  return c.json({ deleted: true });
});

airportRoutes.post("/:id/sync", async (c) => {
  const id = c.req.param("id");
  const res = await syncAirportById(c.env.DB, id, "manual");
  return c.json(res, res.ok ? 200 : 502);
});

airportRoutes.post("/:id/snapshot", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = snapshotSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "快照内容不能为空" }, 400);
  }

  const repo = new Repository(c.env.DB);
  const existing = await repo.getAirport(id);
  if (!existing) return c.json({ error: "机场不存在" }, 404);

  if (parsed.data.userinfo_header !== undefined) {
    await c.env.DB.prepare("UPDATE airports SET userinfo_header = ? WHERE id = ?")
      .bind(parsed.data.userinfo_header.trim(), id)
      .run();
  }

  const res = await syncAirportById(c.env.DB, id, "snapshot", parsed.data.raw_content);
  return c.json(res, res.ok ? 200 : 400);
});

airportRoutes.post("/convert", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = convertSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "转码参数无效", details: parsed.error.issues }, 400);
  }
  const d = parsed.data;
  if (!d.url?.trim() && !d.raw_content?.trim()) {
    return c.json({ error: "请提供订阅 URL 或粘贴待转码文本" }, 400);
  }

  let rawContent = d.raw_content?.trim() || "";
  let userinfoHeader = "";

  if (d.url?.trim()) {
    try {
      const res = await fetchBoundedText(d.url.trim(), d.user_agent || DEFAULT_AIRPORT_UA);
      rawContent = res.text;
      userinfoHeader =
        res.headers.get("Subscription-Userinfo") ||
        res.headers.get("subscription-userinfo") ||
        "";
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "上游拉取失败" },
        502
      );
    }
  }

  const parsedResult = parseAndCleanAirportContent(rawContent, {
    excludeRegex: d.exclude_regex,
  });
  const convertedText = convertNodesToFormat(parsedResult.nodes, d.target_format);

  return c.json({
    detected_format: parsedResult.detectedFormat,
    raw_count: parsedResult.rawCount,
    node_count: parsedResult.nodes.length,
    userinfo_header: userinfoHeader,
    nodes: parsedResult.nodes,
    converted_text: convertedText,
    warnings: parsedResult.warnings,
  });
});
