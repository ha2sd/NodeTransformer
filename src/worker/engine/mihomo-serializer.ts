import type { StandardNode } from "../../shared/types";
import { sanitizeNodeName } from "./uri-parser";

export function serializeNodeToMihomo(
  node: StandardNode,
  options?: { overrideName?: string; dialerProxy?: string; forceUdp?: boolean }
): Record<string, unknown> {
  const name = sanitizeNodeName(
    options?.overrideName || node.name,
    `${node.protocol}-${node.server}`
  );
  const udp = options?.forceUdp ? true : node.udp !== false;

  const base: Record<string, unknown> = {
    name,
    type: node.protocol,
    server: node.server,
    port: node.port,
    udp,
  };

  if (options?.dialerProxy) {
    base["dialer-proxy"] = options.dialerProxy;
  }

  switch (node.protocol) {
    case "vless": {
      base.uuid = node.uuid || "";
      if (node.flow) base.flow = node.flow;
      if (node.tls || node.realityPublicKey) base.tls = true;
      if (node.sni) base.servername = node.sni;
      if (node.network) base.network = node.network;
      if (node.fingerprint) base["client-fingerprint"] = node.fingerprint;
      if (node.skipCertVerify) base["skip-cert-verify"] = true;
      if (node.alpn?.length) base.alpn = node.alpn;
      if (node.realityPublicKey) {
        base["reality-opts"] = {
          "public-key": node.realityPublicKey,
          ...(node.realityShortId ? { "short-id": node.realityShortId } : {}),
        };
      }
      if (node.network === "ws") {
        base["ws-opts"] = {
          path: node.wsPath || "/",
          ...(node.wsHost ? { headers: { Host: node.wsHost } } : {}),
        };
      } else if (node.network === "grpc" && node.grpcServiceName) {
        base["grpc-opts"] = { "grpc-service-name": node.grpcServiceName };
      }
      break;
    }

    case "trojan": {
      base.password = node.password || "";
      if (node.sni) base.sni = node.sni;
      if (node.skipCertVerify) base["skip-cert-verify"] = true;
      if (node.alpn?.length) base.alpn = node.alpn;
      if (node.fingerprint) base["client-fingerprint"] = node.fingerprint;
      if (node.network && node.network !== "tcp") {
        base.network = node.network;
        if (node.network === "ws") {
          base["ws-opts"] = {
            path: node.wsPath || "/",
            ...(node.wsHost ? { headers: { Host: node.wsHost } } : {}),
          };
        } else if (node.network === "grpc" && node.grpcServiceName) {
          base["grpc-opts"] = { "grpc-service-name": node.grpcServiceName };
        }
      }
      break;
    }

    case "ss": {
      base.cipher = node.cipher || "aes-256-gcm";
      base.password = node.password || "";
      if (node.plugin) {
        base.plugin = node.plugin;
        if (node.pluginOpts) base["plugin-opts"] = node.pluginOpts;
      }
      break;
    }

    case "vmess": {
      base.uuid = node.uuid || "";
      base.alterId = node.alterId ?? 0;
      base.cipher = node.cipher || "auto";
      if (node.tls) base.tls = true;
      if (node.sni) base.servername = node.sni;
      if (node.skipCertVerify) base["skip-cert-verify"] = true;
      if (node.network && node.network !== "tcp") {
        base.network = node.network;
        if (node.network === "ws") {
          base["ws-opts"] = {
            path: node.wsPath || "/",
            ...(node.wsHost ? { headers: { Host: node.wsHost } } : {}),
          };
        }
      }
      break;
    }

    case "socks5": {
      if (node.username) base.username = node.username;
      if (node.password) base.password = node.password;
      if (node.tls) base.tls = true;
      if (node.skipCertVerify) base["skip-cert-verify"] = true;
      break;
    }

    case "hysteria2": {
      base.password = node.password || "";
      if (node.sni) base.sni = node.sni;
      if (node.skipCertVerify) base["skip-cert-verify"] = true;
      if (node.obfs) base.obfs = node.obfs;
      if (node.obfsPassword) base["obfs-password"] = node.obfsPassword;
      if (node.upMbps) base.up = `${node.upMbps} Mbps`;
      if (node.downMbps) base.down = `${node.downMbps} Mbps`;
      if (node.alpn?.length) base.alpn = node.alpn;
      break;
    }

    case "wireguard": {
      base["private-key"] = node.privateKey || "";
      base["public-key"] = node.publicKey || "";
      base.ip = node.ip || "172.16.0.2/32";
      if (node.ipv6) base.ipv6 = node.ipv6;
      if (node.presharedKey) base["preshared-key"] = node.presharedKey;
      if (node.mtu) base.mtu = node.mtu;
      if (node.reserved?.length) base.reserved = node.reserved;
      break;
    }

    case "anytls": {
      base.password = node.password || "";
      if (node.sni) base.sni = node.sni;
      if (node.fingerprint) base["client-fingerprint"] = node.fingerprint;
      if (node.alpn?.length) base.alpn = node.alpn;
      if (node.skipCertVerify !== undefined) base["skip-cert-verify"] = node.skipCertVerify;
      if (node.tfo !== undefined) base.tfo = node.tfo;
      if (node.idleSessionCheckInterval !== undefined) {
        base["idle-session-check-interval"] = node.idleSessionCheckInterval;
      }
      if (node.idleSessionTimeout !== undefined) {
        base["idle-session-timeout"] = node.idleSessionTimeout;
      }
      if (node.minIdleSession !== undefined) {
        base["min-idle-session"] = node.minIdleSession;
      }
      break;
    }

    case "tuic": {
      base.uuid = node.uuid || "";
      base.password = node.password || "";
      if (node.sni) base.sni = node.sni;
      if (node.alpn?.length) base.alpn = node.alpn;
      if (node.congestionController) base["congestion-controller"] = node.congestionController;
      if (node.udpRelayMode) base["udp-relay-mode"] = node.udpRelayMode;
      if (node.skipCertVerify !== undefined) base["skip-cert-verify"] = node.skipCertVerify;
      break;
    }
  }

  return base;
}
