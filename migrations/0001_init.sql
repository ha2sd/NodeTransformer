-- NodeTransformer D1 Schema v1

CREATE TABLE IF NOT EXISTS airports (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT 'mihomo/1.18.0',
  proxy_prefix TEXT NOT NULL DEFAULT '',
  exclude_regex TEXT NOT NULL DEFAULT '',
  include_regex TEXT NOT NULL DEFAULT '',
  name_prefix TEXT NOT NULL DEFAULT '',
  is_primary INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  raw_node_count INTEGER NOT NULL DEFAULT 0,
  node_count INTEGER NOT NULL DEFAULT 0,
  userinfo_header TEXT NOT NULL DEFAULT '',
  update_interval INTEGER,
  last_sync_at TEXT,
  last_status TEXT NOT NULL DEFAULT 'idle',
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS base_configs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  format TEXT NOT NULL CHECK(format IN ('loon', 'mihomo')),
  source_type TEXT NOT NULL CHECK(source_type IN ('remote', 'inline')),
  url TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 0,
  last_sync_at TEXT,
  last_status TEXT NOT NULL DEFAULT 'idle',
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_snapshots (
  entity_type TEXT NOT NULL CHECK(entity_type IN ('airport', 'base')),
  entity_id TEXT NOT NULL,
  raw_content TEXT NOT NULL DEFAULT '',
  parsed_nodes_json TEXT NOT NULL DEFAULT '[]',
  content_hash TEXT NOT NULL DEFAULT '',
  byte_size INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE TABLE IF NOT EXISTS landing_nodes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  protocol TEXT NOT NULL CHECK(protocol IN ('vless','trojan','ss','vmess','socks5','hysteria2','wireguard')),
  server TEXT NOT NULL,
  port INTEGER NOT NULL,
  config_json TEXT NOT NULL,
  raw_uri TEXT NOT NULL DEFAULT '',
  udp_enabled INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS front_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  group_type TEXT NOT NULL CHECK(group_type IN ('select','url-test','fallback')) DEFAULT 'select',
  filter_regex TEXT NOT NULL DEFAULT '',
  airport_ids_json TEXT,
  test_url TEXT NOT NULL DEFAULT 'http://www.gstatic.com/generate_204',
  test_interval INTEGER NOT NULL DEFAULT 300,
  tolerance INTEGER NOT NULL DEFAULT 50,
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chain_rules (
  id TEXT PRIMARY KEY,
  chain_name TEXT NOT NULL UNIQUE,
  front_source_type TEXT NOT NULL CHECK(front_source_type IN ('front_group','existing_group')) DEFAULT 'front_group',
  front_group_id TEXT,
  existing_group_name TEXT NOT NULL DEFAULT '',
  landing_node_id TEXT NOT NULL,
  target_group_regex TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (landing_node_id) REFERENCES landing_nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS subscription_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  token TEXT NOT NULL,
  default_loon_mode TEXT NOT NULL CHECK(default_loon_mode IN ('hybrid','inline')) DEFAULT 'hybrid',
  userinfo_mode TEXT NOT NULL CHECK(userinfo_mode IN ('primary','aggregate')) DEFAULT 'primary',
  public_base_url TEXT NOT NULL DEFAULT '',
  placeholder_cleanup_regex TEXT NOT NULL DEFAULT '',
  loon_chain_template TEXT NOT NULL DEFAULT '{chain} = {entry}, {landing}',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_logs (
  id TEXT PRIMARY KEY,
  trigger_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sync_logs_created_at ON sync_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);
