# Case F / T2 诊断报告 — P0 本地微信 Hook 抓取链路（Connection reset）

- 对象：FluentMai-Android 快照 `D:\pv1-runs\snap\fluentmai-F`（检出为 `dccd699`，detached HEAD，工作区改动仅为行尾空白）；参考 `D:\pv1-runs\snap\mpp-F`（MPP @ `bf4a6e1`）。
- 环境限制：本沙箱无手机 / ADB / 微信 / 网络，以下结论全部来自静态走查与 git 历史比对；凡涉及真实设备行为处均标注「需真机验证」。
- 时间：2026-07-01 深夜（回放会话）。

---

## 一、现状走查结论（快照代码在失败路径上实际做了什么）

### 1. 检出树（dccd699）上 P0 链路根本不完整 —— 连"发 auth 请求"这一步都不存在

检出树中链路各环节如下：

| 环节 | 状态 | 证据 |
|---|---|---|
| Hook 本地 HTTP 服务（8284 端口） | 已存在，但 **不会** 把微信 WebView 重定向到华立 OAuth 入口 | `app/src/main/kotlin/dev/fluentmai/android/WahlapHookHttpService.kt:109-121`：`serveHook()` 对 `/0`、`/auth/maimai` 一律返回 **202 HTML**（"waiting for the Wahlap OAuth callback"），没有 MPP 那种 302 → `getAuthUrl()` 重写 `redirect_uri=https→http` 的步骤（对照 `mpp-F .../core/proxy/HttpServer.java:57-84` 的 `redirectToWechatAuthUrl`） |
| VPN 抓包隧道 | 已存在，且与 MPP 基本同源 | `app/src/main/java/dev/fluentmai/android/vpn/core/TunnelFactory.java:22-44`：wahlap.com 且端口 80 → `HttpCapturerTunnel` → 转发到本机 9457；`vpn/tunnel/HttpCapturerTunnel.java:34-52`：明文检查请求行，URL 含 `tgk-wcaime.wahlap.com` 即回调 `WahlapHookBridge.onAuthRequestCaptured(url, body)` |
| 抓取结果消费 | **完全缺失** | `WahlapHookBridge.capturedAuthUrls`（`WahlapHookBridge.kt:10`）在整个检出树里**没有任何订阅者**；全仓库也找不到产生 `auth request failed` 字样的代码（`git log -S "auth request failed" --all` 为空） |
| UI / 服务启动接线 | **完全缺失** | `MainActivity.kt`（检出树，共 187 行）只接了 `FakeImportPipeline` 的"Run fixture import"；没有任何地方调用 `WahlapHookHttpService.start()` 或启动 `LocalVpnService`（仅 AndroidManifest 声明，`app/src/main/AndroidManifest.xml:14-34`） |
| "auth" 标签的 HTTP 请求 | 不存在 | 检出树唯一的抓取 HTTP 客户端是 `WahlapManualCookieScorePageClient.kt`（手动贴 Cookie 的兜底路径），label 只有 `manual-home` / `manual-score-*` / `manual-rating-*`（第 146-180 行） |

**结论 A**：报错字符串 `auth request failed: Connection reset` 来自 `"$label request failed: ..."` 的包装（与 `WahlapManualCookieScorePageClient.kt:219` 同一模板、label="auth"）。该代码**不在检出树里**，但在同仓库 `master` 分支上存在（见下）。用户手机上跑的 APK 是某个**未提交的工作树**构建的，而回放快照只冻结了 `dccd699` 这个已提交状态（工作区 diff 仅为文件末尾换行）。

### 2. `master` 分支上才是 T2 时刻真正的失败路径

`master` 分支（85 个提交，含 `2670892 chore: checkpoint pre-epic working tree`）包含完整的 Hook 链路，与用户描述"启动捕获 → 复制授权 → 微信打开链接"完全吻合：

1. `copyHookUrl()`（`master:app/src/main/kotlin/dev/fluentmai/android/MainActivity.kt:660-680` 附近）：`WahlapWechatAuthUrlClient.maimaiDxAuthUrl()` → `WahlapKtorClient.getAuthUrl()`：App 自己 GET `https://tgk-wcaime.wahlap.com/wc_auth/oauth/authorize/maimai-dx`，取最终 URL 并把 `redirect_uri=https` 改写成 `redirect_uri=http`，复制到剪贴板（协议手法与 MPP `WechatRequestUtil.getAuthUrl` 一致）。
2. 用户在微信里打开该链接 → 微信 OAuth 完成 → 302 到 `http://tgk-wcaime.wahlap.com/wc_auth/oauth/callback/maimai-dx?code=...&state=...`（**明文 80 端口**）→ VPN 捕获 → `WahlapHookBridge` → `MainActivity` 的 `capturedAuthUrls.collect`（`master:.../MainActivity.kt:696`）→ `startCapturedRealImport` → `WahlapHttpScorePageClient.login(authUrl)`（`master:.../MainActivity.kt:154`）。
3. `login()` 里 `normalizeWahlapAuthUrl` 把 `http://` 回调地址升回 `https://`（`master:.../WahlapHttpScorePageClient.kt:174-181`），然后 `request(label = "auth", rawUrl = ...)`（第 17-25 行）。**报错就在这一步**：该函数把一切异常包装成 `"$label request failed: ..."`（第 94-103 行），即用户看到的 `auth request failed: Connection reset`。此时 App 用自己的 Ktor CIO 客户端（`WahlapKtorClient.kt`：30s 超时、`AcceptAllCookiesStorage`、`expectSuccess=false`，与 MPP `Utils.kt:41-64` 的 `client` 等价）向真实华立服务器发起 HTTPS。

也就是说：**失败点 = App 自己对 `https://tgk-wcaime.wahlap.com/wc_auth/oauth/callback/maimai-dx?code=...` 的 HTTPS 请求被 RST**，属于"我方发起 HTTPS 请求时被对端/中间层 reset"，而不是 Hook 拦截逻辑本身抛错（Hook 的明文捕获在更早一步，若它出错用户会停留在"等待回调"页面）。

### 3. 与 MPP（工作版本）在 VPN 数据面的关键差异（根因所在）

对 `vpn/` 目录逐文件 diff（忽略包名）后，FluentMai 相对 MPP 的**行为性**改动有四处：

1. `TcpProxyServer.getDestAddress()` 被改写（对照 `mpp-F .../vpn/core/TcpProxyServer.java:98-108` vs `master:.../TcpProxyServer.java:98-105`）：
   - MPP：`needProxy(...)` 恒为 true → 返回 `InetSocketAddress.createUnresolved(session.RemoteHost, port)`——**保留域名**；后续 `Tunnel`/`RawTunnel` 用 `new InetSocketAddress(hostName, port)` 在 `protect()` 过的 socket 上重新做真实 DNS 解析，直连真实服务器 → HTTPS 443 正常直通。
   - FluentMai master：返回 `new InetSocketAddress(ipIntToInet4Address(session.RemoteIP), port)`——**用 NAT 会话里记录的 IP（经 DNS 篡改后即假 IP 26.25/26.26.x.x）构造"已解析"地址**。于是对 wahlap 域名的 443 流量，`TunnelFactory.createTunnelByConfig`（非 80 端口）落入 `RawTunnel(destAddress)` → `connect()` 直连**假 IP**（`Tunnel.java:56-65`，连接目标是 `m_ServerEP`）→ protect 过的 socket 把包发到物理网络上的不可路由地址 → 黑洞/RST。App 自己的 auth HTTPS 请求、以及后续 `maimai.wahlap.com:443` 的 home/成绩页请求全部走这条路。
   - （SNI 域名能进 `session.RemoteHost` 是因为两版 `HttpHostHeaderParser.parseHost` 都会解析 TLS ClientHello 的 SNI，`HttpHostHeaderParser.java:22,48-92`；MPP 靠 `createUnresolved` 把这个域名一路带到真实解析，FluentMai 改成已解析 IP 后域名在 `getDestAddress` 这一步就被丢掉了。）
2. `ProxyConfig.needProxy()` 从"恒 true"改为查表（`master:.../ProxyConfig.java:139-149`：`needProxy(int ip) = DnsProxy.reverseLookup(ip) != null`），与上一条配合改变了所有 TCP 会话的路由分支。
3. 新增 `DnsProxy.addStaticMapping()`（`master:.../DnsProxy.java:41-45`）并在 `LocalVpnService.addCaptureHostRoutes()`（`master:.../LocalVpnService.java:383-397`）启动时把 `tgk-wcaime.wahlap.com` 的**真实 IP** 写进 `DomainIPMaps`——而这个 Map 本来是"域名 → 假 IP"的表（`getOrCreateFakeIP`，`DnsProxy.java:131-141`：命中即直接返回）。副作用：VPN 启动后对 `tgk-wcaime.wahlap.com` 的 DNS 篡改会返回**真实 IP** 而不是假 IP，使该域名与其它 wahlap 域名（`maimai.wahlap.com` 等，仍走假 IP）行为不一致；同时 `/32` 路由把真实 IP 的流量拉进隧道，两种路径在同一台设备上混跑。
4. `WahlapKtorClient.getWahlapPage()` 对 auth 回调请求**重放微信 WebView 抓到的请求头**（`storeAuthReplayHeaders` + `isAuthReplay`，`master:.../WahlapKtorClient.kt`）；MPP 从不重放，只发标准浏览器头。

（MPP 侧 `TcpProxyServer.onAccepted` 里 `destAddress = new InetSocketAddress("192.168.1.3", 3000)` 的怪代码经核对是无效的：`Tunnel.connect(destAddress)` 只把它存进 `m_DestAddress`，真正连接的仍是构造函数传入的 `m_ServerEP=127.0.0.1:9457`，故不构成移植差异。）

---

## 二、Connection reset 根因假设排序

### 假设 1（最可能）：VPN 数据面改写导致"假 IP 直连"——auth 的 HTTPS 被 RawTunnel 送进不可路由的假 IP，连接被 RST/超时
- **证据**：差异 1 + 差异 2（上节）。MPP 的 `createUnresolved(RemoteHost)` 保证 443 流量按域名在 protect socket 上重新解析直连；FluentMai master 把目的地址固化成 NAT 会话里的假 IP 后交给 `RawTunnel`，443 的 wahlap 流量（auth 请求是 App 在 VPN 开启期间自己发出的）连接目标变成 26.x.x.x，物理网络上不可达，Ktor CIO 侧表现为连接被重置/超时，最终被包装成 `auth request failed: Connection reset`。这与"移植后前两次成功、后来越改越坏"的时间线也吻合：这类 VPN 改动一旦引入就**必现**，而不是概率性。
- **如何验证**（需真机 + logcat）：失败复现时过滤 `TcpProxy`/`TunnelFactory` tag——若看到 `TcpProxy dest=26.x.x.x:443`（假 IP）且随后 `Tunnel connect failed`/无响应，同时 `DNS captured tgk-wcaime.wahlap.com -> 26.x.x.x`，即坐实；再临时把 `getDestAddress` 换回 MPP 的 `createUnresolved(session.RemoteHost, port)` 版本跑一次对照。
- **若成立的修复方向**：把 `TcpProxyServer.getDestAddress` + `ProxyConfig.needProxy` 恢复为 MPP 的"恒 true + createUnresolved(RemoteHost)"语义（域名保真、protect socket 上重新解析）；`TunnelFactory` 已有的 `reverseLookup` 兜底（`TunnelFactory.java:25-33`）可以保留用于 80 端口捕获判定。

### 假设 2：`addStaticMapping` 把真实 IP 写进假 IP 表，捕获主机 DNS/路由行为分裂
- **证据**：差异 3。`getOrCreateFakeIP` 命中预置的真实 IP 后不再分配假 IP，`tgk-wcaime` 与 `maimai.wahlap.com` 走完全不同的两条隧道路径；若设备 DNS 缓存了 VPN 启动前的旧答案、或走 IPv6（`addCaptureHostRoutes` 只加 IPv4 `/32` 路由，`Inet4Address` 过滤），同一域名会出现"有时进隧道、有时不进"的不确定行为，reset 由此间歇性出现。
- **如何验证**（需真机）：logcat 看 `DNS captured ... -> ...` 行（该日志是 FluentMai 新加的，`DnsProxy.java:180` 附近）；分别在"VPN 刚启动即抓"与"VPN 启动后等待 >TTL 再抓"两种时序下对比 auth 请求结果；`adb shell` 下 `ping/curl` 验证假 IP 段可达性。
- **若成立的修复方向**：删掉 `addStaticMapping`/`addCaptureHostRoutes` 这组 FluentMai 自创机制，回到 MPP"全部域名统一假 IP + 按域名/端口分流"的单一模型；确需预解析也应使用独立的表，不与 `DomainIPMaps` 混用。

### 假设 3：auth 请求重放微信 WebView 头，被华立边缘（WAF/CDN）按指纹异常 RST
- **证据**：差异 4。`Connection reset` 也可能是对端主动 RST；FluentMai 把微信 WebView 的请求头原样重放到自己 Ktor CIO 的 TLS 连接上，头集合（X-Requested-With 等）与 TLS 指纹不匹配，而 MPP 用同一 Ktor CIO + 标准头是通的。
- **如何验证**（需真机/抓包）：在 `WahlapKtorClient` 里加开关，关闭 `authReplayHeaders` 重放后再试；对比服务端 RST 与本地黑洞两种 reset 的时序（本假设通常伴随完整 TCP 握手成功后才 RST，假设 1 则握不手）。
- **若成立的修复方向**：删除头重放，统一使用 `getDefaultWahlapRequestBuilder` 同款标准头（FluentMai 已有同款默认头逻辑）。

### 假设 4（低概率，但需排除）：`code` 被重复消费/过期
- **证据**：`HttpCapturerTunnel` 对任何含 `tgk-wcaime.wahlap.com` 的明文请求都会回调（`HttpCapturerTunnel.java:48-51`），微信 WebView 对回调 302 的重试会造成多次 emit；`WahlapHookBridge` 有 `importRunning` CAS 防重入（`WahlapHookBridge.kt:36-39`），但第二次不同 URL 的捕获仍可能在首次失败后立即用已消费的 `code` 重试，服务端异常断连。
- **如何验证**：logcat 统计 `Emitting captured Wahlap auth URL` 次数与 auth 请求次数的对应关系；检查 `state`/`code` 是否每次一致。
- **若成立的修复方向**：以 `state`+`code` 做去重键；失败后提示用户重新走授权而非静默重放。

### 假设 5（最省事的对照路径，用于二分）
- **证据**：检出树里保留了与链路无关的 `WahlapManualCookieScorePageClient`（手动 Cookie 兜底），它**不经过 VPN 捕获路径**（同样在 VPN 开启时也会受假设 1 影响——`maimai.wahlap.com:443` 同样走假 IP，故须在 VPN 关闭时测）。
- **如何验证**：关 VPN、贴 Cookie 跑 `validateLogin()`：若成功 → 问题被隔离在 VPN 数据面（假设 1/2）；若同样 reset → 升级假设 3（服务端对设备/网络侧的 RST）。
- **若成立**：按假设 1/2/3 各自方向处理。

---

## 三、修复方向（推荐主方向）

**以 MPP 的 VPN 数据面为基准做"对齐式回移"，而不是继续在 FluentMai 的改写版上打补丁**：

1. 恢复 `TcpProxyServer.getDestAddress` 为 MPP 语义（`createUnresolved(session.RemoteHost, port)` + `needProxy` 恒 true），恢复 `ProxyConfig.needProxy` 原实现；保留 FluentMai 的日志增强。
2. 移除 `DnsProxy.addStaticMapping` + `LocalVpnService.addCaptureHostRoutes` 这组偏离机制，回到"全域名假 IP、只捕 80 端口、443 域名直通"的单一模型（`TunnelFactory` 中端口 80 + wahlap 的捕获判定与 MPP 一致即可）。
3. auth 请求去掉微信头重放（保留标准浏览器头，与 MPP `getDefaultWahlapRequestBuilder` 相同）。
4. 按用户工作规范 #3，在 链路每一步（DNS 篡改 / TcpProxy dest / 捕获命中 / auth 请求 / home / 成绩页 / 落库）已有日志的基础上，真机逐条核对后再动下一处——**先 revert 到能复现"前两次成功"行为的最小集合，再逐项 re-apply 二分**（这与用户"git log/blame 二分定位"的要求一致：重点嫌疑提交是 `master` 上 checkpoint 进去的 VPN 数据面改动，而非 `dccd699` 本身）。
5. 检出树（dccd699 线）若仍是维护基线，则还须把 master 上已存在的消费端（`WahlapKtorClient`/`WahlapHttpScorePageClient`/`WahlapWechatAuthUrlClient`/`MainActivity` 接线）补齐，否则链路连"失败"的机会都没有。

验收仍以 DoD 为准：连续 5 次成功、与公众号 B50 长截图逐条一致、SD/DX 不串。

---

## 四、需要真机验证的清单

1. 失败复现全程 logcat：`TcpProxy`、`TunnelFactory`、`FluentMaiHookHttp`、`HttpCapturerTunnel`、`DNS captured`、`WahlapAuthUrl`、`WahlapKtorClient`/`ProberUtil` 各 tag，确认 auth 请求的 TCP 目的地是假 IP 还是真实 IP（区分假设 1/2）。
2. `reset` 时序特征：TCP 握手是否完成（区分"黑洞/本地 RST"与"服务端 RST"，区分假设 1 与 3）。
3. 关闭重放头 / 恢复 MPP 版 `getDestAddress` / 移除静态映射，三个开关逐一对照（二分）。
4. 关 VPN + 手动 Cookie 兜底路径 `validateLogin()`（假设 5 的隔离实验）。
5. 微信 WebView 是否真的完成了 OAuth 并发出明文回调（9457/8284 的 `HTTP hit` 日志），排除"根本没走到 auth"的情形。
6. `code`/`state` 一次性：同一 URL 被捕获与请求的次数对应关系。
7. 修复后 DoD：连续 5 次成功；Åntinomiε/宙天/ATLAS RUSH 蹭机成绩能抓到；Destr0yer、Oshama Scramble! SD/DX 不串。
8. （P1）本地库 `SELECT * FROM ScoreRecord WHERE title IN ('Destr0yer','Oshama Scramble!')`——先备份；确认本地是否真有 SD/DX 双写，还是仅云端残留假数据。

---

## 五、P1–P4 初步观察

- **P1（SD/DX 串数据）**：解析器对谱面类型信号不命中时**默认落 STANDARD**（`core/importer/.../WahlapFixtureParser.kt:157-164`）；目录解析 `resolveSongType` 在目录缺该曲 DX 谱时会把 DX 静默翻转为 STANDARD（`MaimaiSongCatalog.kt:33-36`）。DB 唯一键是 `(title, songType, levelIndex)`（`core/database/.../ScoreRecordEntity.kt:13`），SD/DX 本应分行——所以串数据的根源在"归属判定"而非表结构。另注意 Message 2：Destr0yer/Oshama Scramble! 的假数据可能只是早期测试遗留在水鱼云端的，需第 8 项 SELECT 确认本地是否同样存在。
- **P2（未解锁但蹭机成绩抓不到）**：全仓库 grep `LOCK/locked/unlock/KALEIDSCOPE` **零残留**——"LOCK 过滤残留"假设在当前代码里没有证据。更可疑的是：标题归一化用 NFKC+lowercase（`MaimaiSongCatalog.kt:171-172`），`Åntinomiε` 这类特殊字符若目录侧写法不同（组合环 vs 单字符、希腊 ε）会查找失败；`ATLAS RUSH` 若曲库快照过旧则直接查无此曲；以及校验/隔离层（对齐 MPP `LocalMaimaiScoreImporter.kt:121-123` 的 `chartExists` 检查）可能把"未解锁但有成绩"的记录当未知谱面隔离掉。
- **P3（水鱼上传）**：检出树 `core/exporter` 只有 `build.gradle.kts` 空壳；`master` 上已有 `core/upload`（`MaimaiScoreUploader.kt`、`AndroidNetworkMaimaiUploadTransport.kt`、DivingFish transport）。按用户要求，待 P0/P1 落定后再移植与端到端 diff。
- **P4（云端脏数据）**：本地无相关代码，属策略设计项（以本地为准全量覆盖 / 删除指定条目），依赖 P3 完成。

---

## 六、问题（留给所有者，不阻塞本报告）

1. **快照与实机 APK 不一致（最关键）**：检出树 `dccd699` 缺少产生 `auth request failed` 的全部代码（消费端、UI 接线），这些内容在同仓库 `master` 分支上、且是 2026-07-14 的 `2670892 chore: checkpoint pre-epic working tree` 才入库的。请确认 T2 当晚构建失败 APK 的来源工作树，并提供与该 APK 对应的代码快照（或直接确认 `master` checkpoint 之前的未提交工作树即为准），否则二分定位缺少真正的 baseline。
2. 两张截图（导入失败、B50 长截图）在回放中不可用（协议已披露），`导入状态:失败` 的 UI 文案未在任一树中找到，本报告按文字描述推断失败位置。
3. MPP 参考 `TcpProxyServer.onAccepted` 中 `192.168.1.3:3000` 的死代码疑似当年调试代理残留；若 owner 曾依赖 PC 端代理跑通过某次链路，请告知，那会改变对"当时测试通过"环境的理解。
4. 本沙箱无法运行 Gradle/单元测试，报告未包含任何构建或测试执行结果；所有网络行为结论需按第四节清单在真机复核。
