import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type {
  LandingGroupSummary,
  LandingNodeRecord,
  StandardNode,
} from "../../shared/types";
import { compileFlexibleRegex } from "./airport-parser";
import { buildLandingGroups, type ResolvedChainInput, type ResolvedFrontGroupInput } from "./loon-merger";
import { serializeNodeToMihomo } from "./mihomo-serializer";

export interface MihomoMergeInput {
  baseContent: string;
  airportNodes: StandardNode[];
  landingNodes: Array<{ record: LandingNodeRecord; node: StandardNode }>;
  frontGroups: ResolvedFrontGroupInput[];
  chains: ResolvedChainInput[];
  placeholderCleanupRegex?: string;
}

export interface MihomoMergeOutput {
  content: string;
  landingGroups: LandingGroupSummary[];
  warnings: string[];
}

function isAcl4ssrIni(text: string): boolean {
  return /(^|\n)\s*(custom_proxy_group|ruleset)\s*=/m.test(text);
}

function deriveProviderKey(url: string, used: Set<string>): string {
  const filePart = url.split("/").pop()?.split("?")[0] || "RuleSet";
  const base = filePart.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]/g, "_") || "RuleSet";
  let key = base;
  let idx = 2;
  while (used.has(key)) {
    key = `${base}_${idx++}`;
  }
  used.add(key);
  return key;
}

export function compileAcl4ssrIniToMihomoDoc(iniText: string): Record<string, unknown> {
  const ruleProviders: Record<string, Record<string, unknown>> = {};
  const usedProviderKeys = new Set<string>();
  const urlToKey = new Map<string, string>();
  const rules: string[] = [];
  const proxyGroups: Array<Record<string, unknown>> = [];

  for (const rawLine of iniText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(";") || line.startsWith("#") || line.startsWith("[")) {
      continue;
    }

    if (line.startsWith("ruleset=")) {
      const rest = line.slice("ruleset=".length);
      const commaIdx = rest.indexOf(",");
      if (commaIdx <= 0) continue;
      const policy = rest.slice(0, commaIdx).trim();
      const target = rest.slice(commaIdx + 1).trim();
      if (!policy || !target) continue;

      if (target.startsWith("[]")) {
        const inlineRule = target.slice(2).trim();
        if (inlineRule.toUpperCase() === "FINAL") {
          rules.push(`MATCH,${policy}`);
        } else {
          rules.push(`${inlineRule},${policy}`);
        }
      } else if (/^https?:\/\//i.test(target)) {
        let key = urlToKey.get(target);
        if (!key) {
          key = deriveProviderKey(target, usedProviderKeys);
          urlToKey.set(target, key);
          ruleProviders[key] = {
            type: "http",
            behavior: "classical",
            format: "text",
            url: target,
            path: `./ruleset/${key}.list`,
            interval: 86400,
          };
        }
        rules.push(`RULE-SET,${key},${policy}`);
      }
      continue;
    }

    if (line.startsWith("custom_proxy_group=")) {
      const rest = line.slice("custom_proxy_group=".length);
      const parts = rest.split("`");
      if (parts.length < 2) continue;

      const name = parts[0].trim();
      const type = parts[1].trim() || "select";
      const staticProxies: string[] = [];
      let filterPattern = "";
      let includeAll = false;
      let testUrl: string | undefined;
      let interval: number | undefined;
      let tolerance: number | undefined;

      for (let i = 2; i < parts.length; i++) {
        const token = parts[i].trim();
        if (!token) continue;

        if (token.startsWith("[]")) {
          const ref = token.slice(2).trim();
          if (ref) staticProxies.push(ref);
        } else if (/^https?:\/\//i.test(token)) {
          testUrl = token;
        } else if (/^\d+,(?:\d*),?(?:\d*)$/.test(token)) {
          const nums = token.split(",");
          const iv = Number(nums[0]);
          const tol = Number(nums[2]);
          if (Number.isFinite(iv) && iv > 0) interval = iv;
          if (Number.isFinite(tol) && tol > 0) tolerance = tol;
        } else if (token === ".*") {
          includeAll = true;
        } else if (!filterPattern) {
          filterPattern = token;
        }
      }

      const grp: Record<string, unknown> = {
        name,
        type,
        proxies: staticProxies,
      };
      if (includeAll) grp["include-all"] = true;
      if (filterPattern) grp.filter = filterPattern;
      if (type === "url-test" || type === "fallback") {
        grp.url = testUrl || "http://www.gstatic.com/generate_204";
        grp.interval = interval ?? 300;
        if (type === "url-test") {
          grp.tolerance = tolerance ?? 50;
        }
      }
      proxyGroups.push(grp);
    }
  }

  return {
    "mixed-port": 7890,
    "allow-lan": false,
    mode: "rule",
    "log-level": "info",
    "unified-delay": true,
    "tcp-concurrent": true,
    "geodata-mode": true,
    "find-process-mode": "strict",
    dns: {
      enable: true,
      ipv6: false,
      "enhanced-mode": "fake-ip",
      "fake-ip-range": "198.18.0.1/16",
      nameserver: ["223.5.5.5", "119.29.29.29"],
    },
    proxies: [],
    "rule-providers": ruleProviders,
    "proxy-groups": proxyGroups,
    rules,
  };
}

export function mergeMihomoConfig(input: MihomoMergeInput): MihomoMergeOutput {
  const warnings: string[] = [];
  const doc: Record<string, unknown> = isAcl4ssrIni(input.baseContent)
    ? compileAcl4ssrIniToMihomoDoc(input.baseContent)
    : (parseYaml(input.baseContent) as Record<string, unknown> | null) || {};

  let placeholderRe: RegExp | null = null;
  if (input.placeholderCleanupRegex?.trim()) {
    try {
      placeholderRe = compileFlexibleRegex(input.placeholderCleanupRegex.trim());
    } catch {
      warnings.push(`无效的占位符清理正则: ${input.placeholderCleanupRegex}`);
    }
  }

  const existingProxies = Array.isArray(doc.proxies)
    ? (doc.proxies as Array<Record<string, unknown>>)
    : [];
  const existingGroups = Array.isArray(doc["proxy-groups"])
    ? (doc["proxy-groups"] as Array<Record<string, unknown>>)
    : [];

  const proxiesMap = new Map<string, Record<string, unknown>>();
  for (const p of existingProxies) {
    if (p && typeof p === "object" && typeof p.name === "string") {
      proxiesMap.set(p.name, p);
    }
  }

  // 1. Add cleaned airport nodes
  for (const node of input.airportNodes) {
    if (!proxiesMap.has(node.name)) {
      proxiesMap.set(node.name, serializeNodeToMihomo(node));
    }
  }

  // 2. Add landing nodes (direct) and cloned dialer-proxy nodes for each chain
  const chainNames = new Set(input.chains.map((c) => c.rule.chain_name));
  for (const item of input.landingNodes) {
    if (!chainNames.has(item.node.name)) {
      proxiesMap.set(item.node.name, serializeNodeToMihomo(item.node));
    }
  }

  for (const c of input.chains) {
    const forceUdp =
      c.landingNode.protocol === "hysteria2" || c.landingNode.protocol === "wireguard";
    const cloned = serializeNodeToMihomo(c.landingNode, {
      overrideName: c.rule.chain_name,
      dialerProxy: c.entryGroupName,
      forceUdp,
    });
    proxiesMap.set(c.rule.chain_name, cloned);
  }

  doc.proxies = Array.from(proxiesMap.values());

  // 3. Build front groups
  const frontGroupNames = new Set(input.frontGroups.map((fg) => fg.group.name));
  const generatedFrontGroups: Array<Record<string, unknown>> = input.frontGroups.map((fg) => {
    const nodeNames = fg.matchedNodes.map((n) => n.name);
    if (nodeNames.length === 0) {
      warnings.push(`前置策略组「${fg.group.name}」未匹配到任何机场节点，已回退为 DIRECT`);
    }
    const obj: Record<string, unknown> = {
      name: fg.group.name,
      type: fg.group.group_type,
      proxies: nodeNames.length > 0 ? nodeNames : ["DIRECT"],
    };
    if (fg.group.group_type === "url-test" || fg.group.group_type === "fallback") {
      obj.url = fg.group.test_url || "http://www.gstatic.com/generate_204";
      obj.interval = fg.group.test_interval || 300;
      if (fg.group.group_type === "url-test") {
        obj.tolerance = fg.group.tolerance ?? 50;
      }
    }
    return obj;
  });

  // 4. Merge into existing groups (if same name) or create new landing groups, and expand filter / include-all
  const landingGroups = buildLandingGroups(input.chains);
  const landingGroupMap = new Map(landingGroups.map((g) => [g.group_name, g.members]));
  const mergedLandingGroupNames = new Set<string>();

  const updatedBaseGroups: Array<Record<string, unknown>> = [];
  for (const grp of existingGroups) {
    if (!grp || typeof grp !== "object" || typeof grp.name !== "string") continue;
    if (frontGroupNames.has(grp.name)) continue;

    let members = Array.isArray(grp.proxies) ? grp.proxies.map(String) : [];
    if (placeholderRe) {
      members = members.filter((m) => !placeholderRe!.test(m));
    }

    const includeAll = Boolean(grp["include-all"] || grp["include-all-proxies"]);
    const filterStr = typeof grp.filter === "string" ? grp.filter.trim() : "";
    const excludeStr = typeof grp["exclude-filter"] === "string" ? grp["exclude-filter"].trim() : "";

    if (includeAll || filterStr) {
      let filterRe: RegExp | null = null;
      let excludeRe: RegExp | null = null;
      if (filterStr) {
        try {
          filterRe = compileFlexibleRegex(filterStr);
        } catch {
          warnings.push(`策略组「${grp.name}」的 filter 正则无效: ${filterStr}`);
        }
      }
      if (excludeStr) {
        try {
          excludeRe = compileFlexibleRegex(excludeStr);
        } catch {
          warnings.push(`策略组「${grp.name}」的 exclude-filter 正则无效: ${excludeStr}`);
        }
      }

      const matchedAirportNames = input.airportNodes
        .filter((n) => {
          if (excludeRe && excludeRe.test(n.name)) return false;
          if (filterRe) return filterRe.test(n.name);
          return includeAll;
        })
        .map((n) => n.name);

      members = [...members, ...matchedAirportNames];
    }

    const prependMembers = landingGroupMap.get(grp.name) ?? [];
    if (prependMembers.length > 0) {
      mergedLandingGroupNames.add(grp.name);
    }

    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const m of [...prependMembers, ...members]) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      deduped.push(m);
    }

    const cleanedGrp: Record<string, unknown> = { ...grp };
    delete cleanedGrp["include-all"];
    delete cleanedGrp["include-all-proxies"];
    delete cleanedGrp.filter;
    delete cleanedGrp["exclude-filter"];
    cleanedGrp.proxies = deduped.length > 0 ? deduped : ["DIRECT"];

    updatedBaseGroups.push(cleanedGrp);
  }

  const generatedLandingGroups: Array<Record<string, unknown>> = landingGroups
    .filter((g) => !mergedLandingGroupNames.has(g.group_name))
    .map((g) => ({
      name: g.group_name,
      type: "select",
      proxies: g.members,
    }));

  doc["proxy-groups"] = [...generatedLandingGroups, ...generatedFrontGroups, ...updatedBaseGroups];

  return {
    content: stringifyYaml(doc, { lineWidth: 0 }),
    landingGroups,
    warnings,
  };
}
