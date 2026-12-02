import { useState } from "react";
import { apiFetch, setStoredJwt } from "../lib/api";

export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      setStoredJwt(res.token);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-md border border-[#E2E6EC] bg-white p-6"
      >
        <div className="mb-5 flex items-center justify-between border-b border-[#E2E6EC] pb-3">
          <h1 className="text-base font-semibold tracking-tight text-[#0F172A]">
            NodeTransformer
          </h1>
          <span className="font-mono text-xs text-[#64748B]">CONSOLE</span>
        </div>

        <label className="mb-1.5 block text-xs font-medium text-[#475569]">
          管理员密码
        </label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="输入 ADMIN_PASSWORD"
          autoFocus
          required
          className="mb-4 w-full rounded border border-[#CBD5E1] px-3 py-2 text-sm outline-none focus:border-[#0284C7]"
        />

        {error && (
          <div className="mb-3 rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-[#0284C7] px-3 py-2 text-sm font-medium text-white hover:bg-[#0369A1] disabled:opacity-50"
        >
          {loading ? "验证中..." : "进入控制台"}
        </button>
      </form>
    </div>
  );
}
