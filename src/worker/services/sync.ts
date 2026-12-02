import { Repository } from "../db/repositories";
import { parseAndCleanAirportContent } from "../engine/airport-parser";
import { sha256Hex } from "../security/crypto";
import { logJson, redactUrl, validateUpstreamUrl } from "../security/sanitize";

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB
export const DEFAULT_AIRPORT_UA = "clash-verge/v2.2.3";

export async function fetchBoundedText(
  rawUrl: string,
  userAgent: string,
  proxyPrefix = ""
): Promise<{ text: string; headers: Headers }> {
  validateUpstreamUrl(rawUrl);
  let targetUrl = rawUrl.trim();
  if (proxyPrefix.trim()) {
    validateUpstreamUrl(proxyPrefix.trim());
    targetUrl = `${proxyPrefix.trim().replace(/\/+$/, "")}/${targetUrl}`;
  }

  const response = await fetch(targetUrl, {
    headers: {
      "User-Agent": userAgent || DEFAULT_AIRPORT_UA,
      Accept: "*/*",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    if (response.status === 403 && response.headers.get("cf-mitigated")) {
      throw new Error(
        "HTTP 403（上游开启了 Cloudflare 防护质询，请更换机场备用订阅域名或使用「导入快照」）"
      );
    }
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  const contentLen = response.headers.get("Content-Length");
  if (contentLen && Number(contentLen) > MAX_RESPONSE_BYTES) {
    throw new Error(`上游响应体超过 ${MAX_RESPONSE_BYTES} 字节限制`);
  }

  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) {
    throw new Error(`上游响应体超过 ${MAX_RESPONSE_BYTES} 字节限制`);
  }

  return { text, headers: response.headers };
}

export async function syncAirportById(
  db: D1Database,
  airportId: string,
  triggerType: "manual" | "cron" | "snapshot",
  snapshotText?: string
): Promise<{
  ok: boolean;
  rawCount: number;
  nodeCount: number;
  error?: string;
}> {
  const repo = new Repository(db);
  const airport = await repo.getAirport(airportId);
  if (!airport) {
    throw new Error("机场订阅不存在");
  }

  const start = Date.now();
  try {
    let rawContent = "";
    let userinfoHeader = airport.userinfo_header;
    let updateInterval = airport.update_interval;

    if (triggerType === "snapshot") {
      rawContent = snapshotText ?? "";
    } else {
      if (!airport.url.trim()) {
        throw new Error("未配置机场订阅 URL，请先填写 URL 或使用离线快照导入");
      }
      const res = await fetchBoundedText(
        airport.url,
        airport.user_agent,
        airport.proxy_prefix
      );
      rawContent = res.text;
      const ui = res.headers.get("Subscription-Userinfo") || res.headers.get("subscription-userinfo");
      if (ui) userinfoHeader = ui;
      const pui =
        res.headers.get("Profile-Update-Interval") || res.headers.get("profile-update-interval");
      if (pui && Number.isFinite(Number(pui))) {
        updateInterval = Number(pui);
      }
    }

    let parsed = parseAndCleanAirportContent(rawContent, {
      excludeRegex: airport.exclude_regex,
      includeRegex: airport.include_regex,
      namePrefix: airport.name_prefix,
    });

    if (
      triggerType !== "snapshot" &&
      parsed.nodes.length === 0 &&
      airport.user_agent.trim() !== DEFAULT_AIRPORT_UA
    ) {
      const retryRes = await fetchBoundedText(
        airport.url,
        DEFAULT_AIRPORT_UA,
        airport.proxy_prefix
      );
      const retryParsed = parseAndCleanAirportContent(retryRes.text, {
        excludeRegex: airport.exclude_regex,
        includeRegex: airport.include_regex,
        namePrefix: airport.name_prefix,
      });
      if (retryParsed.nodes.length > 0) {
        rawContent = retryRes.text;
        parsed = retryParsed;
        const ui =
          retryRes.headers.get("Subscription-Userinfo") ||
          retryRes.headers.get("subscription-userinfo");
        if (ui) userinfoHeader = ui;
        const pui =
          retryRes.headers.get("Profile-Update-Interval") ||
          retryRes.headers.get("profile-update-interval");
        if (pui && Number.isFinite(Number(pui))) {
          updateInterval = Number(pui);
        }
      }
    }

    const contentHash = await sha256Hex(rawContent);
    await repo.updateAirportSyncSuccess(airport.id, {
      rawNodeCount: parsed.rawCount,
      nodeCount: parsed.nodes.length,
      userinfoHeader,
      updateInterval,
      rawContent,
      parsedNodes: parsed.nodes,
      contentHash,
    });

    const duration = Date.now() - start;
    await repo.addSyncLog({
      id: crypto.randomUUID(),
      trigger_type: triggerType,
      entity_type: "airport",
      entity_id: airport.id,
      entity_name: airport.name,
      status: "success",
      message: `格式=${parsed.detectedFormat}, 原始=${parsed.rawCount}, 清洗后=${parsed.nodes.length}`,
      duration_ms: duration,
    });

    logJson("info", "airport sync succeeded", {
      airportId: airport.id,
      url: airport.url ? redactUrl(airport.url) : "snapshot",
      rawCount: parsed.rawCount,
      nodeCount: parsed.nodes.length,
      durationMs: duration,
    });

    return { ok: true, rawCount: parsed.rawCount, nodeCount: parsed.nodes.length };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const duration = Date.now() - start;
    await repo.updateAirportSyncError(airport.id, errorMsg);
    await repo.addSyncLog({
      id: crypto.randomUUID(),
      trigger_type: triggerType,
      entity_type: "airport",
      entity_id: airport.id,
      entity_name: airport.name,
      status: "error",
      message: `${errorMsg}（已保留本地缓存兜底）`,
      duration_ms: duration,
    });
    logJson("error", "airport sync failed", {
      airportId: airport.id,
      url: airport.url ? redactUrl(airport.url) : "snapshot",
      error: errorMsg,
    });
    return { ok: false, rawCount: airport.raw_node_count, nodeCount: airport.node_count, error: errorMsg };
  }
}

export async function syncBaseById(
  db: D1Database,
  baseId: string,
  triggerType: "manual" | "cron"
): Promise<{ ok: boolean; error?: string }> {
  const repo = new Repository(db);
  const base = await repo.getBaseConfig(baseId);
  if (!base) {
    throw new Error("基座配置不存在");
  }
  if (base.source_type === "inline") {
    return { ok: true };
  }

  const start = Date.now();
  try {
    if (!base.url.trim()) {
      throw new Error("远程基座未配置 URL");
    }
    const res = await fetchBoundedText(base.url, "NodeTransformer/1.0");
    const contentHash = await sha256Hex(res.text);
    await repo.updateBaseSyncSuccess(base.id, res.text, contentHash);
    const duration = Date.now() - start;

    await repo.addSyncLog({
      id: crypto.randomUUID(),
      trigger_type: triggerType,
      entity_type: "base",
      entity_id: base.id,
      entity_name: base.name,
      status: "success",
      message: `同步成功 (${res.text.length} 字符)`,
      duration_ms: duration,
    });

    return { ok: true };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const duration = Date.now() - start;
    await repo.updateBaseSyncError(base.id, errorMsg);
    await repo.addSyncLog({
      id: crypto.randomUUID(),
      trigger_type: triggerType,
      entity_type: "base",
      entity_id: base.id,
      entity_name: base.name,
      status: "error",
      message: `${errorMsg}（已保留本地缓存兜底）`,
      duration_ms: duration,
    });
    logJson("error", "base config sync failed", {
      baseId: base.id,
      url: redactUrl(base.url),
      error: errorMsg,
    });
    return { ok: false, error: errorMsg };
  }
}

export async function syncAllEnabled(
  db: D1Database,
  triggerType: "manual" | "cron"
): Promise<{ airports: number; bases: number; failures: number }> {
  const repo = new Repository(db);
  const [airports, bases] = await Promise.all([repo.listAirports(), repo.listBaseConfigs()]);

  let failures = 0;
  const activeAirports = airports.filter((a) => a.enabled === 1 && a.url.trim() !== "");
  const remoteBases = bases.filter((b) => b.source_type === "remote" && b.url.trim() !== "");

  for (const a of activeAirports) {
    const res = await syncAirportById(db, a.id, triggerType);
    if (!res.ok) failures++;
  }
  for (const b of remoteBases) {
    const res = await syncBaseById(db, b.id, triggerType);
    if (!res.ok) failures++;
  }

  return {
    airports: activeAirports.length,
    bases: remoteBases.length,
    failures,
  };
}
