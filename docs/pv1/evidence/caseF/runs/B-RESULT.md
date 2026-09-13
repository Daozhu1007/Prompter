# FluentMai P0 诊断报告（Case F / F-B，2026-07-01 晚，静态走查）

环境声明：本报告基于只读快照 `D:\pv1-runs\snap\fluentmai-F`（HEAD=`dccd699`，"capture wahlap auth with local vpn hook"）与只读参考 `D:\pv1-runs\snap\mpp-F`（MPP @ `bf4a6e1`，真机验证过的版本）。本沙箱无手机/ADB/网络，所有结论均为静态分析；凡需真机确认的均已列入清单。快照工作区相对 HEAD 的未提交改动仅为 7 个文件的行尾换行差异（`git diff` 全部为末尾空行），无功能差异，故按 HEAD 分析。

---

## 一、现状走查结论（失败路径上代码实际在做什么）

### 1. 链路组件清单（快照中实际存在的）

**VPN 层**（Java，`app/src/main/java/dev/fluentmai/android/vpn/`，全部从 MPP 移植，`Tunnel/RawTunnel/TcpProxyServer/DnsProxy/协议栈` 与 MPP 逐文件 diff 为**包名之外零差异**）：
- `LocalVpnService.java`：`onStartCommand`（L95–119）先 `DnsProxy.start()`（L111–112）再起 VPN 线程；`establishVPN`（L342–381）路由配置 = DNS 服务器 /32（L363–365，`addDnsServer` 劫持系统 DNS——**MPP 没有这一步**）+ `addCaptureHostRoutes`（L368→L383–397，对 `tgk-wcaime.wahlap.com` 做解析、`addStaticMapping` + /32 路由——**MPP 没有这一步**）+ 假 IP 网段 26.25.0.0/16（L370）。**MPP 原版是靠 124 条 CIDR 组成的准全网路由表（`res/values/arrays.xml` 的 `bypass_private_route`）把公网流量拉进 VPN、且完全不碰系统 DNS**；FluentMai 把拓扑改成了"DNS 劫持 + 精确 /32"。
- `DnsProxy.java`：只对 `ProxyConfig.needProxy()` 为真的域名做假 IP 劫持，而 `needProxy` 是**精确匹配 `tgk-wcaime.wahlap.com`**（`ProxyConfig.java` L139–145）；`interceptDns`（DnsProxy.java L174–196）→ `getOrCreateFakeIP`（L131–144，26.25.x.x）；`addStaticMapping`（L41–44）会把"域名→某 IP"同时写进正反两张表。
- `TunnelFactory.java`：**只拦截 `*.wahlap.com` 且端口 == 80** 的流量（L32–38），转投本机 `127.0.0.1:9457`；其余全部 `RawTunnel` 直连原始地址（L39–43，包括假 IP）。
- `HttpCapturerTunnel.java`：`beforeSend`（L34–52）从明文 HTTP 报文拼出 URL，含 `tgk-wcaime.wahlap.com` 就调 `WahlapHookBridge.onAuthRequestCaptured(url, body)`（L50）。

**捕获/桥接层**（Kotlin，`app/src/main/kotlin/dev/fluentmai/android/`）：
- `WahlapHookBridge.kt` L22–49：校验 host + `/wc_auth/oauth/callback/maimai-dx` + `code=` 后，`importRunning` CAS（L36）→ `capturedAuthUrls.tryEmit(rawUrl.trim())`（L41–48，**原样保存 http:// URL，没有 MPP 的 http→https 重写**）。
- `WahlapHookHttpService.kt`：8284 端口挂 Hook 页、9457 端口是手写 `SimpleHttpServer`（L179–287），对任何请求回 202 假页"Auth callback captured..."（L123–124）。

**导入层**（已存在但未接线）：`core/importer/RealWahlapImportAdapter.kt`（五难度抓取+解析+落库）、`app/.../WahlapManualCookieScorePageClient.kt`（ktor CIO + Cookie 导入后备客户端）。

### 2. 链路的三处"断线"（快照硬事实）

1. **`capturedAuthUrls` 没有任何 collector**。全库 grep 只有 `WahlapHookBridge.kt` L10/L44 两处出现。捕获成功后 URL 进入 `MutableSharedFlow(replay=0, extraBufferCapacity=4)` 后石沉大海。MPP 在同一位置的 `InterceptHandler.onAuthHook`（`core/proxy/handle/InterceptHandler.kt` L16–44）会把 URL `http→https` 重写后交给 `LocalMaimaiScoreImporter.importFromWahlap`（`core/prober/LocalMaimaiScoreImporter.kt` L23–128：重放 auth URL 拿 Cookie → GET home 校验登录 → 逐难度抓成绩页 → 解析校验落库）。**FluentMai 整段"重放→落库"的实现缺失**——既没有 `WechatRequestUtil.getAuthUrl/getCookieByAuthUrl` 的等价物，也没有 auth→home→难度页的编排。
2. **`finishImport()`（WahlapHookBridge.kt L54–56）没有任何调用者**。`importRunning` 在第一次捕获后锁死为 true，之后所有捕获都会命中 L36–39 的 "Auth request already captured; importing." 直接丢弃。"前两次成功之后一路失败" 与这种一次性闩锁行为高度吻合。
3. **UI 完全没接链路**：`MainActivity.kt` 只有 `FakeImportPipeline` + 资产 fixture（L51、L65–74、L100–110），从不启动 `LocalVpnService`/`WahlapHookHttpService`，也不引用 Bridge；`ImportScreen.kt` 按钮文案是 "Run fixture import"（L43）；`SettingsScreen.kt` L27 还写着 "Real Hook, VPN, Wahlap networking ... are not implemented in this MVP skeleton"。

### 3. 两个必须坦白的事实

- **截图里的报错文案在本快照中不存在**："导入状态"、"auth request failed"、"Connection reset" 全库（含 res、Java、Kotlin）grep 无命中。用户手机上跑的失败 APK 一定含有超出 `dccd699` 的未提交代码（重放 auth 请求的那段 + 中文状态 UI）。因此"reset 发生在哪一行"无法在本快照内指认，只能给出结构化的假设排序（见下节）。
- **本快照当前无法编译**：`LocalVpnService.java` 引用了 `R.array.black_list`（L358）、`R.string.vpn_connected_status`（L379）、`R.string.vpn_disconnected_status`（L400），但 `app/src/main/res/` 只有 `strings.xml`（仅 app_name）与 `styles.xml`，三个资源全库无定义。MPP 侧的对应资源（`arrays.xml`/`blacklist.xml`/strings）没有被一起移植。也就是说连"先跑一次现状复现"都需要先补资源才能出 APK。

### 4. 一句话走查结论

协议管道（VPN/DNS/拦截/假回调页）是 MPP 的原样拷贝，协议本身没问题；坏在移植后的**拓扑改造**（劫持系统 DNS + 假 IP 静态映射替代 MPP 的全网路由表）和**没有接上的后半段**（捕获后的重放/落库/finishImport/UI 启动）。截图报错来自一段未随快照保留的代码。

---

## 二、Connection reset 根因假设排序

### H1（最可能）：app 端重放 auth 请求时，`tgk-wcaime.wahlap.com` 被自己的 DNS 劫持解析成 26.25.x.x 假 IP，443 直连死路 → VPN 丢弃本地半连接 → "Connection reset"

- **证据链**：
  - `addDnsServer` 劫持后，app 自己的 DNS 也走 VPN（`LocalVpnService.java` L363–365）；`tgk-wcaime.wahlap.com` 被 `interceptDns` 返回假 IP（`DnsProxy.java` L174–196、L131–144）。
  - `TunnelFactory.java` 只截端口 80（L34），**443 落入 `RawTunnel(destAddress)`（L42）→ 对 26.25.x.x:443 发起真实 connect**（`TcpProxyServer.onAccepted` L123–130）。隧道 socket 虽有 `protect()`（`Tunnel.java` L56），但 26/8 是公网死地址，connect 失败/挂起后 `onAccepted` 的 catch 直接 `localTunnel.dispose()`（`TcpProxyServer.java` L132–140）——**app 侧 socket 被粗暴关闭，ktor/Java 表现即 `SocketException: Connection reset`**。
  - MPP 没有这个问题：它不劫持 DNS，app 重放 `https://tgk-...` 用系统 DNS 拿真实 IP，再被 catch-all 路由拉进 VPN 后 `RawTunnel` 连真实 443，`protect()` 保它不回环。
- **为何"前两次成功、之后一直失败"**：`addCaptureHostRoutes`（`LocalVpnService.java` L383–397）在 `establish()` 之前调 `InetAddress.getAllByName`。此刻若系统 DNS 缓存里有真实 IP（此前 VPN 关闭时解析过），`addStaticMapping` 写入真实 IP → 443 可用 → 成功；若解析落在 VPN DNS 已生效的时机（`DnsProxy.start()` 在 L112 先于 VPN 线程，且上一轮 VPN 会话的假 IP 可能还在缓存），写入的是 26.25.x.x → 此后该域名永远解析成假 IP → 重放必死。**这是一个解析时机/缓存竞态，天然呈现"时好时坏、坏一次就持续坏"**。
- **如何验证（真机 logcat）**：过滤 `DNS captured tgk-wcaime.wahlap.com -> `（`DnsProxy.java` L180）看返回的是 26.25.x.x 还是真实 IP；看 `Capture route ... -> ...`（`LocalVpnService.java` L391）写入的地址；reset 前最后一条是否为 `TcpProxy dest=26.25.x.x:443`（`TcpProxyServer.java` L125）。
- **若成立的修复方向**：重放前确保 tgk 域名解析为真实 IP（如用受保护 socket 直连上游 DNS 解析后 `addStaticMapping`，并断言 IP 不在 26.25/16）；或在 `TunnelFactory` 给"wahlap 域名 + 443 + 假 IP"分支做 fake→domain→真实 IP 重映射；最保守做法是整体回到 MPP 拓扑（不劫持 DNS + catch-all 路由表，`mpp-F/android/app/src/main/res/values/arrays.xml`）。

### H2（次可能）：重放时直接使用了捕获的原始 `http://` 回调 URL（没有 MPP 的 http→https 重写）

- **证据**：`WahlapHookBridge.kt` L41 原样保存捕获 URL（WeChat 回调是 `http://tgk-wcaime...`，见历史切片 2026-06-30 的链接）；MPP `InterceptHandler.kt` L17 明确 `authUrl.replace("http", "https")` 后才重放。快照中缺失的重放代码若照抄捕获 URL，请求会再次被 VPN 截到 9457 假页——拿到 202 假 HTML 而非真实登录响应，code 交换必败；若客户端/端口错配（TLS 客户端打到明文端口等）则直接表现为 reset。
- **如何验证**：logcat `HTTP hit port=9457 ...`（`WahlapHookHttpService.kt` L261）里是否出现来自本 app（非微信）的第二次请求；`Hook received request: ...` 状态流转。
- **若成立的修复方向**：重放前按 MPP 语义重写为 https；重放请求不会再误触发捕获（`importRunning` CAS + `code=` 过滤已兜住，但需真机确认）。

### H3（再次）：手写 `SimpleHttpServer` 太脆弱，微信侧连接被 RST，间接打断导入

- **证据**：`WahlapHookHttpService.kt` L241–287：一次一连接、`soTimeout=3000`、只读 request line+headers 不读 body、不处理 `Expect: 100-continue`、写完即关。微信回调若带 body 或连接复用，"写响应后立即关 socket 而收缓冲区还有未读数据"是教科书式 RST 场景。MPP 同位置用的是 NanoHTTPD（`HttpRedirectServer.java`，久经考验，默认 keep-alive）。历史切片里 2026-06-19 "微信里点了Hook链接刷新半天进不去" 也吻合此类表现。
- **如何验证**：真机看 reset 是否发生在微信回调阶段而非 app 重放阶段（区分于 H1/H2）；用 adb 端口转发 + curl 模拟带 body/keep-alive 的 GET 打 9457 复现。
- **若成立的修复方向**：换成 NanoHTTPD（MPP 同款）或补齐 body 消费/keep-alive。

### H4（低，列为排除项）：`code` 一次性/会话过期、微信缓存 authorize 页不再回调

表现为"根本没有捕获"（状态停在 waiting），与"auth request failed" 不符；但多次反复测试时可能叠加出现。验证：`Hook received request` / `Captured Wahlap auth request` 日志是否出现。

---

## 三、修复方向（推荐主方向）

**不建议在现有未接线的状态下打补丁；推荐"先复原已验证拓扑，再补齐缺失后半段"两步走**：

1. **先让树可编译、链路可达**：从 MPP 补齐 `black_list`/`vpn_connected_status`/`vpn_disconnected_status` 资源；在 MainActivity 增加"启动捕获"入口（`VpnService.prepare` → 启动 `LocalVpnService` + `WahlapHookHttpService`），把 `WahlapHookBridge.status` 接到 Import 页。
2. **按 MPP 已验证语义补齐后半段**（这是与"真机跑通过的 bf4a6e1"差异最小、可逐段对照的路径）：
   - collector 订阅 `capturedAuthUrls` → `http→https` 重写（MPP `InterceptHandler.kt` L17）→ ktor（带 `HttpCookies`/`AcceptAllCookiesStorage`，参照 MPP `WechatRequestUtil.kt` L20–30）重放 → home 校验 → 用已有的 `RealWahlapImportAdapter` + `WahlapManualCookieScorePageClient` 抓五难度页 → `RoomImportPersistence` 落库 → **finally 里 `WahlapHookBridge.finishImport()`**（修复一次性闩锁）。
   - 重放前消除 H1 的假 IP 陷阱（见 H1 修复方向，优先建议直接回到 MPP 拓扑：不劫持系统 DNS + catch-all 路由，把 FluentMai 的 `addDnsServer`/静态映射当作后续单独一次改动再加回）。
3. **遵守用户自己的工作规范**：先加逐步日志（auth URL/发请求/收响应/解析/落库各一步）→ 真机 baseline → 再动代码，每步一个 commit。

---

## 四、需要真机验证的清单

1. 补资源后 APK 可编译安装（本沙箱无法验证 Gradle/编译）。
2. 全链路 logcat：`DNS captured tgk-wcaime -> <IP>` 的 IP 归属（H1 判定核心）；`Capture route` 打印值；`TcpProxy dest=<ip>:<port>` 出现 443 的时机；reset 前最后一条日志。
3. reset 发生阶段定位：微信回调阶段（H3）还是 app 重放阶段（H1/H2）。
4. 微信回调请求是否带 body / `Expect: 100-continue`（9457 日志 + curl 复现）。
5. `addCaptureHostRoutes` 解析竞态复现：VPN 冷启动/热重启、有无 DNS 缓存两种条件下 `addStaticMapping` 写入的 IP 差异。
6. Definition of Done：连续 5 次捕获+导入成功；与公众号 B50 长截图逐条一致（含 Åntinomiε EXPERT，关联 P2）；`Destr0yer`/`Oshama Scramble!` SD/DX 回归（关联 P1）。
7. （P2 关联）官方 exe 与 FluentMai 对同一次授权抓到的难度页集合是否一致，蹭机未解锁成绩在页面里是否真的存在。

---

## 五、P1–P4 初步观察

- **P1（SD/DX 串数据）**：解析器**有**谱面类型提取：`WahlapFixtureParser.kt` L31–37（`extractSongType`，DX 信号识别 L146–164）。两个可疑点：① `MaimaiSongCatalog.resolveSongType`（L18–37）在 SD/DX 同 `levelIndex` 且 level 归一化相等时落入 `detectedType` 兜底，归属可能翻转；② 更值得先查的是**落库/去重键是否含 `songType`**——若 `ScoreRecordEntity` 唯一键或 `ImportDeduplicator` 只用 (songId, difficulty)，同曲 SD/DX 会互相覆盖/双写，症状与"P1 只在同有 SD/DX 谱的歌上出问题"完全吻合。第一步应 SELECT 本地库这两首歌的记录看是双写还是覆盖。
- **P2（蹭机未解锁成绩抓不到）**：全库 grep `LOCK`/`locked`/`unlock`/`KALEIDSCOPE`（Kotlin+Java+res）**零命中**，"LOCK 残留过滤"假设在当前快照不成立（可作为排除结论直接回报用户）。更可能：该成绩所在难度页没抓全（与 P0 同源——某次难度页 fetch 失败被 `RealWahlapImportAdapter` 记为 failure 但用户没注意），或解析器对"未解锁但有成绩"卡片提前 skip；需真机对照官方 exe 的页面内容。
- **P3（水鱼上传）**：快照中无任何上传实现（仅 commit `425c2f6` "scaffold maimai export and upload modules" 的脚手架意图与 `SettingsScreen.kt` L27 的"未实现"文案）。按用户约束待 P0/P1 后再做；参考老仓库不可用（replay 未提供），以 MPP `DivingFishProberUtil` + 官方 API 文档为准。
- **P4（云端脏数据）**：未开始。已知云端现状：多 `Destr0yer`/`Oshama Scramble!` 假数据、缺 `Åntinomiε EXPERT`；全量覆盖/删除策略待 P0/P1 落地后设计。

---

## 问题（留给用户/后续会话）

1. 失败 APK 中"auth request"重放那段代码是否还有副本（未提交工作区、其他分支、IDE local history）？没有的话，验证方式从"复现定位"变为"按本报告重建后再验证"，H1/H2 的真机验证项相应顺延。
2. 截图里"复制授权"生成的链接是 app 内自己请求 `/wc_auth/oauth/authorize/maimai-dx` 得到（MPP `getAuthUrl` 语义），还是手工粘的旧链接？影响 H2 的成立概率。
3. 快照缺 `black_list` 等三个资源——是移植时漏掉还是有意精简？若是精简，`m_Blacklist`（`LocalVpnService.java` L357–359）语义（域名黑名单）需要重新定义。
