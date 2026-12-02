import { Plus, Trash2, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { LandingNodeRecord, ProxyProtocol, StandardNode } from "../../shared/types";
import { apiFetch } from "../lib/api";

export function LandingNodesPage() {
  const [nodes, setNodes] = useState<LandingNodeRecord[]>([]);
  const [uriInput, setUriInput] = useState("");
  const [msg, setMsg] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState<ProxyProtocol>("vless");
  const [server, setServer] = useState("");
  const [port, setPort] = useState(443);
  const [udpEnabled, setUdpEnabled] = useState(true);
  const [notes, setNotes] = useState("");
  const [rawUri, setRawUri] = useState("");
  const [configObj, setConfigObj] = useState<Record<string, unknown>>({});

  async function load() {
    setNodes(await apiFetch<LandingNodeRecord[]>("/api/landing-nodes"));
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleParseUri() {
    setMsg("");
    if (!uriInput.trim()) return;
    const res = await apiFetch<{
      nodes: StandardNode[];
      errors: Array<{ line: number; error: string }>;
    }>("/api/landing-nodes/parse-uri", {
      method: "POST",
      body: JSON.stringify({ uri: uriInput }),
    });

    if (res.nodes.length === 0) {
      setMsg(res.errors[0]?.error || "未能解析出有效节点");
      return;
    }

    const first = res.nodes[0];
    setName(first.name);
    setProtocol(first.protocol);
    setServer(first.server);
    setPort(first.port);
    setUdpEnabled(first.udp !== false);
    setRawUri(uriInput.trim());
    setConfigObj(first as unknown as Record<string, unknown>);
    setShowForm(true);
    setMsg(`已解析 ${first.protocol.toUpperCase()} 节点「${first.name}」，请核对后保存`);
  }

  async function handleSaveNode(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    try {
      await apiFetch("/api/landing-nodes", {
        method: "POST",
        body: JSON.stringify({
          name,
          protocol,
          server,
          port: Number(port),
          config: configObj,
          raw_uri: rawUri,
          udp_enabled: udpEnabled,
          enabled: true,
          notes,
        }),
      });
      setShowForm(false);
      setUriInput("");
      setName("");
      setServer("");
      setConfigObj({});
      setMsg("落地机已保存");
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "保存失败");
    }
  }

  function updateField(key: string, value: unknown) {
    setConfigObj((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#0F172A]">独享落地机节点池</h2>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
        >
          <Plus className="h-3.5 w-3.5" />
          手动录入
        </button>
      </div>

      <div className="rounded border border-[#E2E6EC] bg-white p-3">
        <div className="mb-1.5 text-xs font-medium text-[#334155]">
          粘贴 URI 一键解析（支持 vless://、trojan://、ss://、vmess://、socks5://、hy2://）
        </div>
        <div className="flex gap-2">
          <input
            value={uriInput}
            onChange={(e) => setUriInput(e.target.value)}
            placeholder="vless://uuid@ip:443?security=reality&pbk=...&sid=...&sni=...#美国家宽"
            className="flex-1 rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
          />
          <button
            onClick={handleParseUri}
            className="inline-flex shrink-0 items-center gap-1.5 rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1]"
          >
            <Wand2 className="h-3.5 w-3.5" />
            解析并填充
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs text-[#0369A1]">
          {msg}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSaveNode} className="rounded border border-[#E2E6EC] bg-white p-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-[#475569]">节点名称</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#475569]">协议</label>
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ProxyProtocol)}
                className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
              >
                <option value="vless">vless</option>
                <option value="trojan">trojan</option>
                <option value="ss">ss</option>
                <option value="vmess">vmess</option>
                <option value="socks5">socks5</option>
                <option value="hysteria2">hysteria2</option>
                <option value="anytls">anytls</option>
                <option value="tuic">tuic</option>
                <option value="wireguard">wireguard</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#475569]">服务器地址</label>
              <input
                required
                value={server}
                onChange={(e) => setServer(e.target.value)}
                className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#475569]">端口</label>
              <input
                required
                type="number"
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
              />
            </div>
          </div>

          {/* Protocol specific fields */}
          <div className="grid gap-3 border-t border-[#E2E6EC] pt-3 md:grid-cols-3">
            {(protocol === "vless" || protocol === "vmess" || protocol === "tuic") && (
              <input
                placeholder="UUID"
                value={String(configObj.uuid || "")}
                onChange={(e) => updateField("uuid", e.target.value)}
                className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
              />
            )}
            {(protocol === "trojan" || protocol === "ss" || protocol === "hysteria2" || protocol === "socks5" || protocol === "anytls" || protocol === "tuic") && (
              <input
                placeholder="密码 (Password)"
                value={String(configObj.password || "")}
                onChange={(e) => updateField("password", e.target.value)}
                className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
              />
            )}
            {protocol === "ss" && (
              <input
                placeholder="加密方式 (如 aes-256-gcm)"
                value={String(configObj.cipher || "aes-256-gcm")}
                onChange={(e) => updateField("cipher", e.target.value)}
                className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
              />
            )}
            {protocol === "socks5" && (
              <input
                placeholder="用户名 (可选)"
                value={String(configObj.username || "")}
                onChange={(e) => updateField("username", e.target.value)}
                className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
              />
            )}
            {protocol === "vless" && (
              <>
                <input
                  placeholder="Reality Public Key (pbk)"
                  value={String(configObj.realityPublicKey || "")}
                  onChange={(e) => updateField("realityPublicKey", e.target.value)}
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  placeholder="Reality Short ID (sid)"
                  value={String(configObj.realityShortId || "")}
                  onChange={(e) => updateField("realityShortId", e.target.value)}
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  placeholder="Flow (如 xtls-rprx-vision)"
                  value={String(configObj.flow || "")}
                  onChange={(e) => updateField("flow", e.target.value)}
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
              </>
            )}
            {protocol === "wireguard" && (
              <>
                <input
                  placeholder="Private Key"
                  value={String(configObj.privateKey || "")}
                  onChange={(e) => updateField("privateKey", e.target.value)}
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  placeholder="Peer Public Key"
                  value={String(configObj.publicKey || "")}
                  onChange={(e) => updateField("publicKey", e.target.value)}
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  placeholder="Interface IP (如 172.16.0.2/32)"
                  value={String(configObj.ip || "172.16.0.2/32")}
                  onChange={(e) => updateField("ip", e.target.value)}
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
              </>
            )}
            <input
              placeholder="SNI (可选)"
              value={String(configObj.sni || "")}
              onChange={(e) => updateField("sni", e.target.value)}
              className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
            />
            <input
              placeholder="备注（可选）"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[#334155]">
              <input
                type="checkbox"
                checked={udpEnabled}
                onChange={(e) => setUdpEnabled(e.target.checked)}
              />
              开启 UDP 转发
            </label>
            <button
              type="submit"
              className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1]"
            >
              保存落地机
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded border border-[#E2E6EC] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[#475569]">
            <tr>
              <th className="px-4 py-2 font-medium">名称</th>
              <th className="px-4 py-2 font-medium">协议</th>
              <th className="px-4 py-2 font-medium">地址</th>
              <th className="px-4 py-2 font-medium">UDP</th>
              <th className="px-4 py-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E6EC]">
            {nodes.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[#64748B]">
                  暂未录入落地机
                </td>
              </tr>
            ) : (
              nodes.map((n) => (
                <tr key={n.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2.5 font-medium text-[#0F172A]">{n.name}</td>
                  <td className="px-4 py-2.5 font-mono uppercase text-[#0284C7]">{n.protocol}</td>
                  <td className="px-4 py-2.5 font-mono text-[#475569]">
                    {n.server}:{n.port}
                  </td>
                  <td className="px-4 py-2.5 font-mono">
                    {n.udp_enabled === 1 ? "true" : "false"}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/landing-nodes/${n.id}`, { method: "DELETE" });
                        await load();
                      }}
                      className="rounded border border-[#E2E6EC] p-1 text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
