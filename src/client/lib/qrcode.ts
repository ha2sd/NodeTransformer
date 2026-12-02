import { toDataURL, toString as toQrString } from "qrcode";

export type SubLinkKey = "loon-hybrid" | "loon-inline" | "loon-nodes" | "mihomo";

export type SubLinkItem = {
  key: SubLinkKey;
  label: string;
  shortLabel: string;
  url: string;
};

export type QrPayloadMode = "raw" | "scheme";

const QR_OPTIONS = {
  width: 512,
  margin: 2,
  errorCorrectionLevel: "M" as const,
  color: {
    dark: "#0F172A",
    light: "#FFFFFF",
  },
};

export function buildSubscriptionLinks(baseOrigin: string, token: string): SubLinkItem[] {
  const origin = baseOrigin.replace(/\/+$/, "");
  return [
    {
      key: "loon-hybrid",
      label: "Loon 完整配置 (混合模式)",
      shortLabel: "Loon 混合",
      url: `${origin}/sub/${token}?target=loon&mode=hybrid`,
    },
    {
      key: "loon-inline",
      label: "Loon 完整配置 (全内联)",
      shortLabel: "Loon 内联",
      url: `${origin}/sub/${token}?target=loon&mode=inline`,
    },
    {
      key: "loon-nodes",
      label: "Loon 纯机场子订阅",
      shortLabel: "Loon 节点",
      url: `${origin}/sub/${token}/nodes?target=loon`,
    },
    {
      key: "mihomo",
      label: "Mihomo (Clash Meta)",
      shortLabel: "Mihomo",
      url: `${origin}/sub/${token}?target=mihomo`,
    },
  ];
}

export function buildClientImportScheme(
  key: SubLinkKey,
  url: string,
  profileName = "NodeTransformer"
): string {
  const encodedUrl = encodeURIComponent(url);
  if (key === "loon-nodes") {
    return `loon://import?nodelist=${encodedUrl}`;
  }
  if (key === "loon-hybrid" || key === "loon-inline") {
    return `loon://import?sub=${encodedUrl}`;
  }
  return `clash://install-config?url=${encodedUrl}&name=${encodeURIComponent(profileName)}`;
}

export function resolveQrPayload(item: SubLinkItem, mode: QrPayloadMode): string {
  return mode === "scheme" ? buildClientImportScheme(item.key, item.url) : item.url;
}

export function buildQrExportFilename(
  key: SubLinkKey,
  mode: QrPayloadMode,
  ext: "png" | "svg"
): string {
  return `nodetransformer-${key}${mode === "scheme" ? "-import" : ""}.${ext}`;
}

export async function generateQrAssets(
  text: string
): Promise<{ pngDataUrl: string; svgMarkup: string }> {
  const [pngDataUrl, svgMarkup] = await Promise.all([
    toDataURL(text, QR_OPTIONS),
    toQrString(text, { ...QR_OPTIONS, type: "svg" }),
  ]);
  return { pngDataUrl, svgMarkup };
}

export function dataUrlToPngBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) {
    throw new Error("Invalid PNG data URL");
  }
  const base64 = dataUrl.slice(commaIdx + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "image/png" });
}
