import { Hono } from "hono";
import { z } from "zod";
import { Repository } from "../db/repositories";
import { sanitizeNodeName } from "../engine/uri-parser";
import { type AppBindings, requireAdminAuth } from "../security/auth";

const frontGroupSchema = z.object({
  name: z.string().min(1).max(120),
  group_type: z.enum(["select", "url-test", "fallback"]).default("select"),
  filter_regex: z.string().max(1000).default(""),
  airport_ids: z.array(z.string()).nullable().optional(),
  test_url: z.string().max(512).default("http://www.gstatic.com/generate_204"),
  test_interval: z.number().int().min(30).max(86400).default(300),
  tolerance: z.number().int().min(0).max(5000).default(50),
  sort_order: z.number().int().default(0),
  enabled: z.boolean().default(true),
});

export const frontGroupRoutes = new Hono<AppBindings>();
frontGroupRoutes.use("*", requireAdminAuth);

frontGroupRoutes.get("/", async (c) => {
  const repo = new Repository(c.env.DB);
  return c.json(await repo.listFrontGroups());
});

frontGroupRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = frontGroupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "前置组参数无效", details: parsed.error.issues }, 400);
  }
  const d = parsed.data;
  const repo = new Repository(c.env.DB);
  const id = crypto.randomUUID();
  await repo.createFrontGroup({
    id,
    name: sanitizeNodeName(d.name, "前置组"),
    group_type: d.group_type,
    filter_regex: d.filter_regex,
    airport_ids_json: d.airport_ids ? JSON.stringify(d.airport_ids) : null,
    test_url: d.test_url,
    test_interval: d.test_interval,
    tolerance: d.tolerance,
    sort_order: d.sort_order,
    enabled: d.enabled ? 1 : 0,
  });
  return c.json(await repo.getFrontGroup(id), 201);
});

frontGroupRoutes.put("/:id", async (c) => {
  const id = c.req.param("id");
  const repo = new Repository(c.env.DB);
  const existing = await repo.getFrontGroup(id);
  if (!existing) return c.json({ error: "前置组不存在" }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = frontGroupSchema.partial().safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "前置组参数无效", details: parsed.error.issues }, 400);
  }
  const d = parsed.data;

  await repo.updateFrontGroup(id, {
    name: d.name ? sanitizeNodeName(d.name, existing.name) : undefined,
    group_type: d.group_type,
    filter_regex: d.filter_regex,
    airport_ids_json:
      d.airport_ids === undefined ? undefined : d.airport_ids ? JSON.stringify(d.airport_ids) : null,
    test_url: d.test_url,
    test_interval: d.test_interval,
    tolerance: d.tolerance,
    sort_order: d.sort_order,
    enabled: d.enabled === undefined ? undefined : d.enabled ? 1 : 0,
  });
  return c.json(await repo.getFrontGroup(id));
});

frontGroupRoutes.delete("/:id", async (c) => {
  const repo = new Repository(c.env.DB);
  await repo.deleteFrontGroup(c.req.param("id"));
  return c.json({ deleted: true });
});
