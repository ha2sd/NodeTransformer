import { ArrowLeftRight, Copy, FileText, Pencil, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import type { AirportMeta, BaseConfigMeta } from "../../shared/types";
import { apiFetch } from "../lib/api";

const UA_PRESETS = [
  "clash-verge/v2.2.3",
  "clash.meta",
  "Loon/3.2.4",
  "v2rayN/6.0",
  "mihomo/1.18.0",
];

export function SourcesPage() {
  const [airports, setAirports] = useState<AirportMeta[]>([]);
  const [bases, setBases] = useState<BaseConfigMeta[]>([]);
  const [msg, setMsg] = useState("");

  // Add airport form
  const [showAddAirport, setShowAddAirport] = useState(false);
  const [newAirport, setNewAirport] = useState({
    name: "",
    url: "",
    user_agent: "clash-verge/v2.2.3",
    exclude_regex: "",
    name_prefix: "",
    is_primary: false,
  });

  // Edit airport modal
  const [editingAirport, setEditingAirport] = useState<{
    id: string;
    name: string;
    url: string;
    user_agent: string;
    name_prefix: string;
    exclude_regex: string;
    include_regex: string;
    is_primary: boolean;
    enabled: boolean;
  } | null>(null);

  // Convert modal
  const [showConvert, setShowConvert] = useState(false);
  const [convertInput, setConvertInput] = useState({
    url: "",
    raw_content: "",
    user_agent: "clash-verge/v2.2.3",
    target_format: "loon" as "loon" | "mihomo" | "uri" | "base64",
    exclude_regex: "",
  });
  const [converting, setConverting] = useState(false);
  const [convertResult, setConvertResult] = useState<{
    detected_format: string;
    raw_count: number;
    node_count: number;
    userinfo_header: string;
    converted_text: string;
    warnings: string[];
  } | null>(null);
  const [convertError, setConvertError] = useState("");
  const [saveTargetAirportId, setSaveTargetAirportId] = useState("");

  // Snapshot modal
  const [snapshotTarget, setSnapshotTarget] = useState<AirportMeta | null>(null);
  const [snapshotText, setSnapshotText] = useState("");
  const [snapshotUserinfo, setSnapshotUserinfo] = useState("");

  // Base modal
  const [showAddBase, setShowAddBase] = useState(false);
  const [newBase, setNewBase] = useState({
    name: "",
    format: "loon" as "loon" | "mihomo",
    source_type: "remote" as "remote" | "inline",
    url: "",
    inline_content: "",
    is_active: true,
  });
  const [viewingBase, setViewingBase] = useState<{ meta: BaseConfigMeta; content: string } | null>(
    null
  );

  async function load() {
    const [a, b] = await Promise.all([
      apiFetch<AirportMeta[]>("/api/airports"),
      apiFetch<BaseConfigMeta[]>("/api/bases"),
    ]);
    setAirports(a);
    setBases(b);
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleAddAirport(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/airports", {
      method: "POST",
      body: JSON.stringify(newAirport),
    });
    setNewAirport({
      name: "",
      url: "",
      user_agent: "clash-verge/v2.2.3",
      exclude_regex: "",
      name_prefix: "",
      is_primary: false,
    });
    setShowAddAirport(false);
    setMsg("机场已添加，可点击「同步」拉取节点");
    await load();
  }

  async function handleSaveEditAirport(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAirport) return;
    await apiFetch(`/api/airports/${editingAirport.id}`, {
      method: "PUT",
      body: JSON.stringify({
        name: editingAirport.name,
        url: editingAirport.url,
        user_agent: editingAirport.user_agent,
        name_prefix: editingAirport.name_prefix,
        exclude_regex: editingAirport.exclude_regex,
        include_regex: editingAirport.include_regex,
        is_primary: editingAirport.is_primary,
        enabled: editingAirport.enabled,
      }),
    });
    setEditingAirport(null);
    setMsg("机场配置已更新");
    await load();
  }

  async function handleConvertSubmit(e: React.FormEvent) {
    e.preventDefault();
    setConverting(true);
    setConvertError("");
    setConvertResult(null);
    try {
      const res = await apiFetch<{
        detected_format: string;
        raw_count: number;
        node_count: number;
        userinfo_header: string;
        converted_text: string;
        warnings: string[];
      }>("/api/airports/convert", {
        method: "POST",
        body: JSON.stringify(convertInput),
      });
      setConvertResult(res);
      if (!saveTargetAirportId && airports[0]) {
        setSaveTargetAirportId(airports[0].id);
      }
    } catch (err) {
      setConvertError(err instanceof Error ? err.message : "转码失败");
    } finally {
      setConverting(false);
    }
  }

  async function handleSaveConvertedToAirport() {
    if (!convertResult || !saveTargetAirportId) return;
    const res = await apiFetch<{ ok: boolean; nodeCount: number; error?: string }>(
      `/api/airports/${saveTargetAirportId}/snapshot`,
      {
        method: "POST",
        body: JSON.stringify({
          raw_content: convertResult.converted_text,
          userinfo_header: convertResult.userinfo_header || undefined,
        }),
      }
    );
    setShowConvert(false);
    setMsg(res.ok ? `已将转码结果写入机场缓存（${res.nodeCount} 个节点）` : `保存失败：${res.error}`);
    await load();
  }

  async function handleSyncAirport(id: string) {
    setMsg("");
    try {
      const res = await apiFetch<{ ok: boolean; nodeCount: number; error?: string }>(
        `/api/airports/${id}/sync`,
        { method: "POST" }
      );
      setMsg(res.ok ? `同步成功，已清洗 ${res.nodeCount} 个节点` : `同步失败：${res.error}`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "同步失败");
    }
    await load();
  }

  async function handleSnapshotSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!snapshotTarget) return;
    const res = await apiFetch<{ ok: boolean; nodeCount: number; error?: string }>(
      `/api/airports/${snapshotTarget.id}/snapshot`,
      {
        method: "POST",
        body: JSON.stringify({
          raw_content: snapshotText,
          userinfo_header: snapshotUserinfo || undefined,
        }),
      }
    );
    setSnapshotTarget(null);
    setSnapshotText("");
    setSnapshotUserinfo("");
    setMsg(res.ok ? `快照导入成功：${res.nodeCount} 个节点` : `导入失败：${res.error}`);
    await load();
  }

  async function handleSyncBase(id: string) {
    setMsg("");
    try {
      const res = await apiFetch<{ ok: boolean; error?: string }>(`/api/bases/${id}/sync`, {
        method: "POST",
      });
      setMsg(res.ok ? "基座配置已更新" : `拉取失败：${res.error}`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "拉取失败");
    }
    await load();
  }

  async function handleActivateBase(b: BaseConfigMeta) {
    await apiFetch(`/api/bases/${b.id}`, {
      method: "PUT",
      body: JSON.stringify({ is_active: true }),
    });
    await load();
  }

  async function handleOpenBaseContent(b: BaseConfigMeta) {
    const res = await apiFetch<{ id: string; content: string }>(`/api/bases/${b.id}/content`);
    setViewingBase({ meta: b, content: res.content });
  }

  async function handleSaveBaseContent() {
    if (!viewingBase) return;
    await apiFetch(`/api/bases/${viewingBase.meta.id}`, {
      method: "PUT",
      body: JSON.stringify({
        source_type: "inline",
        inline_content: viewingBase.content,
      }),
    });
    setViewingBase(null);
    setMsg("基座文本已保存为本地托管模板");
    await load();
  }

  async function handleAddBase(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/bases", {
      method: "POST",
      body: JSON.stringify(newBase),
    });
    setShowAddBase(false);
    setNewBase({
      name: "",
      format: "loon",
      source_type: "remote",
      url: "",
      inline_content: "",
      is_active: true,
    });
    await load();
  }

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs text-[#0369A1]">
          {msg}
        </div>
      )}

      {/* Airports Section */}
      <section className="rounded border border-[#E2E6EC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[#0F172A]">机场订阅源</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setShowConvert(true);
                setConvertError("");
                if (!saveTargetAirportId && airports[0]) setSaveTargetAirportId(airports[0].id);
              }}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              订阅转码
            </button>
            <button
              onClick={() => setShowAddAirport((v) => !v)}
              className="inline-flex items-center gap-1 rounded bg-[#0284C7] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0369A1]"
            >
              <Plus className="h-3.5 w-3.5" />
              添加机场
            </button>
          </div>
        </div>

        {showAddAirport && (
          <form onSubmit={handleAddAirport} className="grid gap-3 border-b border-[#E2E6EC] bg-[#F8FAFC] p-4 md:grid-cols-3">
            <input
              required
              placeholder="机场名称"
              value={newAirport.name}
              onChange={(e) => setNewAirport({ ...newAirport, name: e.target.value })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              placeholder="订阅 URL（可留空后用离线快照）"
              value={newAirport.url}
              onChange={(e) => setNewAirport({ ...newAirport, url: e.target.value })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs md:col-span-2"
            />
            <input
              placeholder="User-Agent"
              value={newAirport.user_agent}
              onChange={(e) => setNewAirport({ ...newAirport, user_agent: e.target.value })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs"
            />
            <input
              placeholder="节点名前缀（可选，如 [A] ）"
              value={newAirport.name_prefix}
              onChange={(e) => setNewAirport({ ...newAirport, name_prefix: e.target.value })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              placeholder="排除正则（留空使用内置清洗）"
              value={newAirport.exclude_regex}
              onChange={(e) => setNewAirport({ ...newAirport, exclude_regex: e.target.value })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs"
            />
            <div className="flex items-center justify-between md:col-span-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={newAirport.is_primary}
                  onChange={(e) => setNewAirport({ ...newAirport, is_primary: e.target.checked })}
                />
                设为主机场（优先透传流量头）
              </label>
              <button
                type="submit"
                className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1]"
              >
                保存机场
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[#475569]">
              <tr>
                <th className="px-4 py-2 font-medium">名称</th>
                <th className="px-4 py-2 font-medium">节点数 (原始/清洗)</th>
                <th className="px-4 py-2 font-medium">状态</th>
                <th className="px-4 py-2 font-medium">最近同步</th>
                <th className="px-4 py-2 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC]">
              {airports.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-[#64748B]">
                    暂未添加机场订阅源
                  </td>
                </tr>
              ) : (
                airports.map((a) => (
                  <tr key={a.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-[#0F172A]">
                        {a.name}{" "}
                        {a.is_primary === 1 && (
                          <span className="ml-1 rounded bg-[#E0F2FE] px-1.5 py-0.5 text-[10px] text-[#0369A1]">
                            主
                          </span>
                        )}
                      </div>
                      <div className="max-w-xs truncate font-mono text-[11px] text-[#64748B]">
                        {a.url || "仅离线快照"}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      {a.raw_node_count} / <span className="font-semibold text-[#0F172A]">{a.node_count}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 font-mono text-[11px] ${
                          a.last_status === "success"
                            ? "bg-[#ECFDF5] text-[#059669]"
                            : a.last_status === "error"
                              ? "bg-[#FEF2F2] text-[#DC2626]"
                              : "bg-[#F1F5F9] text-[#64748B]"
                        }`}
                      >
                        {a.last_status}
                      </span>
                      {a.last_error && (
                        <div className="mt-0.5 max-w-xs truncate text-[11px] text-[#DC2626]">
                          {a.last_error}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[#64748B]">
                      {a.last_sync_at ? a.last_sync_at.slice(0, 19).replace("T", " ") : "-"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => handleSyncAirport(a.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] px-2 py-1 hover:bg-[#F1F5F9]"
                        >
                          <RefreshCw className="h-3 w-3" />
                          同步
                        </button>
                        <button
                          onClick={() => setSnapshotTarget(a)}
                          className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] px-2 py-1 hover:bg-[#F1F5F9]"
                        >
                          <Upload className="h-3 w-3" />
                          导入快照
                        </button>
                        <button
                          onClick={() =>
                            setEditingAirport({
                              id: a.id,
                              name: a.name,
                              url: a.url,
                              user_agent: a.user_agent,
                              name_prefix: a.name_prefix,
                              exclude_regex: a.exclude_regex,
                              include_regex: a.include_regex,
                              is_primary: a.is_primary === 1,
                              enabled: a.enabled === 1,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] px-2 py-1 hover:bg-[#F1F5F9]"
                        >
                          <Pencil className="h-3 w-3" />
                          编辑
                        </button>
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/airports/${a.id}`, { method: "DELETE" });
                            await load();
                          }}
                          className="rounded border border-[#E2E6EC] p-1 text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Base Configs Section */}
      <section className="rounded border border-[#E2E6EC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[#0F172A]">基座配置源 (Loon / Mihomo)</h2>
          <button
            onClick={() => setShowAddBase((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <Plus className="h-3.5 w-3.5" />
            添加基座
          </button>
        </div>

        {showAddBase && (
          <form onSubmit={handleAddBase} className="grid gap-3 border-b border-[#E2E6EC] bg-[#F8FAFC] p-4 md:grid-cols-3">
            <input
              required
              placeholder="基座名称"
              value={newBase.name}
              onChange={(e) => setNewBase({ ...newBase, name: e.target.value })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
            />
            <select
              value={newBase.format}
              onChange={(e) => setNewBase({ ...newBase, format: e.target.value as "loon" | "mihomo" })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="loon">Loon (.lcf / .conf)</option>
              <option value="mihomo">Mihomo (.yaml)</option>
            </select>
            <select
              value={newBase.source_type}
              onChange={(e) =>
                setNewBase({ ...newBase, source_type: e.target.value as "remote" | "inline" })
              }
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="remote">远程 URL</option>
              <option value="inline">静态文本托管</option>
            </select>
            {newBase.source_type === "remote" ? (
              <input
                required
                placeholder="远程基座 URL"
                value={newBase.url}
                onChange={(e) => setNewBase({ ...newBase, url: e.target.value })}
                className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs md:col-span-3"
              />
            ) : (
              <textarea
                required
                rows={4}
                placeholder="粘贴 Loon .conf 或 Mihomo .yaml 模板"
                value={newBase.inline_content}
                onChange={(e) => setNewBase({ ...newBase, inline_content: e.target.value })}
                className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs md:col-span-3"
              />
            )}
            <div className="flex justify-end md:col-span-3">
              <button
                type="submit"
                className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white"
              >
                保存基座
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[#475569]">
              <tr>
                <th className="px-4 py-2 font-medium">名称</th>
                <th className="px-4 py-2 font-medium">格式</th>
                <th className="px-4 py-2 font-medium">来源</th>
                <th className="px-4 py-2 font-medium">状态</th>
                <th className="px-4 py-2 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EC]">
              {bases.map((b) => (
                <tr key={b.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-[#0F172A]">
                      {b.name}
                      {b.is_active === 1 && (
                        <span className="ml-1.5 rounded bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] text-[#059669]">
                          当前启用
                        </span>
                      )}
                    </div>
                    <div className="max-w-md truncate font-mono text-[11px] text-[#64748B]">
                      {b.url || "静态文本"}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono uppercase">{b.format}</td>
                  <td className="px-4 py-2.5 font-mono">{b.source_type}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">{b.last_status}</td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {b.is_active !== 1 && (
                        <button
                          onClick={() => handleActivateBase(b)}
                          className="rounded border border-[#E2E6EC] px-2 py-1 text-[#0284C7] hover:bg-[#F0F9FF]"
                        >
                          设为启用
                        </button>
                      )}
                      {b.source_type === "remote" && (
                        <button
                          onClick={() => handleSyncBase(b.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] px-2 py-1 hover:bg-[#F1F5F9]"
                        >
                          <RefreshCw className="h-3 w-3" />
                          同步
                        </button>
                      )}
                      <button
                        onClick={() => handleOpenBaseContent(b)}
                        className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] px-2 py-1 hover:bg-[#F1F5F9]"
                      >
                        <FileText className="h-3 w-3" />
                        查看/编辑
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Snapshot Modal */}
      {snapshotTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <form
            onSubmit={handleSnapshotSubmit}
            className="w-full max-w-xl rounded-md border border-[#E2E6EC] bg-white p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#E2E6EC] pb-2">
              <span className="text-sm font-semibold">导入离线订阅快照：{snapshotTarget.name}</span>
              <button
                type="button"
                onClick={() => setSnapshotTarget(null)}
                className="text-xs text-[#64748B]"
              >
                关闭
              </button>
            </div>
            <input
              placeholder="可选：手动指定 Subscription-Userinfo（如 upload=0; download=0; total=107374182400; expire=1799999999）"
              value={snapshotUserinfo}
              onChange={(e) => setSnapshotUserinfo(e.target.value)}
              className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#334155] hover:bg-[#F1F5F9]">
                从本地文件读取 (.yaml / .txt / .conf)
                <input
                  type="file"
                  accept=".yaml,.yml,.txt,.conf,.lcf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setSnapshotText(await file.text());
                    }
                  }}
                />
              </label>
              <span className="text-[11px] text-[#64748B]">自动识别 YAML / Base64 / Loon / URI</span>
            </div>
            <textarea
              required
              rows={10}
              placeholder="粘贴 Clash YAML / Base64 / Loon 单行 / 明文节点 URI 列表"
              value={snapshotText}
              onChange={(e) => setSnapshotText(e.target.value)}
              className="w-full rounded border border-[#CBD5E1] p-2.5 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSnapshotTarget(null)}
                className="rounded border border-[#E2E6EC] px-3 py-1.5 text-xs"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white"
              >
                解析并写入缓存
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Airport Modal */}
      {editingAirport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <form
            onSubmit={handleSaveEditAirport}
            className="w-full max-w-xl rounded-md border border-[#E2E6EC] bg-white p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#E2E6EC] pb-2">
              <span className="text-sm font-semibold">编辑机场：{editingAirport.name}</span>
              <button
                type="button"
                onClick={() => setEditingAirport(null)}
                className="text-xs text-[#64748B]"
              >
                关闭
              </button>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#475569]">名称</label>
                <input
                  required
                  value={editingAirport.name}
                  onChange={(e) => setEditingAirport({ ...editingAirport, name: e.target.value })}
                  className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#475569]">User-Agent</label>
                <input
                  required
                  value={editingAirport.user_agent}
                  onChange={(e) =>
                    setEditingAirport({ ...editingAirport, user_agent: e.target.value })
                  }
                  className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
                <div className="mt-1 flex flex-wrap gap-1">
                  {UA_PRESETS.map((ua) => (
                    <button
                      key={ua}
                      type="button"
                      onClick={() => setEditingAirport({ ...editingAirport, user_agent: ua })}
                      className="rounded border border-[#E2E6EC] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] text-[#475569] hover:border-[#0284C7]"
                    >
                      {ua}
                    </button>
                  ))}
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs text-[#475569]">订阅 URL</label>
                <input
                  value={editingAirport.url}
                  onChange={(e) => setEditingAirport({ ...editingAirport, url: e.target.value })}
                  className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#475569]">节点名前缀</label>
                <input
                  value={editingAirport.name_prefix}
                  onChange={(e) =>
                    setEditingAirport({ ...editingAirport, name_prefix: e.target.value })
                  }
                  className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#475569]">排除正则</label>
                <input
                  value={editingAirport.exclude_regex}
                  onChange={(e) =>
                    setEditingAirport({ ...editingAirport, exclude_regex: e.target.value })
                  }
                  className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-4 text-xs text-[#334155]">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingAirport.is_primary}
                    onChange={(e) =>
                      setEditingAirport({ ...editingAirport, is_primary: e.target.checked })
                    }
                  />
                  主机场
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingAirport.enabled}
                    onChange={(e) =>
                      setEditingAirport({ ...editingAirport, enabled: e.target.checked })
                    }
                  />
                  启用
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAirport(null)}
                  className="rounded border border-[#E2E6EC] px-3 py-1.5 text-xs"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white"
                >
                  保存修改
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Convert Modal */}
      {showConvert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-3xl rounded-md border border-[#E2E6EC] bg-white p-4 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E6EC] pb-2">
              <span className="text-sm font-semibold">订阅转码（Base64 / URL编码 / YAML / Loon / URI 互转）</span>
              <button
                type="button"
                onClick={() => setShowConvert(false)}
                className="text-xs text-[#64748B]"
              >
                关闭
              </button>
            </div>

            <form onSubmit={handleConvertSubmit} className="space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <input
                  placeholder="订阅 URL（可选，与下方原文二选一）"
                  value={convertInput.url}
                  onChange={(e) => setConvertInput({ ...convertInput, url: e.target.value })}
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs md:col-span-2"
                />
                <input
                  placeholder="User-Agent"
                  value={convertInput.user_agent}
                  onChange={(e) =>
                    setConvertInput({ ...convertInput, user_agent: e.target.value })
                  }
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                />
                <select
                  value={convertInput.target_format}
                  onChange={(e) =>
                    setConvertInput({
                      ...convertInput,
                      target_format: e.target.value as "loon" | "mihomo" | "uri" | "base64",
                    })
                  }
                  className="rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                >
                  <option value="loon">输出 Loon 节点列表</option>
                  <option value="mihomo">输出 Mihomo YAML</option>
                  <option value="uri">输出明文 URI 列表</option>
                  <option value="base64">输出 Base64 订阅</option>
                </select>
              </div>
              <textarea
                rows={4}
                placeholder="或直接粘贴 Base64 / URL 编码 / Clash YAML / Loon / URI 原文"
                value={convertInput.raw_content}
                onChange={(e) =>
                  setConvertInput({ ...convertInput, raw_content: e.target.value })
                }
                className="w-full rounded border border-[#CBD5E1] p-2.5 font-mono text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={converting}
                  className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1] disabled:opacity-50"
                >
                  {converting ? "转码中..." : "开始转码"}
                </button>
              </div>
            </form>

            {convertError && (
              <div className="rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
                {convertError}
              </div>
            )}

            {convertResult && (
              <div className="space-y-2 border-t border-[#E2E6EC] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap gap-3 font-mono text-[#334155]">
                    <span>识别格式: {convertResult.detected_format}</span>
                    <span>
                      节点: {convertResult.node_count} / {convertResult.raw_count}
                    </span>
                    {convertResult.userinfo_header && (
                      <span className="text-[#059669]">含流量头</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard.writeText(convertResult.converted_text)}
                      className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2.5 py-1 text-xs hover:bg-[#F8FAFC]"
                    >
                      <Copy className="h-3 w-3" />
                      复制结果
                    </button>
                    {airports.length > 0 && (
                      <>
                        <select
                          value={saveTargetAirportId}
                          onChange={(e) => setSaveTargetAirportId(e.target.value)}
                          className="rounded border border-[#CBD5E1] px-2 py-1 text-xs"
                        >
                          {airports.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleSaveConvertedToAirport}
                          className="rounded bg-[#059669] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#047857]"
                        >
                          保存为机场快照
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <textarea
                  readOnly
                  rows={10}
                  value={convertResult.converted_text}
                  className="w-full rounded border border-[#E2E6EC] bg-[#0F172A] p-2.5 font-mono text-xs text-[#E2E8F0]"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Base Content Modal */}
      {viewingBase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-3xl rounded-md border border-[#E2E6EC] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E2E6EC] pb-2">
              <span className="text-sm font-semibold">{viewingBase.meta.name}</span>
              <button
                onClick={() => setViewingBase(null)}
                className="text-xs text-[#64748B]"
              >
                关闭
              </button>
            </div>
            <textarea
              rows={18}
              value={viewingBase.content}
              onChange={(e) => setViewingBase({ ...viewingBase, content: e.target.value })}
              className="w-full rounded border border-[#CBD5E1] p-2.5 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setViewingBase(null)}
                className="rounded border border-[#E2E6EC] px-3 py-1.5 text-xs"
              >
                取消
              </button>
              <button
                onClick={handleSaveBaseContent}
                className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white"
              >
                保存为静态托管基座
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
