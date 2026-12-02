import { DEFAULT_MIHOMO_TEMPLATE } from "../../shared/defaults";
import type {
  ChainRuleRecord,
  FrontGroupRecord,
  LandingNodeRecord,
  PreviewDiagnostics,
  StandardNode,
  SubscriptionSettings,
} from "../../shared/types";
import { compileFlexibleRegex, deduplicateNodes } from "./airport-parser";
import { mergeLoonConfig, type ResolvedChainInput, type ResolvedFrontGroupInput } from "./loon-merger";
import { serializeNodeToLoon } from "./loon-serializer";
import { mergeMihomoConfig } from "./mihomo-merger";

export interface AirportNodesBundle {
  airportId: string;
  rawCount: number;
  nodes: StandardNode[];
}

export interface PipelineInput {
  target: "loon" | "mihomo";
  mode: "hybrid" | "inline";
  baseContent: string;
  airportBundles: AirportNodesBundle[];
  landingRecords: LandingNodeRecord[];
  frontGroups: FrontGroupRecord[];
  chains: ChainRuleRecord[];
  settings: SubscriptionSettings;
  requestOrigin: string;
}

export interface PipelineOutput {
  content: string;
  diagnostics: PreviewDiagnostics;
}

export function buildNodesSubUrl(settings: SubscriptionSettings, requestOrigin: string): string {
  const base = (settings.public_base_url || requestOrigin).replace(/\/+$/, "");
  return `${base}/sub/${settings.token}/nodes?target=loon`;
}

export function collectAllAirportNodes(bundles: AirportNodesBundle[]): {
  rawCount: number;
  nodes: StandardNode[];
} {
  let rawCount = 0;
  const combined: StandardNode[] = [];
  for (const b of bundles) {
    rawCount += b.rawCount;
    combined.push(...b.nodes);
  }
  return { rawCount, nodes: deduplicateNodes(combined) };
}

export function renderAirportNodesForLoon(bundles: AirportNodesBundle[]): string {
  const { nodes } = collectAllAirportNodes(bundles);
  return nodes.map((n) => serializeNodeToLoon(n)).join("\n");
}

function resolveFrontGroups(
  frontGroups: FrontGroupRecord[],
  bundles: AirportNodesBundle[],
  allDedupedNodes: StandardNode[]
): ResolvedFrontGroupInput[] {
  return frontGroups
    .filter((g) => g.enabled === 1)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((group) => {
      let candidateNodes = allDedupedNodes;
      if (group.airport_ids_json) {
        try {
          const ids = JSON.parse(group.airport_ids_json) as string[];
          if (Array.isArray(ids) && ids.length > 0) {
            const allowedSet = new Set(ids);
            const subset = bundles
              .filter((b) => allowedSet.has(b.airportId))
              .flatMap((b) => b.nodes);
            candidateNodes = deduplicateNodes(subset);
          }
        } catch {
          // Ignore malformed JSON and fall back to all nodes
        }
      }

      if (group.filter_regex.trim()) {
        try {
          const re = compileFlexibleRegex(group.filter_regex.trim());
          candidateNodes = candidateNodes.filter((n) => re.test(n.name));
        } catch {
          // Invalid regex leaves candidateNodes empty to signal 0-match
          candidateNodes = [];
        }
      }

      return { group, matchedNodes: candidateNodes };
    });
}

export function runConfigPipeline(input: PipelineInput): PipelineOutput {
  const { rawCount, nodes: airportNodes } = collectAllAirportNodes(input.airportBundles);

  const parsedLandings: Array<{ record: LandingNodeRecord; node: StandardNode }> = [];
  const landingMap = new Map<string, { record: LandingNodeRecord; node: StandardNode }>();

  for (const rec of input.landingRecords) {
    if (rec.enabled !== 1) continue;
    try {
      const parsed = JSON.parse(rec.config_json) as StandardNode;
      const node: StandardNode = {
        ...parsed,
        name: rec.name,
        protocol: rec.protocol,
        server: rec.server,
        port: rec.port,
        udp: rec.udp_enabled === 1,
      };
      const entry = { record: rec, node };
      parsedLandings.push(entry);
      landingMap.set(rec.id, entry);
    } catch {
      // Skip malformed landing node JSON
    }
  }

  const resolvedFronts = resolveFrontGroups(input.frontGroups, input.airportBundles, airportNodes);
  const frontById = new Map(resolvedFronts.map((f) => [f.group.id, f.group]));

  const resolvedChains: ResolvedChainInput[] = [];
  const udpChainWarnings: PreviewDiagnostics["udp_chain_warnings"] = [];

  for (const rule of [...input.chains].sort((a, b) => a.sort_order - b.sort_order)) {
    if (rule.enabled !== 1) continue;
    const landing = landingMap.get(rule.landing_node_id);
    if (!landing) continue;

    let entryGroupName = "";
    if (rule.front_source_type === "front_group") {
      const fg = rule.front_group_id ? frontById.get(rule.front_group_id) : undefined;
      if (!fg) continue;
      entryGroupName = fg.name;
    } else {
      entryGroupName = rule.existing_group_name.trim();
      if (!entryGroupName) continue;
    }

    if (landing.node.protocol === "hysteria2" || landing.node.protocol === "wireguard") {
      udpChainWarnings.push({
        chain_name: rule.chain_name,
        landing_name: landing.node.name,
        protocol: landing.node.protocol,
        message: `落地机「${landing.node.name}」(${landing.node.protocol}) 依赖 UDP 转发，请确保前置机场节点支持 UDP 中继。`,
      });
    }

    resolvedChains.push({
      rule,
      entryGroupName,
      landingNode: landing.node,
    });
  }

  if (input.target === "loon") {
    const res = mergeLoonConfig({
      baseContent: input.baseContent,
      mode: input.mode,
      airportNodes,
      landingNodes: parsedLandings,
      frontGroups: resolvedFronts,
      chains: resolvedChains,
      nodesSubUrl: buildNodesSubUrl(input.settings, input.requestOrigin),
      placeholderCleanupRegex: input.settings.placeholder_cleanup_regex,
      loonChainTemplate: input.settings.loon_chain_template,
    });

    return {
      content: res.content,
      diagnostics: {
        target: "loon",
        mode: input.mode,
        raw_airport_nodes: rawCount,
        cleaned_airport_nodes: airportNodes.length,
        landing_nodes_count: parsedLandings.length,
        active_chains_count: resolvedChains.length,
        landing_groups: res.landingGroups,
        udp_chain_warnings: udpChainWarnings,
        warnings: res.warnings,
      },
    };
  }

  const mihomoBase = input.baseContent.trim() ? input.baseContent : DEFAULT_MIHOMO_TEMPLATE;
  const res = mergeMihomoConfig({
    baseContent: mihomoBase,
    airportNodes,
    landingNodes: parsedLandings,
    frontGroups: resolvedFronts,
    chains: resolvedChains,
    placeholderCleanupRegex: input.settings.placeholder_cleanup_regex,
  });

  return {
    content: res.content,
    diagnostics: {
      target: "mihomo",
      mode: input.mode,
      raw_airport_nodes: rawCount,
      cleaned_airport_nodes: airportNodes.length,
      landing_nodes_count: parsedLandings.length,
      active_chains_count: resolvedChains.length,
      landing_groups: res.landingGroups,
      udp_chain_warnings: udpChainWarnings,
      warnings: res.warnings,
    },
  };
}
