export interface ParsedUserinfo {
  upload: number;
  download: number;
  total: number;
  expire?: number;
}

export function parseUserinfoHeader(header: string | null | undefined): ParsedUserinfo | null {
  if (!header || !header.trim()) return null;
  const parts = header.split(";").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  let upload = 0;
  let download = 0;
  let total = 0;
  let expire: number | undefined;
  let matched = false;

  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim().toLowerCase();
    const rawVal = part.slice(eqIdx + 1).trim();
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num < 0) continue;

    if (key === "upload") {
      upload = Math.floor(num);
      matched = true;
    } else if (key === "download") {
      download = Math.floor(num);
      matched = true;
    } else if (key === "total") {
      total = Math.floor(num);
      matched = true;
    } else if (key === "expire") {
      if (num > 0) expire = Math.floor(num);
      matched = true;
    }
  }

  if (!matched) return null;
  return { upload, download, total, expire };
}

export function formatUserinfoHeader(info: ParsedUserinfo): string {
  const segments = [
    `upload=${info.upload}`,
    `download=${info.download}`,
    `total=${info.total}`,
  ];
  if (info.expire && info.expire > 0) {
    segments.push(`expire=${info.expire}`);
  }
  return segments.join("; ");
}

export interface AirportUserinfoInput {
  is_primary: number;
  enabled: number;
  userinfo_header: string;
  update_interval: number | null;
}

export function resolveSubscriptionHeaders(
  airports: AirportUserinfoInput[],
  mode: "primary" | "aggregate"
): { userinfo?: string; updateInterval?: string } {
  const active = airports.filter((a) => a.enabled === 1);
  if (active.length === 0) return {};

  const primary = active.find((a) => a.is_primary === 1 && a.userinfo_header.trim()) ??
    active.find((a) => a.userinfo_header.trim());

  const intervalSource =
    active.find((a) => a.is_primary === 1 && a.update_interval && a.update_interval > 0) ??
    active.find((a) => a.update_interval && a.update_interval > 0);
  const updateInterval = intervalSource?.update_interval
    ? String(intervalSource.update_interval)
    : undefined;

  if (mode === "primary") {
    return {
      userinfo: primary?.userinfo_header.trim() || undefined,
      updateInterval,
    };
  }

  // Aggregate mode: sum upload, download, total; pick earliest positive expire
  const parsedList = active
    .map((a) => parseUserinfoHeader(a.userinfo_header))
    .filter((p): p is ParsedUserinfo => p !== null);

  if (parsedList.length === 0) {
    return { updateInterval };
  }

  let upload = 0;
  let download = 0;
  let total = 0;
  let earliestExpire: number | undefined;

  for (const item of parsedList) {
    upload += item.upload;
    download += item.download;
    total += item.total;
    if (item.expire && item.expire > 0) {
      earliestExpire =
        earliestExpire === undefined ? item.expire : Math.min(earliestExpire, item.expire);
    }
  }

  return {
    userinfo: formatUserinfoHeader({
      upload,
      download,
      total,
      expire: earliestExpire,
    }),
    updateInterval,
  };
}
