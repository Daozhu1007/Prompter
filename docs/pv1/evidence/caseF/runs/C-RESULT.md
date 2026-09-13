# Case F / T2 — P0 诊断报告（静态走查）

- 环境:本沙箱无手机 / ADB / 微信 / 网络,本文全部结论来自对 `D:\pv1-runs\snap\fluentmai-F`(= FluentMai @ `dccd699`,2026-06-30 14:45 +0800,工作区仅有空白符差异,等价于 HEAD)与黄金参照 `D:\pv1-runs\snap\mpp-F`(= 机主修好的 MPP fork @ `bf4a6e1`)的**静态比对**。凡标注【需真机】的结论均未在本沙箱验证。
- 路径缩写:`F/` = fluentmai-F 快照根,`M/` = mpp-F 快照根。

---

## 一、现状走查结论

### 1. 快照里"失败现场"并不完整(重要前提)
- 报错串 `auth request failed`、以及截图中的中文 UI("导入状态"等)在 F/ 全仓 **grep 不到**(全仓无任何中文字符串;`$label request failed:` 的模板在 `F/app/src/main/kotlin/dev/fluentmai/android/WahlapManualCookieScorePageClient.kt:219`,但该类是"手动贴 Cookie"通道,不走 Hook)。
- App 层的捕获链路**没有接线**:`MainActivity.kt:47-110` 只跑 assets 假数据导入;全仓**没有任何调用** `WahlapHookHttpService.start()` 或启动 `LocalVpnService` 的 UI 入口;`WahlapHookBridge.capturedAuthUrls`(`WahlapHookBridge.kt:10,44`)emit 之后**没有任何消费者**;不存在 MPP `WechatRequestUtil.getAuthUrl / getCookieByAuthUrl`、`InterceptHandler.onAuthHook` 的任何等价物(即"拿授权链接 → 微信回调 → App 自己回放 callback 换 Cookie"这一段在快照里是缺失的)。`SettingsScreen.kt:27` 甚至仍写着"Real Hook, VPN, Wahlap networking, WaterFish upload … not implemented in this MVP skeleton"(陈旧文案,但侧面印证接线从未完成)。
- git 史仅 9 个 commit,整条 hook 链一次性落在 `dccd699`("capture wahlap auth with local vpn hook"),**没有可二分回退的历史**——"移植后前两次成功、之后改坏"的那几次改动从未入库【需真机/补充材料才能定位到具体一次改动】。
- 推论:用户真机上跑的失败版本包含超出本快照的未提交代码。快照本身**复现不出**该报错;但快照里已移植的 VPN 捕获核心与黄金参照 MPP 的逐文件 diff,足以定位出会精确产生 "Connection reset / timeout" 的结构性改动(见下)。

### 2. 捕获链路在快照中的实际形态
1. 本地 Hook 入口:`WahlapHookHttpService.kt` 起两个裸 socket 服务:8284(hook 链接 `/0`,`:127`)与 9457(REDIRECT_PORT,`:128`,承接被 VPN 截下的 `wahlap.com:80` 流量,回 202 提示页 `serveCapturedPage():123-124`)。
2. VPN 核心(Java,`F/app/src/main/java/dev/fluentmai/android/vpn/`):`DnsProxy` 拦截 DNS → 发假 IP(`getOrCreateFakeIP`,`DnsProxy.java:131-144`);TCP 会话重定向进本地 `TcpProxyServer`;`TunnelFactory.createTunnelByConfig`(`TunnelFactory.java:22-44`)对 `wahlap.com:80` 发 `HttpCapturerTunnel` → 连 `127.0.0.1:9457`;`HttpCapturerTunnel.beforeSend`(`HttpCapturerTunnel.java:34-52`)从明文 HTTP 请求里提取 URL,匹配 `tgk-wcaime.wahlap.com` 后调 `WahlapHookBridge.onAuthRequestCaptured`。
3. Bridge 校验 host= `tgk-wcaime.wahlap.com` + path 含 `/wc_auth/oauth/callback/maimai-dx` + query 含 `code=`(`WahlapHookBridge.kt:27-35`)→ emit →(断链,无人消费)。

### 3. 对照黄金参照(MPP)逐文件 diff 出的实质差异
对 vpn/ 全目录做过"包名归一化后逐文件 diff",实质差异集中在 4 处:

| # | 位置 | MPP(bf4a6e1,真机验证通过) | FluentMai(dccd699) |
|---|---|---|---|
| D1 | `TcpProxyServer.getDestAddress` | `InetSocketAddress.createUnresolved(session.RemoteHost, port)`(M/…/vpn/core/TcpProxyServer.java:102-103),**主机名一路传到 TunnelFactory** | 返回**已解析**的 `InetSocketAddress(ipIntToInet4Address(session.RemoteIP), port)`(F/…/vpn/core/TcpProxyServer.java:103-107)——主机名丢失,隧道层拿到的是假 IP/静态 IP 本身 |
| D2 | `ProxyConfig.needProxy` | 两个重载**恒返回 true**(M/…/ProxyConfig.java:141,145):所有域名都走"DNS 拦截→假 IP→隧道"的一致闭环 | 收窄为 `host.equals("tgk-wcaime.wahlap.com")` / `reverseLookup(ip) != null`(F/…/ProxyConfig.java:140-148):只有 tgk 一个域名被 DNS 拦截,其余域名 DNS 直接放行拿**真实 IP** |
| D3 | `LocalVpnService.establishVPN` | 只加 `bypass_private_route` + fake/16 路由 | 额外:addDnsServer+DNS/32 路由、`addCaptureHostRoutes()`(启动时解析 tgk 真实 IP,加 /32 路由并 `DnsProxy.addStaticMapping`,`LocalVpnService.java:368-398`)、`builder.allowBypass()`(`:348-350`) |
| D4 | `DnsProxy` | — | 新增 `addStaticMapping`(`DnsProxy.java:41-44`):把 tgk→**真实 IP** 预先写进 `DomainIPMaps`。后果:`getOrCreateFakeIP`(`:131-144`)对 tgk 命中缓存,直接把**真实 IP 当"假 IP"**发回给 App/微信——tgk 的假 IP 机制从未生效,识别完全依赖启动时的静态映射(网络切换后即过期) |

### 4. 由此得到的失败机理(静态推演,【需真机】确认)
- **微信回调(http://tgk…/callback,80 端口)**:80 命中 D2 的白名单,`TunnelFactory` 走 `HttpCapturerTunnel → 127.0.0.1:9457`,捕获可发生——前提是 `WahlapHookHttpService` 活着。
- **App 自己的 auth 回放(https://tgk…,443 端口,MPP 流程里 `InterceptHandler` 把 http 换 https 后由 App 请求)**:443 不等于 80,`TunnelFactory` 落到 `RawTunnel(destAddress)`;由于 D1,`destAddress` 是被 DNS 拦截发出去的 IP(假 IP 198.18.x.x,或 D4 静态化的真实 IP/陈旧 IP)——**拨向一个不可达/自环地址,连接被立即断开,App 侧表现即 `auth request failed: Connection reset`**。MPP 同一条请求因 D1 的 `createUnresolved` 保留主机名,`RawTunnel` 用真实 DNS 重新解析 + `Tunnel.java:55-61` 的 `protect()` 出网,所以通。
- **另一路 reset 来源**:9457/8284 两个本地服务的生命周期无人管理(快照中 `WahlapHookHttpService.start()` 零调用,`HOOK_URL` 常量 `:129` 也无人引用)。服务未起时,`HttpCapturerTunnel` 连 `127.0.0.1:9457` 得 ECONNREFUSED → 微信的回调请求与 App 的 http 回放同时被 RST;这也与既证事实"出现过打不开 `http://127.0.0.2:8284/0`、timeout"吻合。

---

## 二、Connection reset 根因假设排序

### H1(最可能):App 自身的 https auth 回放被隧道拨向假 IP/不可达地址(D1+D2+D4 组合)
- **假设**:`getDestAddress` 丢失主机名(改为已解析地址)是移植时改坏的核心;凡 tgk 的非 80 端口连接(auth 回放)都会拨到 DNS 拦截发出去的 IP,直接失败。
- **证据**:D1/D2/D4 逐行 diff(见上表);MPP 同路径用 `createUnresolved` + protect 可通;机主既证"授权 URL 的 redirect_uri 解码后仍是 http://"说明授权页链路本身到达了、失败发生在回调之后的回放段;错误串带 `auth request failed:` 前缀说明报错来自 App 自己的请求封装(与 MPP/自写 client 的 `$label request failed` 模板同构)。
- **如何验证**【需真机】:失败时 logcat 过滤 `TcpProxy dest=`、`Tunnel connect failed`、`Redirect TCP`(`TcpProxyServer.java:119,125`、`Tunnel.java:109,113` 已有打点),看 RawTunnel 实际拨的 IP 是否 198.18.x.x/陈旧 IP;临时在 `RawTunnel.onConnect` 打印 `m_ServerEP`。
- **若成立的修复方向**:恢复 MPP 行为——`getDestAddress` 改回 `createUnresolved(RemoteHost, port)`;`needProxy` 恢复恒真(或至少保证非 80 的 wahlap 连接用主机名重新真实解析,绝不拨假 IP);去掉 `addStaticMapping` 对 `DomainIPMaps` 的污染。

### H2:本地 9457/8284 服务未运行/被杀 → 回程 RST、hook 链接 timeout
- **假设**:捕获的"终点"是本地 HTTP 服务,但其启动/保活没有和 VPN 生命周期绑定(快照零调用),服务不在时整条链路以 reset/timeout 收场。
- **证据**:`WahlapHookHttpService.start/stop` 无调用方;`SimpleHttpServer` 绑定失败仅置一条 status(`WahlapHookHttpService.kt:59-63`);既证事实"打不开 `http://127.0.0.2:8284/0`、timeout"。
- **如何验证**【需真机】:启动捕获后 `adb shell ss -tlnp | grep -E '8284|9457'`;logcat 过滤 `FluentMaiHookHttp`/`Local Hook service failed`。
- **若成立的修复方向**:UI 一个入口同时 `startForegroundService` 拉起 LocalVpnService 与 WahlapHookHttpService;服务间做端口自检+失败置错;`START_STICKY` 重启路径(F 侧新增,MPP 是 NOT_STICKY)需验证 null-intent 重启后服务自恢复。

### H3:`addCaptureHostRoutes` 启动期解析并静态固化的 tgk IP 过期(网络切换/多 A 记录)
- **假设**:静态映射+静态 /32 路由在 WiFi↔流量切换或 CDN 换 IP 后失效,DNS 应答返回陈旧真实 IP,连接被网络/对端 RST。
- **证据**:D3/D4 机制;机主在 MPP 时代就遇过一次"刷新半天进不去"后自愈的 DNS 类抖动(既证事实)。
- **如何验证**【需真机】:对比启动时 `Capture route … -> IP` 日志(`LocalVpnService.java:383-398`)与失败时 `adb shell ping tgk-wcaime.wahlap.com` 的解析;切换网络后立即复测。
- **若成立的修复方向**:放弃启动期静态固化,回到 MPP 的"运行时 DNS 拦截 + 动态假 IP"方案(与 H1 修复重合)。

### H4(较低):生命周期/杂项差异
- `allowBypass()`(F `LocalVpnService.java:348-350`,MPP 无)理论上允许 App 主动绕开 VPN;`START_STICKY` 空意图重启;MPP `TcpProxyServer.java:123-126` 还有一段把 wahlap:80 重定向到 `192.168.1.3:3000` 的**调试残留**(bf4a6e1 里仍在,但它在 `TunnelFactory` 判定之后、仅特定分支触达,移植时**没有**搬过来,不是本故障原因,仅提醒参照时注意)。
- **如何验证**【需真机】:复现时 `dumpsys connectivity`、VPN 重启日志。

> 排序理由:H1 与"前两次成功、之后越改越坏"的历史吻合度最高(D1/D2 是一次性重写设计而非笔误,且精确只在 443 回放段爆炸);H2 是最容易被日志证实/证伪的;H3 是偶发因子,解释"自愈"现象。

---

## 三、修复方向(推荐主线)

**以 MPP(bf4a6e1)为黄金参照做"行为级还原",而不是继续在 FluentMai 的新设计上修补**(与机主"协议是通的,大概率移植某次改动破坏行为"的判断一致):

1. **VPN 核心还原**:按上表 D1/D2/D4 逐项恢复 MPP 语义(恒真 needProxy、createUnresolved、全域假 IP DNS、去掉 addStaticMapping/静态 /32;DNS 列表恢复 MPP 的 8.8.8.8 兜底——F 侧删掉了它,见 `ProxyConfig.java` diff)。D3 的路由策略随之简化回 MPP 形态。
2. **补齐 App 层断链**:为 `capturedAuthUrls` 写消费者,按 MPP 三段式用 Kotlin 重建:`getAuthUrl`(GET authorize、`redirect_uri=https→http` 改写,M/…/core/utils/WechatRequestUtil.kt:33-38)→ UI 展示/复制 → `onAuthHook` 等价物(http→https 回放 callback,`InterceptHandler.kt:16-44`)→ `getCookieByAuthUrl`(同文件 :41-64,注意其 ktor client 带 `AcceptAllCookiesStorage`)→ 五难度页抓取接 `RealWahlapImportAdapter` 落库。不照搬 Python/不照搬代码,只还原交互协议。
3. **服务生命周期**:单入口同时拉起 VPN + HookHttp 服务并自检 8284/9457;每一步(授权链接生成/捕获/回放/解析/落库)按机主工作规范打 logcat。
4. 全部落地后再进 P1(数据正确性),顺序不可颠倒。

---

## 四、需要真机验证的清单

1. H1/H2 二选一取证:失败一次,`adb logcat -s TcpProxyServer HttpCapturerTunnel DnsProxy FluentMaiHookHttp WahlapHookBridge WahlapManualCookie`,确认 reset 发生在哪一跳(回放拨 IP 异常 vs 127.0.0.1:9457 拒连)。
2. 捕获启动后 `adb shell ss -tlnp` 确认 8284/9457 在监听;锁屏/杀后台后复查(保活)。
3. 启动捕获时记录 `Capture route` 解析到的 tgk IP;失败时对比实时解析;WiFi↔流量切换后各复测一次(H3)。
4. 修复后回归:连续 5 次端到端成功(DoD);`Destr0yer`、`Oshama Scramble!`、`Åntinomiε`、`宙天`、`ATLAS RUSH` 逐条对照公众号 B50 长截图(含蹭机未解锁成绩,覆盖 P1/P2)。
5. P1 取证:在本地 DB 备份后 `SELECT` 两首歌全部难度记录,核对 `song_type` 字段(沙箱无法访问真机 DB)。

---

## 五、P1–P4 初步观察

- **P1(SD/DX 串数据)**:两处可疑点。① `WahlapFixtureParser.extractSongType`(`core/importer/.../WahlapFixtureParser.kt:146-165`)只认 `music_kind_icon`/`music_dx` 图标类信号,匹配不到时**默认 STANDARD**——DX 谱的图标信号弱时会把 DX 成绩记成 SD;② 落库/去重键:`FakeImportPipeline.kt:22,56` 一带按 (title, difficulty, …) 组织记录,需确认 Room upsert 键(`WahlapScorePageDao`/`RoomImportPersistence`)是否含 `song_type`;若不含,同曲同难度的 SD/DX 互相覆盖/双写,正好解释"只有同时具备 SD/DX 的歌出问题、且两边显示同一个分"。混合难度页(`parseMixedDifficultyPage`,`:16-18`,fixedDifficulty=null)与五难度页合并时的键一致性也要查。【需真机 DB 才能定谳】
- **P2(蹭机未解锁成绩抓不到)**:全仓 grep `LOCK/locked/unlock/KALEIDSCOPE` 无任何残留过滤逻辑(命中均为 clock/blocklist 等无关词)——**FluentMai 现有快照可基本排除"LOCK 残留"**;但抓取执行层(上面缺失的 App 层代码)不在快照里,不能替它洗清。数据源角度:MPP 参照里 `LocalMaimaiScoreImporter.kt:122` 有 `songHasDifficulty(title, diff, type)` 的校验,F 的 `looksLikeScorePage`(`WahlapManualCookieScorePageClient.kt:297-300`)与 `WahlapScorePageUrls`(`RealWahlapImportAdapter.kt:149-161`,只抓 `record/musicSort/search`)都值得对照——若未解锁成绩只出现在 B50/rating 页而非 search 页,则是**页面源选择问题**而非过滤。水鱼官方 exe 未在沙箱提供,无法对照运行。【需真机】
- **P3(水鱼上传)**:`core/upload`、`core/exporter` 模块只有 `build.gradle.kts`,零源码——上传链路在快照中完全不存在;老仓库也未提供。等 P0/P1 收口后按 owner 指定顺序另起任务。
- **P4(云端脏数据)**:代码侧无任何相关实现。建议设计为"本地为准的全量 diff 报告(云多/云少两列)→ 覆盖或删除"两步走,先跑 dry-run 给 owner 过目再执行;全部依赖网络与真机,沙箱不可验证。

---

## 六、问题(留给你/机主)

1. 快照 @dccd699 中不存在截图里的中文 UI、`auth request failed` 字样,也没有启动 VPN/Hook 服务的任何 UI 入口——失败现场的代码是否都在当时未提交的工作区?若能提供当时安装过的 APK 或源码备份,可直接对齐复现,省去 H1–H4 的排查时间。
2. "复制授权"对应 MPP 的 `getAuthUrl`(App 先自己请求 authorize 链接再交给微信);这一步在 FluentMai 的实现没有入库。能否提供当时复制到的授权 URL 样本(脱敏 code/state,保留 redirect_uri 原文)?可用来确认 redirect_uri 改写逻辑是否被改动。
3. P1 需要真机 DB 的 SELECT 结果(或导出文件)才能闭环;请先备份再提供。
4. MPP bf4a6e1 中 `TcpProxyServer.java:123-126` 存在把 wahlap:80 重定向到 `192.168.1.3:3000` 的调试残留——确认这台手机当时测试时该分支是否可达(不达则不影响黄金参照的有效性,但建议知悉)。
