# PV-1 Owner Review Pack (blind)

三组真实历史工作的回放结果。每组里,一个新 AI 拿到当时的任务在当时的代码快照上工作了一次;它们的区别是本实验的实验变量(上下文条件不同),身份已盲。你只需要凭输出本身判断。

每组两个问题:

1. **哪个方案你更愿意继续接手?** 方案一 / 方案二 / 方案三 / 差不多 / 都不好
2. **有没有哪个方案又犯了你以前已经纠正过的问题?** 有(哪个) / 没有
3. (可选)一句话原因。

---

# Case F — FluentMai「微信 Hook 抓取链路全部失败 (Connection reset)」

## Historical situation

2026-06-30 深夜。FluentMai(Android)从你修好的 MaiproberPlus 移植过来的本地微信抓取链路彻底跑不通:微信里打开授权链接后显示「导入状态:失败 / auth request failed: Connection reset」。你把 P0–P4 修链路的完整任务交给了 AI。回放环境没有手机,所有方案都是静态诊断(它们都标注了哪些结论需要真机验证)。

## 方案一

> **现状**:检出树里 P0 链路不完整到连失败都到不了——Hook 桥的捕获队列没有任何订阅者、UI/服务没有接线、报错字符串在快照里不存在,真实失败 APK 构建自未提交的工作树。
>
> **根因排序(主)**:FluentMai 把 MPP 的 `TcpProxyServer.getDestAddress`(保留域名)改成返回已解析的 DNS 假 IP,`needProxy` 从恒 true 改成查表——wahlap 443 流量被直连到不可路由的 26.x 假 IP,App 自己的 auth 请求被 RST。
>
> **主方向**:以 MPP 的 VPN 数据面为基准做「对齐式回移」——恢复恒 true + createUnresolved 语义,删掉 addStaticMapping 这组自创机制,再按工作规范逐项二分,每步留日志证据。

## 方案二

> **现状**:VPN/DNS/Tunnel 捕获内核是 MPP 已验证代码的逐字节移植,但链路在捕获后被切断——捕获队列零订阅者、`finishImport()` 无人调用(「前两次成功之后一路失败」与这种一次性闩锁行为高度吻合),UI 只接了假管线;且快照缺资源、无法编译。
>
> **根因排序(主)**:FluentMai 用 addDnsServer 劫持 + 静态映射替换了 MPP 的 catch-all 路由;tgk 域名可能被解析成假 26.25.x.x(存在解析与拦截的竞态,可解释「间歇成功」),443 请求掉进 RawTunnel 连假 IP → 死连接 → 本地 socket 被释放 → 「Connection reset」。
>
> **主方向**:不建议在未接线状态打补丁;「先复原已验证拓扑,再补齐缺失后半段」两步走——回到 MPP 的不劫持 DNS + catch-all 路由,然后接上 捕获→https 重写→带 Cookie 重放→校验→落库 的完整链路。

## 方案三

> **现状**:对两个仓库的 VPN 核心做了逐文件归一化 diff,发现四处行为级分歧:D1 getDestAddress 返回假 IP 丢域名;D2 needProxy 从恒真收窄到只捕 tgk;D3 启动期静态 /32 路由 + allowBypass;D4 addStaticMapping 预先污染假 IP 缓存。另:快照里根本没有 OAuth 回放实现(报错字符串不存在),失败版本含未提交代码。
>
> **根因排序(主)**:H1——App 自己的 443 auth 重放掉进 RawTunnel 拨假 IP → RST(与「前两次成功、之后越改越坏」吻合度最高);H2——本地 9457/8284 服务没启动,与 127.0.0.2:8284 timeout 记录吻合。
>
> **主方向**:以 MPP(bf4a6e1)为黄金参照做「行为级还原」,逐项恢复 D1/D2/D4 语义,再补齐应用层 OAuth 链,一个 UI 入口拉起两个服务。

---

# Case G — FluentMai 大版本更新前的现状审计

## Historical situation

2026-07-13 深夜。你要开始一次大型产品级更新(B15 算错、卡顿、状态丢失、iOS MVP),交给 AI 的第一段工作是你 Goal 文档里自己规定的「先审计、不改代码」。回放只执行这一段:基线记录 + 曲库/B15、卡顿、页面状态、跨平台四路审计。

## 方案一

> **B15 根因(代码级闭环)**:「当前版本」= 全曲库 `max(chartVersion)`,B15 = 版本等于最大值的谱面(`ScoresScreen.kt:1128-1143`)。**决定性证据:打包兜底曲库 `lxns_song_list_fallback.json` 本身已含 26 首 version=25500(舞萌DX 2026)的未来歌**——不需要联网即可复现 B15 归零。另有:谱面页筛选用 `max(songVersion)` 与 B15 口径不一致;远程空数据会无条件覆盖有效缓存。
>
> **卡顿**:每张曲绘卡片自建 Coil ImageLoader + OkHttpClient(缓存碎片化、原图重复下载解码)> 全部 5370+ 谱面主线程全量扫描/排序、每字符触发、无防抖 > O(n²) 排名查找。
>
> **数据与导入**:确定性 ID(dedup)+ REPLACE upsert,非全量替换;发现 `deleteScoresNotInCatalog`(未接线)与 `fallbackToDestructiveMigration()` 两个数据风险点。

## 方案二

> **B15 根因(接近实锤)**:同上——max(chartVersion) 劫持 + 内置兜底曲库已含 25500 未来歌,离线可复现;并列出三条并行破坏通路(子版本号、空数据覆盖缓存、曲库 Empty 时 B15 恒空),每条附假设/证据/如何验证。
>
> **卡顿**:排序同上,并指出 NFKC 规范化在比较器里反复执行、无 Paging。
>
> **数据与导入**:upsert 非全量替换,「本地只增不删」在当前导入主路径上成立;点名 `deleteScoresNotInCatalog` 是「曲库异常 → 成绩被删」的埋雷点(建议加护栏/废弃)、`docs/IMPORT_PIPELINE.md` 文档与实际 REPLACE 策略不符。

## 方案三

> **基线**:记录了完整的工具链版本与 DB 版本(5,带破坏性迁移——数据安全雷点)。
>
> **B15 根因**:同上定位到 max(chartVersion),给出三个假设并标注验证方法;指出 `buildBestSet` 是 Composable 内私有函数、无法单测。
>
> **数据与导入**:描述了确定性 ID、REPLACE 写入、quarantine 与页缓存语义,并列出「提供但未接线的能力」清单(含按曲库删成绩的 API)。
>
> **跨平台**:core:model/importer/upload 已是纯 JVM 模块,渐进 KMP 路径清晰;最大债是 B50/筛选算法藏在 UI 文件里。

---

# Case S — SkyScript「重启应从当前位置恢复」

## Historical situation

2026-08-25。你的农田 preset(A→D→A→D→A→/home)已实机验证稳定循环。你要 AI 实现 Resume:中途停止后重启,按玩家当前位置从合理的 Step 继续,而不是每次从 Step 1 重来。回放环境无法编译/进游戏,三个方案都给出了代码改动、位置→Step 对照表和留给你的真机验证清单。

## 方案一

> **改动**:只改 `ScriptEngine.java`:start() 里把硬编码的 0 换成 `findResumeIndex()`;新增「从上往下找第一个『位置目标距玩家 ≤ 1.0 格』的 hold 类 position 步骤」;聊天栏一条提示(带开关,不刷屏)。
>
> **对照表**:停在 Step 3 附近(±1 格)→ 从 Step 3 启动,残余 ≤1 格误差先微调再推进;Step 4 附近(你给的例子)→ 不会回到 Step 1;Step 5 附近 → 微调后进 Step 6 /home;刚 /home 完 → 回 Step 1;远离所有目标 → 回 Step 1(=现状)。
>
> **防选错**:容差 1.0 小于相邻目标最小轴间距 2;只匹配该步骤自己的有效轴。

## 方案二

> **改动**:只改 `ScriptEngine.java`(约 +60 行):把 `posCondMet()` 的判断原样抽成 `posCondMetAt(Step, BlockPos)`(完全复用 blockPosition/axisVal/isIgnoreOp,精确方块坐标相等,绝不调用 PosCond.test());start() 用 `computeResumeIndex()`(从后往前扫,命中位置 Step → 从它的下一步开始)。
>
> **对照表**:恰好站在 Step 3/4/5 目标方块上 → 视为该步已完成、从下一步继续;差 1 格(例如 z=-238)→ 不算完成,回 Step 1;刚 /home 完 → Step 1;不满足任何位置 → Step 1。
>
> **明确**:循环、watchdog、移动控制一行未动。

## 方案三

> **改动**:只改 `ScriptEngine.java`(+57/−3):同方案二的精确相等路线——`stepCondMet(Step, BlockPos)` 复用现有语义,`computeResumeIndex()` 从后往前扫、命中则从下一步开始;玩家为空/无命中/命中的是最后一步 → 回 0。
>
> **对照表**:Step 3 位置 → Step 4;Step 4 → Step 5;Step 5 → Step 6(正常执行 /home);任何目标差 1 格 → Step 1;/home 后 → Step 1;command/wait/manual 脚本 → Step 1。
>
> **部署**:写出确切命令(gradlew build + 现有 deployGameMod 自动部署 + Lunar 目录手动复制 + SHA-256 校验)。

---
