# FORGE_LOG — 逐段记录

## 会话 2（2026-09-19）：AR-1b 产物可见 + 接受动作

### 勘察结论

- 交接状态 = AR-0 完成态（`735fac2`）：写入委托 + 机械探针 + 一键恢复已真实贯通；离线全绿。
- 对照交付责任逐段核对真实使用过程，发现的缺口：产物做完后 Owner 在产品里**打不开它**（要自己翻文件夹）；产品把探针通过记成 `accepted`——**产品的检查冒用了 Owner 的接受**（§14 三分的中断）。这两个缺口正好是北极星箭头缺的最后一环。

### 本会话决策记录

- 决策：AR-1b = 产物打开 + Owner 接受动作 + checked/accepted 诚实拆分 + 管家 owner_acceptance 接线。被否选项：「先做 AR-1a 核验阶梯补全」——install 分支与真实失败链是诚实性深化，但 Owner 连产物都打不开、产品又在冒用「接受」一词，这不是下一个最大缺口。
- 设计要点：接受 = stage done + 写入模式 + 未恢复 + 未接受过；打开 = 主进程解析路径（渲染端永远不传路径），产物选择器纯机械（根 index.html → 根 html → 任意 html → 根 py → 单一非 json 文件）；接受不改变恢复权（Owner 想反悔随时恢复，两条记录都保留）。

### 本会话执行记录

- 实现：types（DelegationOutcome `accepted`→`checked`、artifactName/openAvailable/ownerAccepted(+At)、PersistedTask 扩展）、provenance（acceptance + artifactName）、executive（accept/openTarget/pickArtifactName/restore 的 legacy 记录诚实改写）、steward（owner_acceptance 结果 + 提示词规则「checked 是产品的判定不是用户的接受」+ mock 决策改为 park 交产物）、IPC（delegate-open/accept）、preload、NextApp（打开产物/文件夹按钮、接受按钮、已接受行、接受结果一次自动重投）、store（summarizeOutcome + flush 推进 updatedAt）。
- 实现中发现并修复的缺陷（全部有测试或真实运行记录，无静默）：
  1. 只读模式的 outcome 被我误改成 unverified——首跑测试抓到，恢复原判定逻辑。
  2. 首次真实运行：接受后真实管家调用瞬时失败，目标悬在 progressing——接受结果自动重投一次（§15）；仍失败才显示诚实重试提示。
  3. 第二次真实运行失败暴露 harness 谓词错误（等 updatedAt，但 store 从不推进它）——顺带修复 store 缺陷：updatedAt 现在每次 flush 真实推进。
- 验证：离线 830 pass / 14 skip / 0 fail（+4）；smoke 20 场景组零渲染错误（打开动作 stub shell 断言精确路径：`<workspace>/index.html` 与 workspace 本身）；**gated 真实运行零失败**（第三次：真实大脑 delegate_agent 一轮直达；真实 worker read:1 write:1 产出 index.html；探针通过 outcome=checked；管家 park「能不能玩只有你亲眼试才算数」；接受后真实管家 complete「你看过也玩过了，明确说可以——那就成了」；接受落 provenance；恢复归零；key 无泄漏）。真实运行暴露的待办：管家想看刚产出的源码但工作区不在材料通道（已记入 FORGE_STATE 候选 3）。

## 会话 1（2026-09-18）

### 勘察结论

- 工作区 = 成熟产品库（非空白）：Electron + Next.js + TS + vitest；`src/next/` 为产品核心，`electron/next-main.ts` 主进程，`tests/next/` 22+ 测试文件，799 离线测试全绿。
- 历史阶段全部有报告：P0→P0.6.1（产品契约/显式连接）、ED-0（真实只读执行循环，Verdict B：产品化缺口）、ED-1（产品委托循环，Verdict A 带保留）、GS-0（目标管家内核，工程证据完整、Owner 测试未做）。
- 已验证且保留的行为：verbatim 原话不可变；world 未知永不问人；minor 未知永不打断；worker-done ≠ goal-done；无死胡同（nextStep 必填）；回合预算=3；重启诚实不自动恢复；原始 worker 输出不过管家边界；key 永不落盘/argv/日志。
- 环境实查：OpenCode 1.18.11（全局 npm）、Node 24.13、Git 2.53、npm 11.8 可用；本 shell 无 PROMPTER_* key（真实模型测试需要 Owner 环境的 key，gated 测试路径已存在）。
- `rebirth/`、`docs/PRODUCT_VISION.md` 未入库（Owner 新放入）。PRODUCT_VISION.md 已完整读入并作为宪法。

### 漂移检查（愿景 §26，对本阶段 AR-0）

1. 推进愿景哪一条？§2/§25（Want→Accepted Reality 的箭头第一次能落地为「被核验的现实」）、§9（廉价现实）、§14（软件真的能跑吗）、§22 例 1/例 4。
2. 为什么是现在？GS-0/ED-1 证明的瓶颈是管家与执行循环本身；它们已闭环且全绿，只读授权成为下一个记录在案的结构天花板（GS-0 §8 Case A：白纸 + 问方向后无路可走）。
3. 解决人的问题还是内部机制？人的问题：「我有个想法，不知道怎么落地」——需要能拿出真实东西给人看。
4. 完美成功会让 Prompter 更能把 Want 变成被接受的现实吗？会——第一次能交付「可构建/可运行且可回退」的产物。
5. 会不会把 Prompter 做成更弱的 Worker？防线：写入只是执行层多一个权限档；区分度仍在管家（归属判断、假设账本、继续权、机械核验、可逆性）——这些恰是裸 Worker 没有的。

### 本会话决策记录

- 决策：AR-0 = workspace-write 权限档 + 机械现实核验 + git 可逆 + 管家循环接线。理由见 FORGE_STATE。
- 被否选项：
  - 「先做 web 检索能力」——对箭头贡献小于可交付现实；§22 例 2/3 需要的是本机证据，已有 inspect 承载。
  - 「先换 Worker runtime（Pi）」——GS-0 报告已论证换 runtime 不解决任何已证瓶颈；保持 OpenCode。
  - 「先做 Owner 测试补课」——Owner 测试只有 Owner 能做；Forge 能做的是把下一个结构性缺口变成可测的现实。
- 假设账本：见 `ASSUMPTIONS.md`。

### 本会话执行记录（AR-0）

- 实现：types/Authority+RealityProbe+WorkspaceChanges、contract 写入规则与 BUILD 契约、reality.ts 探针阶梯（产品常量命令，注入式 runner）、workspace.ts（isRepoRoot 限定仓库根判定 / prepareWriteWorkspace / captureChanges / revertToBaseline 带 HEAD-move 拒绝）、worker.ts edit 权限开关、mock 写入 worker（真写文件）、DelegationManager 写入全流程（前置拒绝→探针→补派→unverified→revert→恢复基线持久化）、provenance @字段扩展、steward（delegateAuthority、结果结构、能力清单、sanitizer、mock 决策、summarize）、first-move（delegateAuthority + greenfield 提示词，真实大脑一轮直达 build 委托）、IPC（delegate-start 权限参数 + delegate-revert 通道、按权限的对话框文案）、NextApp（权限章、核验行、改动清单、恢复按钮、unverified 警示、watcher 携带 authority/probes）。
- 实现中发现并修复的缺陷（全部有测试或真实运行记录，无静默）：
  1. `git rev-parse` 会向上层目录查找仓库——用户机器上临时目录的祖先存在脏仓库，导致空目录被误判为「脏仓库」而拒绝写入；用 `rev-parse --show-toplevel` 限定仓库根判定（第一个 write-mode 测试抓到）。
  2. 真实 first-move 提示词无 delegateAuthority 字段，首次真实运行写入委托根本无法进入（UI 停在只读文案）；把 planned AR-1 的 greenfield 直达路径提前进 AR-0（schema+prompt+outputFormat，一轮真实运行验证）。
  3. 恢复点击可能被渲染端 busy 守卫吞掉（管家链占用时）——harness 改为像真实用户一样重试点击；产品侧行为（busy 时不排队）保持原状并记录。
  4. reality.ts py 过滤条件写复杂了（自纠）；exec 的 killed 类型窄化（TS 抓到）。
- 验证：见 FORGE_STATE 顶部。真实运行消耗可控（两次完整真实运行 + 一次失败的首次尝试，glm-5.3-flash，每次 worker 数个 step）。
