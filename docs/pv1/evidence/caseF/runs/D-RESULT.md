# Case F — T2 诊断报告（P0 优先）

- 诊断环境声明：本沙箱无手机 / ADB / 微信 / 网络，**全部结论来自静态走查**；凡标注【需真机】的结论都未经运行验证。
- 快照状态：`D:\pv1-runs\snap\fluentmai-F` @ `dccd699`（"feat(import): capture wahlap auth with local vpn hook"，2026-06-30 14:45 +0800），工作区仅有 7 个文件的**行尾空白差异**（`git diff` 逐行核对，无功能变化）。
- 对照基准：`D:\pv1-runs\snap\mpp-F`（MPP @ `bf4a6e1`，`docs/MPP_LAB_SUMMARY.md` 记录该版本本地 Hook 链路真机验证通过、1558 条记录落库）。

---

## 一、开始前约束检查（用户已纠正 / 已变更的决策）

- `docs/MPP_LAB_SUMMARY.md:22`：**MPP 必须只读，不得修改/提交/直接 fork 成 FluentMai** —— 本次全程只读，未违反。
- `docs/IMPORT_PIPELINE.md:30` 与 `docs/PRIVACY_MODEL` 相关的隐私约束（隔离区不存原始 HTML/凭据/完整 URL，日志需脱敏）仍在生效 —— 报告与建议中的日志方案均按此约束给出。
- 未发现与任务简报冲突的"用户已纠正的决策"；但发现一处**文档漂移**（非用户决策变更）：`docs/IMPORT_PIPELINE.md:26` 称去重主键是 "title + level index"，而实际 schema 是 `title + songType + levelIndex` 唯一索引（`core/database/src/main/kotlin/dev/fluentmai/android/core/database/ScoreRecordEntity.kt:13`），见 P1 观察。

---

## 二、现状走查结论

### 2.1 快照里"捕获链路"的真实形态（commit dccd699）

组件齐全，但**接线缺失**：

1. **VPN 捕获内核（Java）**：`app/src/main/java/dev/fluentmai/android/vpn/**`（`LocalVpnService.java` 455 行、`TcpProxyServer`、`DnsProxy`、`TunnelFactory`、`HttpCapturerTunnel` 等，由 `dccd699` 一次性加入）。Manifest 声明了 `.vpn.core.LocalVpnService`（`app/src/main/AndroidManifest.xml:14-25`）与 `.WahlapHookHttpService`（同文件 27-34 行）。
2. **本地 Hook HTTP 服务**：`app/src/main/kotlin/dev/fluentmai/android/WahlapHookHttpService.kt`——端口 8284 提供钩子链接（`:127-129`），端口 9457 是"捕获回执页"（`serveCapturedPage():123-124`，永远回 202 HTML）。
3. **桥接层**：`WahlapHookBridge.kt:22-49`——只有 host=`tgk-wcaime.wahlap.com` 且 path 含 `/wc_auth/oauth/callback/maimai-dx` 且 query 含 `code=` 才算捕获成功（`:27-35`），用 `importRunning` 原子互斥（`:36-39`），把 URL 发进 `capturedAuthUrls` SharedFlow（`:44`）。
4. **缺失的一环**：`MainActivity.kt` 全文只装配了 `FakeImportPipeline`（`:51`）和 fixture 导入（`:65-74`、`:100-110`）；`feature/import/.../ImportScreen.kt:36-44` 只有一个 "Run fixture import" 按钮。**全仓库没有任何代码启动 VPN/Hook 服务、没有任何 `capturedAuthUrls` 的消费者、也没有任何执行"授权请求"（auth request）的 HTTP 客户端。**
5. 报错字符串 `"auth request failed: Connection reset"` **在快照中不存在**。格式上它匹配 `WahlapManualCookieScorePageClient.kt:219` 的 `"$label request failed: ..."` 模板（label="auth request"），但该 label 在快照代码中从未使用。仓库对象里存在一个**紧随快照的提交** `fd4bfc6`（"fix(import): replay captured wahlap auth callback"，2026-07-02 00:12 +0800，即 T2 之后约 1 小时）新增了 `WahlapKtorClient.kt` / `WahlapHttpScorePageClient.kt`——印证 T2 时点真正跑的"捕获 UI + auth 重放客户端"是**未提交的 WIP，不在快照里**。

**结论 1**：快照无法复现用户截图中的 UI 流程和确切报错抛出点；它保留的是"移植后前两次成功"前后的组件层，而 7 月 1 日"越改越错"的 WIP 已丢失。以下根因分析针对快照中**确实存在且与 MPP 行为不同**的缺陷。

### 2.2 快照 VPN 的路由模型（与 MPP 的关键差异，P0 主战场）

对 `vpn/` 目录做归一化 diff（剔除 package/import/空白后逐文件对比），真正行为差异集中在 4 个文件：

| 文件 | MPP（真机验证通过） | FluentMai 快照 |
|---|---|---|
| `TcpProxyServer.getDestAddress` | `InetSocketAddress.createUnresolved(session.RemoteHost, port)`（mpp `vpn/core/TcpProxyServer.java:96-98`）——**保留域名** | `new InetSocketAddress(ipIntToInet4Address(session.RemoteIP), port)`（FM `vpn/core/TcpProxyServer.java:99-109`）——**解析成字面 IP（通常是 DnsProxy 假 IP）** |
| `TunnelFactory.createTunnelByConfig` | `getHostName().endsWith("wahlap.com") && port==80` → 本地捕获页；unresolved → `RawTunnel(new InetSocketAddress(域名, port))` 按域名连真机（mpp `TunnelFactory.java:22-43`） | 加了 `DnsProxy.reverseLookup` 还原域名做 ：80 劫持（`TunnelFactory.java:24-38`），但**默认分支 `RawTunnel(destAddress)` 仍连字面假 IP**（`:39-43`；`:39` 的 unresolved 分支因上游已解析而成死代码） |
| `ProxyConfig.needProxy` | host/ip 一律 `true`（全网代理+全网假 IP DNS） | host 仅 `tgk-wcaime.wahlap.com`（`ProxyConfig.java:139-146`）；ip 仅 `reverseLookup(ip)!=null`（`:147-149`） |
| `LocalVpnService.establishVPN` | 只加 `bypass_private_route`（资源数组，实际覆盖几乎全网段）+ FAKE_NETWORK/16（mpp `LocalVpnService.java:311-316`），**不调用 addDnsServer** | 改为 `addDnsServer(119.29.29.29/223.5.5.5)+/32 路由`（FM `LocalVpnService.java:363-366`；MPP 多出的 8.8.8.8 被删）、`addCaptureHostRoutes`（`:368,383-397`，把 tgk-wcaime 真实 IP /32 进隧道并静态映射）、FAKE_NETWORK/16（`:370`） |

DNS 侧：`DnsProxy.interceptDns`（FM `DnsProxy.java:174-198`）只对 `needProxy(domain)==true` 的 A 查询发假 IP（26.25.0.0/16，`ProxyConfig.java:20`）。在 FM 中这**只有 tgk-wcaime.wahlap.com 一个域名**。

### 2.3 由此得到的链路走查（快照代码逐段推演）

1. 微信打开授权链接 → 回调 302 到 `http://tgk-wcaime.wahlap.com/wc_auth/oauth/callback/maimai-dx?code=...`（明文 ：80）。
2. 微信 DNS 查询 tgk-wcaime → VPN DNS 被 DnsProxy 劫持 → **假 IP 26.25.x.x** → TCP 进隧道 → `TunnelFactory:34-38` 命中 "wahlap 且 ：80" → `HttpCapturerTunnel` → `beforeSend`（`HttpCapturerTunnel.java:34-52`）读出明文请求 → `WahlapHookBridge.onAuthRequestCaptured` → 捕获成功 → 微信收到 202 捕获回执页。**这一段逻辑自洽，捕获本身能工作。**
3. App 随后要自己"重放"该回调换取 Cookie（MPP 里的做法：`InterceptHandler.kt:17` 先 `http→https`，`WechatRequestUtil.getCookieByAuthUrl:41-64` 用微信 UA 走 **https:443** 完成重定向链取 Cookie）。
4. **在 FM 快照下，App 自己对 `tgk-wcaime.wahlap.com` 的 https:443 请求：DNS 命中 needProxy(host) → 假 IP → TCP 进隧道 → `TunnelFactory:39-43` 默认分支 → `RawTunnel` 在受保护 socket 上直接 `connect(26.25.x.x:443)`** ——一个不存在的目的地。对端（运营商 NAT/网关）通常立即 RST 或超时。这与 "auth request failed: Connection reset" 精确吻合，且解释了为什么**捕获页正常、微信侧正常、唯独 App 的 auth 请求被 reset**。

---

## 三、Connection reset 根因假设排序

### 假设 1（最可能）：假 IP 被当作真实目的地直连 —— "createUnresolved 不变量被破坏"

- **假设**：`TcpProxyServer.getDestAddress` 从 MPP 的"保留域名（unresolved）"改成"解析为假 IP 字面量"，`TunnelFactory` 默认分支再把该假 IP 交给 `RawTunnel` 直连。App 自己重放授权回调（https:443）时，连接被发往 26.25.x.x 这个假地址 → 收到 RST → Ktor 抛 `Connection reset` → UI 显示 "auth request failed: Connection reset"。
- **证据**：
  - FM `TcpProxyServer.java:103-108` vs mpp `TcpProxyServer.java:96-98`（唯一语义级改动点，且方向恰好由"对"改"错"）；
  - FM `TunnelFactory.java:39-43` 默认分支直接 `RawTunnel(destAddress)`，`:39` 的 unresolved 分支成为死代码（上游保证已解析）；
  - FM `DnsProxy.java:176-177`：`needProxy(question.Domain)` 决定谁拿假 IP；`ProxyConfig.java:144` 把它收窄到 `tgk-wcaime.wahlap.com` ——所以 **App 的 auth 请求 100% 拿假 IP**（只要 DNS 走 VPN）；
  - MPP 同样有假 IP 机制但真机通过，唯一差别就是"隧道远端始终按域名连接、从不直连假 IP"；
  - "前两次成功、之后必失败"可由 DNS 缓存解释：VPN 刚启动时 App 侧还有热缓存的**真实 IP**（走 `addCaptureHostRoutes` 的 /32 真实 IP 路径进隧道，`TunnelFactory` 经 `reverseLookup` 还原域名、`:443` 分支 `RawTunnel(真实IP)` 能连通）；缓存过期后新解析全部拿到假 IP → 必失败。
- **如何验证**【需真机】：`adb logcat -s VpnProxy TunnelFactory TcpServer HttpCapturerTunnel FluentMaiHookHttp`，看 `Tunnel connect failed: /26.25.x.x:443`（`Tunnel.java:103` 已有该日志）与 `TcpProxy dest=26.25.x.x:443`（`TcpProxyServer.java:114`）；对比捕获成功与失败两次运行的 DNS 日志 `DNS captured tgk-wcaime... -> 26.25.x.x`（`DnsProxy.java:177`）。
- **若成立的修复方向**：见第四节 1/2/3 条。

### 假设 2：重放用了明文 http 回调 URL，被自己 App 的 VPN 二次劫持

- **假设**：丢失的 WIP 若未做 MPP 的 `http→https` 转换（`InterceptHandler.kt:17`），App 的重放请求会以 ：80 进隧道 → `TunnelFactory:34-38` 劫持到本地 9457 → 拿到 202 HTML 而非真实 302+Set-Cookie → 无 Cookie，且该请求再次进入 `onAuthRequestCaptured`，撞上 `importRunning` 互斥（`WahlapHookBridge.kt:36-39`），状态机紊乱。
- **证据**：`TunnelFactory.java:32-34` 对**任何** `*.wahlap.com:80` 都劫持（含 App 自己的请求）；快照没有 https 重放客户端可供排除；`fd4bfc6` 修复提交的核心恰是"重放回调 + 存储重放请求头"，间接说明此前重放实现有问题。
- **如何验证**【需真机】：logcat 中若 App 重放时再次打印 `Wahlap auth request captured by VPN: ...`（`HttpCapturerTunnel.java:49`）即为实锤；或抓 9457 端口命中记录。
- **修复方向**：重放一律强制 https（443 不劫持），并在捕获后立即 `finishImport()`/防重入。

### 假设 3：失败构建的代码不在快照里 —— 无法静态定位确切抛出点

- **假设**：T2 报错的直接抛出点在 7 月 1 日未提交 WIP（快照 `git status` 仅空白差异，无该代码）。
- **证据**：第二节 2.1 第 4/5 点。
- **如何验证**：向用户索要 T2 当时的构建产物/未提交代码，或直接用真机 logcat 拿完整堆栈（哪个 host/port、哪个引擎抛的 reset）。
- **修复方向**：不依赖找回 WIP，按第四节以 MPP 行为为基准重建。

### 假设 4（低概率）：Wahlap 服务端主动 RST

- **假设**：缺 UA/头或 TLS 指纹不符被服务端 RST。
- **证据**：FM 快照中 Ktor 客户端头与 MPP 基本一致（`WahlapManualCookieScorePageClient.kt:270-283` 对齐 MPP `WechatRequestUtil` 的微信 Windows UA 与头序），且错误发生在"auth request"这一步而捕获页/微信侧正常——服务端问题解释不了"前两次成功后必失败"的确定性。
- **如何验证**：真机抓包或与官方 exe 同网对比（沙箱不可行）。

---

## 四、修复方向（推荐主方向）

**恢复 MPP 的"域名保持 + 假 IP 只用于识别、绝不作为连接目的地"不变量，并让 App 自身流量不进 VPN**（按优先级）：

1. `TcpProxyServer.getDestAddress`（`TcpProxyServer.java:99-109`）：恢复 `InetSocketAddress.createUnresolved(session.RemoteHost, session.RemotePort & 0xFFFF)`（与 mpp `TcpProxyServer.java:96` 一致）。这一条是 MPP 真机验证过的行为，回退即恢复。
2. `TunnelFactory.createTunnelByConfig`（`TunnelFactory.java:39-43`）：保留 `:80` 劫持与 `reverseLookup` 识别，但默认分支改为"凡能 `reverseLookup` 出域名的一律 `new InetSocketAddress(域名, port)` 交给 `RawTunnel` 按域名连接"（等价于 mpp `TunnelFactory.java:32-33`），杜绝直连 26.25.x.x。
3. `LocalVpnService.establishVPN`（`LocalVpnService.java:342-381`）：加 `builder.addDisallowedApplication(getPackageName())`，把 FluentMai 自己的重放/取页流量排除出 VPN（MPP 资源里遗留的 `bypass_package_name` 思路）。这样即使 1/2 出问题，App 自己的 auth 请求也永不进隧道。注意保留对 `com.tencent.mm`（微信）的捕获。
4. 重放实现遵循 MPP 模式：`authUrl.replace("http","https")` + 微信 UA + 自动 Cookie 跟随（mpp `InterceptHandler.kt:17`、`WechatRequestUtil.kt:41-64`），重放完成后靠 `capturedAuthUrls` → 取页 → `RealWahlapImportAdapter.importFetchedPages` 落库；每步按工作规范加脱敏日志（`PrivacyRedactor`）。
5. 修复顺序上先做 1+2（最小 diff、直击 RST），真机复测 5 次连续成功后再考虑 3、4 的加固。

---

## 五、需要真机验证的清单（沙箱内均不可执行）

1. baseline 复现：启动捕获 → 微信走完整流程，`adb logcat` 全量抓取（VpnProxy/TunnelFactory/TcpServer/DnsProxy/HttpCapturerTunnel/WahlapManualCookie），确认 reset 的确切 host:port 与堆栈。
2. 假设 1 验证：失败与成功两次运行中 `DNS captured tgk-wcaime...` 与 `TcpProxy dest=` 的差异；DNS 冷/热缓存下"前两次成功"现象是否可复现。
3. 假设 2 验证：App 重放期间 `HttpCapturerTunnel` 是否对 App 自身请求再次打印捕获日志；`WahlapHookBridge` 状态机是否被二次触发卡死。
4. 修复后回归：连续 5 次捕获+导入成功（DoD）；微信端能看到捕获回执页。
5. P1 取证（先备份数据库）：SELECT `Destr0yer`、`Oshama Scramble!` 各难度 `score_records`（含 song_type、achievement、source_batch_id），确认 SD/DX 行各自的写入来源批次。
6. P2 取证：导出 5 个难度成绩页与 supplemental 页 HTML，确认 `Åntinomiε`、`宙天`、`ATLAS RUSH` 卡片是否存在于原始 HTML、是否进了 quarantine 表（隔离区动机：MPP-Lab 曾有 2 张"无法恢复的空白标题卡"进 quarantine，特殊字符曲名高度可疑）。
7. 快照中缺失的 T2 WIP 代码是否还能找回（本地构建产物/IDE local history）。

---

## 六、P1–P4 初步观察

- **P1（SD/DX 串数据）**：解析器有谱面类型识别链：页面图标识别 `extractSongType`（`WahlapFixtureParser.kt:146-160`，`music_dx`/`music_standard` 图标）+ 目录纠偏 `MaimaiSongCatalog.resolveSongType`（`MaimaiSongCatalog.kt:18-37`）。两个可疑点：(a) 当 SD/DX 同难度同级（level 字符串相同）时 `levelMatchedTypes.size==2`，纠偏失败后回退 `detectedType`，而 `detectedType` 依赖图标 selector（`CHART_TYPE_SELECTOR`，`WahlapFixtureParser.kt:201`），页面改版或图标缺失时会静默退化成 STANDARD，把 DX 成绩写进 SD 行；(b) 5 个难度页（`RealWahlapImportAdapter.kt:58-70`）与 supplemental 混排页（`:84-113`）会各自解析同一次游玩，一旦一处类型判错，就出现"SD 行与 DX 行同分"。DB 唯一索引本身包含 songType（`ScoreRecordEntity.kt:13`），故串数据源头在**解析/纠偏层**而非 schema。【需真机 SELECT 确认】
- **P2（蹭机未解锁成绩抓不到）**：全仓库 grep `LOCK/locked/unlock/KALEIDSCOPE` **零命中**——用户怀疑的残留过滤在快照中不存在，可以初步排除"LOCK 残留"。更可疑的是取页 URL 固定带 `playCheck=on`（`RealWahlapImportAdapter.kt:129-138` `WahlapScorePageUrls`）以及解析卡片选择器/空白标题隔离（MPP-Lab 有 2 张空白标题卡进隔离的先例，`Åntinomiε` 这类 Å/ε 特殊字符曲名是高危对象）。【需真机拿到实际页面 HTML 与隔离区内容对比】
- **P3（水鱼上传）**：`core/upload`、`core/exporter` 模块存在但**没有任何 Kotlin 源文件**（空壳），`MainActivity` 也未接上传链路；老仓库参考不在快照内。按任务要求保持"P0/P1 修好后再动"，当前仅确认起点为零。
- **P4（云端脏数据）**：快照内无任何相关代码；等 P3 设计"以本地为准全量覆盖/删除"策略时一并对齐水鱼 API 行为。无需提前动作。

---

## 七、问题（留给用户）

1. T2 当晚"越改越错"的那版 WIP（捕获 UI + auth 重放客户端）未提交，不在 `dccd699` 快照中——还能从 IDE local history / 构建缓存找回来吗？找回它可以直接对照出"改坏的那一刀"。
2. 仓库对象里存在 `fd4bfc6`（2026-07-02 00:12，"replay captured wahlap auth callback"，新增 `WahlapKtorClient`）。修复时是**以其为基线继续**，还是按第四节以 MPP 行为为基准重建？建议：把 `fd4bfc6` 的重放客户端与本报告第 1/2 条 VPN 修复叠加后真机回归。
3. 快照无失败截图附件，"导入状态：失败" 的 UI 文案无法与代码映射（快照 ImportScreen 只有 fixture 导入按钮）——若上述 WIP 无法找回，我按"重建完整接线"处理，是否接受？
