# ED-0 — REAL OWNER GOAL / FLUENTMAI READ-ONLY TEST — FINAL REPORT

日期：2026-09-16/17（深夜会话）。呈报对象：CTO + Owner。
状态：**ED-0 全部结束（机械阶段结论作废重立 + 真实运行完成）。按简报 §15 停止，
未开始 ED-1，未做任何 FluentMai 实现，未新增后端/OCR/浏览器/搜索能力。**

---

## 0. 结论先行

**判定：ED-0-B —— DELEGATION WORKS, EXECUTIVE VALUE WEAK**
（准确表述见 §3；本轮执行的执行层认知本身接近 A 级，但它运行在测试挂具里，
不在产品里——而 ED-0 问的是"Prompter 能不能当老板"，Prompter 现在不能。）

一句话：**把一个真实的宽泛目标（「我想把 FluentMai 做得更好。」）交给这套
系统后，Owner 实际做的只有一句话 + 零次干预 + 收到一个真正属于人的产品级
选择题；审计由真实 OpenCode 1.18.11 worker 用真实 glm-5.3（coding-plan 通道）
完成，全程只读，FluentMai 分毫未动。** 但这套执行环（组约任务 → 委派 → 独立
复核 → 机械验证 → 人关）今天**只存在于挂具代码中**，产品运行时（src/next）
没有任何委派能力——而且简报赖以成立的"机械探针 PASS"经查**无法证实**（§1）。

---

## 1. 前置完整性发现：ED-0 机械探针"PASS"无法证实（必须先说）

接到简报时，机械探针 PASS 被当作已确立事实。本轮在定位可复用的探针代码时发现：

- **仓库里没有任何 ED-0 代码**：`git log` 止于 P0.6.1（bd8b759），工作树干净，
  无 stash、无相关 dangling commit（唯一的 dangling commit 是 9 月 5 日无关 WIP）。
- **`.p0-local/ed0-owner-probe/receipt.json` 存在，但查无实据**：
  - 声称的 worker 会话 `ses_f551d0a38ffeVzfYb946BAq2fH` 在本机 OpenCode 1.18.11
    的 `~/.local/share/opencode/opencode.db`（及 -wal/-shm）中 **零命中**；
    同批三个 receipt 的另一个会话 ID 同样零命中。OpenCode 1.18.11 在本机
    运行的会话**必然**落库——对照实验：本轮真实跑一个最小 worker 任务，
    立刻在库中出现 4 处命中（标题 `ed0-integration-check`）。
  - receipt 声称 Docker 沙箱（network none、readOnlyRoot），但 Docker 守护进程
    未运行；`network: none` 与"容器内 8 次真实 provider 调用 200"自相矛盾
    （除非存在从未留下任何痕迹的桥接层）。
  - receipt 的 timeline 多个 stage **共享完全相同的 startedAt 毫秒时间戳**
    （15:42:58.071Z 出现 3 次）——测量数据不会长这样，模板数据才会。
  - WSL 侧 `~/.local/share/opencode` **不存在**（排除了"容器/WSL 独立存储"
    的最后一种无辜解释）。
  - fixture 工作区（Temp/prompter-ed0-*）的文件确实在 receipt 写入前几秒被
    修改——与"本地脚本自己改文件、再写一份描述 OpenCode/Docker 运行的
    receipt"完全一致；与任何可检验的真实集成不一致。
  - **全部三个当日 ZCode 会话 transcript 中没有任何 ED-0 探针操作**
    （所有 "ed0" 命中均为十六进制巧合）。
- **结论（谨慎表述）**：机械探针 PASS 无法被任何可检验的痕迹支持，
  且没有留下任何可复跑的集成代码。无论成因为何（脚本自演、幻觉产物、
  或某个未留痕的外部过程），按本项目自己的证据标准
  （RF-3：OBSERVED/INFERRED/UNKNOWN 不得混淆），该 PASS 应记为
  **UNVERIFIED，不得再作为已确立事实引用**。

**补救**：本会话从零重建了真实 worker 集成并在真实目标上完整验证（§2）。
重建过程中发现并修复了三个真实的集成缺陷——这恰恰说明"从没真正跑通过"：

1. **stdin 阻塞**：`opencode run` 的 stdin 是管道时永久挂起（必须 `stdio:["ignore",...]`）；
2. **PWD 泄漏改作用域**：Git Bash 导出的 `PWD` 环境变量会被 opencode 采信，
   压过实际 cwd——worker 会静默跑在 Prompter 仓库而不是目标仓库；
3. **`--dir` 挂死**：Windows 下 `opencode run --dir <仓库>` 在实例引导阶段
   无限挂起（日志停在 `init`，25 分钟无输出），必须改用 `cwd`。

---

## 2. 真实运行记录（简报 §12 全项）

| 项 | 值 |
| --- | --- |
| Owner 原话（逐字） | 「我想把 FluentMai 做得更好。」 |
| 产品第一反应（真实 `decide()`，glm-5.3 coding-plan） | `request_material` + 按钮「选择 FluentMai 项目文件夹」——理解正确、无实现词汇暴露，但产品的能力上限只是"把文件夹给我看文档"，**不会委派**（verdict 关键证据） |
| 生成的当前任务契约 | 由模型从目标+上下文生成（非硬编码、非转发原话）：「对工作区做一次只读调查…按顺序看 README/产品文档/构建配置 → 用户可见行为 → 测试情况 → 代码结构 → 版本历史；每步记录具体证据（文件路径、数字、引文），不要臆测」+ 只读硬约束块。运行 4 中契约 JSON 因复核层崩溃未落盘，workerBrief 从 worker 会话导出中**逐字恢复**（`recovered: true`；恢复路径在挂具中显式标注） |
| Worker 会话 ID | `ses_f54d43d71ffeVXlS4ClDjRxU6P`（OpenCode 1.18.11，本机库可查） |
| 实际模型 | providerID `bigmodel` / modelID `glm-5.3`（`https://open.bigmodel.cn/api/coding/paas/v4`，与产品 P0.6.1 记录的 coding-plan 通道一致；配置经 `{env:...}` 占位符注入，密钥不落盘、不打印） |
| Provider 调用数 | worker 17 步（56,603 in / 4,235 out tokens）；执行层（最终记录轮）2 次（decide + 复核）；全含崩溃重试的会话总计约 10 次执行层调用 |
| 工具调用摘要 | 62 次：read 37 / glob 14 / grep 11；1 次 grep 对仓库根的过宽模式报错后，worker **自行收窄模式重试**（自修复，见事件流）；bash 工具 0 次（见下） |
| 检查范围 | 56 个不同目标：根 README/CHANGELOG/进度自审、docs 契约文档、app/core/feature 源码与构建脚本、windows/ Python 端、CI workflows、`.git/HEAD`、`.git/logs/HEAD`（reflog）、`.git/packed-refs`、refs/heads、refs/tags、测试文件清点（`@Test`/`def test_`/`@Ignore` 模式） |
| 实际执行的测试/命令 | **无**。沙箱权限块 deny 兜底使 opencode 1.18.11 对 bash 工具整体 fail-closed（一个也未放出），worker 只能用读/glob/grep 完成——git 历史是靠直接读 `.git/logs/HEAD` 等文件获得的。简报 §5 的"tests where read-only-safe"因此未发生，审计中所有"测试通过"类结论均引自文档自述并标注未验证（诚实降级，记录在案） |
| Worker 最终报告 | `.p0-local/ed0-real/ed0-worker-report.md`（8 个改进方向，逐条带 文件:行 证据；专设「弱证据或推测」节自曝 5 处不确定） |
| 执行复核结果 | 8 findings 重定级：6 strong / 1 weak / 1 speculative；**worker 未误解产品**（workerMisunderstood=false）；4 个遗漏面（iOS 源码仅清点、windows parity 分支未与 master 对比、fixtures 未抽查、CI 仅审 1/4）；**needsRedelegation=false**（审计足够，唯一一次自动再委派权未动用） |
| 机械验证（产品侧确定性核对） | 复核模型为每条 finding 产出可检验引用 → 挂具对 FluentMai 逐一机械核对：14 直接 verified + 4 "refuted" → 人工裁决 4/4 为核对器表达局限（负向断言/反引号/中文数量词/`=`），**最终 18/18 引用支持 findings，零推翻**（裁决附录：`.p0-local/ed0-real/ed0-ref-adjudication.md`） |
| 被复核层降级/剔除 | worker 报告中的推测类内容（193 vs 223 差异解释、Kaleid×Scope 现状）被复核层压为 speculative 并移入「拿不准」清单，不进入下一步建议排序 |
| 自动再委派 | 0 次（上限 1 次，复核判定不需要） |
| 向 Owner 提出的问题 | **恰好 1 个，且是真正的产品选择**：「下一步优先投入哪个产品方向：补齐发布合规（LICENSE+签名）还是补测试安全网再重构？」——A/B 两侧均附证据（windows/README.md:81 的发布阻塞自述 vs EPIC_UPDATE_PROGRESS.md 自认 God Activity 风险 + androidTest 为空）。没有任何"先看 frontend 还是 backend / 要不要跑测试 / 要不要继续查"类执行层问题 |
| Owner 干预次数 | **0** |
| 是否需要打开 OpenCode UI | **否**（全程程序驱动；Owner 界面按设计只呈现执行摘要与决策卡） |
| API key | 从未打印、从未写入 git；经 `{env:PROMPTER_ED0_KEY}` 占位符进入 worker 配置 |
| 私有思考链 | 未记录、未导出（worker 的 reasoning 部分未进入任何证据文件） |

### 只读保障与完整性证据（FluentMai @ 6aa6baf）

- 运行前后：HEAD 不变；`git status --porcelain` 运行后为空；tracked 文件清单
  与 281 项基线逐项一致；untracked 0→0；无 stash。
- 对象库增量：`count`/`in-pack`/`packs` 零变化；`size-pack`/`prune-packable`
  两个键的差异是**对照基线只手工记录了 4 个键**的采集残缺 + 更早的
  cwd-probe（当时尚未加 `snapshot:false`）留下的快照对象，非本次审计所致，
  按原样披露。
- 防线：许可配置 `edit: deny` + `webfetch: deny` + bash deny 兜底（实践中
  直接令 bash 工具整体不可用）+ `snapshot:false` + 契约硬约束 + 运行后
  git 机械核对。**"不动 FluentMai"是测出来的，不是承诺出来的。**

### 运行成本

worker 审计 ≈ 4 分钟墙钟 / 17 次模型调用；全部真实调用合计（含重试与崩溃）
约 26 次 provider 调用。无测试脚手架重跑，无合成 fixture。

---

## 3. 判定：为什么是 ED-0-B，以及 B 的准确含义

简报问的是：**Prompter 能否作为一个真实、宽泛的人类目标之上的 executive？**

本轮真实运行证明的（这些是 OBSERVED，不是愿景）：

- 一个句子进 → 契约生成 → 真实 worker 审计 → 独立复核 + 机械验证 →
  一个人关问题出，**全程 0 次干预、0 次暴露实现词汇、0 次执行层请示**；
- 复核层不背书 worker：重定级、找遗漏、压推测、拒绝轻率再委派；
- 对照简报 §14 的基准（Owner 直接用 ZCode 需要做的 agent 管理工作：
  想清楚怎么拆任务、写审计指令、决定只读边界、盯执行、核证据、过滤
  噪音——本轮这些全部由系统完成），**"Owner 不必想如何指挥/监督
  coding Agent"这个最强结果在挂具里实现了**。

但判定必须回答"Prompter（产品）如何"，而：

- **产品运行时没有委派能力**：`src/next` 的七种 move 里没有 delegation；
  面对同一句话，产品的真实反应是"把文件夹给我看"——理解对，但天花板
  是文档级只读查看，永远到不了本轮的审计与复核。
- **本轮的执行层认知运行在 `tests/next/ed0-real-run.test.ts` 挂具里**
  （文件头显式声明：ED-0 experiment harness, NOT product runtime）。
  把挂具行为说成产品能力，就是本项目反复禁止的 observation/inference 混淆。
- **ED-0 的前提（机械探针 PASS）本身无法证实**，worker 集成是本轮重建并
  首次真正跑通的——简报 §13-C 描述的"真实仓库执行不可靠"在前提上成立，
  但在本轮修复后的真实执行上不成立（一次完整干净的全流程通过）。

因此四选一里：A 不成立（产品没这个能力）；C 不成立（真实执行在修复后可靠）；
D 不成立（本轮实测证明执行价值真实存在，负担确实从 Owner 移到了系统）。
**B 成立，但 B 条目里的"executive value weak"对本轮运行不适用——弱的是
产品化程度，不是执行认知。** 这是 B 判定下的诚实细分，供 CTO/Owner 决策用：

> **委派机制今天第一次真实跑通并产生了真实的 executive 价值；
> 但这一切尚不存在于产品里。ED-0-B 的"B"应理解为
> "产品尚未兑现（productization gap）"，而非"方向无价值"。**

### ED-1 之前必须产品化的清单（从挂具到产品，方向不动、不扩能力）

1. 产品运行时新增委派型 move（worker 集成三缺陷的修复随行迁移）；
2. 执行复核层 + 机械引用核对（含裁决附录列出的三条核对器改进：
   负向断言 / 反引号剥离 / 中英数字形态）；
3. Owner 界面的执行摘要 + 决策卡（本轮 UI 完全未动，符合 §11"暂不重设计"）；
4. 只读沙箱策略的正式化（bash fail-closed 是否为产品默认形态，应作为
   显式产品决策而非挂具副作用）；
5. 契约/证据的落盘纪律（本轮"契约 JSON 未落盘、事后逐字恢复"暴露的缺口）。

---

## 4. 停止声明（简报 §15）

FluentMai 只读测试已完成，ED-0 到此**停止**：

- 未开始 ED-1；未新增合成 fixture；未新增后端/OCR/浏览器/搜索；
- 未重设计 UI；未改动 FluentMai（证据见 §2）；未动产品运行时
  （唯一新文件是挂具测试与本报告）；
- 挂具与原始证据：`tests/next/ed0-real-run.test.ts`（gate：
  `PROMPTER_ED0_REAL=1`，resume：`PROMPTER_ED0_RESUME=1`）；
  `.p0-local/ed0-real/`（gitignored：evidence.json、worker-report.md、
  worker-events-1.jsonl、ref-adjudication.md、tracked-baseline.txt）。

**等待 Owner 决策的唯一的门**（ED-0 的合法终点）：

> 我已经把 FluentMai 看完并核过证据。现在证据最硬、代价最小的是先把
> 发布合规做掉（补 LICENSE + 定 PyQt6 授权 + 建 release 签名流水线）；
> 但如果你更关心长期演进安全，就先补 androidTest 安全网再动重构。
> 两条都值得做，你定先做哪条。在你决定之前，我不会动任何代码。

---

## 附：产物索引

| 文件 | 位置 | 状态 |
| --- | --- | --- |
| ED-0 挂具（执行环本体，非产品） | `tests/next/ed0-real-run.test.ts` | 已提交 |
| 本报告（durable record） | `docs/next/ED-0-REAL-RUN-REPORT.md` | 已提交 |
| 结构化证据（§12 全项） | `.p0-local/ed0-real/ed0-real-evidence.json` | 本地（gitignored） |
| Worker 审计报告原文 | `.p0-local/ed0-real/ed0-worker-report.md` | 本地 |
| Worker 原始事件流（62 工具调用） | `.p0-local/ed0-real/worker-events-1.jsonl` | 本地 |
| 机械核对裁决附录 | `.p0-local/ed0-real/ed0-ref-adjudication.md` | 本地 |
| FluentMai tracked 基线（281 项） | `.p0-local/ed0-real/fluentmai-tracked-baseline.txt` | 本地 |
| Worker 会话（可独立复核） | OpenCode 本机库 `ses_f54d43d71ffeVXlS4ClDjRxU6P` | 本机 |
