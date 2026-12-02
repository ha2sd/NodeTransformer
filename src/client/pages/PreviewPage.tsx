import { AlertTriangle, Copy, Download, Play } from "lucide-react";
import { useEffect, useState } from "react";
import type { PreviewDiagnostics } from "../../shared/types";
import { apiFetch } from "../lib/api";

export function PreviewPage() {
  const [target, setTarget] = useState<"loon" | "mihomo">("loon");
  const [mode, setMode] = useState<"hybrid" | "inline">("hybrid");
  const [content, setContent] = useState("");
  const [diag, setDiag] = useState<PreviewDiagnostics | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function runPreview(nextTarget = target, nextMode = mode) {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<{ content: string; diagnostics: PreviewDiagnostics }>(
        `/api/preview?target=${nextTarget}&mode=${nextMode}`
      );
      setContent(res.content);
      setDiag(res.diagnostics);
    } catch (err) {
      setError(err instanceof Error ? err.message : "预览生成失败");
      setContent("");
      setDiag(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runPreview();
  }, []);

  function handleDownload() {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = target === "mihomo" ? "mihomo.yaml" : `loon-${mode}.lcf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <select
            value={target}
            onChange={(e) => {
              const t = e.target.value as "loon" | "mihomo";
              setTarget(t);
              void runPreview(t, mode);
            }}
            className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="loon">Loon (.lcf)</option>
            <option value="mihomo">Mihomo (.yaml)</option>
          </select>
          {target === "loon" && (
            <select
              value={mode}
              onChange={(e) => {
                const m = e.target.value as "hybrid" | "inline";
                setMode(m);
                void runPreview(target, m);
              }}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="hybrid">混合模式 (Hybrid)</option>
              <option value="inline">全内联模式 (Inline)</option>
            </select>
          )}
          <button
            onClick={() => runPreview()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded bg-[#0284C7] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1]"
          >
            <Play className="h-3.5 w-3.5" />
            {loading ? "渲染中..." : "刷新预览"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            disabled={!content}
            onClick={() => void navigator.clipboard.writeText(content)}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" />
            复制全文
          </button>
          <button
            disabled={!content}
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            下载文件
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      {diag && (
        <div className="space-y-2 rounded border border-[#E2E6EC] bg-white p-3 text-xs">
          <div className="flex flex-wrap gap-4 font-mono text-[#334155]">
            <span>机场节点: {diag.cleaned_airport_nodes} / {diag.raw_airport_nodes}</span>
            <span>落地机: {diag.landing_nodes_count}</span>
            <span>启用链式: {diag.active_chains_count}</span>
          </div>

          {diag.landing_groups.length > 0 && (
            <div className="space-y-1 border-t border-[#E2E6EC] pt-2">
              {diag.landing_groups.map((g) => (
                <div key={g.group_name} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-[#0F172A]">{g.group_name}</span>
                  <span className="text-[#475569]">→</span>
                  <span className="font-mono text-[#059669]">
                    包含 {g.members.length} 个链式节点: {g.members.join(", ")}
                  </span>
                </div>
              ))}
            </div>
          )}

          {(diag.udp_chain_warnings.length > 0 || diag.warnings.length > 0) && (
            <div className="space-y-1 border-t border-[#E2E6EC] pt-2 text-[#D97706]">
              {diag.udp_chain_warnings.map((w, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{w.message}</span>
                </div>
              ))}
              {diag.warnings.map((w, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <pre className="max-h-[600px] overflow-auto rounded border border-[#E2E6EC] bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
        {content || "暂无输出"}
      </pre>
    </div>
  );
}
