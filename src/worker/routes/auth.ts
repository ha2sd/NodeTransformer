import { Hono } from "hono";
import { z } from "zod";
import {
  type AppBindings,
  checkLoginRateLimit,
  clearLoginRateLimit,
  isAdminPasswordConfigured,
  issueAdminToken,
  recordLoginFailure,
  requireAdminAuth,
  verifyAdminPassword,
} from "../security/auth";

const loginSchema = z.object({
  password: z.string().min(1),
});

export const authRoutes = new Hono<AppBindings>();

authRoutes.post("/login", async (c) => {
  const ip =
    c.req.header("CF-Connecting-IP") ||
    c.req.header("X-Forwarded-For") ||
    "127.0.0.1";

  const rate = await checkLoginRateLimit(c.env.DB, ip);
  if (!rate.allowed) {
    return c.json(
      { error: `登录失败次数过多，请在 ${rate.retryAfterSec} 秒后重试` },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "请输入密码" }, 400);
  }

  if (!isAdminPasswordConfigured(c.env)) {
    return c.json(
      {
        error:
          "尚未配置管理员密码：请在 Cloudflare Worker「设置 -> 变量和机密」中添加 ADMIN_PASSWORD",
      },
      503
    );
  }

  const ok = await verifyAdminPassword(parsed.data.password, c.env);
  if (!ok) {
    await recordLoginFailure(c.env.DB, ip);
    return c.json({ error: "密码错误" }, 401);
  }

  await clearLoginRateLimit(c.env.DB, ip);
  const token = await issueAdminToken(c.env);
  return c.json({ token });
});

authRoutes.get("/me", requireAdminAuth, (c) => {
  return c.json({ authenticated: true, role: "admin" });
});
