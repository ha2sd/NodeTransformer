import type { StandardNode, TransportNetwork } from "../../shared/types";

export function decodeBase64Utf8(input: string): string {
  let clean = input.trim().replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.length % 4;
  if (pad === 2) clean += "==";
  else if (pad === 3) clean += "=";
  else if (pad === 1) throw new Error("Invalid Base64 length");

  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

export function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function sanitizeNodeName(name: string, fallback = "Node"): string {
  const cleaned = name
    .replace(/[\r\n]+/g, " ")
    .replace(/[,="]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseBoolParam(val: string | null | undefined, defaultVal = false): boolean {
  if (val === undefined || val === null || val === "") return defaultVal;
  return val === "1" || val.toLowerCase() === "true" || val.toLowerCase() === "yes";
}

function normalizeNetwork(raw: string | null | undefined): TransportNetwork | undefined {
  if (!raw) return undefined;
  const n = raw.toLowerCase();
  if (n === "tcp" || n === "ws" || n === "grpc" || n === "http" || n === "h2") {
    return n;
  }
  return "tcp";
}

function splitHostPort(hostPort: string): { host: string; port: number } {
  // Handle IPv6 [::1]:443
  if (hostPort.startsWith("[")) {
    const closeIdx = hostPort.indexOf("]");
    if (closeIdx === -1) throw new Error(`Invalid IPv6 host: ${hostPort}`);
    const host = hostPort.slice(1, closeIdx);
    const rest = hostPort.slice(closeIdx + 1);
    const port = rest.startsWith(":") ? Number(rest.slice(1)) : 443;
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      throw new Error(`Invalid port in: ${hostPort}`);
    }
    return { host, port };
  }
  const lastColon = hostPort.lastIndexOf(":");
  if (lastColon === -1) throw new Error(`Missing port in: ${hostPort}`);
  const host = hostPort.slice(0, lastColon);
  const port = Number(hostPort.slice(lastColon + 1));
  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid host/port in: ${hostPort}`);
  }
  return { host, port };
}

function parseUrlParts(uri: string): {
  scheme: string;
  userInfo: string;
  host: string;
  port: number;
  query: URLSearchParams;
  fragment: string;
} {
  const schemeEnd = uri.indexOf("://");
  if (schemeEnd === -1) throw new Error("Missing URI scheme");
  const scheme = uri.slice(0, schemeEnd).toLowerCase();
  let rest = uri.slice(schemeEnd + 3);

  let fragment = "";
  const hashIdx = rest.indexOf("#");
  if (hashIdx !== -1) {
    fragment = safeDecodeURIComponent(rest.slice(hashIdx + 1));
    rest = rest.slice(0, hashIdx);
  }

  let queryStr = "";
  const qIdx = rest.indexOf("?");
  if (qIdx !== -1) {
    queryStr = rest.slice(qIdx + 1);
    rest = rest.slice(0, qIdx);
  }

  // Strip trailing slash before query if present
  if (rest.endsWith("/")) {
    rest = rest.slice(0, -1);
  }

  const atIdx = rest.lastIndexOf("@");
  let userInfo = "";
  let hostPort = rest;
  if (atIdx !== -1) {
    userInfo = rest.slice(0, atIdx);
    hostPort = rest.slice(atIdx + 1);
  }

  const { host, port } = splitHostPort(hostPort);
  return {
    scheme,
    userInfo,
    host,
    port,
    query: new URLSearchParams(queryStr),
    fragment,
  };
}

function parseVlessUri(uri: string): StandardNode {
  const { userInfo, host, port, query, fragment } = parseUrlParts(uri);
  const uuid = safeDecodeURIComponent(userInfo);
  if (!uuid) throw new Error("VLESS URI missing UUID");

  const security = (query.get("security") || "").toLowerCase();
  const network = normalizeNetwork(query.get("type")) || "tcp";
  const pbk = query.get("pbk") || undefined;
  const sid = query.get("sid") || undefined;
  const sni = query.get("sni") || query.get("servername") || undefined;
  const flow = query.get("flow") || undefined;
  const fp = query.get("fp") || undefined;
  const alpnRaw = query.get("alpn");
  const alpn = alpnRaw ? alpnRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
  const skipCertVerify = parseBoolParam(query.get("allowInsecure") || query.get("insecure"), false);

  return {
    name: sanitizeNodeName(fragment, `VLESS-${host}:${port}`),
    protocol: "vless",
    server: host,
    port,
    uuid,
    flow,
    network,
    tls: security === "tls" || security === "reality" || Boolean(pbk),
    sni,
    alpn,
    fingerprint: fp,
    realityPublicKey: pbk,
    realityShortId: sid,
    wsPath: query.get("path") || undefined,
    wsHost: query.get("host") || undefined,
    grpcServiceName: query.get("serviceName") || undefined,
    skipCertVerify,
    udp: true,
  };
}

function parseTrojanUri(uri: string): StandardNode {
  const { userInfo, host, port, query, fragment } = parseUrlParts(uri);
  const password = safeDecodeURIComponent(userInfo);
  if (!password) throw new Error("Trojan URI missing password");

  const network = normalizeNetwork(query.get("type")) || "tcp";
  const sni = query.get("sni") || query.get("peer") || undefined;
  const alpnRaw = query.get("alpn");
  const alpn = alpnRaw ? alpnRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;

  return {
    name: sanitizeNodeName(fragment, `Trojan-${host}:${port}`),
    protocol: "trojan",
    server: host,
    port,
    password,
    network,
    tls: true,
    sni: sni || host,
    alpn,
    fingerprint: query.get("fp") || undefined,
    wsPath: query.get("path") || undefined,
    wsHost: query.get("host") || undefined,
    grpcServiceName: query.get("serviceName") || undefined,
    skipCertVerify: parseBoolParam(query.get("allowInsecure") || query.get("insecure"), false),
    udp: true,
  };
}

function parseSsUri(uri: string): StandardNode {
  const rawBody = uri.slice(5); // after ss://
  let fragment = "";
  let main = rawBody;
  const hashIdx = main.indexOf("#");
  if (hashIdx !== -1) {
    fragment = safeDecodeURIComponent(main.slice(hashIdx + 1));
    main = main.slice(0, hashIdx);
  }

  let queryStr = "";
  const qIdx = main.indexOf("?");
  if (qIdx !== -1) {
    queryStr = main.slice(qIdx + 1);
    main = main.slice(0, qIdx);
  }

  let cipher = "";
  let password = "";
  let host = "";
  let port = 443;

  const atIdx = main.lastIndexOf("@");
  if (atIdx !== -1) {
    // SIP002: ss://base64(method:password)@host:port
    const userPart = main.slice(0, atIdx);
    const hostPart = main.slice(atIdx + 1);
    const decodedUser = userPart.includes(":")
      ? safeDecodeURIComponent(userPart)
      : decodeBase64Utf8(userPart);
    const colonIdx = decodedUser.indexOf(":");
    if (colonIdx === -1) throw new Error("Invalid SS userinfo");
    cipher = decodedUser.slice(0, colonIdx);
    password = decodedUser.slice(colonIdx + 1);
    ({ host, port } = splitHostPort(hostPart));
  } else {
    // Legacy: ss://base64(method:password@host:port)
    const decoded = decodeBase64Utf8(main);
    const decodedAt = decoded.lastIndexOf("@");
    if (decodedAt === -1) throw new Error("Invalid legacy SS URI");
    const creds = decoded.slice(0, decodedAt);
    const hostPart = decoded.slice(decodedAt + 1);
    const colonIdx = creds.indexOf(":");
    if (colonIdx === -1) throw new Error("Invalid legacy SS credentials");
    cipher = creds.slice(0, colonIdx);
    password = creds.slice(colonIdx + 1);
    ({ host, port } = splitHostPort(hostPart));
  }

  const query = new URLSearchParams(queryStr);
  const pluginParam = query.get("plugin");
  let plugin: string | undefined;
  let pluginOpts: Record<string, unknown> | undefined;
  if (pluginParam) {
    const [pName, ...opts] = pluginParam.split(";");
    plugin = pName;
    if (opts.length > 0) {
      pluginOpts = {};
      for (const opt of opts) {
        const eq = opt.indexOf("=");
        if (eq > 0) pluginOpts[opt.slice(0, eq)] = opt.slice(eq + 1);
        else if (opt) pluginOpts[opt] = true;
      }
    }
  }

  return {
    name: sanitizeNodeName(fragment, `SS-${host}:${port}`),
    protocol: "ss",
    server: host,
    port,
    cipher,
    password,
    plugin,
    pluginOpts,
    udp: true,
  };
}

function parseVmessUri(uri: string): StandardNode {
  const payload = uri.slice(8).trim(); // after vmess://
  const jsonStr = decodeBase64Utf8(payload);
  const data = JSON.parse(jsonStr) as Record<string, unknown>;
  const server = String(data.add || "");
  const port = Number(data.port);
  const uuid = String(data.id || "");
  if (!server || !Number.isInteger(port) || port <= 0 || !uuid) {
    throw new Error("Invalid VMess JSON payload");
  }
  const tls = String(data.tls || "").toLowerCase() === "tls";
  const net = normalizeNetwork(String(data.net || "tcp")) || "tcp";

  return {
    name: sanitizeNodeName(String(data.ps || ""), `VMess-${server}:${port}`),
    protocol: "vmess",
    server,
    port,
    uuid,
    alterId: Number(data.aid ?? 0) || 0,
    cipher: String(data.scy || "auto"),
    network: net,
    tls,
    sni: data.sni ? String(data.sni) : data.host ? String(data.host) : undefined,
    wsPath: data.path ? String(data.path) : undefined,
    wsHost: data.host ? String(data.host) : undefined,
    skipCertVerify: false,
    udp: true,
  };
}

function parseSocksUri(uri: string): StandardNode {
  const { userInfo, host, port, query, fragment } = parseUrlParts(uri);
  let username: string | undefined;
  let password: string | undefined;

  if (userInfo) {
    const raw = userInfo.includes(":") ? userInfo : decodeBase64Utf8(userInfo);
    const colon = raw.indexOf(":");
    if (colon !== -1) {
      username = safeDecodeURIComponent(raw.slice(0, colon));
      password = safeDecodeURIComponent(raw.slice(colon + 1));
    } else {
      username = safeDecodeURIComponent(raw);
    }
  }

  return {
    name: sanitizeNodeName(fragment, `SOCKS5-${host}:${port}`),
    protocol: "socks5",
    server: host,
    port,
    username,
    password,
    tls: parseBoolParam(query.get("tls"), false),
    skipCertVerify: parseBoolParam(query.get("allowInsecure") || query.get("insecure"), false),
    udp: true,
  };
}

function parseHy2Uri(uri: string): StandardNode {
  const { userInfo, host, port, query, fragment } = parseUrlParts(uri);
  const password = safeDecodeURIComponent(userInfo);
  if (!password) throw new Error("Hysteria2 URI missing password");

  const sni = query.get("sni") || undefined;
  const obfs = query.get("obfs") || undefined;
  const obfsPassword = query.get("obfs-password") || undefined;
  const upMbps = query.get("up") ? Number(query.get("up")) : undefined;
  const downMbps = query.get("down") ? Number(query.get("down")) : undefined;
  const alpnRaw = query.get("alpn");

  return {
    name: sanitizeNodeName(fragment, `Hy2-${host}:${port}`),
    protocol: "hysteria2",
    server: host,
    port,
    password,
    sni: sni || host,
    obfs,
    obfsPassword,
    upMbps: upMbps && Number.isFinite(upMbps) ? upMbps : undefined,
    downMbps: downMbps && Number.isFinite(downMbps) ? downMbps : undefined,
    alpn: alpnRaw ? alpnRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
    skipCertVerify: parseBoolParam(query.get("insecure") || query.get("allowInsecure"), false),
    udp: true,
  };
}

function parseAnytlsUri(uri: string): StandardNode {
  const { userInfo, host, port, query, fragment } = parseUrlParts(uri);
  const password = safeDecodeURIComponent(userInfo);
  if (!password) throw new Error("AnyTLS URI missing password");

  const sni = query.get("sni") || undefined;
  const alpnRaw = query.get("alpn");
  return {
    name: sanitizeNodeName(fragment, `AnyTLS-${host}:${port}`),
    protocol: "anytls",
    server: host,
    port,
    password,
    tls: true,
    sni: sni || host,
    fingerprint: query.get("fp") || undefined,
    alpn: alpnRaw ? alpnRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
    skipCertVerify: parseBoolParam(query.get("insecure") || query.get("allowInsecure"), false),
    udp: true,
  };
}

function parseTuicUri(uri: string): StandardNode {
  const { userInfo, host, port, query, fragment } = parseUrlParts(uri);
  const decodedUser = safeDecodeURIComponent(userInfo);
  const colonIdx = decodedUser.indexOf(":");
  const uuid = colonIdx !== -1 ? decodedUser.slice(0, colonIdx) : decodedUser;
  const password = colonIdx !== -1 ? decodedUser.slice(colonIdx + 1) : "";
  if (!uuid) throw new Error("TUIC URI missing UUID");

  const alpnRaw = query.get("alpn");
  return {
    name: sanitizeNodeName(fragment, `TUIC-${host}:${port}`),
    protocol: "tuic",
    server: host,
    port,
    uuid,
    password,
    tls: true,
    sni: query.get("sni") || host,
    alpn: alpnRaw ? alpnRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
    congestionController: query.get("congestion_control") || query.get("congestion-controller") || "bbr",
    udpRelayMode: query.get("udp_relay_mode") || query.get("udp-relay-mode") || "native",
    skipCertVerify: parseBoolParam(query.get("allow_insecure") || query.get("insecure") || query.get("allowInsecure"), false),
    udp: true,
  };
}

export function parseProxyUri(rawUri: string): StandardNode {
  const uri = rawUri.trim();
  if (!uri) throw new Error("Empty URI");

  const lower = uri.toLowerCase();
  if (lower.startsWith("vless://")) return parseVlessUri(uri);
  if (lower.startsWith("trojan://")) return parseTrojanUri(uri);
  if (lower.startsWith("ss://")) return parseSsUri(uri);
  if (lower.startsWith("vmess://")) return parseVmessUri(uri);
  if (lower.startsWith("socks5://") || lower.startsWith("socks://")) return parseSocksUri(uri);
  if (lower.startsWith("hy2://") || lower.startsWith("hysteria2://")) return parseHy2Uri(uri);
  if (lower.startsWith("anytls://")) return parseAnytlsUri(uri);
  if (lower.startsWith("tuic://")) return parseTuicUri(uri);

  throw new Error(`Unsupported proxy URI scheme: ${uri.split("://")[0]}`);
}

function formatHostForUri(host: string): string {
  return host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
}

export function serializeNodeToUri(node: StandardNode): string {
  const host = formatHostForUri(node.server);
  const hash = encodeURIComponent(node.name);

  switch (node.protocol) {
    case "vless": {
      const q = new URLSearchParams();
      q.set("encryption", "none");
      q.set("type", node.network || "tcp");
      if (node.realityPublicKey) {
        q.set("security", "reality");
        q.set("pbk", node.realityPublicKey);
        if (node.realityShortId) q.set("sid", node.realityShortId);
      } else if (node.tls) {
        q.set("security", "tls");
      }
      if (node.flow) q.set("flow", node.flow);
      if (node.sni) q.set("sni", node.sni);
      if (node.fingerprint) q.set("fp", node.fingerprint);
      if (node.alpn?.length) q.set("alpn", node.alpn.join(","));
      if (node.wsPath) q.set("path", node.wsPath);
      if (node.wsHost) q.set("host", node.wsHost);
      if (node.grpcServiceName) q.set("serviceName", node.grpcServiceName);
      if (node.skipCertVerify) q.set("allowInsecure", "1");
      return `vless://${encodeURIComponent(node.uuid || "")}@${host}:${node.port}?${q.toString()}#${hash}`;
    }
    case "trojan": {
      const q = new URLSearchParams();
      if (node.sni) q.set("sni", node.sni);
      if (node.network && node.network !== "tcp") q.set("type", node.network);
      if (node.wsPath) q.set("path", node.wsPath);
      if (node.wsHost) q.set("host", node.wsHost);
      if (node.grpcServiceName) q.set("serviceName", node.grpcServiceName);
      if (node.skipCertVerify) q.set("allowInsecure", "1");
      const qs = q.toString();
      return `trojan://${encodeURIComponent(node.password || "")}@${host}:${node.port}${qs ? `?${qs}` : ""}#${hash}`;
    }
    case "ss": {
      const cred = encodeBase64Utf8(`${node.cipher || "aes-256-gcm"}:${node.password || ""}`);
      return `ss://${cred}@${host}:${node.port}#${hash}`;
    }
    case "vmess": {
      const payload = {
        v: "2",
        ps: node.name,
        add: node.server,
        port: node.port,
        id: node.uuid || "",
        aid: node.alterId ?? 0,
        scy: node.cipher || "auto",
        net: node.network || "tcp",
        type: "none",
        host: node.wsHost || node.sni || "",
        path: node.wsPath || "",
        tls: node.tls ? "tls" : "",
        sni: node.sni || "",
      };
      return `vmess://${encodeBase64Utf8(JSON.stringify(payload))}`;
    }
    case "socks5": {
      const auth =
        node.username || node.password
          ? `${encodeURIComponent(node.username || "")}:${encodeURIComponent(node.password || "")}@`
          : "";
      return `socks5://${auth}${host}:${node.port}#${hash}`;
    }
    case "hysteria2": {
      const q = new URLSearchParams();
      if (node.sni) q.set("sni", node.sni);
      if (node.obfs) q.set("obfs", node.obfs);
      if (node.obfsPassword) q.set("obfs-password", node.obfsPassword);
      if (node.skipCertVerify) q.set("insecure", "1");
      const qs = q.toString();
      return `hy2://${encodeURIComponent(node.password || "")}@${host}:${node.port}${qs ? `?${qs}` : ""}#${hash}`;
    }
    case "anytls": {
      const q = new URLSearchParams();
      q.set("type", "tcp");
      q.set("insecure", node.skipCertVerify ? "1" : "0");
      if (node.fingerprint) q.set("fp", node.fingerprint);
      if (node.sni) q.set("sni", node.sni);
      if (node.alpn?.length) q.set("alpn", node.alpn.join(","));
      return `anytls://${encodeURIComponent(node.password || "")}@${host}:${node.port}/?${q.toString()}#${hash}`;
    }
    case "tuic": {
      const q = new URLSearchParams();
      if (node.sni) q.set("sni", node.sni);
      if (node.congestionController) q.set("congestion_control", node.congestionController);
      if (node.udpRelayMode) q.set("udp_relay_mode", node.udpRelayMode);
      if (node.alpn?.length) q.set("alpn", node.alpn.join(","));
      if (node.skipCertVerify) q.set("allow_insecure", "1");
      return `tuic://${encodeURIComponent(node.uuid || "")}:${encodeURIComponent(node.password || "")}@${host}:${node.port}?${q.toString()}#${hash}`;
    }
    case "wireguard": {
      return `# wireguard (${node.name}) ${host}:${node.port}`;
    }
  }
}

export function parseMultipleProxyUris(input: string): {
  nodes: StandardNode[];
  errors: Array<{ line: number; raw: string; error: string }>;
} {
  const lines = input
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  const nodes: StandardNode[] = [];
  const errors: Array<{ line: number; raw: string; error: string }> = [];

  lines.forEach((line, idx) => {
    try {
      nodes.push(parseProxyUri(line));
    } catch (err) {
      errors.push({
        line: idx + 1,
        raw: line.slice(0, 80),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  return { nodes, errors };
}
