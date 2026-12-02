# NodeTransformer

运行在 Cloudflare Workers + D1 上的轻量级链式代理（Relay）订阅管理与基座配置合并中心，面向 **Loon** 与 **Mihomo (Clash Meta)**。

## 核心特性

- **多格式机场订阅同步与清洗**：支持 Clash YAML、Base64 / 双重 Base64、URL 编码、明文 URI 及 Loon 单行节点列表；支持正则过滤、去重、自定义 `User-Agent`、本地 D1 快照兜底及离线快照上传。
- **Loon 基座无损合并**：以可莉（Kelee）等远程 `.lcf`/`.conf` 或静态配置为基座，完整保留 `[General]`、`[Rule]`、`[Remote Rule]`、`[Plugin]`、`[Rewrite]`、`[Script]`、`[Mitm]` 等区块；支持 `hybrid`（通过 `[Remote Proxy]` 回调保留定时刷新与流量条）与 `inline` 两种下发模式。
- **Mihomo (Clash Meta) 模板与 ACL4SSR 编译**：支持托管 Mihomo YAML 模板与直接编译 ACL4SSR `.ini`（生成 `rule-providers`、`proxy-groups` 与 `rules`），自动为链式落地节点注入 `dialer-proxy`。
- **独享落地机与链式组装**：支持 `vless`（含 Reality / XTLS-Vision）、`trojan`、`ss`、`vmess`、`socks5`、`hysteria2`、`wireguard`、`anytls`、`tuic` 一键解析与表单编辑；默认将链式出口写入 `🚀 手动切换`（存在同名策略组则前置插入并保留原节点，不存在则新建 `select` 组）。
- **订阅转码与纯本地二维码导出**：内置订阅转码工具（Loon / Mihomo / URI / Base64 互转）；总览页提供纯浏览器端生成的订阅二维码预览与导出（原始链接 / 一键导入 URL Scheme、PNG / SVG 下载与图片复制）。
- **流量信息透传与安全鉴权**：透传 `Subscription-Userinfo`（主机场优先或跨机场聚合）与 `Profile-Update-Interval`；管理后台支持 JWT 登录与速率限制，公开订阅接口依赖可随时重置的 32 位随机 Token。

## 技术栈

- **运行时与存储**：Cloudflare Workers、Workers Static Assets、Cloudflare D1、Cron Triggers (`0 */6 * * *`)
- **后端**：TypeScript、Hono、Zod、yaml
- **前端**：React 19、Vite、Tailwind CSS v4、Lucide Icons、`qrcode`

## 快速部署（Cloudflare Workers）

1. **克隆仓库并安装依赖**

   ```bash
   git clone https://github.com/ha2sd/NodeTransformer.git && cd NodeTransformer
   npm install
   ```

2. **创建配置文件与 D1 数据库**

   ```bash
   cp wrangler.example.jsonc wrangler.jsonc
   npx wrangler login
   npx wrangler d1 create node-transformer-db
   ```

   将返回的 `database_id` 填入 `wrangler.jsonc` 中的 `d1_databases[0].database_id`；如需绑定自定义域名，可取消注释并修改 `routes`。

3. **执行远端 D1 迁移**

   ```bash
   npx wrangler d1 migrations apply node-transformer-db --remote
   ```

4. **配置管理员密钥并部署**

   `wrangler.jsonc` 默认开启 `"keep_vars": true`。请先在 Cloudflare Dashboard → **Workers & Pages** → `node-transformer` → **Settings** → **Variables and Secrets** 中添加：
   - `ADMIN_PASSWORD`（或 `ADMIN_PASSWORD_HASH`）：管理后台登录密码
   - `JWT_SECRET`（可选）：用于签发后台会话 JWT 的随机密钥

   然后执行构建与部署：

   ```bash
   npm run deploy
   ```

## 本地开发

```bash
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

常用校验命令：

```bash
npm test
npm run build
```

## 订阅接口

- `GET /sub/:token`：自动根据 `User-Agent` 识别客户端，也可显式传入 `?target=loon|mihomo` 与 `?mode=hybrid|inline`（Loon）。
- `GET /sub/:token/nodes?target=loon`：Loon 混合模式下 `[Remote Proxy]` 回调的纯机场节点子订阅，同时透传 `Subscription-Userinfo`。

## 安全说明

- 切勿将包含真实密码或密钥的 `.dev.vars` 与包含个人域名/数据库 ID 的 `wrangler.jsonc` 提交至版本控制（均已加入 `.gitignore`）。
- 订阅接口返回均带有 `Cache-Control: no-store, private` 与 `X-Content-Type-Options: nosniff`。

## License

[MIT](./LICENSE)
