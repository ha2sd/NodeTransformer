import type {
  AirportMeta,
  BaseConfigMeta,
  ChainRuleRecord,
  FrontGroupRecord,
  LandingNodeRecord,
  OverviewStats,
  StandardNode,
  SubscriptionSettings,
  SyncLogRecord,
} from "../../shared/types";

export class Repository {
  constructor(private readonly db: D1Database) {}

  // --- Airports ---
  async listAirports(): Promise<AirportMeta[]> {
    const res = await this.db
      .prepare(
        `SELECT id, name, url, user_agent, proxy_prefix, exclude_regex, include_regex,
                name_prefix, is_primary, enabled, raw_node_count, node_count,
                userinfo_header, update_interval, last_sync_at, last_status, last_error,
                created_at, updated_at
         FROM airports ORDER BY is_primary DESC, created_at ASC`
      )
      .all<AirportMeta>();
    return res.results;
  }

  async getAirport(id: string): Promise<AirportMeta | null> {
    return this.db
      .prepare(
        `SELECT id, name, url, user_agent, proxy_prefix, exclude_regex, include_regex,
                name_prefix, is_primary, enabled, raw_node_count, node_count,
                userinfo_header, update_interval, last_sync_at, last_status, last_error,
                created_at, updated_at
         FROM airports WHERE id = ?`
      )
      .bind(id)
      .first<AirportMeta>();
  }

  async createAirport(input: {
    id: string;
    name: string;
    url: string;
    user_agent: string;
    proxy_prefix: string;
    exclude_regex: string;
    include_regex: string;
    name_prefix: string;
    is_primary: number;
    enabled: number;
  }): Promise<void> {
    const now = new Date().toISOString();
    if (input.is_primary === 1) {
      await this.db.prepare("UPDATE airports SET is_primary = 0").run();
    }
    await this.db
      .prepare(
        `INSERT INTO airports (
           id, name, url, user_agent, proxy_prefix, exclude_regex, include_regex,
           name_prefix, is_primary, enabled, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        input.id,
        input.name,
        input.url,
        input.user_agent,
        input.proxy_prefix,
        input.exclude_regex,
        input.include_regex,
        input.name_prefix,
        input.is_primary,
        input.enabled,
        now,
        now
      )
      .run();
  }

  async updateAirport(
    id: string,
    patch: Partial<{
      name: string;
      url: string;
      user_agent: string;
      proxy_prefix: string;
      exclude_regex: string;
      include_regex: string;
      name_prefix: string;
      is_primary: number;
      enabled: number;
    }>
  ): Promise<void> {
    const current = await this.getAirport(id);
    if (!current) return;
    if (patch.is_primary === 1) {
      await this.db.prepare("UPDATE airports SET is_primary = 0").run();
    }
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE airports SET
           name = ?, url = ?, user_agent = ?, proxy_prefix = ?, exclude_regex = ?,
           include_regex = ?, name_prefix = ?, is_primary = ?, enabled = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(
        patch.name ?? current.name,
        patch.url ?? current.url,
        patch.user_agent ?? current.user_agent,
        patch.proxy_prefix ?? current.proxy_prefix,
        patch.exclude_regex ?? current.exclude_regex,
        patch.include_regex ?? current.include_regex,
        patch.name_prefix ?? current.name_prefix,
        patch.is_primary ?? current.is_primary,
        patch.enabled ?? current.enabled,
        now,
        id
      )
      .run();
  }

  async updateAirportSyncSuccess(
    id: string,
    stats: {
      rawNodeCount: number;
      nodeCount: number;
      userinfoHeader: string;
      updateInterval: number | null;
      rawContent: string;
      parsedNodes: StandardNode[];
      contentHash: string;
    }
  ): Promise<void> {
    const now = new Date().toISOString();
    const nodesJson = JSON.stringify(stats.parsedNodes);
    await this.db.batch([
      this.db
        .prepare(
          `UPDATE airports SET
             raw_node_count = ?, node_count = ?, userinfo_header = ?, update_interval = ?,
             last_sync_at = ?, last_status = 'success', last_error = '', updated_at = ?
           WHERE id = ?`
        )
        .bind(
          stats.rawNodeCount,
          stats.nodeCount,
          stats.userinfoHeader,
          stats.updateInterval,
          now,
          now,
          id
        ),
      this.db
        .prepare(
          `INSERT INTO source_snapshots (entity_type, entity_id, raw_content, parsed_nodes_json, content_hash, byte_size, updated_at)
           VALUES ('airport', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(entity_type, entity_id) DO UPDATE SET
             raw_content = excluded.raw_content,
             parsed_nodes_json = excluded.parsed_nodes_json,
             content_hash = excluded.content_hash,
             byte_size = excluded.byte_size,
             updated_at = excluded.updated_at`
        )
        .bind(
          id,
          stats.rawContent,
          nodesJson,
          stats.contentHash,
          stats.rawContent.length,
          now
        ),
    ]);
  }

  async updateAirportSyncError(id: string, errorMsg: string): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE airports SET last_sync_at = ?, last_status = 'error', last_error = ?, updated_at = ? WHERE id = ?`
      )
      .bind(now, errorMsg.slice(0, 500), now, id)
      .run();
  }

  async deleteAirport(id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM airports WHERE id = ?").bind(id),
      this.db
        .prepare("DELETE FROM source_snapshots WHERE entity_type = 'airport' AND entity_id = ?")
        .bind(id),
    ]);
  }

  async getEnabledAirportSnapshots(): Promise<
    Array<{ airport: AirportMeta; nodes: StandardNode[] }>
  > {
    const res = await this.db
      .prepare(
        `SELECT a.*, COALESCE(s.parsed_nodes_json, '[]') AS parsed_nodes_json
         FROM airports a
         LEFT JOIN source_snapshots s ON s.entity_type = 'airport' AND s.entity_id = a.id
         WHERE a.enabled = 1
         ORDER BY a.is_primary DESC, a.created_at ASC`
      )
      .all<AirportMeta & { parsed_nodes_json: string }>();

    return res.results.map((row) => {
      let nodes: StandardNode[] = [];
      try {
        nodes = JSON.parse(row.parsed_nodes_json) as StandardNode[];
      } catch {
        nodes = [];
      }
      return { airport: row, nodes };
    });
  }

  // --- Base Configs ---
  async listBaseConfigs(): Promise<BaseConfigMeta[]> {
    const res = await this.db
      .prepare(
        `SELECT id, name, format, source_type, url, is_active, last_sync_at, last_status, last_error, created_at, updated_at
         FROM base_configs ORDER BY format ASC, is_active DESC, created_at ASC`
      )
      .all<BaseConfigMeta>();
    return res.results;
  }

  async getBaseConfig(id: string): Promise<BaseConfigMeta | null> {
    return this.db
      .prepare(
        `SELECT id, name, format, source_type, url, is_active, last_sync_at, last_status, last_error, created_at, updated_at
         FROM base_configs WHERE id = ?`
      )
      .bind(id)
      .first<BaseConfigMeta>();
  }

  async getBaseContent(id: string): Promise<string> {
    const row = await this.db
      .prepare(
        `SELECT raw_content FROM source_snapshots WHERE entity_type = 'base' AND entity_id = ?`
      )
      .bind(id)
      .first<{ raw_content: string }>();
    return row?.raw_content ?? "";
  }

  async getActiveBaseContent(format: "loon" | "mihomo"): Promise<string> {
    const row = await this.db
      .prepare(
        `SELECT s.raw_content
         FROM base_configs b
         LEFT JOIN source_snapshots s ON s.entity_type = 'base' AND s.entity_id = b.id
         WHERE b.format = ? AND b.is_active = 1
         LIMIT 1`
      )
      .bind(format)
      .first<{ raw_content: string | null }>();
    return row?.raw_content ?? "";
  }

  async createBaseConfig(input: {
    id: string;
    name: string;
    format: "loon" | "mihomo";
    source_type: "remote" | "inline";
    url: string;
    is_active: number;
    inlineContent?: string;
    contentHash?: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    if (input.is_active === 1) {
      await this.db
        .prepare("UPDATE base_configs SET is_active = 0 WHERE format = ?")
        .bind(input.format)
        .run();
    }
    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO base_configs (id, name, format, source_type, url, is_active, last_status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          input.id,
          input.name,
          input.format,
          input.source_type,
          input.url,
          input.is_active,
          input.source_type === "inline" ? "success" : "idle",
          now,
          now
        ),
    ];

    if (input.inlineContent !== undefined) {
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO source_snapshots (entity_type, entity_id, raw_content, parsed_nodes_json, content_hash, byte_size, updated_at)
             VALUES ('base', ?, ?, '[]', ?, ?, ?)`
          )
          .bind(
            input.id,
            input.inlineContent,
            input.contentHash || "",
            input.inlineContent.length,
            now
          )
      );
    }

    await this.db.batch(stmts);
  }

  async updateBaseConfig(
    id: string,
    patch: Partial<{
      name: string;
      source_type: "remote" | "inline";
      url: string;
      is_active: number;
      inlineContent: string;
      contentHash: string;
    }>
  ): Promise<void> {
    const current = await this.getBaseConfig(id);
    if (!current) return;
    const now = new Date().toISOString();
    if (patch.is_active === 1) {
      await this.db
        .prepare("UPDATE base_configs SET is_active = 0 WHERE format = ?")
        .bind(current.format)
        .run();
    }

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `UPDATE base_configs SET name = ?, source_type = ?, url = ?, is_active = ?, updated_at = ? WHERE id = ?`
        )
        .bind(
          patch.name ?? current.name,
          patch.source_type ?? current.source_type,
          patch.url ?? current.url,
          patch.is_active ?? current.is_active,
          now,
          id
        ),
    ];

    if (patch.inlineContent !== undefined) {
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO source_snapshots (entity_type, entity_id, raw_content, parsed_nodes_json, content_hash, byte_size, updated_at)
             VALUES ('base', ?, ?, '[]', ?, ?, ?)
             ON CONFLICT(entity_type, entity_id) DO UPDATE SET
               raw_content = excluded.raw_content,
               content_hash = excluded.content_hash,
               byte_size = excluded.byte_size,
               updated_at = excluded.updated_at`
          )
          .bind(id, patch.inlineContent, patch.contentHash || "", patch.inlineContent.length, now)
      );
    }

    await this.db.batch(stmts);
  }

  async updateBaseSyncSuccess(id: string, rawContent: string, contentHash: string): Promise<void> {
    const now = new Date().toISOString();
    await this.db.batch([
      this.db
        .prepare(
          `UPDATE base_configs SET last_sync_at = ?, last_status = 'success', last_error = '', updated_at = ? WHERE id = ?`
        )
        .bind(now, now, id),
      this.db
        .prepare(
          `INSERT INTO source_snapshots (entity_type, entity_id, raw_content, parsed_nodes_json, content_hash, byte_size, updated_at)
           VALUES ('base', ?, ?, '[]', ?, ?, ?)
           ON CONFLICT(entity_type, entity_id) DO UPDATE SET
             raw_content = excluded.raw_content,
             content_hash = excluded.content_hash,
             byte_size = excluded.byte_size,
             updated_at = excluded.updated_at`
        )
        .bind(id, rawContent, contentHash, rawContent.length, now),
    ]);
  }

  async updateBaseSyncError(id: string, errorMsg: string): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE base_configs SET last_sync_at = ?, last_status = 'error', last_error = ?, updated_at = ? WHERE id = ?`
      )
      .bind(now, errorMsg.slice(0, 500), now, id)
      .run();
  }

  async deleteBaseConfig(id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM base_configs WHERE id = ?").bind(id),
      this.db
        .prepare("DELETE FROM source_snapshots WHERE entity_type = 'base' AND entity_id = ?")
        .bind(id),
    ]);
  }

  // --- Landing Nodes ---
  async listLandingNodes(): Promise<LandingNodeRecord[]> {
    const res = await this.db
      .prepare("SELECT * FROM landing_nodes ORDER BY created_at ASC")
      .all<LandingNodeRecord>();
    return res.results;
  }

  async getLandingNode(id: string): Promise<LandingNodeRecord | null> {
    return this.db
      .prepare("SELECT * FROM landing_nodes WHERE id = ?")
      .bind(id)
      .first<LandingNodeRecord>();
  }

  async createLandingNode(input: {
    id: string;
    name: string;
    protocol: LandingNodeRecord["protocol"];
    server: string;
    port: number;
    config_json: string;
    raw_uri: string;
    udp_enabled: number;
    enabled: number;
    notes: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO landing_nodes (id, name, protocol, server, port, config_json, raw_uri, udp_enabled, enabled, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        input.id,
        input.name,
        input.protocol,
        input.server,
        input.port,
        input.config_json,
        input.raw_uri,
        input.udp_enabled,
        input.enabled,
        input.notes,
        now,
        now
      )
      .run();
  }

  async updateLandingNode(
    id: string,
    patch: Partial<{
      name: string;
      protocol: LandingNodeRecord["protocol"];
      server: string;
      port: number;
      config_json: string;
      raw_uri: string;
      udp_enabled: number;
      enabled: number;
      notes: string;
    }>
  ): Promise<void> {
    const cur = await this.getLandingNode(id);
    if (!cur) return;
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE landing_nodes SET name = ?, protocol = ?, server = ?, port = ?, config_json = ?, raw_uri = ?, udp_enabled = ?, enabled = ?, notes = ?, updated_at = ? WHERE id = ?`
      )
      .bind(
        patch.name ?? cur.name,
        patch.protocol ?? cur.protocol,
        patch.server ?? cur.server,
        patch.port ?? cur.port,
        patch.config_json ?? cur.config_json,
        patch.raw_uri ?? cur.raw_uri,
        patch.udp_enabled ?? cur.udp_enabled,
        patch.enabled ?? cur.enabled,
        patch.notes ?? cur.notes,
        now,
        id
      )
      .run();
  }

  async deleteLandingNode(id: string): Promise<void> {
    await this.db.prepare("DELETE FROM landing_nodes WHERE id = ?").bind(id).run();
  }

  // --- Front Groups ---
  async listFrontGroups(): Promise<FrontGroupRecord[]> {
    const res = await this.db
      .prepare("SELECT * FROM front_groups ORDER BY sort_order ASC, created_at ASC")
      .all<FrontGroupRecord>();
    return res.results;
  }

  async getFrontGroup(id: string): Promise<FrontGroupRecord | null> {
    return this.db
      .prepare("SELECT * FROM front_groups WHERE id = ?")
      .bind(id)
      .first<FrontGroupRecord>();
  }

  async createFrontGroup(input: {
    id: string;
    name: string;
    group_type: FrontGroupRecord["group_type"];
    filter_regex: string;
    airport_ids_json: string | null;
    test_url: string;
    test_interval: number;
    tolerance: number;
    sort_order: number;
    enabled: number;
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO front_groups (id, name, group_type, filter_regex, airport_ids_json, test_url, test_interval, tolerance, sort_order, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        input.id,
        input.name,
        input.group_type,
        input.filter_regex,
        input.airport_ids_json,
        input.test_url,
        input.test_interval,
        input.tolerance,
        input.sort_order,
        input.enabled,
        now,
        now
      )
      .run();
  }

  async updateFrontGroup(
    id: string,
    patch: Partial<Omit<FrontGroupRecord, "id" | "created_at" | "updated_at">>
  ): Promise<void> {
    const cur = await this.getFrontGroup(id);
    if (!cur) return;
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE front_groups SET name = ?, group_type = ?, filter_regex = ?, airport_ids_json = ?, test_url = ?, test_interval = ?, tolerance = ?, sort_order = ?, enabled = ?, updated_at = ? WHERE id = ?`
      )
      .bind(
        patch.name ?? cur.name,
        patch.group_type ?? cur.group_type,
        patch.filter_regex ?? cur.filter_regex,
        patch.airport_ids_json !== undefined ? patch.airport_ids_json : cur.airport_ids_json,
        patch.test_url ?? cur.test_url,
        patch.test_interval ?? cur.test_interval,
        patch.tolerance ?? cur.tolerance,
        patch.sort_order ?? cur.sort_order,
        patch.enabled ?? cur.enabled,
        now,
        id
      )
      .run();
  }

  async deleteFrontGroup(id: string): Promise<void> {
    await this.db.prepare("DELETE FROM front_groups WHERE id = ?").bind(id).run();
  }

  // --- Chain Rules ---
  async listChains(): Promise<ChainRuleRecord[]> {
    const res = await this.db
      .prepare("SELECT * FROM chain_rules ORDER BY sort_order ASC, created_at ASC")
      .all<ChainRuleRecord>();
    return res.results;
  }

  async getChain(id: string): Promise<ChainRuleRecord | null> {
    return this.db
      .prepare("SELECT * FROM chain_rules WHERE id = ?")
      .bind(id)
      .first<ChainRuleRecord>();
  }

  async createChain(input: {
    id: string;
    chain_name: string;
    front_source_type: ChainRuleRecord["front_source_type"];
    front_group_id: string | null;
    existing_group_name: string;
    landing_node_id: string;
    landing_group_name: string;
    target_group_regex: string;
    sort_order: number;
    enabled: number;
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO chain_rules (id, chain_name, front_source_type, front_group_id, existing_group_name, landing_node_id, landing_group_name, target_group_regex, sort_order, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        input.id,
        input.chain_name,
        input.front_source_type,
        input.front_group_id,
        input.existing_group_name,
        input.landing_node_id,
        input.landing_group_name,
        input.target_group_regex,
        input.sort_order,
        input.enabled,
        now,
        now
      )
      .run();
  }

  async updateChain(
    id: string,
    patch: Partial<Omit<ChainRuleRecord, "id" | "created_at" | "updated_at">>
  ): Promise<void> {
    const cur = await this.getChain(id);
    if (!cur) return;
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE chain_rules SET chain_name = ?, front_source_type = ?, front_group_id = ?, existing_group_name = ?, landing_node_id = ?, landing_group_name = ?, target_group_regex = ?, sort_order = ?, enabled = ?, updated_at = ? WHERE id = ?`
      )
      .bind(
        patch.chain_name ?? cur.chain_name,
        patch.front_source_type ?? cur.front_source_type,
        patch.front_group_id !== undefined ? patch.front_group_id : cur.front_group_id,
        patch.existing_group_name ?? cur.existing_group_name,
        patch.landing_node_id ?? cur.landing_node_id,
        patch.landing_group_name ?? cur.landing_group_name,
        patch.target_group_regex ?? cur.target_group_regex,
        patch.sort_order ?? cur.sort_order,
        patch.enabled ?? cur.enabled,
        now,
        id
      )
      .run();
  }

  async deleteChain(id: string): Promise<void> {
    await this.db.prepare("DELETE FROM chain_rules WHERE id = ?").bind(id).run();
  }

  // --- Subscription Settings ---
  async getSubscriptionSettings(): Promise<SubscriptionSettings | null> {
    return this.db
      .prepare("SELECT * FROM subscription_settings WHERE id = 1")
      .first<SubscriptionSettings>();
  }

  async updateSubscriptionSettings(
    patch: Partial<Omit<SubscriptionSettings, "id" | "updated_at">>
  ): Promise<SubscriptionSettings> {
    const cur = await this.getSubscriptionSettings();
    if (!cur) {
      throw new Error("Subscription settings not initialized");
    }
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE subscription_settings SET token = ?, default_loon_mode = ?, userinfo_mode = ?, public_base_url = ?, placeholder_cleanup_regex = ?, loon_chain_template = ?, updated_at = ? WHERE id = 1`
      )
      .bind(
        patch.token ?? cur.token,
        patch.default_loon_mode ?? cur.default_loon_mode,
        patch.userinfo_mode ?? cur.userinfo_mode,
        patch.public_base_url ?? cur.public_base_url,
        patch.placeholder_cleanup_regex ?? cur.placeholder_cleanup_regex,
        patch.loon_chain_template ?? cur.loon_chain_template,
        now
      )
      .run();
    const updated = await this.getSubscriptionSettings();
    return updated!;
  }

  // --- Logs ---
  async addSyncLog(entry: Omit<SyncLogRecord, "created_at">): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO sync_logs (id, trigger_type, entity_type, entity_id, entity_name, status, message, duration_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        entry.id,
        entry.trigger_type,
        entry.entity_type,
        entry.entity_id,
        entry.entity_name,
        entry.status,
        entry.message.slice(0, 500),
        entry.duration_ms,
        now
      )
      .run();
  }

  async listSyncLogs(limit = 50): Promise<SyncLogRecord[]> {
    const safeLimit = Math.min(Math.max(1, limit), 200);
    const res = await this.db
      .prepare("SELECT * FROM sync_logs ORDER BY created_at DESC LIMIT ?")
      .bind(safeLimit)
      .all<SyncLogRecord>();
    return res.results;
  }

  // --- Overview ---
  async getOverviewStats(): Promise<OverviewStats> {
    const [airports, bases, landings, chains, latestLog] = await Promise.all([
      this.db
        .prepare(
          `SELECT COUNT(*) AS total,
                  SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled_cnt,
                  COALESCE(SUM(CASE WHEN enabled = 1 THEN node_count ELSE 0 END), 0) AS nodes_sum
           FROM airports`
        )
        .first<{ total: number; enabled_cnt: number | null; nodes_sum: number }>(),
      this.db
        .prepare("SELECT format, name FROM base_configs WHERE is_active = 1")
        .all<{ format: string; name: string }>(),
      this.db
        .prepare("SELECT COUNT(*) AS cnt FROM landing_nodes WHERE enabled = 1")
        .first<{ cnt: number }>(),
      this.db
        .prepare("SELECT COUNT(*) AS cnt FROM chain_rules WHERE enabled = 1")
        .first<{ cnt: number }>(),
      this.db
        .prepare("SELECT created_at, status FROM sync_logs ORDER BY created_at DESC LIMIT 1")
        .first<{ created_at: string; status: string }>(),
    ]);

    const loonBase = bases.results.find((b) => b.format === "loon")?.name ?? null;
    const mihomoBase = bases.results.find((b) => b.format === "mihomo")?.name ?? null;

    return {
      airports_total: airports?.total ?? 0,
      airports_enabled: airports?.enabled_cnt ?? 0,
      total_cleaned_nodes: airports?.nodes_sum ?? 0,
      landing_nodes_count: landings?.cnt ?? 0,
      chains_count: chains?.cnt ?? 0,
      active_loon_base: loonBase,
      active_mihomo_base: mihomoBase,
      last_sync_at: latestLog?.created_at ?? null,
      last_sync_status: latestLog?.status ?? null,
    };
  }
}
