import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { DEFAULT_MIHOMO_TEMPLATE } from "../src/shared/defaults";
import type {
  ChainRuleRecord,
  FrontGroupRecord,
  LandingNodeRecord,
  StandardNode,
} from "../src/shared/types";
import { mergeMihomoConfig } from "../src/worker/engine/mihomo-merger";

const acl4ssrIniFixture = readFileSync(
  resolve(process.cwd(), "tests/fixtures/acl4ssr_online_full.ini"),
  "utf-8"
);

const landingNode: StandardNode = {
  name: "US-Hy2",
  protocol: "hysteria2",
  server: "203.0.113.5",
  port: 443,
  password: "pw",
  sni: "hy.example.com",
  udp: false,
};

const landingRec: LandingNodeRecord = {
  id: "ln-hy2",
  name: "US-Hy2",
  protocol: "hysteria2",
  server: "203.0.113.5",
  port: 443,
  config_json: JSON.stringify(landingNode),
  raw_uri: "",
  udp_enabled: 1,
  enabled: 1,
  notes: "",
  created_at: "",
  updated_at: "",
};

const fg1: FrontGroupRecord = {
  id: "fg-hk",
  name: "HK前置",
  group_type: "select",
  filter_regex: "香港|HK",
  airport_ids_json: null,
  test_url: "http://www.gstatic.com/generate_204",
  test_interval: 300,
  tolerance: 50,
  sort_order: 0,
  enabled: 1,
  created_at: "",
  updated_at: "",
};

const fg2: FrontGroupRecord = {
  id: "fg-jp",
  name: "JP前置",
  group_type: "url-test",
  filter_regex: "日本|JP",
  airport_ids_json: null,
  test_url: "http://www.gstatic.com/generate_204",
  test_interval: 300,
  tolerance: 50,
  sort_order: 1,
  enabled: 1,
  created_at: "",
  updated_at: "",
};

const chains: ChainRuleRecord[] = [
  {
    id: "c1",
    chain_name: "HK->US-Hy2",
    front_source_type: "front_group",
    front_group_id: "fg-hk",
    existing_group_name: "",
    landing_node_id: "ln-hy2",
    landing_group_name: "🚀 手动切换",
    target_group_regex: "",
    sort_order: 0,
    enabled: 1,
    created_at: "",
    updated_at: "",
  },
  {
    id: "c2",
    chain_name: "JP->US-Hy2",
    front_source_type: "front_group",
    front_group_id: "fg-jp",
    existing_group_name: "",
    landing_node_id: "ln-hy2",
    landing_group_name: "🇺🇸 美国落地组",
    target_group_regex: "",
    sort_order: 1,
    enabled: 1,
    created_at: "",
    updated_at: "",
  },
];

const hkNode: StandardNode = {
  name: "🇭🇰 香港 01",
  protocol: "ss",
  server: "hk.example.com",
  port: 443,
  cipher: "aes-256-gcm",
  password: "pw",
  udp: true,
};

const jpNode: StandardNode = {
  name: "🇯🇵 日本 01",
  protocol: "ss",
  server: "jp.example.com",
  port: 443,
  cipher: "aes-256-gcm",
  password: "pw",
  udp: true,
};

describe("Mihomo Merger (ACL4SSR YAML & INI)", () => {
  it("merges DEFAULT_MIHOMO_TEMPLATE (ACL4SSR YAML) with filter expansion and dialer-proxy cloning", () => {
    const result = mergeMihomoConfig({
      baseContent: DEFAULT_MIHOMO_TEMPLATE,
      airportNodes: [hkNode, jpNode],
      landingNodes: [{ record: landingRec, node: landingNode }],
      frontGroups: [
        { group: fg1, matchedNodes: [hkNode] },
        { group: fg2, matchedNodes: [jpNode] },
      ],
      chains: [
        { rule: chains[0], entryGroupName: "HK前置", landingNode },
        { rule: chains[1], entryGroupName: "JP前置", landingNode },
      ],
    });

    const parsed = parseYaml(result.content) as {
      proxies: Array<Record<string, unknown>>;
      "rule-providers": Record<string, unknown>;
      "proxy-groups": Array<Record<string, unknown> & { name: string; proxies: string[] }>;
      rules: string[];
    };

    expect(parsed["rule-providers"].OpenAi).toBeDefined();
    expect(parsed["rule-providers"].LocalAreaNetwork).toBeDefined();
    expect(parsed.rules.at(-1)).toBe("MATCH,🐟 漏网之鱼");

    const c1Proxy = parsed.proxies.find((p) => p.name === "HK->US-Hy2");
    const c2Proxy = parsed.proxies.find((p) => p.name === "JP->US-Hy2");
    expect(c1Proxy?.["dialer-proxy"]).toBe("HK前置");
    expect(c2Proxy?.["dialer-proxy"]).toBe("JP前置");
    expect(c1Proxy?.udp).toBe(true);

    const landingGroup2 = parsed["proxy-groups"].find((g) => g.name === "🇺🇸 美国落地组");
    const selectGroup = parsed["proxy-groups"].find((g) => g.name === "🚀 节点选择");
    const aiGroup = parsed["proxy-groups"].find((g) => g.name === "💬 Ai平台");
    const manualGroups = parsed["proxy-groups"].filter((g) => g.name === "🚀 手动切换");
    const hkGroup = parsed["proxy-groups"].find((g) => g.name === "🇭🇰 香港节点");

    expect(manualGroups).toHaveLength(1);
    expect(manualGroups[0].proxies).toEqual(["HK->US-Hy2", "🇭🇰 香港 01", "🇯🇵 日本 01"]);
    expect(manualGroups[0]["include-all"]).toBeUndefined();
    expect(landingGroup2?.proxies).toEqual(["JP->US-Hy2"]);
    expect(selectGroup?.proxies).not.toContain("HK->US-Hy2");
    expect(aiGroup?.proxies).not.toContain("HK->US-Hy2");
    expect(hkGroup?.proxies).toEqual(["🇭🇰 香港 01"]);
    expect(hkGroup?.filter).toBeUndefined();
    expect(result.landingGroups).toEqual([
      { group_name: "🚀 手动切换", members: ["HK->US-Hy2"] },
      { group_name: "🇺🇸 美国落地组", members: ["JP->US-Hy2"] },
    ]);
  });

  it("compiles official ACL4SSR_Online_Full.ini directly into Mihomo YAML", () => {
    const result = mergeMihomoConfig({
      baseContent: acl4ssrIniFixture,
      airportNodes: [hkNode, jpNode],
      landingNodes: [{ record: landingRec, node: landingNode }],
      frontGroups: [{ group: fg1, matchedNodes: [hkNode] }],
      chains: [{ rule: chains[0], entryGroupName: "HK前置", landingNode }],
    });

    const parsed = parseYaml(result.content) as {
      "rule-providers": Record<string, { url: string; behavior: string }>;
      "proxy-groups": Array<{ name: string; proxies: string[] }>;
      rules: string[];
    };

    expect(Object.keys(parsed["rule-providers"]).length).toBeGreaterThanOrEqual(25);
    expect(parsed["rule-providers"].OpenAi.url).toContain("OpenAi.list");
    expect(parsed.rules).toContain("GEOIP,CN,🎯 全球直连");
    expect(parsed.rules.at(-1)).toBe("MATCH,🐟 漏网之鱼");

    const manualGroups = parsed["proxy-groups"].filter((g) => g.name === "🚀 手动切换");
    const selectGroup = parsed["proxy-groups"].find((g) => g.name === "🚀 节点选择");
    const hkGroup = parsed["proxy-groups"].find((g) => g.name === "🇭🇰 香港节点");
    const jpGroup = parsed["proxy-groups"].find((g) => g.name === "🇯🇵 日本节点");
    expect(manualGroups).toHaveLength(1);
    expect(manualGroups[0].proxies).toEqual(["HK->US-Hy2", "🇭🇰 香港 01", "🇯🇵 日本 01"]);
    expect(selectGroup?.proxies).not.toContain("HK->US-Hy2");
    expect(hkGroup?.proxies).toEqual(["🇭🇰 香港 01"]);
    expect(jpGroup?.proxies).toEqual(["🇯🇵 日本 01"]);
  });
});
