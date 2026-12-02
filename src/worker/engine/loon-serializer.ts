import type { StandardNode } from "../../shared/types";
import { sanitizeNodeName } from "./uri-parser";

function q(val: string | undefined): string {
  const safe = (val ?? "").replace(/"/g, "");
  return `"${safe}"`;
}

export function serializeNodeToLoon(
  node: StandardNode,
  options?: { forceUdp?: boolean }
): string {
  const name = sanitizeNodeName(node.name, `${node.protocol}-${node.server}`);
  const udp = options?.forceUdp ? true : node.udp !== false;
  const parts: string[] = [];

  switch (node.protocol) {
    case "vless": {
      parts.push("VLESS", node.server, String(node.port), q(node.uuid));
      parts.push(`transport=${node.network || "tcp"}`);
      if (node.flow) parts.push(`flow=${node.flow}`);
      if (node.realityPublicKey) {
        parts.push(`public-key=${q(node.realityPublicKey)}`);
        if (node.realityShortId) parts.push(`short-id=${q(node.realityShortId)}`);
        if (node.sni) parts.push(`sni=${q(node.sni)}`);
      } else if (node.tls) {
        parts.push("over-tls=true");
        if (node.sni) parts.push(`tls-name=${q(node.sni)}`);
      }
      if (node.network === "ws") {
        if (node.wsPath) parts.push(`path=${q(node.wsPath)}`);
        if (node.wsHost) parts.push(`host=${q(node.wsHost)}`);
      } else if (node.network === "grpc" && node.grpcServiceName) {
        parts.push(`grpc-service-name=${q(node.grpcServiceName)}`);
      }
      if (node.skipCertVerify) parts.push("skip-cert-verify=true");
      parts.push(`udp=${udp ? "true" : "false"}`);
      if (node.realityPublicKey) parts.push("block-quic=false");
      break;
    }

    case "trojan": {
      parts.push("trojan", node.server, String(node.port), q(node.password));
      if (node.sni) parts.push(`tls-name=${q(node.sni)}`);
      if (node.network && node.network !== "tcp") {
        parts.push(`transport=${node.network}`);
        if (node.network === "ws") {
          if (node.wsPath) parts.push(`path=${q(node.wsPath)}`);
          if (node.wsHost) parts.push(`host=${q(node.wsHost)}`);
        } else if (node.network === "grpc" && node.grpcServiceName) {
          parts.push(`grpc-service-name=${q(node.grpcServiceName)}`);
        }
      }
      parts.push(`skip-cert-verify=${node.skipCertVerify ? "true" : "false"}`);
      parts.push(`udp=${udp ? "true" : "false"}`);
      break;
    }

    case "ss": {
      parts.push(
        "Shadowsocks",
        node.server,
        String(node.port),
        node.cipher || "aes-256-gcm",
        q(node.password)
      );
      if (node.plugin === "obfs-local" || node.plugin === "simple-obfs") {
        const mode = node.pluginOpts?.mode ? String(node.pluginOpts.mode) : "http";
        const host = node.pluginOpts?.host ? String(node.pluginOpts.host) : "";
        parts.push(`obfs-name=${mode}`);
        if (host) parts.push(`obfs-host=${q(host)}`);
      }
      parts.push(`udp=${udp ? "true" : "false"}`);
      break;
    }

    case "vmess": {
      parts.push(
        "vmess",
        node.server,
        String(node.port),
        node.cipher || "auto",
        q(node.uuid)
      );
      parts.push(`transport=${node.network || "tcp"}`);
      if (node.tls) {
        parts.push("over-tls=true");
        if (node.sni) parts.push(`tls-name=${q(node.sni)}`);
      }
      if (node.network === "ws") {
        if (node.wsPath) parts.push(`path=${q(node.wsPath)}`);
        if (node.wsHost) parts.push(`host=${q(node.wsHost)}`);
      }
      if (node.skipCertVerify) parts.push("skip-cert-verify=true");
      parts.push(`udp=${udp ? "true" : "false"}`);
      break;
    }

    case "socks5": {
      parts.push("socks5", node.server, String(node.port));
      if (node.username !== undefined) parts.push(q(node.username));
      if (node.password !== undefined) parts.push(q(node.password));
      if (node.tls) {
        parts.push("over-tls=true");
        if (node.skipCertVerify) parts.push("skip-cert-verify=true");
      }
      parts.push(`udp=${udp ? "true" : "false"}`);
      break;
    }

    case "hysteria2": {
      parts.push("Hysteria2", node.server, String(node.port), q(node.password));
      if (node.sni) parts.push(`sni=${q(node.sni)}`);
      parts.push(`skip-cert-verify=${node.skipCertVerify ? "true" : "false"}`);
      if (node.obfsPassword) parts.push(`salamander=${q(node.obfsPassword)}`);
      if (node.upMbps) parts.push(`up=${node.upMbps}`);
      if (node.downMbps) parts.push(`down=${node.downMbps}`);
      parts.push(`udp=${udp ? "true" : "false"}`);
      break;
    }

    case "wireguard": {
      parts.push("wireguard");
      parts.push(`interface-ip=${q(node.ip || "172.16.0.2/32")}`);
      if (node.ipv6) parts.push(`interface-ipv6=${q(node.ipv6)}`);
      parts.push(`private-key=${q(node.privateKey || "")}`);
      if (node.mtu) parts.push(`mtu=${node.mtu}`);
      const peerFields = [
        `public-key=${q(node.publicKey || "")}`,
        `allowed-ips="0.0.0.0/0,::/0"`,
        `endpoint="${node.server}:${node.port}"`,
      ];
      if (node.presharedKey) peerFields.push(`preshared-key=${q(node.presharedKey)}`);
      if (node.reserved && node.reserved.length === 3) {
        peerFields.push(`reserved=[${node.reserved.join(",")}]`);
      }
      parts.push(`peers=[{${peerFields.join(", ")}}]`);
      break;
    }

    case "anytls": {
      parts.push("anytls", node.server, String(node.port), q(node.password));
      parts.push(`udp=${udp ? "true" : "false"}`);
      if (node.sni) parts.push(`sni=${q(node.sni)}`);
      parts.push(`skip-cert-verify=${node.skipCertVerify ? "true" : "false"}`);
      break;
    }

    case "tuic": {
      parts.push("TUIC", node.server, String(node.port), q(node.uuid), q(node.password));
      if (node.sni) parts.push(`sni=${q(node.sni)}`);
      if (node.alpn?.length) parts.push(`alpn=${q(node.alpn.join(","))}`);
      if (node.congestionController) parts.push(`congestion-control=${node.congestionController}`);
      if (node.udpRelayMode) parts.push(`udp-relay-mode=${node.udpRelayMode}`);
      parts.push(`skip-cert-verify=${node.skipCertVerify ? "true" : "false"}`);
      break;
    }
  }

  return `${name} = ${parts.join(", ")}`;
}
