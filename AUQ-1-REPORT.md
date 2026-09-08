# Prompter AUQ-1 — First-Class Decision Commit

实施日期：2026-09-08（Asia/Shanghai）
仓库：`D:\Code\Prompter`，Branch：`main`
Starting commit：`2d25371e73dbe954b10a7978919da3883c7e54e9`（AUQ-0 审计所在 HEAD，v0.9.0）
Ending commit：见 git log（本轮提交，v0.10.0）

范围：在**不重写 Intent Core** 的前提下，为 `DecisionCandidate → Question → UserAnswer → committed state` 建立稳定的 decision identity 与提交边界。AUQ-0 Gap Map 中的 research provenance、compile semantic entailment、explicit rejection state、decision dependency graph、UI redesign 等均**不在本轮**（Scope Guard 遵守，见 §11）。

---

## 1. Final Decision Contract

一次用户选择现在携带并最终固化为以下机器可查身份链：

```text
DecisionCandidate.id (frontier，分析/更新产出)
  → question.addressesDecision   必须等于某个当前 frontier candidate id（questionOk 运行时强制）
  → answer.selectedOptionId      点击的 option id（hook 写入，reducer 校验归属）
  → AnswerRecord.commitId + decisionId + decisionText
                                 updateOk 成功后由 engine 写入 history —— 这是提交
  → committedDecisions(history)  随时可查询的提交记录（读模型）
```

### 数据结构（全部 additive）

| 类型/字段 | 变更 | 语义 |
|---|---|---|
| `UserAnswer.selectedOptionId?: string` | 新增 | 仅 `kind:"option"`；UI 点击时写入；reducer 在 `answer` 门校验必须属于当前 question 的 options，否则剥除；custom 永不虚构 |
| `AnswerRecord.commitId?: string` | 新增 | 每次提交的唯一身份（`crypto.randomUUID()`，带降级）；Back 后重答同一问题产生**新** commitId |
| `AnswerRecord.decisionId?: string` | 新增 | 该回答解决的 decision = `question.addressesDecision`（已经过 questionOk 校验） |
| `AnswerRecord.decisionText?: string` | 新增 | 提交时从**答前** frontier candidate 快照的 decision 文本；找不到则省略（never invent） |
| `DecisionCommit` + `decisionCommitSchema` | 新增读模型 | `{ commitId, decisionId, decisionText?, questionId, questionText, answer, committedAt }` |
| `committedDecisions(history)` | 新增选择器 | 投影 history 中带 commit 字段的记录；旧记录自然跳过，不补造 |

**存储位置不变**：history 仍是唯一 transcript，没有第二套 transcript 系统；`DecisionCommit` 是投影不是存储。**SessionState 形状不变**（零新 session 字段）。**LLM 协议 payload 形状不变**（updateIntent payload 仍只带 question+answer+state；decision identity 随现有字段自然可达）。

---

## 2. Question Binding Behavior（Phase 2）

`addressesDecision` 从"最好有"变为运行时强制的绑定，实现于 reducer 新纯函数 `questionBindingProblem(question, { understanding, reshufflingFrom })`，由 `questionOk` 调用。三条规则：

1. **结构**：2–5 个 options 且 **option id 唯一**（重复 id 会使 selectedOptionId 产生歧义）。违规 → 拒绝。
2. **绑定**：当当前 understanding 存在且 frontier 非空时，question **必须**有 `addressesDecision` 且该 id 必须在当前 frontier 中。缺失或指向不存在的 candidate → 拒绝，问题**永远不会展示给用户**。
3. **Reshuffle 目标锁定**：若本次 questionGenerating 是在替换一道**已有绑定**的问题（`reshufflingFrom.addressesDecision != null`），新题的 `addressesDecision` 必须与之相等。漂移 → 拒绝。

**拒绝的处理方式**沿用项目现有 invalid-question 哲学（与原 options-count 校验同一路径、同一 `invalid_question` code）：进入 `error` phase，`retryable: true`，`phaseToRetry: "questionGenerating"`，message 附带具体违规原因；`currentQuestion` 保持不变（reshuffle 场景下旧题保留），用户点 Retry 即重新生成。**没有新造任何 retry 系统。**

**兼容性**：理解状态为 null（legacy session）或 frontier 为空时跳过规则 2/3 —— 旧 session 的无绑定问题照常渲染；规则 3 只在原题有绑定时生效，无绑定的旧题重洗后仍要求新题绑定 live candidate（规则 2 兜底）。

提示词同步强化（`question-generation.ts`）：`addressesDecision` 标注 MANDATORY + "engine verifies and rejects"；reshuffle 规则标注 "engine enforces — a replacement whose addressesDecision differs is rejected outright"；option id 唯一性写入 hard rules。

---

## 3. UserAnswer / Option Identity（Phase 3）

- **Hook**（`useSessionMachine.selectOption`）：现在把点击的 `option.id` 作为 `selectedOptionId` 写入 UserAnswer。此前 option id 在入口即丢失（AUQ-0 F1 第一处身份损失），已修复。
- **Reducer `answer` 门**（新纯函数 `sanitizeUserAnswerForQuestion`）：
  - `kind:"option"` 且 `selectedOptionId ∈ 当前 question.options` → 保留；
  - id 不属于当前 question（外来的/陈旧的）→ **剥除** id，文本保留——绝不映射到预设 option；
  - `kind:"custom"` → 永不携带 id（即使恶意传入也剥除）。Something Else 不虚构 option id，自由文本不被强行归约为预设选项。

---

## 4. Commit Lifecycle（Phase 4）

```text
waitingForUser
  → answer        pendingAnswer 写入（含校验过的 selectedOptionId）→ updatingIntent
                  此刻没有任何提交：history 不变、checkpoint 不变、committedDecisions = []
  → llmFailed     error/retry 期间 pending 信息完整保留（selectedOptionId 不丢），
                  零提交 —— session 绝不会误认为用户的决定已生效
  → updateOk      engine 在此刻写入 commit：
                    commitId     = newCommitId()（engine 生成）
                    decisionId   = question.addressesDecision（questionOk 已验证）
                    decisionText = 答前 understanding.frontier 中该 candidate 的 decision 快照
                  record 追加进 history = 提交；同时照常生成答前 checkpoint
  → 下一轮        committedDecisions(history) 随时可回答：
                  Which decision was resolved? (decisionId/decisionText)
                  By which user answer? (answer + kind + text)
                  Which option was selected? (selectedOptionId)
                  Which question produced it? (questionId/questionText + committedAt)
```

**不可被模型篡改是结构性的**：updateIntent 的返回协议只含 `intent/understanding/gaps`，commit 三个字段全部由 reducer 从自身状态构造，LLM 没有任何通道写入或改写它们（有测试断言：即使模型返回的新 understanding 删除了该 candidate，commit 的 decisionId/decisionText 仍来自答前 frontier）。

---

## 5. Intent Update 收到 Decision Identity（Phase 5）

`buildIntentUpdatePrompt` 新增显式块，模型不再需要从 "The user selected …" 猜测：

```text
Decision being resolved by this answer (engine-verified, authoritative):
- decision id: d1 — "Which direction?"
- selected option: opt-2 — "Go B" (fixed; the engine recorded this selection)
```

custom 回答则标注 "custom free-form answer (no option was selected; do not map it onto any preset option)"。`INTENT_UPDATE_SYSTEM` 新增第一条 hard rule：当前回答是 engine-verified DECISION COMMIT、authoritative user evidence——模型可以据此自由重估 IntentState/UnderstandingState/GapAssessment，但**绝不**能改判它解决哪个 decision、交换/虚构所选 option。

---

## 6. Pending Q+A 兼容（Phase 6）

全部既有行为保留并验证通过（原有 13 个 reducer-driven pending-turn 测试 + Back/reshuffle 渲染测试全绿）：`currentQuestion + pendingAnswer` 仍作为单个可见 turn 在 updatingIntent 渲染一次；error/retry 不丢 Q+A；updateOk 后转正式 history；本轮新增——转正式 history 时 record 携带 `selectedOptionId + decisionId + commitId`，custom 照常。没有新建第二套 transcript。

---

## 7. Back Semantics（Phase 7）

Commit 存于 history，而 Back 恢复的正是答前 history，因此 turn-level Back 与 Decision Commit **自动一致**，无需新增撤销机制：

- Q1 committed → Q2 → Back：checkpoint 恢复答前 history，Q1 的 commit 被截断出 active state——`committedDecisions` 不再包含它，commitId 在整个 restored state 的 JSON 中不出现。
- 替代回答成功 → 正常 updateOk 产生**新 commit**（新 commitId、同一 decisionId）。
- 被撤销的 commit 不进入后续 active prompt：restore 后的 history 为空，用该 state 构造的 update prompt 中已丢弃的回答文本与历史记录均不出现（恢复的原题 options 文本合法重现——那是重新出题，不是旧 commit 残留）。
- 仍未实现任意 decision graph undo（明确不在本轮范围）。

---

## 8. Files Changed

| 文件 | 变更 |
|---|---|
| `src/lib/schemas.ts` | `UserAnswer.selectedOptionId`；`AnswerRecord.commitId/decisionId/decisionText`；`DecisionCommit` + `decisionCommitSchema` + `committedDecisions()` |
| `src/lib/engine/reducer.ts` | `questionBindingProblem()`、`sanitizeUserAnswerForQuestion()`、`newCommitId()`；`questionOk` 绑定校验；`answer` sanitize；`updateOk` 写入 commit record；`AnswerRecord` import |
| `src/hooks/useSessionMachine.ts` | `selectOption` 保留 `option.id` |
| `src/lib/llm/prompts/question-generation.ts` | 绑定必填/引擎强制/reshuffle 锁定/option id 唯一 的 hard rules |
| `src/lib/llm/prompts/intent-update.ts` | "Decision being resolved" 显式块；authoritative-commit system rule |
| `tests/decision-commit.test.ts` | **新增**，23 个回归测试 |
| `tests/clarify-reversible.test.ts` | fixture：`makeQuestion` 增加 `addressesDecision:"d1"`（反映新契约） |
| `tests/thread-pending-turn.test.ts` | 同上 |
| `tests/workbench-render.test.ts` | fixture `question` 增加 `addressesDecision:"d1"` |
| `tests/engine-reducer.test.ts` | 同上 |
| `package.json` | 版本 0.9.0 → 0.10.0 |

未触碰：IntentState/UnderstandingState 结构、decisionFrontier、checkpoints/Back 机制本身、Search Layer、compile/reconcile/render、persistence 版本、mock 语义（mock 天然绑定 frontier[0]，天然合规）。

---

## 9. Tests Added / Updated

**新增 `tests/decision-commit.test.ts`（23 tests）**，按任务要求的矩阵：

- **Identity**：绑定 live candidate 接受；无绑定拒绝（message: "no addressesDecision binding"）；不存在的 target 拒绝（"not in the current decision frontier"）；重复 option id 拒绝；selectedOptionId 从点击保留到 pending、跨 llmFailed+retry 不丢；外来 id 剥除；custom 永不携带 id；legacy 无 frontier 时无绑定问题照常接受。
- **Commit lifecycle**：waiting → answer（零提交断言：history/checkpoint/committedDecisions 全空）→ updateOk → committed（commitId/decisionId/decisionText/selectedOptionId/questionId 全断言 + `committedDecisions` 投影断言）；update 失败期间零提交、retry 后恰好提交一次；模型新 understanding 删除 candidate 时快照仍来自答前 frontier；custom 提交保留 decision 身份且无 option id。
- **Reshuffle**：同 target 换措辞/换 options/换推荐 → 接受且身份不变；漂移到另一 frontier 决策 → 拒绝（"reshuffle changed the decision target"），旧题保留供 retry；无绑定旧题的替换必须绑定 live candidate。
- **Back**：commit 从 active state 撤销（history 截断 + commitId 从 state JSON 消失）；替代回答产生新 commitId/同一 decisionId；被撤销 commit 不进入后续 update prompt（历史区为 "(none)"、回答文本缺席）。
- **Prompt protocol**：option 回答显式含 "decision id: d1" 与 "selected option: opt-2"；custom 标注 free-form 无 option；system prompt 含权威规则。
- **Persistence**：pre-AUQ-1 记录加载不变且不被补造成 commit；新记录经 `answerRecordSchema` round-trip。

**更新的既有 fixture（4 文件）**：仅为 `questionOk` 的问题补上其 understanding frontier 中已存在的 `d1` 绑定——fixtures 现在反映新契约；断言本体未改。

---

## 10. Full Validation Results

| 检查 | 结果 |
|---|---|
| `npx tsc --noEmit` | ✅ 0 errors |
| `npx vitest run` | ✅ **452 passed / 4 skipped**（4 skipped 为 env-guard 后的 live 测试；34 files：31 passed / 3 skipped）。基线 399 passed → 452 = +23 新增，既有测试 0 失败（30 个既有文件全绿） |
| `npx next build` | ✅ 成功 |
| `npm run build:electron` | ✅ 成功 |

未运行真实 LLM / 真实 Search（无 API key 场景不变）；`intent-core-vnext`、`clarify-reversible`、`thread-pending-turn`、`web-research-flow`、`compiler`、`mock-flow-e2e` 等既有回归全部通过。

---

## 11. Known Remaining AUQ Gaps（Scope Guard 内，未在本轮解决）

来自 AUQ-0 Gap Map，按原样保留：

1. **Research provenance 不直达 compile/update**（HIGH）：researchEvidence 仍只在首次分析消化。
2. **Compile semantic entailment / 逐条来源**（FOUNDATIONAL）：`isTraceable` 仍是词汇重叠启发式；本轮 commit 记录为未来的逐条 provenance 提供了机器可读底座（history 现携带结构化 decision 身份），但 compile 尚未消费它。
3. **Explicit rejection state**（HIGH）：拒绝仍只是自然语言/模型维护字符串；未选项不算拒绝的边界未变。
4. **Decision dependency / invalidation graph**（FOUNDATIONAL）：Back 仍是 turn-level 截断，不是 decision 级选择性失效。
5. **Intent fidelity 全量替换**（HIGH）：updateIntent 仍是 LLM 全量重估；现在它收到权威 commit 并被规则约束，但没有机器逐条校验其输出忠实性。
6. **Frontier 语义质量 / 重复低价值提问**（MEDIUM）：stall breaker 仍可被文本重写重置。
7. **UI 未展示 commit 身份**：DecisionLog/history 渲染未显示 decision/option id（本轮按 Scope Guard 不做 UI redesign；数据已就绪）。

**下一步建议**（非本轮承诺）：compile/reconcile 消费 `committedDecisions()` 是最小杠杆点——user-confirmed 章节的逐条 provenance 可直接从 commit 记录导出，同时为 explicit rejection state 提供落点。

---

## CTO Brief

1. **Choice 现在是否已经是 first-class committed decision？** 是。每次 option/custom 提交在 updateOk 后固化为带 `commitId + decisionId + decisionText + selectedOptionId` 的 history 记录，经 `committedDecisions()` 机器可查询；提交与身份全部由 engine 写入，LLM 无通道改写。
2. **Decision identity 是否从 frontier → question → answer → commit 连续？** 是。`candidate.id → addressesDecision`（questionOk 运行时强制 ∈ 当前 frontier）、`→ selectedOptionId`（answer 门校验归属）、`→ commit`（updateOk 从已验证绑定构造），全链无猜测、无身份丢失；旧数据路径自然降级不补造。
3. **Reshuffle 是否已经无法改变 decision target？** 是。漂移替换在 questionOk 被 runtime 拒绝（retryable invalid_question，旧题保留，问题永不展示），不再依赖 prompt 自觉；措辞/options/推荐/描述仍可自由变化。
4. **Back 是否正确撤销 commit？** 是。checkpoint 恢复答前 history 即截断 commit——`committedDecisions` 复位、commitId 不在 active state、不进入后续 prompt；替代回答产生新 commitId 的新 commit。
5. **下一步最大的 AUQ gap？** **Compile provenance 消费 commit 记录**：让 compile/reconcile 直接读取 `committedDecisions()`，把 user-confirmed 章节的逐条来源从词汇启发式升级为机器事实，并顺势给 explicit rejection 一个有类型落点。这是当前单位改动撬动最大 Gap Map 项的一步。
