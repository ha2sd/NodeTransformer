import { describe, expect, it } from "vitest";
import { convertNodesToFormat, parseAndCleanAirportContent } from "../src/worker/engine/airport-parser";

describe("Airport Parser", () => {
  it("detects Clash YAML, filters info nodes, cleans illegal chars, and deduplicates", () => {
    const yaml = `
proxies:
  - name: "剩余流量：88GB"
    type: ss
    server: 1.1.1.1
    port: 443
    cipher: aes-128-gcm
    password: pw
  - name: "🇭🇰 香港 01,高速=专线"
    type: ss
    server: 2.2.2.2
    port: 443
    cipher: aes-256-gcm
    password: pw
  - name: "🇭🇰 香港 01,高速=专线"
    type: trojan
    server: 3.3.3.3
    port: 443
    password: pw
`;
    const result = parseAndCleanAirportContent(yaml, { namePrefix: "[A] " });
    expect(result.detectedFormat).toBe("clash-yaml");
    expect(result.rawCount).toBe(3);
    expect(result.nodes).toHaveLength(2);
    expect(result.nodes[0].name).toBe("[A] 🇭🇰 香港 01 高速 专线");
    expect(result.nodes[1].name).toBe("[A] 🇭🇰 香港 01 高速 专线 #2");
  });

  it("detects Base64 encoded URI list", () => {
    const rawList = [
      "ss://YWVzLTEyOC1nY206cGFzcw==@1.1.1.1:443#HK-01",
      "trojan://pass@2.2.2.2:443#到期时间:2027-01-01",
    ].join("\n");
    const b64 = Buffer.from(rawList, "utf-8").toString("base64");
    const result = parseAndCleanAirportContent(b64);
    expect(result.detectedFormat).toBe("base64-uri");
    expect(result.rawCount).toBe(2);
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0].name).toBe("HK-01");
  });

  it("parses Base64 anytls subscription, Loon lines, and converts across formats", () => {
    const anytlsUri =
      "anytls://420b19ae-4e9a-432c-a9b1-f9cbeb8e4712@f587b7a.csnau.cn:443/?type=tcp&insecure=0&fp=chrome&sni=vod-stream-s-a1.csnau.cn#%F0%9F%87%AD%F0%9F%87%B0%20%E9%A6%99%E6%B8%AF%2001%20%5BS%5D";
    const doubleB64 = Buffer.from(
      Buffer.from(anytlsUri, "utf-8").toString("base64"),
      "utf-8"
    ).toString("base64");

    const parsed = parseAndCleanAirportContent(doubleB64);
    expect(parsed.detectedFormat).toBe("base64-uri");
    expect(parsed.nodes).toHaveLength(1);
    expect(parsed.nodes[0].protocol).toBe("anytls");

    const loonText = convertNodesToFormat(parsed.nodes, "loon");
    expect(loonText).toContain(
      '🇭🇰 香港 01 [S] = anytls, f587b7a.csnau.cn, 443, "420b19ae-4e9a-432c-a9b1-f9cbeb8e4712", udp=true, sni="vod-stream-s-a1.csnau.cn", skip-cert-verify=false'
    );

    const parsedFromLoon = parseAndCleanAirportContent(loonText);
    expect(parsedFromLoon.detectedFormat).toBe("loon-list");
    expect(parsedFromLoon.nodes[0]).toMatchObject({
      name: "🇭🇰 香港 01 [S]",
      protocol: "anytls",
      server: "f587b7a.csnau.cn",
      port: 443,
    });

    const mihomoYaml = convertNodesToFormat(parsed.nodes, "mihomo");
    expect(mihomoYaml).toContain("type: anytls");
    const parsedFromYaml = parseAndCleanAirportContent(mihomoYaml);
    expect(parsedFromYaml.detectedFormat).toBe("clash-yaml");
    expect(parsedFromYaml.nodes[0].protocol).toBe("anytls");

    const b64Out = convertNodesToFormat(parsed.nodes, "base64");
    const uriOut = convertNodesToFormat(parsed.nodes, "uri");
    expect(Buffer.from(b64Out, "base64").toString("utf-8")).toBe(uriOut);
  });
});
