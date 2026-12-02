import { Hono } from "hono";
import { z } from "zod";
import type { StandardNode } from "../../shared/types";
import { Repository } from "../db/repositories";
import { parseMultipleProxyUris, sanitizeNodeName } from "../engine/uri-parser";
import { type AppBindings, requireAdminAuth } from "../security/auth";

const landingSchema = z.object({
  name: z.string().min(1).max(120),
  protocol: z.enum(["vless", "trojan", "ss", "vmess", "socks5", "hysteria2", "wireguard", "anytls", "tuic"]),
  server: z.string().min(1).max(256),
  port: z.number().int().min(1).max(65535),
  config: z.record(z.string(), z.unknown()),
  raw_uri: z.string().max(4096).default(""),
  udp_enabled: z.boolean().default(true),
  enabled: z.boolean().default(true),
  notes: z.string().max(500).default(""),
});

const parseUriSchema = z.object({
  uri: z.string().min(1).max(16384),
});

export const landingNodeRoutes = new Hono<AppBindings>();
landingNodeRoutes.use("*", requireAdminAuth);

landingNodeRoutes.get("/", async (c) => {
  const repo = new Repository(c.env.DB);
  return c.json(await repo.listLandingNodes());
});

landingNodeRoutes.post("/parse-uri", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = parseUriSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "请粘贴代理节点 URI" }, 400);
  }
  const result = parseMultipleProxyUris(parsed.data.uri);
  return c.json(result);
});

landingNodeRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = landingSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "节点参数无效", details: parsed.error.issues }, 400);
  }

  const d = parsed.data;
  const cleanName = sanitizeNodeName(d.name, `${d.protocol}-${d.server}:${d.port}`);
  const fullConfig: StandardNode = {
    ...(d.config as unknown as StandardNode),
    name: cleanName,
    protocol: d.protocol,
    server: d.server.trim(),
    port: d.port,
    udp: d.udp_enabled,
  };

  const repo = new Repository(c.env.DB);
  const id = crypto.randomUUID();
  try {
    await repo.createLandingNode({
      id,
      name: cleanName,
      protocol: d.protocol,
      server: d.server.trim(),
      port: d.port,
      config_json: JSON.stringify(fullConfig),
      raw_uri: d.raw_uri,
      udp_enabled: d.udp_enabled ? 1 : 0,
      enabled: d.enabled ? 1 : 0,
      notes: d.notes,
    });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "节点创建失败（名称可能重复）" }, 409);
  }

  return c.json(await repo.getLandingNode(id), 201);
});

landingNodeRoutes.put("/:id", async (c) => {
  const id = c.req.param("id");
  const repo = new Repository(c.env.DB);
  const existing = await repo.getLandingNode(id);
  if (!existing) return c.json({ error: "落地机不存在" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = landingSchema.partial().safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "节点参数无效", details: parsed.error.issues }, 400);
  }
  const d = parsed.data;

  const currentCfg = JSON.parse(existing.config_json) as StandardNode;
  const nextName = d.name ? sanitizeNodeName(d.name, existing.name) : existing.name;
  const nextProtocol = d.protocol ?? existing.protocol;
  const nextServer = d.server?.trim() ?? existing.server;
  const nextPort = d.port ?? existing.port;
  const nextUdp = d.udp_enabled !== undefined ? d.udp_enabled : existing.udp_enabled === 1;

  const mergedConfig: StandardNode = {
    ...currentCfg,
    ...(d.config as Partial<StandardNode> | undefined),
    name: nextName,
    protocol: nextProtocol,
    server: nextServer,
    port: nextPort,
    udp: nextUdp,
  };

  await repo.updateLandingNode(id, {
    name: nextName,
    protocol: nextProtocol,
    server: nextServer,
    port: nextPort,
    config_json: JSON.stringify(mergedConfig),
    raw_uri: d.raw_uri,
    udp_enabled: nextUdp ? 1 : 0,
    enabled: d.enabled === undefined ? undefined : d.enabled ? 1 : 0,
    notes: d.notes,
  });

  return c.json(await repo.getLandingNode(id));
});

landingNodeRoutes.delete("/:id", async (c) => {
  const repo = new Repository(c.env.DB);
  await repo.deleteLandingNode(c.req.param("id"));
  return c.json({ deleted: true });
});
