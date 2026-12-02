import { DEFAULT_LANDING_GROUP_NAME } from "../../shared/defaults";
import type {
  ChainRuleRecord,
  FrontGroupRecord,
  LandingGroupSummary,
  LandingNodeRecord,
  StandardNode,
} from "../../shared/types";
import { compileFlexibleRegex } from "./airport-parser";
import { serializeNodeToLoon } from "./loon-serializer";

export interface LoonSection {
  rawHeader: string;
  key: string; // lowercased header name without brackets
  lines: string[];
}

export interface ParsedLoonConfig {
  eol: "\r\n" | "\n";
  preambleLines: string[];
  sections: LoonSection[];
}

export interface ResolvedChainInput {
  rule: ChainRuleRecord;
  entryGroupName: string;
  landingNode: StandardNode;
}

export interface ResolvedFrontGroupInput {
  group: FrontGroupRecord;
  matchedNodes: StandardNode[];
}

export interface LoonMergeInput {
  baseContent: string;
  mode: "hybrid" | "inline";
  airportNodes: StandardNode[];
  landingNodes: Array<{ record: LandingNodeRecord; node: StandardNode }>;
  frontGroups: ResolvedFrontGroupInput[];
  chains: ResolvedChainInput[];
  nodesSubUrl: string;
  placeholderCleanupRegex?: string;
  loonChainTemplate?: string;
}

export interface LoonMergeOutput {
  content: string;
  landingGroups: LandingGroupSummary[];
  warnings: string[];
}

export function buildLandingGroups(chains: ResolvedChainInput[]): LandingGroupSummary[] {
  const groupMap = new Map<string, string[]>();
  for (const c of chains) {
    const groupName = c.rule.landing_group_name?.trim() || DEFAULT_LANDING_GROUP_NAME;
    const list = groupMap.get(groupName) ?? [];
    if (!list.includes(c.rule.chain_name)) {
      list.push(c.rule.chain_name);
    }
    groupMap.set(groupName, list);
  }
  return Array.from(groupMap.entries()).map(([group_name, members]) => ({
    group_name,
    members,
  }));
}

const SECTION_HEADER_RE = /^\s*\[([^\]]+)\]\s*$/;

export function parseLoonSections(content: string): ParsedLoonConfig {
  const eol: "\r\n" | "\n" = content.includes("\r\n") ? "\r\n" : "\n";
  const allLines = content.split(/\r?\n/);
  const preambleLines: string[] = [];
  const sections: LoonSection[] = [];
  let current: LoonSection | null = null;

  for (const line of allLines) {
    const match = line.match(SECTION_HEADER_RE);
    if (match) {
      current = {
        rawHeader: line.trim(),
        key: match[1].trim().toLowerCase(),
        lines: [],
      };
      sections.push(current);
    } else if (current) {
      current.lines.push(line);
    } else {
      preambleLines.push(line);
    }
  }

  return { eol, preambleLines, sections };
}

export function renderLoonSections(parsed: ParsedLoonConfig): string {
  const out: string[] = [...parsed.preambleLines];
  for (const sec of parsed.sections) {
    out.push(sec.rawHeader, ...sec.lines);
  }
  return out.join(parsed.eol);
}

/**
 * Splits comma-separated arguments respecting double quotes.
 */
export function splitCsvRespectingQuotes(input: string): string[] {
  const items: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"' && input[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === "," && !inQuotes) {
      items.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim() !== "") {
    items.push(current.trim());
  }
  return items;
}

function trimTrailingBlankLines(lines: string[]): string[] {
  const copy = [...lines];
  while (copy.length > 0 && copy[copy.length - 1].trim() === "") {
    copy.pop();
  }
  return copy;
}

function buildFrontGroupLine(
  fg: ResolvedFrontGroupInput,
  mode: "hybrid" | "inline",
  filterNameMap: Map<string, string>,
  remoteSubAlias: string,
  warnings: string[]
): string {
  const g = fg.group;
  const parts: string[] = [g.group_type];

  if (mode === "hybrid") {
    const filterName = filterNameMap.get(g.id);
    parts.push(filterName || remoteSubAlias);
  } else {
    const names = fg.matchedNodes.map((n) => n.name);
    if (names.length === 0) {
      parts.push("DIRECT");
      warnings.push(`前置策略组「${g.name}」在内联模式下未匹配到任何机场节点，已回退为 DIRECT`);
    } else {
      parts.push(...names);
    }
  }

  if (g.group_type === "url-test" || g.group_type === "fallback") {
    parts.push(`url=${g.test_url || "http://www.gstatic.com/generate_204"}`);
    parts.push(`interval=${g.test_interval || 300}`);
    if (g.group_type === "url-test") {
      parts.push(`tolerance=${g.tolerance ?? 50}`);
    }
  }

  return `${g.name}=${parts.join(", ")}`;
}

function extractRemoteFilters(
  lines: string[],
  airportNodes: StandardNode[],
  warnings: string[]
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//") || trimmed.startsWith(";")) {
      continue;
    }
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const filterName = trimmed.slice(0, eqIdx).trim();
    const rhs = trimmed.slice(eqIdx + 1).trim();
    const filterKeyMatch = rhs.match(/FilterKey\s*=\s*"([^"]*)"/i);
    if (!filterKeyMatch) {
      map.set(filterName, []);
      continue;
    }
    const pattern = filterKeyMatch[1];
    try {
      const re = compileFlexibleRegex(pattern);
      const matched = airportNodes.filter((n) => re.test(n.name)).map((n) => n.name);
      map.set(filterName, matched);
    } catch {
      warnings.push(`[Remote Filter] 规则「${filterName}」正则无法编译，已跳过展开`);
      map.set(filterName, []);
    }
  }
  return map;
}

const KV_OPTION_RE = /^(img-url|url|interval|tolerance|timeout|hidden|update-interval|evaluate-before-use)\s*=/i;

export function mergeLoonConfig(input: LoonMergeInput): LoonMergeOutput {
  const parsed = parseLoonSections(input.baseContent);
  const warnings: string[] = [];
  const remoteSubAlias = "机场订阅";

  let placeholderRe: RegExp | null = null;
  if (input.placeholderCleanupRegex?.trim()) {
    try {
      placeholderRe = compileFlexibleRegex(input.placeholderCleanupRegex.trim());
    } catch {
      warnings.push(`无效的占位符清理正则: ${input.placeholderCleanupRegex}`);
    }
  }

  // Track which landing nodes are used in chains with UDP-dependent protocols
  const chainedLandingIds = new Set(input.chains.map((c) => c.rule.landing_node_id));

  // Build filterNameMap for frontGroups that have filter_regex in hybrid mode
  const frontFilterNameMap = new Map<string, string>();
  const extraFilterLines: string[] = [];
  input.frontGroups.forEach((fg, idx) => {
    if (fg.group.filter_regex.trim()) {
      const fname = `NT_FG_${idx + 1}`;
      frontFilterNameMap.set(fg.group.id, fname);
      const safeRegex = fg.group.filter_regex.trim().replace(/"/g, '\\"');
      extraFilterLines.push(`${fname}=NameRegex, FilterKey="${safeRegex}"`);
    }
  });

  // Ensure target sections exist in predictable order
  const ensureSection = (key: string, rawHeader: string, beforeKey?: string): LoonSection => {
    const existing = parsed.sections.find((s) => s.key === key);
    if (existing) return existing;
    const created: LoonSection = { rawHeader, key, lines: [] };
    if (beforeKey) {
      const idx = parsed.sections.findIndex((s) => s.key === beforeKey);
      if (idx !== -1) {
        parsed.sections.splice(idx, 0, created);
        return created;
      }
    }
    parsed.sections.push(created);
    return created;
  };

  const proxySection = ensureSection("proxy", "[Proxy]", "remote proxy");
  const remoteProxySection = ensureSection("remote proxy", "[Remote Proxy]", "remote filter");
  const remoteFilterSection = ensureSection("remote filter", "[Remote Filter]", "proxy group");
  const proxyChainSection = ensureSection("proxy chain", "[Proxy Chain]", "proxy group");
  const proxyGroupSection = ensureSection("proxy group", "[Proxy Group]", "rule");

  // Pre-compute inline filter expansion map before mutating [Remote Filter]
  const inlineFilterMap =
    input.mode === "inline"
      ? extractRemoteFilters(remoteFilterSection.lines, input.airportNodes, warnings)
      : new Map<string, string[]>();

  // 1. [Proxy]
  const existingProxyLines = trimTrailingBlankLines(proxySection.lines);
  const injectedProxyLines: string[] = [];
  if (input.mode === "inline") {
    for (const node of input.airportNodes) {
      injectedProxyLines.push(serializeNodeToLoon(node));
    }
  }
  for (const item of input.landingNodes) {
    const forceUdp =
      chainedLandingIds.has(item.record.id) &&
      (item.node.protocol === "hysteria2" || item.node.protocol === "wireguard");
    injectedProxyLines.push(serializeNodeToLoon(item.node, { forceUdp }));
  }
  proxySection.lines = [...existingProxyLines, ...injectedProxyLines, ""];

  // 2. [Remote Proxy]
  if (input.mode === "hybrid") {
    const keptRemote = trimTrailingBlankLines(remoteProxySection.lines).filter((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) return true;
      const eq = trimmed.indexOf("=");
      const lhs = eq > 0 ? trimmed.slice(0, eq).trim() : trimmed;
      if (lhs === remoteSubAlias) return false;
      if (placeholderRe && placeholderRe.test(trimmed)) return false;
      return true;
    });
    const remoteLine = `${remoteSubAlias}=${input.nodesSubUrl}, udp=true, fast-open=false, skip-cert-verify=false, enabled=true`;
    remoteProxySection.lines = [...keptRemote, remoteLine, ""];
  } else {
    // Inline mode: remove remote subscription lines to avoid duplicate/placeholder pulls
    const commentsOnly = remoteProxySection.lines.filter((line) => {
      const trimmed = line.trim();
      return trimmed.startsWith("#") || trimmed.startsWith("//");
    });
    remoteProxySection.lines = [...commentsOnly, ""];
  }

  // 3. [Remote Filter]
  if (input.mode === "hybrid") {
    const baseFilters = trimTrailingBlankLines(remoteFilterSection.lines).filter((line) => {
      const eq = line.indexOf("=");
      if (eq <= 0) return true;
      return !line.slice(0, eq).trim().startsWith("NT_FG_");
    });
    remoteFilterSection.lines = [...baseFilters, ...extraFilterLines, ""];
  } else {
    const commentsOnly = remoteFilterSection.lines.filter((line) => {
      const trimmed = line.trim();
      return trimmed.startsWith("#") || trimmed.startsWith("//");
    });
    remoteFilterSection.lines = [...commentsOnly, ""];
  }

  // 4. [Proxy Chain]
  const template = input.loonChainTemplate?.trim() || "{chain} = {entry}, {landing}";
  const chainLines = input.chains.map((c) =>
    template
      .replace(/\{chain\}/g, c.rule.chain_name)
      .replace(/\{entry\}/g, c.entryGroupName)
      .replace(/\{landing\}/g, c.landingNode.name)
  );
  const existingChainLines = trimTrailingBlankLines(proxyChainSection.lines).filter((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) return true;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) return true;
    const lhs = trimmed.slice(0, eq).trim();
    return !input.chains.some((c) => c.rule.chain_name === lhs);
  });
  proxyChainSection.lines = [...existingChainLines, ...chainLines, ""];

  // 5. [Proxy Group]
  const landingGroups = buildLandingGroups(input.chains);
  const landingGroupMap = new Map(landingGroups.map((g) => [g.group_name, g.members]));
  const mergedLandingGroupNames = new Set<string>();
  const frontGroupNames = new Set(input.frontGroups.map((fg) => fg.group.name));
  const rewrittenGroupLines: string[] = [];

  for (const line of trimTrailingBlankLines(proxyGroupSection.lines)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//") || trimmed.startsWith(";")) {
      rewrittenGroupLines.push(line);
      continue;
    }

    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) {
      rewrittenGroupLines.push(line);
      continue;
    }

    const groupName = trimmed.slice(0, eqIdx).trim();
    // Skip old generated front group with same name so we can re-emit cleanly
    if (frontGroupNames.has(groupName)) continue;

    const rhs = trimmed.slice(eqIdx + 1).trim();
    const tokens = splitCsvRespectingQuotes(rhs);
    if (tokens.length === 0) {
      rewrittenGroupLines.push(line);
      continue;
    }

    const policyType = tokens[0];
    let candidates: string[] = [];
    const kvOptions: string[] = [];

    for (let i = 1; i < tokens.length; i++) {
      const tok = tokens[i];
      if (KV_OPTION_RE.test(tok)) {
        kvOptions.push(tok);
      } else {
        if (input.mode === "inline" && inlineFilterMap.has(tok)) {
          const expanded = inlineFilterMap.get(tok) || [];
          candidates.push(...expanded);
        } else {
          candidates.push(tok);
        }
      }
    }

    if (placeholderRe) {
      candidates = candidates.filter((c) => !placeholderRe!.test(c));
    }

    const prependMembers = landingGroupMap.get(groupName) ?? [];
    if (prependMembers.length > 0) {
      mergedLandingGroupNames.add(groupName);
    }

    const dedupedCandidates: string[] = [];
    const seen = new Set<string>();
    for (const c of [...prependMembers, ...candidates]) {
      if (!c || seen.has(c)) continue;
      seen.add(c);
      dedupedCandidates.push(c);
    }

    if (dedupedCandidates.length === 0) {
      dedupedCandidates.push("DIRECT");
      warnings.push(`策略组「${groupName}」在展开与清理后无可用候选节点，已自动补充 DIRECT`);
    }

    const rebuilt = [policyType, ...dedupedCandidates, ...kvOptions].join(", ");
    rewrittenGroupLines.push(`${groupName}=${rebuilt}`);
  }

  const landingGroupLines = landingGroups
    .filter((g) => !mergedLandingGroupNames.has(g.group_name))
    .map((g) => `${g.group_name}=select, ${g.members.join(", ")}`);

  const frontGroupLines = input.frontGroups.map((fg) =>
    buildFrontGroupLine(fg, input.mode, frontFilterNameMap, remoteSubAlias, warnings)
  );

  proxyGroupSection.lines = [...landingGroupLines, ...frontGroupLines, ...rewrittenGroupLines, ""];

  return {
    content: renderLoonSections(parsed),
    landingGroups,
    warnings,
  };
}
