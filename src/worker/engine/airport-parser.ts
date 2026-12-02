import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { DEFAULT_EXCLUDE_REGEX } from "../../shared/defaults";
import type { StandardNode, TransportNetwork } from "../../shared/types";
import { serializeNodeToLoon } from "./loon-serializer";
import { serializeNodeToMihomo } from "./mihomo-serializer";
import {
  decodeBase64Utf8,
  encodeBase64Utf8,
  parseProxyUri,
  sanitizeNodeName,
  serializeNodeToUri,
} from "./uri-parser";

export interface AirportParseOptions {
  excludeRegex?: string;
  includeRegex?: string;
  namePrefix?: string;
}

export type DetectedAirportFormat =
  | "clash-yaml"
  | "base64-uri"
  | "base64-yaml"
  | "url-encoded"
  | "uri-list"
  | "loon-list";

export interface AirportParseResult {
  rawCount: number;
  nodes: StandardNode[];
  detectedFormat: DetectedAirportFormat;
  warnings: string[];
}

/**
 * Converts PCRE inline flags such as (?i) to JS RegExp flags cleanly.
 */
export function compileFlexibleRegex(pattern: string): RegExp {
  let flags = "";
  let body = pattern.trim();
  if (body.startsWith("(?i)")) {
    flags += "i";
    body = body.slice(4);
  } else if (body.includes("(?i)")) {
    flags += "i";
    body = body.replace(/\(\?i\)/g, "");
  }
  return new RegExp(body, flags);
}

function asNetwork(val: unknown): TransportNetwork | undefined {
  if (typeof val !== "string") return undefined;
  const lower = val.toLowerCase();
  if (lower === "tcp" || lower === "ws" || lower === "grpc" || lower === "http" || lower === "h2") {
    return lower;
  }
  return undefined;
}

function convertClashProxy(raw: Record<string, unknown>): StandardNode | null {
  const type = String(raw.type || "").toLowerCase();
  const server = String(raw.server || "");
  const port = Number(raw.port);
  const name = sanitizeNodeName(String(raw.name || ""), `${type}-${server}:${port}`);
  if (!server || !Number.isInteger(port) || port <= 0) return null;

  const udp = raw.udp === undefined ? true : Boolean(raw.udp);
  const skipCertVerify = Boolean(raw["skip-cert-verify"]);
  const sni =
    typeof raw.sni === "string"
      ? raw.sni
      : typeof raw.servername === "string"
        ? raw.servername
        : undefined;
  const network = asNetwork(raw.network);
  const wsOpts = (raw["ws-opts"] as Record<string, unknown> | undefined) || undefined;
  const grpcOpts = (raw["grpc-opts"] as Record<string, unknown> | undefined) || undefined;
  const realityOpts = (raw["reality-opts"] as Record<string, unknown> | undefined) || undefined;
  const alpn = Array.isArray(raw.alpn) ? raw.alpn.map(String) : undefined;
  const fingerprint =
    typeof raw["client-fingerprint"] === "string" ? raw["client-fingerprint"] : undefined;

  if (type === "ss") {
    return {
      name,
      protocol: "ss",
      server,
      port,
      cipher: String(raw.cipher || "aes-256-gcm"),
      password: String(raw.password || ""),
      plugin: typeof raw.plugin === "string" ? raw.plugin : undefined,
      pluginOpts:
        raw["plugin-opts"] && typeof raw["plugin-opts"] === "object"
          ? (raw["plugin-opts"] as Record<string, unknown>)
          : undefined,
      udp,
    };
  }

  if (type === "trojan") {
    return {
      name,
      protocol: "trojan",
      server,
      port,
      password: String(raw.password || ""),
      sni: sni || server,
      tls: true,
      skipCertVerify,
      alpn,
      network: network || "tcp",
      wsPath: wsOpts?.path ? String(wsOpts.path) : undefined,
      wsHost:
        wsOpts?.headers && typeof wsOpts.headers === "object"
          ? ((wsOpts.headers as Record<string, unknown>).Host as string | undefined)
          : undefined,
      grpcServiceName: grpcOpts?.["grpc-service-name"]
        ? String(grpcOpts["grpc-service-name"])
        : undefined,
      fingerprint,
      udp,
    };
  }

  if (type === "vless") {
    return {
      name,
      protocol: "vless",
      server,
      port,
      uuid: String(raw.uuid || ""),
      flow: typeof raw.flow === "string" ? raw.flow : undefined,
      tls: Boolean(raw.tls || realityOpts),
      sni,
      skipCertVerify,
      alpn,
      network: network || "tcp",
      realityPublicKey: realityOpts?.["public-key"] ? String(realityOpts["public-key"]) : undefined,
      realityShortId: realityOpts?.["short-id"] ? String(realityOpts["short-id"]) : undefined,
      wsPath: wsOpts?.path ? String(wsOpts.path) : undefined,
      wsHost:
        wsOpts?.headers && typeof wsOpts.headers === "object"
          ? ((wsOpts.headers as Record<string, unknown>).Host as string | undefined)
          : undefined,
      grpcServiceName: grpcOpts?.["grpc-service-name"]
        ? String(grpcOpts["grpc-service-name"])
        : undefined,
      fingerprint,
      udp,
    };
  }

  if (type === "vmess") {
    return {
      name,
      protocol: "vmess",
      server,
      port,
      uuid: String(raw.uuid || ""),
      alterId: Number(raw.alterId ?? 0) || 0,
      cipher: String(raw.cipher || "auto"),
      tls: Boolean(raw.tls),
      sni,
      skipCertVerify,
      network: network || "tcp",
      wsPath: wsOpts?.path ? String(wsOpts.path) : undefined,
      wsHost:
        wsOpts?.headers && typeof wsOpts.headers === "object"
          ? ((wsOpts.headers as Record<string, unknown>).Host as string | undefined)
          : undefined,
      udp,
    };
  }

  if (type === "hysteria2") {
    return {
      name,
      protocol: "hysteria2",
      server,
      port,
      password: String(raw.password || ""),
      sni: sni || server,
      obfs: typeof raw.obfs === "string" ? raw.obfs : undefined,
      obfsPassword: typeof raw["obfs-password"] === "string" ? raw["obfs-password"] : undefined,
      upMbps: typeof raw.up === "number" ? raw.up : undefined,
      downMbps: typeof raw.down === "number" ? raw.down : undefined,
      alpn,
      skipCertVerify,
      udp: true,
    };
  }

  if (type === "socks5") {
    return {
      name,
      protocol: "socks5",
      server,
      port,
      username: typeof raw.username === "string" ? raw.username : undefined,
      password: typeof raw.password === "string" ? raw.password : undefined,
      tls: Boolean(raw.tls),
      skipCertVerify,
      udp,
    };
  }

  if (type === "wireguard") {
    return {
      name,
      protocol: "wireguard",
      server,
      port,
      privateKey: String(raw["private-key"] || ""),
      publicKey: String(raw["public-key"] || ""),
      presharedKey: typeof raw["preshared-key"] === "string" ? raw["preshared-key"] : undefined,
      ip: String(raw.ip || "172.16.0.2/32"),
      ipv6: typeof raw.ipv6 === "string" ? raw.ipv6 : undefined,
      mtu: typeof raw.mtu === "number" ? raw.mtu : undefined,
      reserved: Array.isArray(raw.reserved) ? raw.reserved.map(Number) : undefined,
      udp: true,
    };
  }

  if (type === "anytls") {
    return {
      name,
      protocol: "anytls",
      server,
      port,
      password: String(raw.password || ""),
      tls: true,
      sni: sni || server,
      fingerprint,
      alpn,
      skipCertVerify,
      tfo: typeof raw.tfo === "boolean" ? raw.tfo : undefined,
      idleSessionCheckInterval:
        typeof raw["idle-session-check-interval"] === "number"
          ? raw["idle-session-check-interval"]
          : undefined,
      idleSessionTimeout:
        typeof raw["idle-session-timeout"] === "number"
          ? raw["idle-session-timeout"]
          : undefined,
      minIdleSession:
        typeof raw["min-idle-session"] === "number" ? raw["min-idle-session"] : undefined,
      udp,
    };
  }

  if (type === "tuic") {
    return {
      name,
      protocol: "tuic",
      server,
      port,
      uuid: String(raw.uuid || ""),
      password: String(raw.password || ""),
      tls: true,
      sni: sni || server,
      alpn,
      congestionController:
        typeof raw["congestion-controller"] === "string"
          ? raw["congestion-controller"]
          : undefined,
      udpRelayMode:
        typeof raw["udp-relay-mode"] === "string" ? raw["udp-relay-mode"] : undefined,
      skipCertVerify,
      udp,
    };
  }

  return null;
}

function unquoteLoonVal(v: string): string {
  const t = v.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    return t.slice(1, -1);
  }
  return t;
}

function splitLoonCsv(input: string): string[] {
  const items: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"' && input[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      cur += ch;
    } else if (ch === "," && !inQuotes) {
      items.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) items.push(cur.trim());
  return items;
}

export function parseLoonNodeLine(line: string): StandardNode | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//") || trimmed.startsWith("[")) {
    return null;
  }
  const eqIdx = trimmed.indexOf("=");
  if (eqIdx <= 0) return null;

  const rawName = trimmed.slice(0, eqIdx).trim();
  const rhs = trimmed.slice(eqIdx + 1).trim();
  const tokens = splitLoonCsv(rhs);
  if (tokens.length < 3) return null;

  const protoRaw = tokens[0].toLowerCase();
  const server = tokens[1];
  const port = Number(tokens[2]);
  if (!server || !Number.isInteger(port) || port <= 0) return null;

  const positional: string[] = [];
  const kv = new Map<string, string>();
  for (let i = 3; i < tokens.length; i++) {
    const t = tokens[i];
    const kEq = t.indexOf("=");
    if (kEq > 0) {
      kv.set(t.slice(0, kEq).trim().toLowerCase(), unquoteLoonVal(t.slice(kEq + 1)));
    } else {
      positional.push(unquoteLoonVal(t));
    }
  }

  const name = sanitizeNodeName(rawName, `${protoRaw}-${server}:${port}`);
  const udp = kv.get("udp") !== "false";
  const skipCertVerify = kv.get("skip-cert-verify") === "true";
  const sni = kv.get("sni") || kv.get("tls-name") || undefined;

  if (protoRaw === "anytls") {
    return {
      name,
      protocol: "anytls",
      server,
      port,
      password: positional[0] || kv.get("password") || "",
      tls: true,
      sni: sni || server,
      skipCertVerify,
      udp,
    };
  }
  if (protoRaw === "shadowsocks" || protoRaw === "ss") {
    return {
      name,
      protocol: "ss",
      server,
      port,
      cipher: positional[0] || kv.get("encrypt-method") || "aes-256-gcm",
      password: positional[1] || kv.get("password") || "",
      udp,
    };
  }
  if (protoRaw === "trojan") {
    return {
      name,
      protocol: "trojan",
      server,
      port,
      password: positional[0] || kv.get("password") || "",
      tls: true,
      sni: sni || server,
      skipCertVerify,
      udp,
    };
  }
  if (protoRaw === "vless") {
    return {
      name,
      protocol: "vless",
      server,
      port,
      uuid: positional[0] || kv.get("uuid") || "",
      flow: kv.get("flow") || undefined,
      realityPublicKey: kv.get("public-key") || undefined,
      realityShortId: kv.get("short-id") || undefined,
      tls: Boolean(kv.get("public-key")) || kv.get("over-tls") === "true",
      sni,
      network: asNetwork(kv.get("transport")) || "tcp",
      skipCertVerify,
      udp,
    };
  }
  if (protoRaw === "vmess") {
    return {
      name,
      protocol: "vmess",
      server,
      port,
      cipher: positional[0] || "auto",
      uuid: positional[1] || kv.get("uuid") || "",
      tls: kv.get("over-tls") === "true",
      sni,
      network: asNetwork(kv.get("transport")) || "tcp",
      skipCertVerify,
      udp,
    };
  }
  if (protoRaw === "hysteria2") {
    return {
      name,
      protocol: "hysteria2",
      server,
      port,
      password: positional[0] || kv.get("password") || "",
      sni: sni || server,
      obfsPassword: kv.get("salamander") || undefined,
      skipCertVerify,
      udp: true,
    };
  }
  if (protoRaw === "socks5") {
    return {
      name,
      protocol: "socks5",
      server,
      port,
      username: positional[0] || undefined,
      password: positional[1] || undefined,
      tls: kv.get("over-tls") === "true",
      skipCertVerify,
      udp,
    };
  }
  if (protoRaw === "tuic") {
    return {
      name,
      protocol: "tuic",
      server,
      port,
      uuid: positional[0] || kv.get("uuid") || "",
      password: positional[1] || kv.get("password") || "",
      tls: true,
      sni: sni || server,
      congestionController: kv.get("congestion-control") || undefined,
      udpRelayMode: kv.get("udp-relay-mode") || undefined,
      skipCertVerify,
      udp,
    };
  }

  return null;
}

const URI_PREFIX_RE = /^(vless|trojan|ss|vmess|socks5?|hy2|hysteria2|anytls|tuic):\/\//i;
const LOON_LINE_RE =
  /^[^=\r\n]+=\s*(anytls|shadowsocks|ss|trojan|vless|vmess|hysteria2|socks5|tuic)\s*,/i;

function decodePayloadLayers(raw: string): {
  text: string;
  wasBase64: boolean;
  wasUrlEncoded: boolean;
} {
  let current = raw.trim();
  let wasBase64 = false;
  let wasUrlEncoded = false;

  if (/%3A%2F%2F/i.test(current) && !URI_PREFIX_RE.test(current)) {
    try {
      current = decodeURIComponent(current);
      wasUrlEncoded = true;
    } catch {
      // ignore invalid percent encoding
    }
  }

  for (let depth = 0; depth < 2; depth++) {
    if (/(^|\n)\s*proxies\s*:/m.test(current)) break;
    const lines = current.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.some((l) => URI_PREFIX_RE.test(l) || LOON_LINE_RE.test(l))) break;

    const compact = current.replace(/\s+/g, "");
    if (/^[A-Za-z0-9+/_-]+=*$/.test(compact) && compact.length >= 16) {
      try {
        const decoded = decodeBase64Utf8(compact);
        if (decoded && decoded !== current) {
          current = decoded.trim();
          wasBase64 = true;
          continue;
        }
      } catch {
        break;
      }
    }
    break;
  }

  return { text: current, wasBase64, wasUrlEncoded };
}

export function parseAndCleanAirportContent(
  rawContent: string,
  options: AirportParseOptions = {}
): AirportParseResult {
  const trimmed = rawContent.trim();
  const warnings: string[] = [];
  const rawNodes: StandardNode[] = [];

  if (!trimmed) {
    return { rawCount: 0, nodes: [], detectedFormat: "uri-list", warnings: ["订阅内容为空"] };
  }

  const { text, wasBase64, wasUrlEncoded } = decodePayloadLayers(trimmed);
  let detectedFormat: DetectedAirportFormat = wasBase64
    ? "base64-uri"
    : wasUrlEncoded
      ? "url-encoded"
      : "uri-list";

  // 1. Clash YAML
  if (/(^|\n)\s*proxies\s*:/m.test(text)) {
    detectedFormat = wasBase64 ? "base64-yaml" : "clash-yaml";
    const doc = parseYaml(text) as { proxies?: unknown[] } | null;
    const proxies = Array.isArray(doc?.proxies) ? doc.proxies : [];
    for (const item of proxies) {
      if (!item || typeof item !== "object") continue;
      const converted = convertClashProxy(item as Record<string, unknown>);
      if (converted) {
        rawNodes.push(converted);
      } else {
        const t = String((item as Record<string, unknown>).type || "unknown");
        warnings.push(`已跳过暂不支持的 Clash 节点类型: ${t}`);
      }
    }
  } else {
    // 2. URI list or Loon node lines
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let hasLoon = false;
    for (const line of lines) {
      if (URI_PREFIX_RE.test(line)) {
        try {
          rawNodes.push(parseProxyUri(line));
        } catch (err) {
          warnings.push(err instanceof Error ? err.message : String(err));
        }
      } else if (LOON_LINE_RE.test(line)) {
        const loonNode = parseLoonNodeLine(line);
        if (loonNode) {
          hasLoon = true;
          rawNodes.push(loonNode);
        }
      }
    }
    if (hasLoon && !wasBase64) {
      detectedFormat = "loon-list";
    }
  }

  const rawCount = rawNodes.length;
  const excludePattern = options.excludeRegex?.trim() || DEFAULT_EXCLUDE_REGEX;
  let excludeRe: RegExp | null = null;
  if (excludePattern) {
    try {
      excludeRe = compileFlexibleRegex(excludePattern);
    } catch {
      warnings.push(`无效的排除正则: ${excludePattern}`);
    }
  }

  let includeRe: RegExp | null = null;
  if (options.includeRegex?.trim()) {
    try {
      includeRe = compileFlexibleRegex(options.includeRegex.trim());
    } catch {
      warnings.push(`无效的包含正则: ${options.includeRegex}`);
    }
  }

  const prefix = options.namePrefix
    ? options.namePrefix.replace(/[\r\n]+/g, " ").replace(/[,="]/g, " ")
    : "";
  const filtered: StandardNode[] = [];

  for (const node of rawNodes) {
    if (excludeRe && excludeRe.test(node.name)) continue;
    if (includeRe && !includeRe.test(node.name)) continue;
    const finalName = sanitizeNodeName(prefix ? `${prefix}${node.name}` : node.name, node.name);
    filtered.push({ ...node, name: finalName });
  }

  return {
    rawCount,
    nodes: deduplicateNodes(filtered),
    detectedFormat,
    warnings,
  };
}

export function deduplicateNodes(nodes: StandardNode[]): StandardNode[] {
  const counts = new Map<string, number>();
  return nodes.map((node) => {
    const base = sanitizeNodeName(node.name, `${node.protocol}-${node.server}`);
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    if (seen === 0) {
      return { ...node, name: base };
    }
    return { ...node, name: `${base} #${seen + 1}` };
  });
}

export function convertNodesToFormat(
  nodes: StandardNode[],
  format: "loon" | "mihomo" | "uri" | "base64"
): string {
  if (format === "loon") {
    return nodes.map((n) => serializeNodeToLoon(n)).join("\n");
  }
  if (format === "mihomo") {
    return stringifyYaml(
      { proxies: nodes.map((n) => serializeNodeToMihomo(n)) },
      { lineWidth: 0 }
    );
  }
  const uriLines = nodes.map((n) => serializeNodeToUri(n)).join("\n");
  if (format === "uri") {
    return uriLines;
  }
  return encodeBase64Utf8(uriLines);
}
