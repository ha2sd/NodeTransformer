import type { MiddlewareHandler } from "hono";
import { sign, verify } from "hono/jwt";
import { sha256Hex, timingSafeEqualString, verifyPasswordPbkdf2 } from "./crypto";

export interface AppBindings {
  Bindings: Env;
}

const MAX_ATTEMPTS = 10;
const WINDOW_SECONDS = 600;
const LOCK_SECONDS = 900;

export function isAdminPasswordConfigured(env: Env): boolean {
  const rawEnv = env as unknown as Record<string, string | undefined>;
  const passwordHash = rawEnv.ADMIN_PASSWORD_HASH?.trim();
  const plain = rawEnv.ADMIN_PASSWORD?.trim();
  return Boolean((passwordHash && passwordHash.startsWith("pbkdf2$")) || plain);
}

export async function getJwtSecret(env: Env): Promise<string> {
  const rawEnv = env as unknown as Record<string, string | undefined>;
  const secret = rawEnv.JWT_SECRET?.trim();
  if (secret) {
    return secret;
  }
  const passwordSeed = rawEnv.ADMIN_PASSWORD_HASH?.trim() || rawEnv.ADMIN_PASSWORD?.trim();
  if (passwordSeed) {
    return sha256Hex(`nt-jwt-signing-v1:${passwordSeed}`);
  }
  throw new Error("JWT_SECRET 或 ADMIN_PASSWORD 未配置");
}

export async function verifyAdminPassword(password: string, env: Env): Promise<boolean> {
  const rawEnv = env as unknown as Record<string, string | undefined>;
  const passwordHash = rawEnv.ADMIN_PASSWORD_HASH;
  if (passwordHash && passwordHash.startsWith("pbkdf2$")) {
    return verifyPasswordPbkdf2(password, passwordHash);
  }
  const plain = rawEnv.ADMIN_PASSWORD;
  if (!plain) {
    throw new Error("ADMIN_PASSWORD 或 ADMIN_PASSWORD_HASH 未配置");
  }
  return timingSafeEqualString(password, plain);
}

export async function issueAdminToken(env: Env): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    {
      sub: "admin",
      iat: now,
      exp: now + 7 * 24 * 3600,
    },
    await getJwtSecret(env),
    "HS256"
  );
}

export const requireAdminAuth: MiddlewareHandler<AppBindings> = async (c, next) => {
  const authHeader = c.req.header("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return c.json({ error: "未提供认证凭据" }, 401);
  }
  try {
    const payload = await verify(token, await getJwtSecret(c.env), "HS256");
    if (!payload || payload.sub !== "admin") {
      return c.json({ error: "无效的登录凭据" }, 401);
    }
  } catch {
    return c.json({ error: "登录已过期或凭据无效" }, 401);
  }
  await next();
};

export async function checkLoginRateLimit(
  db: D1Database,
  clientIp: string
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  const ipHash = await sha256Hex(clientIp || "unknown");
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare("SELECT attempts, window_start, locked_until FROM auth_rate_limits WHERE ip_hash = ?")
    .bind(ipHash)
    .first<{ attempts: number; window_start: number; locked_until: number }>();

  if (!row) return { allowed: true };
  if (row.locked_until > now) {
    return { allowed: false, retryAfterSec: row.locked_until - now };
  }
  return { allowed: true };
}

export async function recordLoginFailure(db: D1Database, clientIp: string): Promise<void> {
  const ipHash = await sha256Hex(clientIp || "unknown");
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare("SELECT attempts, window_start, locked_until FROM auth_rate_limits WHERE ip_hash = ?")
    .bind(ipHash)
    .first<{ attempts: number; window_start: number; locked_until: number }>();

  if (!row || now - row.window_start > WINDOW_SECONDS) {
    await db
      .prepare(
        `INSERT INTO auth_rate_limits (ip_hash, attempts, window_start, locked_until)
         VALUES (?, 1, ?, 0)
         ON CONFLICT(ip_hash) DO UPDATE SET attempts = 1, window_start = excluded.window_start, locked_until = 0`
      )
      .bind(ipHash, now)
      .run();
    return;
  }

  const nextAttempts = row.attempts + 1;
  const lockedUntil = nextAttempts >= MAX_ATTEMPTS ? now + LOCK_SECONDS : 0;
  await db
    .prepare("UPDATE auth_rate_limits SET attempts = ?, locked_until = ? WHERE ip_hash = ?")
    .bind(nextAttempts, lockedUntil, ipHash)
    .run();
}

export async function clearLoginRateLimit(db: D1Database, clientIp: string): Promise<void> {
  const ipHash = await sha256Hex(clientIp || "unknown");
  await db.prepare("DELETE FROM auth_rate_limits WHERE ip_hash = ?").bind(ipHash).run();
}
