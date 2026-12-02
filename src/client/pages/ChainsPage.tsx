import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type {
  ChainRuleRecord,
  FrontGroupRecord,
  LandingNodeRecord,
} from "../../shared/types";
import { apiFetch } from "../lib/api";

export function ChainsPage() {
  const [fronts, setFronts] = useState<FrontGroupRecord[]>([]);
  const [chains, setChains] = useState<ChainRuleRecord[]>([]);
  const [landings, setLandings] = useState<LandingNodeRecord[]>([]);
  const [msg, setMsg] = useState("");

  const [showAddFront, setShowAddFront] = useState(false);
  const [newFront, setNewFront] = useState({
    name: "",
    group_type: "select" as "select" | "url-test" | "fallback",
    filter_regex: "",
  });

  const [showAddChain, setShowAddChain] = useState(false);
  const [newChain, setNewChain] = useState({
    chain_name: "",
    front_source_type: "front_group" as "front_group" | "existing_group",
    front_group_id: "",
    existing_group_name: "",
    landing_node_id: "",
    landing_group_name: "🚀 手动切换",
  });

  async function load() {
    const [f, c, l] = await Promise.all([
      apiFetch<FrontGroupRecord[]>("/api/front-groups"),
      apiFetch<ChainRuleRecord[]>("/api/chains"),
      apiFetch<LandingNodeRecord[]>("/api/landing-nodes"),
    ]);
    setFronts(f);
    setChains(c);
    setLandings(l);
    setNewChain((prev) => ({
      ...prev,
      front_group_id: prev.front_group_id || f[0]?.id || "",
      landing_node_id: prev.landing_node_id || l[0]?.id || "",
    }));
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleAddFront(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch("/api/front-groups", {
      method: "POST",
      body: JSON.stringify(newFront),
    });
    setNewFront({ name: "", group_type: "select", filter_regex: "" });
    setShowAddFront(false);
    await load();
  }

  async function handleAddChain(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    try {
      await apiFetch("/api/chains", {
        method: "POST",
        body: JSON.stringify(newChain),
      });
      setNewChain((prev) => ({ ...prev, chain_name: "" }));
      setShowAddChain(false);
      setMsg("链式出口已创建");
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "创建失败");
    }
  }

  const landingMap = new Map(landings.map((l) => [l.id, l]));
  const frontMap = new Map(fronts.map((f) => [f.id, f]));

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs text-[#0369A1]">
          {msg}
        </div>
      )}

      {/* Front Groups */}
      <section className="rounded border border-[#E2E6EC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[#0F172A]">机场前置策略组</h2>
          <button
            onClick={() => setShowAddFront((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <Plus className="h-3.5 w-3.5" />
            新建前置组
          </button>
        </div>

        {showAddFront && (
          <form onSubmit={handleAddFront} className="grid gap-3 border-b border-[#E2E6EC] bg-[#F8FAFC] p-4 md:grid-cols-4">
            <input
              required
              placeholder="策略组名称（如 🇭🇰 香港前置）"
              value={newFront.name}
              onChange={(e) => setNewFront({ ...newFront, name: e.target.value })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
            />
            <select
              value={newFront.group_type}
              onChange={(e) =>
                setNewFront({
                  ...newFront,
                  group_type: e.target.value as "select" | "url-test" | "fallback",
                })
              }
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs"
            >
              <option value="select">select（手动选择）</option>
              <option value="url-test">url-test（自动测速）</option>
              <option value="fallback">fallback（故障转移）</option>
            </select>
            <input
              placeholder="节点过滤正则（留空聚合全部）"
              value={newFront.filter_regex}
              onChange={(e) => setNewFront({ ...newFront, filter_regex: e.target.value })}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-mono text-xs"
            />
            <button
              type="submit"
              className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white"
            >
              保存前置组
            </button>
          </form>
        )}

        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[#475569]">
            <tr>
              <th className="px-4 py-2 font-medium">策略组名称</th>
              <th className="px-4 py-2 font-medium">类型</th>
              <th className="px-4 py-2 font-medium">筛选正则</th>
              <th className="px-4 py-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E6EC]">
            {fronts.map((f) => (
              <tr key={f.id}>
                <td className="px-4 py-2 font-medium">{f.name}</td>
                <td className="px-4 py-2 font-mono">{f.group_type}</td>
                <td className="px-4 py-2 font-mono text-[#64748B]">
                  {f.filter_regex || "全部已清洗机场节点"}
                </td>
                <td className="px-4 py-2 text-right">
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/front-groups/${f.id}`, { method: "DELETE" });
                      await load();
                    }}
                    className="rounded border border-[#E2E6EC] p-1 text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Chain Bindings */}
      <section className="rounded border border-[#E2E6EC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[#0F172A]">链式出口与落地节点组</h2>
          <button
            onClick={() => setShowAddChain((v) => !v)}
            className="inline-flex items-center gap-1 rounded bg-[#0284C7] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0369A1]"
          >
            <Plus className="h-3.5 w-3.5" />
            新建链式代理
          </button>
        </div>

        {showAddChain && (
          <form onSubmit={handleAddChain} className="grid gap-3 border-b border-[#E2E6EC] bg-[#F8FAFC] p-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[#475569]">链式出口名称</label>
              <input
                required
                placeholder="如 🇺🇸 美国家宽链"
                value={newChain.chain_name}
                onChange={(e) => setNewChain({ ...newChain, chain_name: e.target.value })}
                className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#475569]">落地机节点</label>
              <select
                required
                value={newChain.landing_node_id}
                onChange={(e) => setNewChain({ ...newChain, landing_node_id: e.target.value })}
                className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">选择落地机...</option>
                {landings.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.protocol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#475569]">前置入口来源</label>
              <div className="flex gap-2">
                <select
                  value={newChain.front_source_type}
                  onChange={(e) =>
                    setNewChain({
                      ...newChain,
                      front_source_type: e.target.value as "front_group" | "existing_group",
                    })
                  }
                  className="rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-xs"
                >
                  <option value="front_group">自定义前置组</option>
                  <option value="existing_group">基座已有策略组</option>
                </select>
                {newChain.front_source_type === "front_group" ? (
                  <select
                    required
                    value={newChain.front_group_id}
                    onChange={(e) => setNewChain({ ...newChain, front_group_id: e.target.value })}
                    className="flex-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                  >
                    {fronts.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    placeholder="如 香港手动策略"
                    value={newChain.existing_group_name}
                    onChange={(e) =>
                      setNewChain({ ...newChain, existing_group_name: e.target.value })
                    }
                    className="flex-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
                  />
                )}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#475569]">
                所属策略组（若基座已存在同名组如 🚀 手动切换 则追加至首位并保留原节点；不存在则自动新建）
              </label>
              <input
                required
                placeholder="🚀 手动切换"
                value={newChain.landing_group_name}
                onChange={(e) => setNewChain({ ...newChain, landing_group_name: e.target.value })}
                className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="flex justify-end md:col-span-2">
              <button
                type="submit"
                className="rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white"
              >
                创建链式绑定
              </button>
            </div>
          </form>
        )}

        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[#475569]">
            <tr>
              <th className="px-4 py-2 font-medium">链式出口名</th>
              <th className="px-4 py-2 font-medium">链路拓扑 (前置 → 落地)</th>
              <th className="px-4 py-2 font-medium">所属落地节点组</th>
              <th className="px-4 py-2 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E6EC]">
            {chains.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-[#64748B]">
                  暂无链式绑定规则
                </td>
              </tr>
            ) : (
              chains.map((c) => {
                const landing = landingMap.get(c.landing_node_id);
                const entryName =
                  c.front_source_type === "front_group"
                    ? frontMap.get(c.front_group_id || "")?.name || "?"
                    : c.existing_group_name;
                const isUdpProtocol =
                  landing?.protocol === "hysteria2" || landing?.protocol === "wireguard";
                return (
                  <tr key={c.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2.5 font-medium text-[#0F172A]">{c.chain_name}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-mono text-[#334155]">
                        {entryName} → {landing?.name || "?"}
                      </span>
                      {isUdpProtocol && (
                        <div className="mt-1 inline-flex items-center gap-1 rounded bg-[#FFFBEB] px-1.5 py-0.5 text-[11px] text-[#D97706]">
                          <AlertTriangle className="h-3 w-3" />
                          {landing?.protocol} 依赖 UDP，前置机场需支持 UDP 转发
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#475569]">
                      <span className="rounded bg-[#F0F9FF] px-2 py-0.5 text-xs font-medium text-[#0369A1]">
                        {c.landing_group_name || "🚀 手动切换"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/chains/${c.id}`, { method: "DELETE" });
                          await load();
                        }}
                        className="rounded border border-[#E2E6EC] p-1 text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
