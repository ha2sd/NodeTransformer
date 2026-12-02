const PRIVATE_HOST_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|0\.0\.0\.0|\[::1\]|\[fc[0-9a-f]{2}:.*\]|\[fd[0-9a-f]{2}:.*\])$/i;

export function validateUpstreamUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("URL 格式无效");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("仅允许 http:// 或 https:// 协议的上游 URL");
  }
  if (!parsed.hostname || PRIVATE_HOST_RE.test(parsed.hostname)) {
    throw new Error("禁止访问本地或内网保留地址");
  }
  return parsed;
}

export function redactUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.origin}${u.pathname}${u.search ? "?[REDACTED]" : ""}`;
  } catch {
    return "[INVALID_URL]";
  }
}

export function logJson(
  level: "info" | "warn" | "error",
  message: string,
  meta: Record<string, unknown> = {}
): void {
  const payload = JSON.stringify({
    level,
    message,
    ts: new Date().toISOString(),
    ...meta,
  });
  if (level === "error") {
    console.error(payload);
  } else {
    console.log(payload);
  }
}
