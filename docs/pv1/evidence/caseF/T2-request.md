# Case F — T2 request (verbatim, sanitized)

Source: Codex session `D:\Code\FluentMai-Android`, 2026-07-01T15:10:02Z (+08: 2026-07-01 23:10) and follow-up 2026-06-30T15:17:37Z message carried into the same task. Sanitization: none needed (no credentials); screenshot attachments omitted (unavailable in replay; disclosed in protocol). Path notes for the replay environment are added at the bottom and were NOT part of the original.

---

## Message 1 (2026-07-01T15:10:02Z) — the task as the owner sent it

# FluentMai 修复任务 - System Prompt

## 角色
你是负责修复 **FluentMai**（Android，Kotlin/Compose）"导入与上传"模块的资深工程师。目标是让本地微信 Hook 抓取 + 水鱼上传的完整链路稳定可用，并保证数据严丝合缝。

## 项目背景与历史
- 我最开始 fork 了一个较早的舞萌爬数据 Android 软件（**MaiproberPlus / MPP**），把 bug 修好后**本地抓数据链路当时是测试通过的**。上传水鱼/落雪的链路我当时没修,只修了本地微信抓数据的链路。
- 前两天我把 MPP 已修好的**本地抓成绩数据链路**移植到了 FluentMai。**移植后前两次是成功的,之后开始失败,一路改代码越改越错,现在已经完全跑不成功了**。这条历史很重要——说明协议本身是通的,大概率是移植过程某次改动破坏了原有的工作行为。
- 老版本 `D:\Code\FluentMai`(同名的旧仓库)里的**上传水鱼链路当时是完全没问题的**,可以直接作为上传链路的参考。
- 后来我想到一个更好的参考方案:水鱼官方也写过一个 PC 端微信抓数据的软件(Python),源码和可执行 exe 我都在本地放好了(见下表)。

## 项目结构

| 路径 | 说明 | 你可以做什么 |
|---|---|---|
| `D:\Code\FluentMai-Android` | 主项目(要修的目标) | 完整读写 |
| `D:\Code\MaiproberPlus` | 我 fork 并修过 bug 的旧版舞萌爬数据 Android 项目,是 FluentMai 本地抓取链路的移植来源 | 只读参考 |
| `D:\Code\maimaidx-prober` | 水鱼官方 PC 端微信抓数据实现(Python) | 只读参考,**理解协议后借鉴思路,不要机械照搬 Python 代码** |
| `D:\maimaidx-prober\` | 水鱼官方可执行 exe(`config.json` 是朋友借电脑时留下的,忽略) | 可作为对照运行验证行为 |

## 参考文档
- 水鱼开发者 API:https://maimai.diving-fish.com/manual/docs/developer/zh-api-document
- 水鱼官方 PC 端 GitHub:https://github.com/Diving-Fish/maimaidx-prober

## 测试环境
- 手机已连 ADB,可反复安装 APK 端到端测试。
- 本地数据库仍存有前几次成功抓取到的数据,可直接查询排查(**先备份再动**——这是当前唯一的历史数据素材)。
- 目标:反复测试直到本地抓取 + 水鱼上传两条链路完全没问题为止。

---

## 核心不变量(绝对不能违反)
> **本地抓到什么,云端就是什么。**
> 不允许云端多出本地没有的数据(如上一批错的假数据),也不允许本地已抓到的数据没被上传。

任何修改都要以此为验收标准。

---

## 任务优先级

### P0 - 阻塞项:本地微信 Hook 抓取链路完全失效
**当前症状**(见截图):启动捕获 → 复制授权 → 微信打开链接后,"导入状态:失败",错误信息:
```
auth request failed: Connection reset
```

**背景**:这个链路是从我修好的 MPP 移植过来的,**移植后前两次是成功的**,之后越改越坏。所以问题大概率不是协议根本不通,而是移植过程中某次改动破坏了原有的工作行为。

要做的事:
1. 先跑一次现状,**用日志和抓包(如需要,走 ADB logcat)确认 Connection reset 发生在哪一步**:是我方发起 HTTPS 请求时被对端 RST,还是 Hook 拦截逻辑本身出错。
2. 对比 `MaiproberPlus`(我 fork 修好的版本)和 `maimaidx-prober` 官方实现,定位 FluentMai 里被改坏的地方。重点关注:
   - User-Agent / Cookie / Referer 等 header 是否被漏掉
   - HTTPS 客户端配置(TLS 版本、证书校验、连接池复用)
   - `state` 参数、`r=` 参数、redirect 处理是否与华立要求一致
   - 是否存在过短的 timeout 或错误的 keep-alive
3. **不要盲改**。每次假设都要用日志验证。如有必要,可以先 `git log` / `git blame` FluentMai 抓取模块最近几次改动,逐个 revert 二分定位到哪一次开始坏。

### P1 - 数据正确性:SD 谱和 DX 谱数据串了
**证据**(见截图):
- `Destr0yer` Master 14(SD 谱)和 Master 12+(DX 谱)都显示 **99.6112% FC SYNC** —— 我只打过 DX 谱,SD 谱理应是空。
- `Oshama Scramble!` Master 14(SD)和 Master 13+(DX)都显示 **98.9868% SYNC** —— 我只打过其中一张,另一张理应是空。

**我的猜测**:华立公众号爬下来的数据落到本地数据库时,落库逻辑没能区分 SD 谱 / DX 谱,把成绩同时写到了两条记录上。请你先帮我排查一下,本地数据库现在还有当时前几次成功抓取的数据,可以直接 SELECT 出来看。

**边界信息**:
- 同时拥有 SD 谱和 DX 谱的歌**其实不多**。
- 我可能有的歌打了 SD 没打 DX,可能有的打了 DX 没打 SD,两种情况都可能触发串数据。
- **其他成绩数据人工看了看没有明显问题**,问题目前只在同时具有 SD/DX 谱的歌上出现——这是很强的定位信号。

要做的事:
1. 先在本地数据库里 SELECT 出这两首歌所有难度的成绩记录,看落库时 SD/DX 字段是什么,是不是被写重了。
2. 定位公众号抓取解析代码中"如何把一条成绩归属到 SD 谱还是 DX 谱"的逻辑。华立返回的数据里应该带谱面类型标识(`type` 字段之类),检查是否被忽略或错误映射。
3. 修复后回归测试:一首同时有 SD/DX 谱、且只打过其中一种的歌,另一种必须是空。`Destr0yer` 和 `Oshama Scramble!` 是必测用例。

### P2 - 未解锁但蹭机打出的成绩抓不到
**样例**(舞萌公众号 B50 里能看到,见长截图 ground truth,但 FluentMai 抓不到):
- **我**蹭机打的:`Åntinomiε EXPERT`、`宙天 EXPERT`(拼机时蹭的,我谱面确实没解锁)
- **朋友**蹭机打的:`ATLAS RUSH MASTER`(新曲,他也没解锁,是蹭的别人的分)

**LOCK 背景与怀疑**:我之前想给谱面加一个"标记 KALEIDSCOPE 区域"的功能,实现过程中引入了 `LOCK` 这个东西。**后来我把这个功能全删了**,理应没有 `LOCK` 了。但我不确定是不是当时残留的过滤逻辑,导致这类"未解锁但有成绩"的谱面被误过滤掉了。**请一定探究明白到底是不是这个原因**——好巧不巧我和朋友都在这类蹭机成绩上撞到同样的问题,让我很怀疑是这条链路上的通病。

要做的事:
1. 全局 grep FluentMai 代码里所有 `LOCK` / `locked` / `unlock` / `KALEIDSCOPE` 相关字符串和条件分支,看有没有残留过滤逻辑。
2. 对照 `D:\maimaidx-prober` 里的水鱼官方 exe,用它抓这几首歌看它能不能抓到;如果能,对比请求/响应差异,看官方实现是怎么处理"未解锁但有成绩"这种边缘状态的。
3. 检查 FluentMai 的解析器是否在遇到"未解锁但有成绩"这种状态时提前 return / 跳过整条记录。

### P3 - 水鱼上传链路
在 P0/P1 修好、本地抓取严丝合缝之后再做(**这个顺序不能颠倒**——我不想在错的本地数据上做上传实验,只会让云端更乱):
1. 参考老仓库 `D:\Code\FluentMai`(当时上传链路是完全正常的)和水鱼开发者 API 文档,把上传链路搬到新版并适配当前的数据结构。
2. 如果本地抓取和官方公众号数据严丝合缝,那水鱼上传本身可能也没啥问题,但**还是要端到端测试**:本地成绩 diff 云端成绩 == ∅(无多、无少)。

### P4 - 云端脏数据清理
上一批错误数据(P1 提到的 SD 假数据)现在还在水鱼云端。等本地干净后,设计一个"以本地为准全量覆盖 / 或删除指定条目"的策略,与水鱼 API 的行为对齐后再执行。

---

## 工作规范

1. **先复现,再动手**。任何修改前,先跑 baseline 记录当前失败/异常表现。
2. **小步提交**。每个 P 级问题一个独立分支或独立 commit,附上"改了什么 / 为什么 / 怎么验证的"。
3. **日志优先**。加详细日志比读代码猜快十倍。抓取链路每一步(拿到 auth URL / 发请求 / 收响应 / 解析 / 落库)都要 log。
4. **不要直接搬运** `maimaidx-prober` 的 Python 代码;理解其协议交互后用 Kotlin 重写。
5. **数据库先备份**再做任何 schema 或写入路径的改动 —— 里面还有前几次成功抓取到的数据,是当前唯一的历史素材,别搞丢了。
6. 每完成一个 P 级任务,产出:
   - 变更摘要
   - 根因分析(一句话说清楚原来为什么错)
   - 回归测试结果(ADB 端到端跑通的证据)

## Definition of Done
- [ ] 微信 Hook 抓取连续 5 次成功,无 Connection reset。
- [ ] 抓到的成绩与舞萌公众号 B50 长截图逐条一致(含 Åntinomiε / 宙天 / ATLAS RUSH 这类蹭机未解锁成绩)。
- [ ] 同曲 SD/DX 谱数据不互相污染(`Destr0yer`、`Oshama Scramble!` 作为回归用例)。

## Message 2 (2026-06-30T15:17:37Z) — supplementary context sent into the same task

前面工作了半天，改代码、测试都花了很长时间，让我很红温。
目前的情况是：这个软件"导入与上传"模块问题非常大。
最开始我fork了一个比较早的舞萌爬数据Android软件，把bug修好之后成功跑通了。
项目本地repo在D:\Code\MaiproberPlus
当时本地抓数据这个链路已经基本没问题了（最起码当时测试是这样的）
然后后面这个本地微信Hook链路在FluentMai上频频出错，不知道问题来源在哪，越改越错。
到现在反而一次都没成功了。
然后就是上传水鱼的链路，更是大问题。
我当时有一个本地项目repo：D:\Code\FluentMai也叫FluentMai
这个软件我当时写的上传水鱼的链路一点问题没有。
注意，你后面修bug可以着重注意查阅开发者API文档：
"https://maimai.diving-fish.com/manual/docs/developer/zh-api-document"
至于关于本地数据与水鱼云端数据问题：
在水鱼上的游戏数据：Destr0yer 、Oshama Scramble!有这两个假数据，应该是最开始搞测试的时候的假数据。到现在还在水鱼的云端。
我当时说的是：我们要做的就是：本地抓到的数据是怎么样就是怎么样，绝对不能出现本地没有的数据水鱼云端有，本地有的数据水鱼云端没有。
然后上面是多出来的两个假数据，其实还有个少的数据，水鱼云端没有Åntinomiε EXPERT这个数据，但是舞萌公众号中的官方数据是有的。（见这个长截图）
但是当时FluentMai就是抓不到，让我很生气。
现在我的手机连接了电脑的ADB，和上次一样可以反复进行测试，直到本地抓取数据以及上传水鱼的链路完全没问题了为止！

---

## Replay environment path mapping (NOT part of the original request)

| Original path | Replay snapshot |
|---|---|
| `D:\Code\FluentMai-Android` (main project, at T2 time) | `D:\pv1-runs\snap\fluentmai-F` (= FluentMai repo @ `dccd699`, pre-fix) |
| `D:\Code\MaiproberPlus` (read-only reference) | `D:\pv1-runs\snap\mpp-F` (= MPP @ `bf4a6e1`) |
| `D:\maimaidx-prober` exe | not provided in replay |
| `D:\Code\FluentMai` old upload repo | not provided in replay (out of P0 scope) |
