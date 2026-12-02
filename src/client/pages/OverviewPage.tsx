import { Copy, QrCode, RefreshCw, RotateCcw, Save } from "lucide-react";
import { useEffect, useState } from "react";
import type { OverviewStats, SubscriptionSettings } from "../../shared/types";
import { QrExportModal } from "../components/QrExportModal";
import { apiFetch } from "../lib/api";
import { buildSubscriptionLinks, type SubLinkKey } from "../lib/qrcode";

export function OverviewPage() {
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [settings, setSettings] = useState<SubscriptionSettings | null>(null);
  const [form, setForm] = useState({
    default_loon_mode: "hybrid" as "hybrid" | "inline",
    userinfo_mode: "primary" as "primary" | "aggregate",
    public_base_url: "",
    placeholder_cleanup_regex: "",
    loon_chain_template: "{chain} = {entry}, {landing}",
  });
  const [msg, setMsg] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [copiedKey, setCopiedKey] = useState("");
  const [qrModalKey, setQrModalKey] = useState<SubLinkKey | null>(null);

  async function load() {
    const [ov, sub] = await Promise.all([
      apiFetch<OverviewStats>("/api/overview"),
      apiFetch<SubscriptionSettings>("/api/subscription"),
    ]);
    setStats(ov);
    setSettings(sub);
    setForm({
      default_loon_mode: sub.default_loon_mode,
      userinfo_mode: sub.userinfo_mode,
      public_base_url: sub.public_base_url,
      placeholder_cleanup_regex: sub.placeholder_cleanup_regex,
      loon_chain_template: sub.loon_chain_template,
    });
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleSyncAll() {
    setSyncing(true);
    setMsg("");
    try {
      const res = await apiFetch<{ airports: number; bases: number; failures: number }>(
        "/api/sync-all",
        { method: "POST" }
      );
      setMsg(
        `同步完成：机场 ${res.airports} 个、基座 ${res.bases} 个，失败 ${res.failures} 个`
      );
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "同步失败");
    } finally {
      setSyncing(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const updated = await apiFetch<SubscriptionSettings>("/api/subscription", {
      method: "PUT",
      body: JSON.stringify(form),
    });
    setSettings(updated);
    setMsg("订阅配置已保存");
  }

  async function handleResetToken() {
    if (!window.confirm("重置 Token 后旧订阅链接将立即失效，确认继续？")) return;
    const updated = await apiFetch<SubscriptionSettings>("/api/subscription/reset-token", {
      method: "POST",
    });
    setSettings(updated);
    setMsg("订阅 Token 已重置");
  }

  function copyUrl(key: string, url: string) {
    void navigator.clipboard.writeText(url);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1500);
  }

  const baseOrigin = (form.public_base_url || window.location.origin).replace(/\/+$/, "");
  const token = settings?.token || "";
  const subLinks = buildSubscriptionLinks(baseOrigin, token);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#0F172A]">系统状态与订阅分发</h2>
        <button
          onClick={handleSyncAll}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "同步中..." : "立即全量同步"}
        </button>
      </div>

      {msg && (
        <div className="rounded border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs text-[#0369A1]">
          {msg}
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <div className="rounded border border-[#E2E6EC] bg-white p-3">
            <div className="text-xs text-[#64748B]">启用机场</div>
            <div className="mt-1 font-mono text-lg font-semibold">
              {stats.airports_enabled} / {stats.airports_total}
            </div>
          </div>
          <div className="rounded border border-[#E2E6EC] bg-white p-3">
            <div className="text-xs text-[#64748B]">已清洗节点</div>
            <div className="mt-1 font-mono text-lg font-semibold">{stats.total_cleaned_nodes}</div>
          </div>
          <div className="rounded border border-[#E2E6EC] bg-white p-3">
            <div className="text-xs text-[#64748B]">独享落地机</div>
            <div className="mt-1 font-mono text-lg font-semibold">{stats.landing_nodes_count}</div>
          </div>
          <div className="rounded border border-[#E2E6EC] bg-white p-3">
            <div className="text-xs text-[#64748B]">链式代理</div>
            <div className="mt-1 font-mono text-lg font-semibold">{stats.chains_count}</div>
          </div>
          <div className="rounded border border-[#E2E6EC] bg-white p-3">
            <div className="text-xs text-[#64748B]">启用基座</div>
            <div className="mt-1 truncate text-xs font-medium text-[#0F172A]">
              Loon: {stats.active_loon_base || "未设置"}
            </div>
            <div className="truncate text-xs text-[#475569]">
              Mihomo: {stats.active_mihomo_base || "未设置"}
            </div>
          </div>
        </div>
      )}

      <div className="rounded border border-[#E2E6EC] bg-white p-4">
        <div className="mb-3 flex items-center justify-between border-b border-[#E2E6EC] pb-2.5">
          <div className="text-xs font-semibold text-[#0F172A]">
            订阅链接（Token: <span className="font-mono text-[#0284C7]">{token}</span>）
          </div>
          <button
            onClick={handleResetToken}
            className="inline-flex items-center gap-1 rounded border border-[#E2E6EC] px-2.5 py-1 text-xs text-[#DC2626] hover:bg-[#FEF2F2]"
          >
            <RotateCcw className="h-3 w-3" />
            重置 Token
          </button>
        </div>

        <div className="space-y-2">
          {subLinks.map((item) => (
            <div
              key={item.key}
              className="flex flex-col gap-2 rounded border border-[#E2E6EC] bg-[#F8FAFC] px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#334155]">{item.label}</div>
                <div className="truncate font-mono text-xs text-[#64748B]">{item.url}</div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={!token}
                  onClick={() => setQrModalKey(item.key)}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-50"
                >
                  <QrCode className="h-3 w-3" />
                  二维码
                </button>
                <button
                  type="button"
                  disabled={!token}
                  onClick={() => copyUrl(item.key, item.url)}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-50"
                >
                  <Copy className="h-3 w-3" />
                  {copiedKey === item.key ? "已复制" : "复制订阅"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <form
        onSubmit={handleSaveSettings}
        className="rounded border border-[#E2E6EC] bg-white p-4 space-y-3"
      >
        <div className="border-b border-[#E2E6EC] pb-2 text-xs font-semibold text-[#0F172A]">
          全局下发与合并参数
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-[#475569]">默认 Loon 下发模式</label>
            <select
              value={form.default_loon_mode}
              onChange={(e) =>
                setForm({ ...form, default_loon_mode: e.target.value as "hybrid" | "inline" })
              }
              className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
            >
              <option value="hybrid">hybrid（混合模式：保留 Remote Proxy 定时刷新与流量条）</option>
              <option value="inline">inline（全内联模式：节点全部平铺写入 [Proxy]）</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#475569]">Subscription-Userinfo 策略</label>
            <select
              value={form.userinfo_mode}
              onChange={(e) =>
                setForm({ ...form, userinfo_mode: e.target.value as "primary" | "aggregate" })
              }
              className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
            >
              <option value="primary">primary（原样透传主机场响应头）</option>
              <option value="aggregate">aggregate（多机场流量累加、取最早到期时间）</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#475569]">
              外部访问域名（用于混合模式 Remote Proxy 回调，留空自动取当前域名）
            </label>
            <input
              type="text"
              value={form.public_base_url}
              onChange={(e) => setForm({ ...form, public_base_url: e.target.value })}
              placeholder="https://sub.yourdomain.com"
              className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#475569]">
              基座占位符清理正则（可选，如 占位订阅|机场订阅标签）
            </label>
            <input
              type="text"
              value={form.placeholder_cleanup_regex}
              onChange={(e) => setForm({ ...form, placeholder_cleanup_regex: e.target.value })}
              placeholder="^(占位1|占位2)$"
              className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs text-[#475569]">
              Loon [Proxy Chain] 渲染模板
            </label>
            <input
              type="text"
              value={form.loon_chain_template}
              onChange={(e) => setForm({ ...form, loon_chain_template: e.target.value })}
              className="w-full rounded border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1]"
          >
            <Save className="h-3.5 w-3.5" />
            保存设置
          </button>
        </div>
      </form>

      {qrModalKey && token && (
        <QrExportModal
          items={subLinks}
          selectedKey={qrModalKey}
          onSelectKey={setQrModalKey}
          onClose={() => setQrModalKey(null)}
        />
      )}
    </div>
  );
}
