import { describe, expect, it } from "vitest";
import { parseMultipleProxyUris, parseProxyUri } from "../src/worker/engine/uri-parser";

describe("URI Parser", () => {
  it("parses VLESS + Reality + XTLS Vision", () => {
    const uri =
      "vless://12345678-1234-1234-1234-123456789abc@203.0.113.10:443?encryption=none&security=reality&pbk=LgJ9bNTyUqBLFkDA12-QgEL7c1yQ1ztk-V1Q-3OLXSk&sid=791ea42d7cb7&sni=gateway.icloud.com&fp=chrome&flow=xtls-rprx-vision&type=tcp#%E7%BE%8E%E5%9B%BD%E5%AE%B6%E5%AE%BD";
    const node = parseProxyUri(uri);
    expect(node).toMatchObject({
      name: "美国家宽",
      protocol: "vless",
      server: "203.0.113.10",
      port: 443,
      uuid: "12345678-1234-1234-1234-123456789abc",
      flow: "xtls-rprx-vision",
      realityPublicKey: "LgJ9bNTyUqBLFkDA12-QgEL7c1yQ1ztk-V1Q-3OLXSk",
      realityShortId: "791ea42d7cb7",
      sni: "gateway.icloud.com",
      tls: true,
      network: "tcp",
    });
  });

  it("parses Trojan WS", () => {
    const uri =
      "trojan://my-pass@jp.example.com:443?sni=jp.example.com&type=ws&path=%2Fws&host=cdn.example.com&allowInsecure=1#JP-Trojan";
    const node = parseProxyUri(uri);
    expect(node).toMatchObject({
      name: "JP-Trojan",
      protocol: "trojan",
      server: "jp.example.com",
      port: 443,
      password: "my-pass",
      network: "ws",
      wsPath: "/ws",
      wsHost: "cdn.example.com",
      skipCertVerify: true,
    });
  });

  it("parses SS SIP002 and Legacy Base64", () => {
    const sip002Creds = btoa("aes-256-gcm:secret123");
    const n1 = parseProxyUri(`ss://${sip002Creds}@1.2.3.4:8388#HK-SS`);
    expect(n1).toMatchObject({
      name: "HK-SS",
      protocol: "ss",
      server: "1.2.3.4",
      port: 8388,
      cipher: "aes-256-gcm",
      password: "secret123",
    });

    const legacyPayload = btoa("chacha20-ietf-poly1305:pass456@5.6.7.8:8443");
    const n2 = parseProxyUri(`ss://${legacyPayload}#SG-Legacy`);
    expect(n2).toMatchObject({
      name: "SG-Legacy",
      protocol: "ss",
      server: "5.6.7.8",
      port: 8443,
      cipher: "chacha20-ietf-poly1305",
      password: "pass456",
    });
  });

  it("parses VMess Base64 JSON", () => {
    const payload = {
      v: "2",
      ps: "TW-VMess",
      add: "tw.example.com",
      port: 443,
      id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      aid: 0,
      scy: "auto",
      net: "ws",
      host: "tw.example.com",
      path: "/v2",
      tls: "tls",
    };
    const encoded = btoa(JSON.stringify(payload));
    const node = parseProxyUri(`vmess://${encoded}`);
    expect(node).toMatchObject({
      name: "TW-VMess",
      protocol: "vmess",
      server: "tw.example.com",
      port: 443,
      network: "ws",
      tls: true,
      wsPath: "/v2",
    });
  });

  it("parses SOCKS5 and Hysteria2", () => {
    const socks = parseProxyUri("socks5://user1:pass1@198.51.100.2:1080#US-Resi");
    expect(socks).toMatchObject({
      name: "US-Resi",
      protocol: "socks5",
      server: "198.51.100.2",
      port: 1080,
      username: "user1",
      password: "pass1",
    });

    const hy2 = parseProxyUri(
      "hy2://hy2pass@hy.example.com:443?sni=hy.example.com&obfs=salamander&obfs-password=obfs123&insecure=1#Hy2-Exit"
    );
    expect(hy2).toMatchObject({
      name: "Hy2-Exit",
      protocol: "hysteria2",
      server: "hy.example.com",
      port: 443,
      password: "hy2pass",
      obfs: "salamander",
      obfsPassword: "obfs123",
      skipCertVerify: true,
    });
  });

  it("parses AnyTLS and TUIC URIs", () => {
    const anytls = parseProxyUri(
      "anytls://420b19ae-4e9a-432c-a9b1-f9cbeb8e4712@f587b7a.csnau.cn:443/?type=tcp&insecure=0&fp=chrome&sni=vod-stream-s-a1.csnau.cn#%F0%9F%87%AD%F0%9F%87%B0%20%E9%A6%99%E6%B8%AF%2001%20%5BS%5D"
    );
    expect(anytls).toMatchObject({
      name: "🇭🇰 香港 01 [S]",
      protocol: "anytls",
      server: "f587b7a.csnau.cn",
      port: 443,
      password: "420b19ae-4e9a-432c-a9b1-f9cbeb8e4712",
      sni: "vod-stream-s-a1.csnau.cn",
      fingerprint: "chrome",
      skipCertVerify: false,
    });

    const tuic = parseProxyUri(
      "tuic://11111111-2222-3333-4444-555555555555:tuicpass@tuic.example.com:443?sni=tuic.example.com&congestion_control=bbr&udp_relay_mode=native&alpn=h3#SG-TUIC"
    );
    expect(tuic).toMatchObject({
      name: "SG-TUIC",
      protocol: "tuic",
      server: "tuic.example.com",
      port: 443,
      uuid: "11111111-2222-3333-4444-555555555555",
      password: "tuicpass",
      congestionController: "bbr",
      udpRelayMode: "native",
      alpn: ["h3"],
    });
  });

  it("parses multiple lines and collects errors without aborting", () => {
    const res = parseMultipleProxyUris(
      "socks5://u:p@1.1.1.1:1080#OK\ninvalid://foo\n"
    );
    expect(res.nodes).toHaveLength(1);
    expect(res.errors).toHaveLength(1);
  });
});
