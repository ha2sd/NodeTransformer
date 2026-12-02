import { describe, expect, it } from "vitest";
import {
  buildClientImportScheme,
  buildQrExportFilename,
  buildSubscriptionLinks,
  dataUrlToPngBlob,
  generateQrAssets,
  resolveQrPayload,
} from "../src/client/lib/qrcode";

describe("qrcode helpers", () => {
  it("builds normalized subscription links without trailing slash", () => {
    const links = buildSubscriptionLinks("https://sub.example.com///", "abc123token");
    expect(links).toHaveLength(4);
    expect(links.map((item) => item.key)).toEqual([
      "loon-hybrid",
      "loon-inline",
      "loon-nodes",
      "mihomo",
    ]);
    expect(links[0]?.url).toBe("https://sub.example.com/sub/abc123token?target=loon&mode=hybrid");
    expect(links[1]?.url).toBe("https://sub.example.com/sub/abc123token?target=loon&mode=inline");
    expect(links[2]?.url).toBe("https://sub.example.com/sub/abc123token/nodes?target=loon");
    expect(links[3]?.url).toBe("https://sub.example.com/sub/abc123token?target=mihomo");
  });

  it("builds client import URL schemes correctly", () => {
    const loonSub = "https://sub.example.com/sub/tok?target=loon&mode=hybrid";
    const loonNodes = "https://sub.example.com/sub/tok/nodes?target=loon";
    const mihomoSub = "https://sub.example.com/sub/tok?target=mihomo";

    expect(buildClientImportScheme("loon-hybrid", loonSub)).toBe(
      `loon://import?sub=${encodeURIComponent(loonSub)}`
    );
    expect(buildClientImportScheme("loon-inline", loonSub)).toBe(
      `loon://import?sub=${encodeURIComponent(loonSub)}`
    );
    expect(buildClientImportScheme("loon-nodes", loonNodes)).toBe(
      `loon://import?nodelist=${encodeURIComponent(loonNodes)}`
    );
    expect(buildClientImportScheme("mihomo", mihomoSub)).toBe(
      `clash://install-config?url=${encodeURIComponent(mihomoSub)}&name=NodeTransformer`
    );
  });

  it("resolves payload and export filenames by mode", () => {
    const [hybrid] = buildSubscriptionLinks("https://sub.example.com", "tok123");
    expect(resolveQrPayload(hybrid, "raw")).toBe(hybrid.url);
    expect(resolveQrPayload(hybrid, "scheme")).toBe(
      `loon://import?sub=${encodeURIComponent(hybrid.url)}`
    );

    expect(buildQrExportFilename("loon-hybrid", "raw", "png")).toBe(
      "nodetransformer-loon-hybrid.png"
    );
    expect(buildQrExportFilename("mihomo", "scheme", "svg")).toBe(
      "nodetransformer-mihomo-import.svg"
    );
  });

  it("generates valid PNG data URL, SVG markup, and PNG Blob locally", async () => {
    const assets = await generateQrAssets("https://sub.example.com/sub/tok123?target=loon");
    expect(assets.pngDataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(assets.svgMarkup).toContain("<svg");
    expect(assets.svgMarkup).toContain("</svg>");

    const blob = dataUrlToPngBlob(assets.pngDataUrl);
    expect(blob.type).toBe("image/png");
    expect(blob.size).toBeGreaterThan(100);
  });
});
