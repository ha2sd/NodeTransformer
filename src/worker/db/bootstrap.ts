import {
  DEFAULT_ACL4SSR_MIHOMO_URL,
  DEFAULT_FRONT_GROUP_NAME,
  DEFAULT_KELEE_LOON_URL,
  DEFAULT_MIHOMO_TEMPLATE,
} from "../../shared/defaults";
import { generateRandomToken, sha256Hex } from "../security/crypto";
import { Repository } from "./repositories";

export async function ensureBootstrapped(db: D1Database): Promise<void> {
  const repo = new Repository(db);

  const settings = await repo.getSubscriptionSettings();
  if (!settings) {
    const token = generateRandomToken(16); // 32-char hex token
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT OR IGNORE INTO subscription_settings (
           id, token, default_loon_mode, userinfo_mode, public_base_url,
           placeholder_cleanup_regex, loon_chain_template, updated_at
         ) VALUES (1, ?, 'hybrid', 'primary', '', '', '{chain} = {entry}, {landing}', ?)`
      )
      .bind(token, now)
      .run();
  }

  const bases = await repo.listBaseConfigs();
  const hasLoon = bases.some((b) => b.format === "loon");
  if (!hasLoon) {
    await repo.createBaseConfig({
      id: crypto.randomUUID(),
      name: "可莉手动选择配置 (Kelee)",
      format: "loon",
      source_type: "remote",
      url: DEFAULT_KELEE_LOON_URL,
      is_active: 1,
    });
  }

  const hasMihomo = bases.some((b) => b.format === "mihomo");
  if (!hasMihomo) {
    const hash = await sha256Hex(DEFAULT_MIHOMO_TEMPLATE);
    await repo.createBaseConfig({
      id: crypto.randomUUID(),
      name: "ACL4SSR Online Full (Mihomo)",
      format: "mihomo",
      source_type: "remote",
      url: DEFAULT_ACL4SSR_MIHOMO_URL,
      is_active: 1,
      inlineContent: DEFAULT_MIHOMO_TEMPLATE,
      contentHash: hash,
    });
  }

  const fronts = await repo.listFrontGroups();
  if (fronts.length === 0) {
    await repo.createFrontGroup({
      id: crypto.randomUUID(),
      name: DEFAULT_FRONT_GROUP_NAME,
      group_type: "select",
      filter_regex: "",
      airport_ids_json: null,
      test_url: "http://www.gstatic.com/generate_204",
      test_interval: 300,
      tolerance: 50,
      sort_order: 0,
      enabled: 1,
    });
  }
}
