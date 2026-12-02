import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  ChainRuleRecord,
  FrontGroupRecord,
  LandingNodeRecord,
  StandardNode,
} from "../src/shared/types";
import { mergeLoonConfig, parseLoonSections } from "../src/worker/engine/loon-merger";

const keleeFixture = readFileSync(
  resolve(process.cwd(), "tests/fixtures/kelee_manual_select.lcf"),
  "utf-8"
);

const sampleAirportNodes: StandardNode[] = [
  {
    name: "🇭🇰 香港 IEPL 01",
    protocol: "ss",
    server: "hk1.example.com",
    port: 443,
    cipher: "aes-256-gcm",
    password: "pass",
    udp: true,
  },
  {
    name: "🇸🇬 新加坡 01",
    protocol: "trojan",
    server: "sg1.example.com",
    port: 443,
    password: "pass",
    sni: "sg1.example.com",
    udp: true,
  },
  {
    name: "🇺🇸 美国 01",
    protocol: "ss",
    server: "us1.example.com",
    port: 443,
    cipher: "aes-128-gcm",
    password: "pass",
    udp: true,
  },
];

const sampleLandingNode: StandardNode = {
  name: "US-Home-Reality",
  protocol: "vless",
  server: "198.51.100.88",
  port: 443,
  uuid: "12345678-1234-1234-1234-123456789abc",
  flow: "xtls-rprx-vision",
  realityPublicKey: "LgJ9bNTyUqBLFkDA12-QgEL7c1yQ1ztk-V1Q-3OLXSk",
  realityShortId: "791ea42d7cb7",
  sni: "gateway.icloud.com",
  tls: true,
  network: "tcp",
  udp: true,
};

const sampleLandingRecord: LandingNodeRecord = {
  id: "ln-1",
  name: "US-Home-Reality",
  protocol: "vless",
  server: "198.51.100.88",
  port: 443,
  config_json: JSON.stringify(sampleLandingNode),
  raw_uri: "",
  udp_enabled: 1,
  enabled: 1,
  notes: "",
  created_at: "",
  updated_at: "",
};

const sampleFrontGroup: FrontGroupRecord = {
  id: "fg-1",
  name: "✈️ 机场前置组",
  group_type: "select",
  filter_regex: "",
  airport_ids_json: null,
  test_url: "http://www.gstatic.com/generate_204",
  test_interval: 300,
  tolerance: 50,
  sort_order: 0,
  enabled: 1,
  created_at: "",
  updated_at: "",
};

const sampleChainRule: ChainRuleRecord = {
  id: "cr-1",
  chain_name: "🇺🇸 美国家宽链",
  front_source_type: "front_group",
  front_group_id: "fg-1",
  existing_group_name: "",
  landing_node_id: "ln-1",
  landing_group_name: "🚀 手动切换",
  target_group_regex: "",
  sort_order: 0,
  enabled: 1,
  created_at: "",
  updated_at: "",
};

function getSectionText(content: string, sectionKey: string): string {
  const parsed = parseLoonSections(content);
  const sec = parsed.sections.find((s) => s.key === sectionKey);
  return sec ? sec.lines.join("\n") : "";
}

describe("Loon Lossless Merger against real Kelee LCF", () => {
  it("preserves non-target sections byte-for-byte in hybrid mode", () => {
    const result = mergeLoonConfig({
      baseContent: keleeFixture,
      mode: "hybrid",
      airportNodes: sampleAirportNodes,
      landingNodes: [{ record: sampleLandingRecord, node: sampleLandingNode }],
      frontGroups: [{ group: sampleFrontGroup, matchedNodes: sampleAirportNodes }],
      chains: [
        {
          rule: sampleChainRule,
          entryGroupName: sampleFrontGroup.name,
          landingNode: sampleLandingNode,
        },
      ],
      nodesSubUrl: "https://sub.example.com/sub/abc123/nodes?target=loon",
    });

    for (const secKey of ["general", "rule", "remote rule", "plugin", "mitm"]) {
      expect(getSectionText(result.content, secKey)).toBe(getSectionText(keleeFixture, secKey));
    }

    expect(result.content).toContain(
      "机场订阅=https://sub.example.com/sub/abc123/nodes?target=loon"
    );
    expect(result.content).toContain("US-Home-Reality = VLESS, 198.51.100.88, 443");
    expect(result.content).toContain("🇺🇸 美国家宽链 = ✈️ 机场前置组, US-Home-Reality");
    expect(result.content).toContain("✈️ 机场前置组=select, 机场订阅");
    expect(result.content).toContain("🚀 手动切换=select, 🇺🇸 美国家宽链");
    expect(result.content).toContain(
      "全球手动策略=select, 全球节点, img-url=https://raw.githubusercontent.com/Orz-3/mini/master/Color/Global.png"
    );
    expect(result.content).toContain(
      "新国手动策略=select, 新国节点, img-url=https://raw.githubusercontent.com/Orz-3/mini/master/Color/SG.png"
    );
    expect(result.landingGroups).toEqual([
      { group_name: "🚀 手动切换", members: ["🇺🇸 美国家宽链"] },
    ]);
  });

  it("expands Kelee [Remote Filter] into inline [Proxy Group] nodes in inline mode", () => {
    const result = mergeLoonConfig({
      baseContent: keleeFixture,
      mode: "inline",
      airportNodes: sampleAirportNodes,
      landingNodes: [{ record: sampleLandingRecord, node: sampleLandingNode }],
      frontGroups: [{ group: sampleFrontGroup, matchedNodes: sampleAirportNodes }],
      chains: [
        {
          rule: sampleChainRule,
          entryGroupName: sampleFrontGroup.name,
          landingNode: sampleLandingNode,
        },
      ],
      nodesSubUrl: "https://sub.example.com/sub/abc123/nodes?target=loon",
    });

    // Airport nodes should be in [Proxy]
    expect(result.content).toContain("🇭🇰 香港 IEPL 01 = Shadowsocks, hk1.example.com, 443");
    // [Remote Proxy] should have no subscription URL
    expect(getSectionText(result.content, "remote proxy")).not.toContain("http");
    // [Proxy Group] should add dedicated landing group and expand 香港节点 -> 🇭🇰 香港 IEPL 01
    expect(result.content).toContain("🚀 手动切换=select, 🇺🇸 美国家宽链");
    expect(result.content).toContain(
      "香港手动策略=select, 🇭🇰 香港 IEPL 01, img-url=https://raw.githubusercontent.com/Orz-3/mini/master/Color/HK.png"
    );
    // [Proxy Group] should expand 全球节点 without injecting chain into base group
    expect(result.content).toContain(
      "全球手动策略=select, 🇭🇰 香港 IEPL 01, 🇸🇬 新加坡 01, 🇺🇸 美国 01, img-url=https://raw.githubusercontent.com/Orz-3/mini/master/Color/Global.png"
    );
  });
});
