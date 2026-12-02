import { Hono } from "hono";
import { z } from "zod";
import { DEFAULT_LANDING_GROUP_NAME } from "../../shared/defaults";
import { Repository } from "../db/repositories";
import { sanitizeNodeName } from "../engine/uri-parser";
import { type AppBindings, requireAdminAuth } from "../security/auth";

const chainSchema = z.object({
  chain_name: z.string().min(1).max(120),
  front_source_type: z.enum(["front_group", "existing_group"]).default("front_group"),
  front_group_id: z.string().nullable().optional(),
  existing_group_name: z.string().max(120).default(""),
  landing_node_id: z.string().min(1),
  landing_group_name: z.string().min(1).max(120).default(DEFAULT_LANDING_GROUP_NAME),
  target_group_regex: z.string().max(1000).default(""),
  sort_order: z.number().int().default(0),
  enabled: z.boolean().default(true),
});

export const chainRoutes = new Hono<AppBindings>();
chainRoutes.use("*", requireAdminAuth);

chainRoutes.get("/", async (c) => {
  const repo = new Repository(c.env.DB);
  return c.json(await repo.listChains());
});

chainRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = chainSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "链式规则参数无效", details: parsed.error.issues }, 400);
  }
  const d = parsed.data;
  const repo = new Repository(c.env.DB);
  const landing = await repo.getLandingNode(d.landing_node_id);
  if (!landing) return c.json({ error: "关联的落地机不存在" }, 400);

  const id = crypto.randomUUID();
  try {
    await repo.createChain({
      id,
      chain_name: sanitizeNodeName(d.chain_name, "链式出口"),
      front_source_type: d.front_source_type,
      front_group_id: d.front_source_type === "front_group" ? d.front_group_id ?? null : null,
      existing_group_name: d.front_source_type === "existing_group" ? d.existing_group_name.trim() : "",
      landing_node_id: d.landing_node_id,
      landing_group_name: sanitizeNodeName(d.landing_group_name, DEFAULT_LANDING_GROUP_NAME),
      target_group_regex: d.target_group_regex,
      sort_order: d.sort_order,
      enabled: d.enabled ? 1 : 0,
    });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "链式名称可能重复" }, 409);
  }

  return c.json(await repo.getChain(id), 201);
});

chainRoutes.put("/:id", async (c) => {
  const id = c.req.param("id");
  const repo = new Repository(c.env.DB);
  const existing = await repo.getChain(id);
  if (!existing) return c.json({ error: "链式规则不存在" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = chainSchema.partial().safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "链式规则参数无效", details: parsed.error.issues }, 400);
  }
  const d = parsed.data;

  await repo.updateChain(id, {
    chain_name: d.chain_name ? sanitizeNodeName(d.chain_name, existing.chain_name) : undefined,
    front_source_type: d.front_source_type,
    front_group_id: d.front_group_id,
    existing_group_name: d.existing_group_name,
    landing_node_id: d.landing_node_id,
    landing_group_name: d.landing_group_name
      ? sanitizeNodeName(d.landing_group_name, DEFAULT_LANDING_GROUP_NAME)
      : undefined,
    target_group_regex: d.target_group_regex,
    sort_order: d.sort_order,
    enabled: d.enabled === undefined ? undefined : d.enabled ? 1 : 0,
  });

  return c.json(await repo.getChain(id));
});

chainRoutes.delete("/:id", async (c) => {
  const repo = new Repository(c.env.DB);
  await repo.deleteChain(c.req.param("id"));
  return c.json({ deleted: true });
});
