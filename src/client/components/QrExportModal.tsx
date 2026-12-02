import { Copy, Download, Image as ImageIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  buildQrExportFilename,
  dataUrlToPngBlob,
  generateQrAssets,
  resolveQrPayload,
  type QrPayloadMode,
  type SubLinkItem,
  type SubLinkKey,
} from "../lib/qrcode";

type QrExportModalProps = {
  items: SubLinkItem[];
  selectedKey: SubLinkKey;
  onSelectKey: (key: SubLinkKey) => void;
  onClose: () => void;
};

export function QrExportModal({
  items,
  selectedKey,
  onSelectKey,
  onClose,
}: QrExportModalProps) {
  const [mode, setMode] = useState<QrPayloadMode>("raw");
  const [pngDataUrl, setPngDataUrl] = useState("");
  const [svgMarkup, setSvgMarkup] = useState("");
  const [error, setError] = useState("");
  const [copyImageStatus, setCopyImageStatus] = useState<"" | "copied" | "unsupported">("");
  const [copiedText, setCopiedText] = useState(false);

  const activeItem = items.find((item) => item.key === selectedKey) ?? items[0];
  const payload = activeItem ? resolveQrPayload(activeItem, mode) : "";

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!payload) return;
    let cancelled = false;
    setError("");

    generateQrAssets(payload)
      .then((assets) => {
        if (cancelled) return;
        setPngDataUrl(assets.pngDataUrl);
        setSvgMarkup(assets.svgMarkup);
      })
      .catch((err) => {
        if (cancelled) return;
        setPngDataUrl("");
        setSvgMarkup("");
        setError(err instanceof Error ? err.message : "二维码生成失败");
      });

    return () => {
      cancelled = true;
    };
  }, [payload]);

  function triggerDownload(href: string, filename: string) {
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function handleDownloadPng() {
    if (!activeItem || !pngDataUrl) return;
    triggerDownload(pngDataUrl, buildQrExportFilename(activeItem.key, mode, "png"));
  }

  function handleDownloadSvg() {
    if (!activeItem || !svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    try {
      triggerDownload(objectUrl, buildQrExportFilename(activeItem.key, mode, "svg"));
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function handleCopyImage() {
    if (!pngDataUrl) return;
    if (
      typeof ClipboardItem === "undefined" ||
      typeof navigator.clipboard?.write !== "function"
    ) {
      setCopyImageStatus("unsupported");
      setTimeout(() => setCopyImageStatus(""), 2000);
      return;
    }

    try {
      const blob = dataUrlToPngBlob(pngDataUrl);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopyImageStatus("copied");
      setTimeout(() => setCopyImageStatus(""), 1500);
    } catch {
      setCopyImageStatus("unsupported");
      setTimeout(() => setCopyImageStatus(""), 2000);
    }
  }

  async function handleCopyText() {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1500);
    } catch {
      setCopiedText(false);
    }
  }

  if (!activeItem) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-md border border-[#E2E6EC] bg-white p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] pb-2">
          <span className="text-sm font-semibold text-[#0F172A]">{activeItem.label}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 rounded border border-[#E2E6EC] bg-[#F8FAFC] p-1">
          {items.map((item) => {
            const active = item.key === activeItem.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectKey(item.key)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-white text-[#0284C7] shadow-xs"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-1 rounded border border-[#E2E6EC] bg-[#F8FAFC] p-1">
          <button
            type="button"
            onClick={() => setMode("raw")}
            className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              mode === "raw"
                ? "bg-white text-[#0F172A] shadow-xs"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            原始链接
          </button>
          <button
            type="button"
            onClick={() => setMode("scheme")}
            className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              mode === "scheme"
                ? "bg-white text-[#0F172A] shadow-xs"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            一键导入
          </button>
        </div>

        <div className="flex justify-center py-1">
          {error ? (
            <div className="flex h-56 w-56 items-center justify-center rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-center text-xs text-[#DC2626]">
              {error}
            </div>
          ) : pngDataUrl ? (
            <div className="rounded border border-[#E2E6EC] bg-white p-2">
              <img
                src={pngDataUrl}
                alt={activeItem.label}
                className="h-56 w-56 select-none"
              />
            </div>
          ) : (
            <div className="flex h-56 w-56 items-center justify-center rounded border border-[#E2E6EC] bg-[#F8FAFC] text-xs text-[#64748B]">
              生成中...
            </div>
          )}
        </div>

        <div className="max-h-20 overflow-y-auto rounded border border-[#E2E6EC] bg-[#F8FAFC] px-2.5 py-2 font-mono text-[11px] break-all text-[#334155]">
          {payload}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            disabled={!pngDataUrl}
            onClick={handleDownloadPng}
            className="inline-flex items-center justify-center gap-1 rounded bg-[#0284C7] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#0369A1] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            下载 PNG
          </button>
          <button
            type="button"
            disabled={!svgMarkup}
            onClick={handleDownloadSvg}
            className="inline-flex items-center justify-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            下载 SVG
          </button>
          <button
            type="button"
            disabled={!pngDataUrl}
            onClick={handleCopyImage}
            className="inline-flex items-center justify-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            {copyImageStatus === "copied"
              ? "已复制图片"
              : copyImageStatus === "unsupported"
                ? "请使用下载 PNG"
                : "复制图片"}
          </button>
          <button
            type="button"
            disabled={!payload}
            onClick={handleCopyText}
            className="inline-flex items-center justify-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <Copy className="h-3.5 w-3.5" />
            {copiedText ? "已复制" : "复制内容"}
          </button>
        </div>
      </div>
    </div>
  );
}
