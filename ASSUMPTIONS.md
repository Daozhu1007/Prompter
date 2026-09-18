# ASSUMPTIONS — 假设账本（§3.5/§10）

> 规则：Owner/宪法实际说了什么 ≠ Prompter 替 Owner 定的 ≠ Worker 猜的 ≠ 后来被改的。
> 每条假设标来源与可证伪条件。被推翻的移到底部「已推翻」并注明证据。

## Owner 实际说了什么（宪法级）

- `docs/PRODUCT_VISION.md` 全文（Owner 于 2026-09-17/18 放入仓库，未提交）。核心不可变项：Want 忠诚高于 Solution 忠诚；不把 AI 假设伪装成用户需求；现实胜过报告；人类注意力稀缺；worker 成功 ≠ 完成；能自己停；复杂性不泄漏给用户。
- 本次任务书（Prompter-Forge 授权）：100 小时自主建造；不问许可；不以文档代替执行；保留已验证行为、不保留历史架构。

## Prompter-Forge 替 Owner 定的（可挑战）

| # | 假设/决策 | 理由 | 可证伪条件 |
|---|---|---|---|
| F1 | AR-0 阶段选择：先攻「写权限 + 机械核验 + 可逆」，而非 web 检索/换 runtime/记忆架构 | 只读是记录在案的结构天花板（GS-0 §8 Case A）；§9/§14/§22 全部指向「拿出真实东西」 | Owner 测试显示用户最痛的是别处（如检索/多设备） |
| F2 | 写权限的前置条件 = 干净 git 仓库或空文件夹（产品 git init） | 这是唯一能机械保证「一键回到字面 baseline」的前提；脏仓库回退会毁 Owner WIP | Owner 反馈「想直接在脏项目上动手」成为高频需求时，做按文件快照的增量回退 |
| F3 | 收容模型 = edit 工具（cwd 内）+ bash 封闭只读允许清单；探针由主进程跑常量命令 | OpenCode permission.edit 可开/关；bash 保持封闭可防网络与越界写；主进程探针免于 worker 提权 | 实测发现 OpenCode edit 工具可写 cwd 之外（则加事后 git 外部核验/拒绝） |
| F4 | 探针阶梯（package.json→npm install/build/test；*.py→py_compile；index.html→结构核验；否则无探针=诚实 unverified） | 覆盖最小现实场景且全部机械；「无适用探针」必须诚实而不是假装核验过 | 真实运行中出现大量假阳/假阴（如构建脚本存在但无意义） |
| F5 | 探针失败允许一次自动补派，仍失败→`unverified`（不是 failed、更不是 accepted） | 复用 ED-1 §13 预算纪律；§14 produced/checked/accepted 三分——unverified 是 checked-但-未过 | Owner 认为应直接丢弃重做或立即问人 |
| F6 | worker 不许 commit（写规则禁止改 git 状态），产物全部留在工作树 | HEAD 不动使回退语义干净（reset --hard 基线 + clean -fd），provenance 可全程比对 | 出现「产物需要多提交点」的真实需求 |
| F7 | mock 写入 worker 真的写文件（演示标记） | 让离线 smoke 测的是真实文件现实而非字符串 | — |
| F8 | 阶段命名 AR-*（Accepted Reality） | 直接对齐北极星词汇；沿用库内「阶段字母-编号」文化 | — |

## Worker/模型猜的（进入实现前必须被核验的）

- OpenCode `permission.edit: "allow"` 在 1.18.11 生效且仅影响 edit 类工具（待 gated 真实测试证实；离线只测 config 形状）。
- 真实模型在写模式下会遵守「不改 git 状态」规则（写进 WORKER_RULES_WRITE + 事后 porcelain 核对；违例会被如实记录）。

## 已推翻

（空）

## 已验证（从「Worker/模型猜的」晋升，2026-09-18 真实运行）

- F3（部分→主链路已证）：OpenCode 1.18.11 `permission.edit: "allow"` 生效且表现为文件工具门；bash 封闭允许清单在写模式下保持封闭（两次真实运行：`read/write` 组合，零 bash、零越界）；worker 遵守不改 git 状态（HEAD 零移动）。
- F6：产物全部留在工作树，`reset --hard 基线 + clean -fd` 恢复语义在真实初始化仓库上成立（恢复后目录为空，harness 断言磁盘）。
- F4（主分支已证）：npm 探针阶梯对真实 npm 成立——真实 worker 产出 package.json+测试，产品跑了真实 `npm test`（1.3s、9 断言全过），outcome 诚实映射探针结果（`PROMPTER_AR0_NPM_REAL=1` gated 测试，已入库）。仍开放：install 分支（该次 worker 用了零依赖方案，阶梯如实只跑了 test）与真实失败构建 → unverified 链路。
- 新增记录 F9（Prompter 替 Owner 定）：写入前置=干净仓库或空文件夹（产品 git init）；脏仓库/非空非仓库诚实拒绝。可证伪条件：Owner 高频要求「直接在脏项目上动手」→ 做按文件快照的增量回退。
- 新增记录 F10：探针阶梯当前覆盖 node/py/静态页；「无适用探针 → unverified」是诚实性要求，不是缺陷。可证伪条件：真实运行中大量合法产物落不进任何阶梯 → 扩阶梯。
