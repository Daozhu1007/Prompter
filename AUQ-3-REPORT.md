# Prompter AUQ-3 — Ask Only What Matters

实施日期：2026-09-08（Asia/Shanghai）
仓库：`D:\Code\Prompter`，Branch：`main`
Starting commit：`2f91796`（AUQ-2 所在 HEAD，v0.11.0）
Ending commit：见 git log（本轮提交，v0.12.0）

范围：本轮只回答一个问题——**Prompter 有没有问对人、问对事、在对的时间问？** 落地了三件事：① 把 ASK / INFER / RETRIEVE / IGNORE 四路由正式定义为 Prompter 的 **AUQ Ask Policy**（单一来源，组合进全部三个相关 prompt）；② 引擎新增 **no-re-ask 守卫**——已 commit 的 decisionId 从每一个落地 frontier 中被确定性剥离，已回答的决定在任何模型行为下都无法重新进入提问循环；③ 建成 **AUQ Quality Eval**（gold set A–H + Phase-5 严格回归场景 + 确定性引擎 runner + 五项产品级指标）。Scope Guard 内排除的 sourceCommitIds、provenance DAG、语义蕴含引擎、decision DAG、full rejection state machine、UI redesign、Search/Research lifecycle 重做均**未做**（其中 research 中途重触发调查结论记为 AUQ-4，见 §6）。

---

## CTO Brief（五问直答）

**1. Prompter 现在是否能明确区分 Ask / Infer / Retrieve / Ignore？**
是，且是正式定义而非 prompt 措辞习惯。`src/lib/llm/prompts/ask-policy.ts` 是唯一权威文本（ASK 五条件缺一不可 / INFER 折入 workingTheory / RETRIEVE 走 researchNeed / IGNORE 什么都不产出；核心原则 **Unknown ≠ Ask** + 完整禁入清单），被 `INTENT_ANALYSIS_SYSTEM`、`INTENT_UPDATE_SYSTEM` 原文组合，`QUESTION_GENERATION_SYSTEM` 携带其选择面约束（impact ladder 只是指导不是固定顺序、不许预排问卷）。三处 prompt 由同一模块拼装，不会出现三种口径。静态契约有 16 个测试钉住（`tests/auq-ask-policy.test.ts`）。

**2. decisionFrontier 是否已经只包含真正需要人决策的事情？**
语义层：是——analysis/update prompt 明确重定义 frontier 为“genuinely warrant the USER's personal decision”，不再是“还有什么不知道”；用户已在原文/IntentState/已答问题中给出的信息一律视为 ANSWERED；客观事实被显式路由到 RETRIEVE（“RETRIEVE, do not ASK … Users decide preferences; research retrieves facts”）。契约层：每个 candidate 新增 additive 字段 `userMustDecideBecause`，必须回答“为什么 Prompter 无法合理 infer/retrieve/defer”——回答不了就不该进 frontier（wire 可选、prompt 必填，向后兼容）。工程层：引擎能确定性保证的另一半（answered 不回流）由 no-re-ask 守卫承担。“模型是否真的只放人决策进 frontier”属语义行为，本轮用 gold set + gated live smoke 承接，结论见 #4。

**3. 已经回答的问题是否会被重新询问？**
分两层。**Commit 过的决定：引擎级封死。** AUQ-1 的 binding 使 decisionId 机器可验证；现在 `analysisOk`/`updateOk` 落地的每一个 frontier 都先经 `stripCommittedFrontierCandidates` 剥离全部 committed decisionId（含本轮刚解析的那个），模型再怎么重发也无法复活成问题；Back/revision 合法回归——截断使 commit 记录消失，strip 集实时重算，被撤销的决定可以重新问。**原文/IntentState 声明的决定：prompt 级封死。** 这类信息没有机器身份，引擎不做词汇匹配（明确拒绝 text-similarity 去重），由三处 prompt 的“already provided = ANSWERED”规则承担，并有 gold case P5（local-only desktop / No cloud / MVP extremely simple 场景）与 G（已 commit 仍被模型错误重发 → 0 提问）双重回归。诚实边界：换一个**全新 id** 复述已答话题可通过引擎 strip（by design，身份制不猜语义）——拦截它靠 prompt 的“ANSWERED means ASKED NEVER AGAIN … express it as a NEW candidate”，其真实模型表现为 Unknown（#5）。

**4. AUQ Quality Eval 的核心结果如何？**
确定性引擎层 9/9 全过（A–H + P5，`tests/auq-eval.test.ts`，19 tests）：Unnecessary Ask Rate **0**、Missed Critical Decision Rate **0**、Re-ask Rate **0**、Frontier Relevance **1.000**、Ask Count 均值 **0.67**/intent（9 案例 6 次提问；A/C/D/E/G/P5 六个案例 0 提问，B 3 次、F 2 次、H 恰 1 次——答完第一问后 dependent 问题消失）。D 验证了 RETRIEVE 通路：research pass 恰好触发一次，用户未被要求猜任何事实。G 验证了 buggy 模型重发 committed id 时引擎剥离、0 提问、compile。**真实模型语义层：Unknown。** 本环境无任何合法 provider key（env 无 ANTHROPIC/OPENAI 等），已按仓库既有 live 模式建好 `tests/auq-eval-live.test.ts`（`PROMPTER_LIVE_LLM=1` + `.live-config.tmp.json`，默认 A/B/F 三例控成本），跑一次即产出 `.auq-live-eval-results.md`（provider/model/case/frontier/question/result 全记录）。

**5. 当前影响“Prompter 懂不懂我”最大的剩余 AUQ gap 是什么？**
**真实模型语义验证为零。** 本轮把政策的“机器可保证”部分全部做完并封死，但“模型会不会真的把可 infer 的事拿去问、会不会把客观事实当偏好问”完全依赖 prompt 契约 + 模型能力，尚未有一次真实测量——live eval 已就绪，是下一步最高杠杆动作（一次运行即可把 Unknown 变成已知）。两个次级 gap：① **AUQ-4 / Research 中途重触发**：用户回答后暴露的新客观事实未知，当前无法再触发 research（一次性 researchStatus 循环守卫），调查结论是改动横跨 reducer/effect/UI 三层、不满足“小而安全”，未实现（§6）；② **语义级 reopen**：换新 id 复述已答决定可绕过身份制 strip（#3 诚实边界），若 live 验证发现高频出现，才值得考虑超越身份匹配的机制（本轮明确不做）。

---

## 1. Phase 1 — Preserve the Existing Core

复核实测，以下体系本轮零重写，仅 additive 增强：IntentState / UnderstandingState / decisionFrontier / Decision Commit / reducer / question binding / Reshuffle target locking / Back+checkpoint / Pending Q+A / ResearchNeed+Search layer / Compiler commit authority（AUQ-2 的 reconcile commit guard 一行未动）。明确未实现：sourceCommitIds、generic provenance DAG、semantic entailment engine、decision dependency graph、full rejection state machine——调查中未发现它们是 Ask Policy 的硬 blocker，记录在案不实现。

## 2. Phase 2/3 — AUQ Ask Policy + Human-Decision-Only Frontier

- **单一政策来源**：`AUQ_ASK_POLICY`（`src/lib/llm/prompts/ask-policy.ts`）。ASK 判据为五条件合取（material change ∧ 不可高置信推断 ∧ 非可检索客观事实 ∧ 无低风险默认 ∧ 本质需要用户偏好/价值/授权/取舍）；INFER/RETRIEVE/IGNORE 各有确定性去向；`Unknown ≠ Ask` + 七类禁入清单（实现细节、可默认技术选型、事实查询、下游可决细节、为完整而填的字段、用户已给信息、低影响审美——除非任务本身就是设计该细节）。
- **frontier 重定义**（analysis prompt）：“at most five open decisions that genuinely warrant the USER's personal decision. It does NOT mean 'everything Prompter does not yet know'”；“decisions the user already stated … are ANSWERED and must never appear as candidates”；输入已 execution-ready 时必须返回空 frontier（保留既有规则）。
- **update prompt** 新增：全局按政策重算 frontier；“ANSWERED means ASKED NEVER AGAIN”（commit/原文/IntentState 三来源）；重开已答决定必须用**新 id**（引擎丢弃 committed id）；“Dissolve dead candidates——本轮删掉，而不是留着以后问”。
- **RETRIEVE 规则**（analysis prompt researchNeed 段）：“RETRIEVE, do not ASK: an unknown that is an external objective fact … NEVER in decisionFrontier. Users decide preferences; research retrieves facts.”——本轮核心红线（客观事实不得当偏好问）由此承担。

## 3. Phase 4 — No Orphan Decisions（additive contract）

`DecisionCandidate` 新增 `userMustDecideBecause`（wire `nullish` / app `optional` / normalize 保留或 undefined，绝不编造）：

- 语义要求：三处 prompt 均要求每个 candidate 回答 “Why can Prompter not reasonably infer, retrieve, or defer this?”，question prompt 还要求问题 framing 体现该理由（不改 schema、不改 UI）。
- 不机械扩字段：没有 impact 枚举、没有 OpenIssue 通用系统；workingTheory / researchNeed / decisionFrontier 三件套继续承载 INFER / RETRIEVE / ASK，IGNORE = 不产出 frontier。
- 既有 fixtures/mock 零破坏（字段可省略），16 个 schema/prompt 契约测试钉住。

## 4. Phase 5 — Already Answered Means Do Not Ask Again（引擎守卫）

`src/lib/engine/reducer.ts`：

- `collectCommittedDecisionIds(history, alsoResolved)`：从 active history 的 commit 记录派生已答 decisionId 集合（AUQ-2 的 `committedDecisions` 复用），并并入“本轮刚解析”的 `currentQuestion.addressesDecision`。
- `stripCommittedFrontierCandidates(understanding, ids)`：命中即剥离；无剥离时返回原对象（零重分配）。
- 接线：`analysisOk` 与 `updateOk` 落地的 understanding 一律先 strip 再参与 delta/stall 判定、ask/compile 决定与持久化——引擎“接受”的状态即干净状态。
- **身份制而非文本相似**（符合“不要仅靠 question text 字符串去重”）：join 键是 AUQ-1 的机器验证 binding，不是任何字符串匹配。
- **Back 语义保持**：截断使 commit 记录从派生源消失，strip 集实时重算，被撤销的决定合法回到可问状态（有专门回归测试）。
- **附带行为改善（有意）**：旧路径下模型若永远重发已答 candidate，要等 stall breaker 两轮才强制 compile；现在第一轮即被剥离 → frontier 空 → 立即 compile，无幽灵提问。stall breaker 的职责相应收缩到 legacy（无 understanding/no binding）会话——`no-delta streak` 测试 fixture 已随之迁移到其语义真正存在的路径，并有注释说明。
- 严格回归场景：gold case P5（原文明确 local-only / No cloud / simple MVP，banned topics 覆盖 Local-or-cloud / Desktop-or-web / Simple-or-rich 三连问，期望 0 问）+ G（in-session commit 被错误重发 → 0 问）。

## 5. Phase 7 — Question Value / Frontier Priority

question prompt：选“答案最能改变 objective interpretation / downstream artifact”的 candidate；impact ladder（goal/scope → target user/outcome → major behavior/trade-off → success criteria → implementation preference → cosmetic）**只作为由当前任务 whyItMatters 判断的指导**，明文禁止固定全局顺序；明文禁止预排问卷（“Ask the single highest-impact decision now”）。analysis/update prompt 要求 frontier 按 expected impact 排序，runner 据此让引擎层断言 F 的第一问必是 deployment-model（架构级分叉先于 scope）。

## 6. Phase 6 — Retrieve Before Ask（调查结论）

- 主问题答案：**客观事实未知不进 decisionFrontier**——由 analysis prompt 的 RETRIEVE 规则 + researchNeed 通道承担（现有 ResearchNeed 足以表达“需要搜索 → 不问用户”，故强化而非新造）。
- “回答用户后才暴露新的事实未知，能否小改动重触发 research？”——**调查结论：否。** 现有 v0.8 research lifecycle 是刻意的单次设计（`researchStatus` 循环守卫使二过 analysis/retry/Back/reload 永不再搜）；中途重触发需要：updateOk 结果携带新的 researchNeed 语义（update prompt/wire 已有字段但 prompt 从不要求）、reducer 新增 updatingIntent→researching 迁移路径 + 新循环守卫、effect 层新的 search 派发点、UI 状态暴露。横跨四处的 lifecycle 改动不满足“确实小而安全”。**记录为 AUQ-4 / Research integration，不扩大本轮范围。** 本轮保证的底线已达成：任何情况下客观事实都不会被当作用户偏好去 Ask。

## 7. Phase 8/9 — AUQ Quality Eval + Product Metrics

`src/lib/eval/auq-eval.ts` + `tests/auq-eval.test.ts`：

- **Gold set**（coding-agent vertical，9 案例）：A already-clear（完整输入，0–1 问）/ B genuinely-vague（“AI tool for students”，2–3 问）/ C inferable（Chrome-only 扩展，0 问）/ D objective-fact（Notion API 能力 → RETRIEVE，0 问 + research 必跑）/ E low-impact-detail（“你挑合理的内部实现”，0 问）/ F high-impact-preference（finance tracker 未说 local vs cloud，1–3 问且最大分叉先问）/ G previously-committed（buggy 模型重发 → 0 问）/ H choice-changes-frontier（答完野心问题平台问题消失，恰 1 问）/ P5 stated-in-input（AUQ-3 Phase-5 严格回归场景，0 问）。每案例含 legitimateAskIds（身份制）/ bannedAskTopics（文本制，任何 id 下都不得出现）/ verdict 与期望问数。
- **确定性 runner**：直接驱动真实 `sessionReducer`（start → analysisOk →（researching）→ questionGenerating → answer → updateOk → … → compiling），runner 扮演 question module 且只绑定**引擎清洗后** frontier 的首个 candidate——因此任何违规都归因于引擎而非 harness。G 刻意使用 buggy 脚本验证守卫。
- **五项指标**（deterministic fixture + evaluation report，无统计平台）：Unnecessary Ask Rate 0 / Missed Critical Decision Rate 0 / Re-ask Rate 0 / Ask Count 均值 0.67 / Frontier Relevance 1.000。报告表由 `renderAuqEvalReport` 生成并在 CI 输出可见。

## 8. Phase 10 — Real Model Boundary

本环境无任何合法 provider 配置（env 无 provider key；BYOK 配置存于 app localStorage，测试不可达）。按仓库既有 live 模式新建 `tests/auq-eval-live.test.ts`：`PROMPTER_LIVE_LLM=1` + `.live-config.tmp.json`（与 llm-live-restart-policy 同契约），默认仅 A/B/F 三例（`PROMPTER_LLM_CASES` 可选），对每例记录 provider / model / case / frontier（含 userMustDecideBecause 是否 emitted）/ question / 政策判定，写 `.auq-live-eval-results.md`。**当前状态：真实模型语义表现 = Unknown**，确定性层不做任何假装验证。

## 9. Validation

| 项目 | 结果 |
|---|---|
| `npx tsc --noEmit` | 通过 |
| `npx vitest run` | **524 passed / 5 skipped**（39 文件；AUQ-2 基线 480 passed / 4 skipped；新增 44 tests + 1 个 gated live 文件） |
| `npm run build`（next build） | 通过 |
| `npm run build:electron` | 通过 |

四道既有保护全部保持：Decision Commit（commit 测试原样通过）、Compile Authority（AUQ-2 的 23 个 provenance 测试原样通过）、Reshuffle target locking、Back/Pending Q+A（fixture 演进后全绿）、Search、Legacy sessions、Deliverable。

**Fixture 演进说明（行为变更的测试面）**：`clarify-reversible` / `thread-pending-turn` / `engine-reducer`（1 例）/ `compile-provenance`（1 例）中 11 处 scripted update 原本**重发已答 decisionId** 来让循环继续——这正是 AUQ-3 封死的行为。fixtures 统一演进为政策正确模型：每个 update 贡献 fresh candidate（d2/d3），对应 question 绑定之；`no-delta streak` 一例迁移到 legacy gap 路径（该语义现在真正存在之处），均有注释。mock provider 零改动（其语义中立设计不变，本来就是一问即 compile）。

## 10. Files Changed

| 文件 | 变更 |
|---|---|
| `src/lib/llm/prompts/ask-policy.ts` | **新增**：AUQ Ask Policy 单一权威文本 |
| `src/lib/schemas.ts` | `DecisionCandidate` + `userMustDecideBecause`（wire nullish / app optional / normalize） |
| `src/lib/llm/prompts/intent-analysis.ts` | frontier 重定义（human-decision-only）+ 政策组合 + RETRIEVE-not-ASK 规则 |
| `src/lib/llm/prompts/intent-update.ts` | 政策组合 + ANSWERED-means-ASKED-NEVER-AGAIN + fresh-id-on-reopen + dissolve-dead-candidates |
| `src/lib/llm/prompts/question-generation.ts` | impact-first 选择（ladder 仅指导）+ 禁 re-ask/禁 orphan/禁预排问卷 + framing 规则 |
| `src/lib/engine/reducer.ts` | `collectCommittedDecisionIds` / `stripCommittedFrontierCandidates`；analysisOk / updateOk 接线；头部不变量注释 |
| `src/lib/eval/auq-eval.ts` | **新增**：gold cases A–H + P5、脚本模型、确定性引擎 runner、五项指标、报告渲染 |
| `tests/auq-ask-policy.test.ts` | **新增**（16 tests）：政策/三 prompt 契约 + 字段 additive 行为 |
| `tests/auq-frontier-integrity.test.ts` | **新增**（9 tests）：strip 单元、re-emit 两形态、restored-session、Back 合法回归、identity 边界 |
| `tests/auq-eval.test.ts` | **新增**（19 tests）：gold 套件逐案例断言 + 指标 + 报告 |
| `tests/auq-eval-live.test.ts` | **新增**（gated，manual）：真实模型 smoke + 结果报告落盘 |
| `tests/clarify-reversible.test.ts` 等 4 个既有文件 | fixture 演进（见 §9），断言语义不变 |
| `package.json` | 0.11.0 → 0.12.0 |
