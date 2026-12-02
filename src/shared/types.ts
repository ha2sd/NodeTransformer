export type ProxyProtocol =
  | "vless"
  | "trojan"
  | "ss"
  | "vmess"
  | "socks5"
  | "hysteria2"
  | "wireguard"
  | "anytls"
  | "tuic";

export type TransportNetwork = "tcp" | "ws" | "grpc" | "http" | "h2";

export interface StandardNode {
  name: string;
  protocol: ProxyProtocol;
  server: string;
  port: number;
  udp: boolean;
  skipCertVerify?: boolean;
  sni?: string;
  alpn?: string[];
  network?: TransportNetwork;
  wsPath?: string;
  wsHost?: string;
  grpcServiceName?: string;
  tls?: boolean;
  fingerprint?: string;
  // vless
  uuid?: string;
  flow?: string;
  realityPublicKey?: string;
  realityShortId?: string;
  // trojan / ss / socks5 / hysteria2
  password?: string;
  // ss
  cipher?: string;
  plugin?: string;
  pluginOpts?: Record<string, unknown>;
  // vmess
  alterId?: number;
  // socks5
  username?: string;
  // hysteria2
  obfs?: string;
  obfsPassword?: string;
  upMbps?: number;
  downMbps?: number;
  // wireguard
  privateKey?: string;
  publicKey?: string;
  presharedKey?: string;
  ip?: string;
  ipv6?: string;
  mtu?: number;
  reserved?: number[];
  // anytls
  idleSessionCheckInterval?: number;
  idleSessionTimeout?: number;
  minIdleSession?: number;
  tfo?: boolean;
  // tuic
  congestionController?: string;
  udpRelayMode?: string;
}

export interface AirportMeta {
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
  raw_node_count: number;
  node_count: number;
  userinfo_header: string;
  update_interval: number | null;
  last_sync_at: string | null;
  last_status: string;
  last_error: string;
  created_at: string;
  updated_at: string;
}

export interface BaseConfigMeta {
  id: string;
  name: string;
  format: "loon" | "mihomo";
  source_type: "remote" | "inline";
  url: string;
  is_active: number;
  last_sync_at: string | null;
  last_status: string;
  last_error: string;
  created_at: string;
  updated_at: string;
}

export interface LandingNodeRecord {
  id: string;
  name: string;
  protocol: ProxyProtocol;
  server: string;
  port: number;
  config_json: string;
  raw_uri: string;
  udp_enabled: number;
  enabled: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface FrontGroupRecord {
  id: string;
  name: string;
  group_type: "select" | "url-test" | "fallback";
  filter_regex: string;
  airport_ids_json: string | null;
  test_url: string;
  test_interval: number;
  tolerance: number;
  sort_order: number;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export interface ChainRuleRecord {
  id: string;
  chain_name: string;
  front_source_type: "front_group" | "existing_group";
  front_group_id: string | null;
  existing_group_name: string;
  landing_node_id: string;
  landing_group_name: string;
  target_group_regex: string;
  sort_order: number;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionSettings {
  id: number;
  token: string;
  default_loon_mode: "hybrid" | "inline";
  userinfo_mode: "primary" | "aggregate";
  public_base_url: string;
  placeholder_cleanup_regex: string;
  loon_chain_template: string;
  updated_at: string;
}

export interface SyncLogRecord {
  id: string;
  trigger_type: string;
  entity_type: string;
  entity_id: string;
  entity_name: string;
  status: string;
  message: string;
  duration_ms: number;
  created_at: string;
}

export interface LandingGroupSummary {
  group_name: string;
  members: string[];
}

export interface PreviewDiagnostics {
  target: "loon" | "mihomo";
  mode: "hybrid" | "inline";
  raw_airport_nodes: number;
  cleaned_airport_nodes: number;
  landing_nodes_count: number;
  active_chains_count: number;
  landing_groups: LandingGroupSummary[];
  udp_chain_warnings: Array<{
    chain_name: string;
    landing_name: string;
    protocol: ProxyProtocol;
    message: string;
  }>;
  warnings: string[];
}

export interface OverviewStats {
  airports_total: number;
  airports_enabled: number;
  total_cleaned_nodes: number;
  landing_nodes_count: number;
  chains_count: number;
  active_loon_base: string | null;
  active_mihomo_base: string | null;
  last_sync_at: string | null;
  last_sync_status: string | null;
}
