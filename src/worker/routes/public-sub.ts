import { Hono } from "hono";
import { Repository } from "../db/repositories";
import { renderAirportNodesForLoon, runConfigPipeline } from "../engine/pipeline";
import { resolveSubscriptionHeaders } from "../engine/userinfo";
import type { AppBindings } from "../security/auth";
import { timingSafeEqualString } from "../security/crypto";

export const publicSubRoutes = new Hono<AppBindings>();

function detectTarget(
  explicit: string | undefined,
  userAgent: string | undefined
): "loon" | "mihomo" {
  const t = (explicit || "").toLowerCase();
  if (t === "loon") return "loon";
  if (t === "mihomo" || t === "clash") return "mihomo";

  const ua = (userAgent || "").toLowerCase();
  if (ua.includes("loon")) return "loon";
  if (
    ua.includes("clash") ||
    ua.includes("mihomo") ||
    ua.includes("stash") ||
    ua.includes("verge") ||
    ua.includes("flclash")
  ) {
    return "mihomo";
  }
  return "loon";
}

function buildSecurityHeaders(extra: Record<string, string>): HeadersInit {
  return {
    "Cache-Control": "no-store, private",
    "X-Content-Type-Options": "nosniff",
    ...extra,
  };
}

publicSubRoutes.get("/:token/nodes", async (c) => {
  const token = c.req.param("token");
  const repo = new Repository(c.env.DB);
  const settings = await repo.getSubscriptionSettings();
  if (!settings || !(await timingSafeEqualString(token, settings.token))) {
    return c.text("Invalid subscription token", 403);
  }

  const snapshots = await repo.getEnabledAirportSnapshots();
  const body = renderAirportNodesForLoon(
    snapshots.map((s) => ({
      airportId: s.airport.id,
      rawCount: s.airport.raw_node_count,
      nodes: s.nodes,
    }))
  );

  const subHeaders = resolveSubscriptionHeaders(
    snapshots.map((s) => s.airport),
    settings.userinfo_mode
  );

  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
  };
  if (subHeaders.userinfo) {
    headers["Subscription-Userinfo"] = subHeaders.userinfo;
  }
  if (subHeaders.updateInterval) {
    headers["Profile-Update-Interval"] = subHeaders.updateInterval;
  }

  return new Response(body, {
    status: 200,
    headers: buildSecurityHeaders(headers),
  });
});

publicSubRoutes.get("/:token", async (c) => {
  const token = c.req.param("token");
  const repo = new Repository(c.env.DB);
  const settings = await repo.getSubscriptionSettings();
  if (!settings || !(await timingSafeEqualString(token, settings.token))) {
    return c.text("Invalid subscription token", 403);
  }

  const target = detectTarget(c.req.query("target"), c.req.header("User-Agent"));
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
    return c.text(
      "Active Loon base config is not synced yet. Please sync base config in admin console.",
      503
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

  const subHeaders = resolveSubscriptionHeaders(
    snapshots.map((s) => s.airport),
    settings.userinfo_mode
  );

  const headers: Record<string, string> = {
    "Content-Type":
      target === "mihomo"
        ? "application/yaml; charset=utf-8"
        : "text/plain; charset=utf-8",
    "Content-Disposition": `inline; filename="${target === "mihomo" ? "mihomo.yaml" : "loon.lcf"}"`,
  };
  if (subHeaders.userinfo) {
    headers["Subscription-Userinfo"] = subHeaders.userinfo;
  }
  if (subHeaders.updateInterval) {
    headers["Profile-Update-Interval"] = subHeaders.updateInterval;
  }

  return new Response(output.content, {
    status: 200,
    headers: buildSecurityHeaders(headers),
  });
});
