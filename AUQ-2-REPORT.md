# Prompter AUQ-2 — Compile Provenance（含 AUQ-1.1 Option Integrity）

实施日期：2026-09-08（Asia/Shanghai）
仓库：`D:\Code\Prompter`，Branch：`main`
Starting commit：`3b428a86ca53aa6c52a29b95bb9c7fa2f8d46730`（AUQ-1 所在 HEAD，v0.10.0）
Ending commit：见 git log（本轮提交，v0.11.0）

范围：让最终 Compiler / reconcile **直接消费** AUQ commit 产生的机器可验证 committed decisions——已 commit 的用户决定不再依赖 lexical traceability 判断是否 user-confirmed，且 candidate artifact 无法把它们反转为"用户确认"。附带完成 AUQ-1 CTO review 发现的 contract 边角（AUQ-1.1 option integrity）。Scope Guard 内明确排除的 full entailment engine、provenance DAG、rejection state machine、UI badges、harness protocol、IntentState/Search 重做均**未做**。

---

## CTO Brief（五问直答）

**1. Compiler 是否已经直接消费 Decision Commits？**
是。两条独立通路，全部在 compile 边界内由 `committedDecisions(input.history)` 直接派生：① `buildCompilationPrompt` 输出独立的 "Authoritative user decision commits (engine-verified)" JSON 块（decisionId / decisionText / questionId / questionText / answer kind / answer text / selectedOptionId / optionLabel），并附四条不可反转、不可降格、不可把未选项当用户要求的硬规则（`COMPILATION_SYSTEM` 同步加 hard rule）；② `reconcileArtifact` 直接拿 commits 做**确定性**后处理（注入 + 冲突拦截），不再只相信 LLM。

**2. Committed user decision 是否还依赖 lexical traceability？**
否。每条 commit 的 engine 构造条目（decision framing + 用户原话）被**直接追加**进 artifact 的 user-confirmed `decisions` 段，走的是与 IntentState 权威条目相同的"回补"通道，从不经过 `isTraceable`。即使模型整体遗漏该决定，commit 条目仍在最终 artifact 中。

**3. Candidate artifact 能否反转用户 AUQ decision？**
不能（在可检测类内，且测试封死）。reconcile 对四个 confirmed 段的候选条目施加 commit guard：**reversal**（条目命中用户答案的否定词域、与用户正面所选零词汇重叠、且锚定该决定话题）→ 直接丢弃，不降格进 expertDefaults（洗白即伤害）；**unsupported**（话题锚定 + 正面所选零重叠 + 无话题之外的独立 grounding）→ 降级出 user-confirmed，带 "Not supported by your committed decision" rationale。AUQ-0 的 lexical contradiction 内存反例（`Do not upload study data` vs 候选 `Upload study data to a public server`）**已在 commit-backed 路径封死**（`tests/compile-provenance.test.ts` AUQ-0 fixture 断言候选条目从 requirements/constraints/decisions/expertDefaults 全部消失，且 commit 条目在场）。Phase 7 要求的四类反例（正 vs 否、选 A 说 B、local vs cloud、MVP vs advanced configurability）全部有回归测试并通过。诚实边界：纯反义词且与所选零重叠且无否定词的任意措辞对（如 "never modified" vs "editable" 若双方措辞完全不搭）仍属启发式边界——但这类条目连 isTraceable 都过不了（无任何用户词汇），本来就进不了 confirmed 段；commit 条目的在场保证了用户的真实决定始终作为 authority 存在。

**4. Back/re-answer 后旧 commit 是否彻底失去 authority？**
是，结构性保证而非约定。commits 在 compile 边界从 **payload 的 active history** 派生（`committedDecisions(input.history ?? [])`），而 `state.history` 在 Back 时被 checkpoint 恢复原样截断——旧 commitId 及其 answer 文本在派生源中已不存在，旧 checkpoint / revisingAnswer 不是派生输入，客户端也无法发送与 transcript 不一致的 commit 列表（没有独立 wire 字段）。Phase 8 测试：commit A → prompt 含 A → Back → commit B（新 commitId）→ prompt B 含 `opt-cloud` 且**不含** `opt-local`、不含 A 的 commitId；reconcile 产物只背书 cloud。

**5. 下一阶段最大的 AUQ gap 是什么？**
**逐条 provenance 落名（per-item evidence attribution）与语义级冲突检测**：当前 reconcile 的 confirmed 条目仍是"段级权威"（段标题即出处），单条 requirement 无法声明它来自哪个 commit/哪句原话；反义词冲突（无否定词、无共享所选词汇）只有 commit 注入兜底、无直接拦截。建议下一阶段（AUQ-3）考虑让 compile 输出携带 per-item commit 引用（如 `sourceCommitIds`）并在 reconcile 校验引用一致性——这能把"反转检测"从词汇启发式升级为身份核对，同时是 explicit rejection 获得类型化着陆点的最自然位置（本轮 Phase 6 结论：custom/option commit + 注入已能安全表达显式拒绝，见 §6，无需新类型系统）。

---

## 1. Phase 1 — Compile Boundary 现状确认

复核实测（未重做大审计）：

- 客户端 `compiling` effect（`useSessionMachine`）→ `callLlmStream("compileArtifact", { intent, understanding, history, gaps, originalIdea, sources? })`。
- 服务端 `finalizeOperationResult` → `reconcileArtifact(artifact, input.intent, input.originalIdea, input.understanding, input.history ?? undefined)`——**history 本来就已流入 reconcile**。
- `committedDecisions(history)` 可提供：`commitId, decisionId, decisionText?, questionId, questionText, answer{kind,text,optionLabel?,optionDescription?,selectedOptionId?}, committedAt`。
- 缺口：prompt 把 history 当普通 JSON；reconcile 只取 `answer.text` 做词汇级 userContent；commit 无任何结构性权威 → AUQ-0 P4 反例畅通。

**设计决策：不加新 wire 字段。** `compileArtifactPayloadSchema` 形状不变；commits 由服务端在 compile 边界从 active history 派生。这同时满足 Phase 2 的三个要求（来源唯一、Back 截断不可达、不可伪造不一致列表），且是完全 additive。

## 2. Phase 2/3 — Prompt 通路

`src/lib/llm/prompts/compilation.ts`：

- 新增 `authoritativeCommits(history)`（= `committedDecisions(history ?? [])`）与 `commitWireView`（保留身份字段，省略 commitId/committedAt 簿记字段）。
- commits 非空时，在 clarification history 与 IntentState 之间插入 "Authoritative user decision commits (engine-verified, JSON)" 块 + `COMMIT_AUTHORITY_RULES`（不可反转 / 不可降格 / 未选项≠用户拒绝——除非用户原话明确拒绝 / 必须落入 user-confirmed 段）。
- `COMPILATION_SYSTEM` hard rules 增加一条：commits 是 engine-verified 用户决定，高于一切其他信号。
- legacy history（无 commit 字段）→ 空块整体不出现（有测试）。

## 3. Phase 4/5 — reconcile 直接消费 commits（核心机制）

`src/lib/compiler/reconcile.ts`（`operations.ts` 零改动，history 已在参数里）：

1. **注入（authoritative without the lexical gate）**：每条 commit 生成 `commitConfirmedItem` = 用户原话（含所选 option 措辞），decision framing 有增量信息时作前缀——直接并入 `decisions`，再过既有 `dedupeNear`（候选的忠实改写会被合并，不会双写）。注入项不经过任何 demote 路径。
2. **CommitGuard**（每条 commit，纯函数可单测）：
   - `topic` = decisionText + questionText 词集（各竞争方向共享的框架）；
   - `choiceNegated` = `negatedTokens(answer.text)`——新否定作用域分析（cue 后 ≤3 个实词；cue 集 no/not/never/without/…）；
   - `choicePositive` = 所选内容词集（answer text + optionLabel + optionDescription）减去 `choiceNegated`。
3. **判定规则**（对 requirements/constraints/decisions/acceptanceCriteria 的每条候选，任意 guard 命中即生效；commits 为空时整段跳过、行为与 v0.10 逐字节一致）：
   - `isCommitUnsupported`：话题锚定（≥1 covered token）∧ 与 `choicePositive` 零重叠 ∧ **无话题与否定词域之外的独立 grounding**（独立 grounding = 条目能用 topic/negated 之外的词锚定到 userContent——防止"共享一个话题词就把无关真实需求打出 confirmed"的误伤）→ 降级为 expertDefault，rationale = "Not supported by your committed decision on this topic …"。
   - `isCommitReversal`：unsupported 基础上再命中 `choiceNegated`（≥1）→ **直接丢弃**。理由：把反转的用户决定标成 "Prompter recommendation" 是洗白；用户的真实决定已由注入项在场，无信息损失。

**Authority layers 不变（Phase 5）**：workingTheory→prompterInterpretation、expertDefaults、executionStrategy、unresolved 的通路一行未动；decisionText 只作为 commit 条目的前缀出现，frontier/expert/research 内容不会因词汇相似被升格（有测试断言）。

## 4. AUQ-1.1 — Option Integrity Hardening（Part A）

CTO 决策落地：`sanitizeUserAnswerForQuestion`（strip-and-continue）**删除**，替换为验证门 `answerIntegrityProblem(answer, question)`：

- `kind:"option"`：`selectedOptionId` 必须存在、属于当前 question、唯一命中（含防重复 id）；
- `kind:"custom"`：不得携带 `selectedOptionId`（两形态严格不相交）。

任一违例 → `answer` reducer 拒绝进入 `updatingIntent`，走既有 retryable-error 哲学：`code: "invalid_answer"`、`operation: "none"`、`phaseToRetry: "waitingForUser"`，`pendingAnswer`/history/checkpoints 零变化，question 原样保留，Retry 后可直接重答。**无 silent strip、无 silent convert-to-custom。** 已持久化的旧 `pendingAnswer`（updateOk 路径）不做追溯校验——门在 `answer` 动作入口，与 AUQ-1 的入口哲学一致。

## 5. Phase 7/8 — 回归测试

`tests/compile-provenance.test.ts`（新增，23 tests）：

- **Prompt 协议**：commit 块字段齐全（含 custom answer 无 selectedOptionId）；legacy 无块。
- **AUQ-0 封死**：negated commitment vs lexical inversion → 候选条目在所有 normative 段与 expertDefaults 中消失，commit 条目在场，intent 权威 constraint 原样保留。
- **四类反例**：negation 反转（drop）、local/cloud（demote+rationale）、MVP/advanced（demote）、选 A 说 B（demote）。
- **不误伤**：所选内容的忠实改写保留为 user-confirmed；仅共享话题词但有独立 grounding 的无关需求保留；与 commit 无关条目不受影响。
- **Phase 6 显式拒绝**：custom commit "No, keep everything local." 的拒绝原话注入 decisions，被拒方向不进 confirmed——无需新类型系统；并有"未选项永不被自动写成拒绝"的断言。
- **Phase 8 Back/recompile**：完整 reducer 流 A→compile→Back→B→compile，prompt 与 reconcile 产物中 A 结构性消失。
- **Phase 9 legacy**：无 commit 字段 → 无 guard、无注入、P4 类词汇洞保持原样（additive migration，不补造 commits）；undefined history 行为不变。
- **Guard 单测**：negation 作用域、unsupported/reversal/豁免语义。

AUQ-1.1 回归（`tests/decision-commit.test.ts` 重写原 sanitize 两测 + 新增 6 测）：foreign id / 缺 id / custom 带 id / 重复 id 命中 → `invalid_answer` 拒绝 + 状态零污染 + retry 可重答；合法 option answer 照常通过。

既有 fixture 更新（AUQ-1.1 收紧使不带 id 的 option answer 会合法地被拒）：`clarify-reversible`（helper 改双参）、`engine-reducer`、`thread-pending-turn`、`mock-flow-e2e`、`web-research-flow`、`mock-llm` 的 option answer 全部补上真实 `selectedOptionId`。

## 6. Phase 6 — Explicit Rejection 结论（调查，未扩 scope）

**现有 commit 已足以安全表达显式拒绝**：用户自答的否定句（custom 或 option 的 answer text）经 (a) prompt commit 块原样上交并附"未选项≠拒绝"规则，(b) reconcile 注入原话进 decisions，(c) guard 用同一否定词域拦截反转方向。三条均不需新类型；typed rejection（rejected decision 实体/依赖图）记为下一阶段（见 CTO Brief #5）。**未选择的 options 不会被自动视为 rejected**——无任何代码路径生成此类条目，且有测试钉住。

## 7. Validation

| 项目 | 结果 |
|---|---|
| `npx tsc --noEmit` | 通过 |
| `npx vitest run` | **480 passed / 4 skipped**（35 文件；AUQ-1 基线 452 passed） |
| `npm run build`（next build） | 通过 |
| `npm run build:electron` | 通过 |

**AUQ-0 lexical contradiction fixture 状态：已封死（commit-backed 路径）。** 修复后的 reconcile 对 P4 反例（约束 `Do not upload study data` + 候选 `Upload study data to a public server`，且该决定已经 AUQ commit）输出：候选条目从 requirements/constraints/decisions/expertDefaults 全部消失，commit 注入条目与用户原约束在场。注意诚实边界：**pre-AUQ-1 的 legacy session（无 commit 字段）仍走原路径**，P4 词汇洞对其有意保留（Phase 9 additive migration，不补造 commits）——测试中有显式断言记录该行为。

## 8. Files Changed

| 文件 | 变更 |
|---|---|
| `src/lib/engine/reducer.ts` | 删 `sanitizeUserAnswerForQuestion`；增 `answerIntegrityProblem`；`answer` 门拒绝路径（`invalid_answer`） |
| `src/lib/llm/prompts/compilation.ts` | commit 块 + `COMMIT_AUTHORITY_RULES` + `COMPILATION_SYSTEM` hard rule |
| `src/lib/compiler/reconcile.ts` | `negatedTokens` / `buildCommitGuard` / `isCommitUnsupported` / `isCommitReversal` / `commitConfirmedItem` / `applyCommitGuards`；decisions 注入 |
| `src/lib/llm/operations.ts` | **零改动**（history 原本已传入 reconcile；commits 服务端派生） |
| `package.json` | 0.10.0 → 0.11.0 |
| `tests/compile-provenance.test.ts` | 新增（23 tests） |
| `tests/decision-commit.test.ts` 等 6 个既有测试文件 | AUQ-1.1 回归 + fixture 补 id |
