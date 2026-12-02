import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import type { SyncLogRecord } from "../../shared/types";
import { apiFetch } from "../lib/api";

export function LogsPage() {
  const [logs, setLogs] = useState<SyncLogRecord[]>([]);

  async function load() {
    setLogs(await apiFetch<SyncLogRecord[]>("/api/logs?limit=100"));
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#0F172A]">同步与拉取日志</h2>
        <button
          onClick={() => void load()}
          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs hover:bg-[#F8FAFC]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          刷新
        </button>
      </div>

      <div className="overflow-x-auto rounded border border-[#E2E6EC] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[#475569]">
            <tr>
              <th className="px-4 py-2 font-medium">时间 (UTC)</th>
              <th className="px-4 py-2 font-medium">触发方式</th>
              <th className="px-4 py-2 font-medium">对象</th>
              <th className="px-4 py-2 font-medium">状态</th>
              <th className="px-4 py-2 font-medium">耗时</th>
              <th className="px-4 py-2 font-medium">详情</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E6EC]">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-[#64748B]">
                  暂无同步记录
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2 font-mono text-[11px] text-[#64748B]">
                    {l.created_at.slice(0, 19).replace("T", " ")}
                  </td>
                  <td className="px-4 py-2 font-mono">{l.trigger_type}</td>
                  <td className="px-4 py-2 font-medium text-[#0F172A]">{l.entity_name}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                        l.status === "success"
                          ? "bg-[#ECFDF5] text-[#059669]"
                          : "bg-[#FEF2F2] text-[#DC2626]"
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-mono text-[#64748B]">{l.duration_ms}ms</td>
                  <td className="px-4 py-2 text-[#475569]">{l.message}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
