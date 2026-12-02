import {
  Activity,
  Database,
  FileCode2,
  GitBranch,
  LogOut,
  ScrollText,
  Server,
} from "lucide-react";
import { useEffect, useState } from "react";
import { apiFetch, getStoredJwt, setStoredJwt } from "./lib/api";
import { ChainsPage } from "./pages/ChainsPage";
import { LandingNodesPage } from "./pages/LandingNodesPage";
import { LoginPage } from "./pages/LoginPage";
import { LogsPage } from "./pages/LogsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PreviewPage } from "./pages/PreviewPage";
import { SourcesPage } from "./pages/SourcesPage";

type TabId = "overview" | "sources" | "landings" | "chains" | "preview" | "logs";

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Activity }> = [
  { id: "overview", label: "总览与订阅", icon: Activity },
  { id: "sources", label: "上游源", icon: Database },
  { id: "landings", label: "落地机", icon: Server },
  { id: "chains", label: "链式与落地组", icon: GitBranch },
  { id: "preview", label: "预览与诊断", icon: FileCode2 },
  { id: "logs", label: "同步日志", icon: ScrollText },
];

export function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("overview");

  useEffect(() => {
    const check = async () => {
      if (!getStoredJwt()) {
        setAuthed(false);
        return;
      }
      try {
        await apiFetch("/api/auth/me");
        setAuthed(true);
      } catch {
        setAuthed(false);
      }
    };
    void check();

    const onUnauth = () => setAuthed(false);
    window.addEventListener("nt-unauthorized", onUnauth);
    return () => window.removeEventListener("nt-unauthorized", onUnauth);
  }, []);

  if (authed === null) {
    return (
      <div className="flex min-h-screen items-center justify-center text-xs text-[#64748B]">
        正在检查会话...
      </div>
    );
  }

  if (!authed) {
    return <LoginPage onSuccess={() => setAuthed(true)} />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8FA] md:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-[#E2E6EC] bg-white md:w-52 md:border-r md:border-b-0">
        <div className="flex h-12 items-center justify-between border-b border-[#E2E6EC] px-4">
          <span className="text-sm font-semibold tracking-tight text-[#0F172A]">
            NodeTransformer
          </span>
          <span className="font-mono text-[10px] text-[#64748B]">CF</span>
        </div>

        <nav className="flex flex-1 gap-1 overflow-x-auto p-2 md:flex-col">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex shrink-0 items-center gap-2 rounded px-2.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#F0F9FF] text-[#0284C7]"
                    : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="hidden border-t border-[#E2E6EC] p-2 md:block">
          <button
            onClick={() => {
              setStoredJwt(null);
              setAuthed(false);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-xs text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
          >
            <LogOut className="h-3.5 w-3.5" />
            退出登录
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-4 md:p-6">
        <div className="mx-auto max-w-6xl">
          {activeTab === "overview" && <OverviewPage />}
          {activeTab === "sources" && <SourcesPage />}
          {activeTab === "landings" && <LandingNodesPage />}
          {activeTab === "chains" && <ChainsPage />}
          {activeTab === "preview" && <PreviewPage />}
          {activeTab === "logs" && <LogsPage />}
        </div>
      </main>
    </div>
  );
}
