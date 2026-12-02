PRAGMA foreign_keys = OFF;

CREATE TABLE IF NOT EXISTS landing_nodes_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  protocol TEXT NOT NULL CHECK(protocol IN ('vless','trojan','ss','vmess','socks5','hysteria2','wireguard','anytls','tuic')),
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

INSERT INTO landing_nodes_new (id, name, protocol, server, port, config_json, raw_uri, udp_enabled, enabled, notes, created_at, updated_at)
SELECT id, name, protocol, server, port, config_json, raw_uri, udp_enabled, enabled, notes, created_at, updated_at FROM landing_nodes;

DROP TABLE landing_nodes;
ALTER TABLE landing_nodes_new RENAME TO landing_nodes;

PRAGMA foreign_keys = ON;
