# Prompter AUQ-0 — Read-only Architecture Audit

审计日期：2026-09-08（Asia/Shanghai）  
仓库：`D:\Code\Prompter`  
Branch：`main`  
HEAD：`2d25371e73dbe954b10a7978919da3883c7e54e9`  
开始审计时：working tree clean，`git status --porcelain=v1` 无输出。  
范围：当前 checkout 的实际实现；只读检查源码、现有测试和调用链，并在内存中调用现有纯逻辑及 mock。唯一新增文件为本报告；未修改代码、提示词、schema、UI、测试或配置。

证据标记：

- **Confirmed by code（C）**：从当前源码的定义和真实调用关系确认；内存核验结果另行注明。
- **Strong inference（I）**：由已确认的约束缺口推导出的风险或架构判断，不代表线上已经发生。
- **Unknown（U）**：本轮没有真实模型运行或生产数据，无法判断实际发生率、语义质量和用户体验效果。

本文的 `E01` 等编号指向第 2 节的源码证据索引，包含文件、函数/组件、行段和调用关系。行号均以以上 HEAD 为准；链接定位行段起点。

## 1. Executive Summary

**Prompter 已经是一个有独立意图状态、暂定理解、提问门控和编译阶段的系统；但尚未形成以一等 Decision State 为中心、可验证决策身份和来源的完整 AUQ Core。** 不能把它降格为“LLM 对话 + 选项 UI”，也不能因为代码命名为 Intent Compiler 就认定 Type D 已完成。[C：E01–E06、E11；I：架构分类]

最关键的事实：

1. **Intent State 确实存在。** `IntentState` 有 goal、requirements、constraints、preferences、decisions、unresolvedQuestions 等；`UnderstandingState` 单独保存 workingTheory 和 decisionFrontier。二者均进入 SessionState、持久化和后续请求，不是 conversation history 的别名。[C：E01、E02、E03、E06、E13]
2. **Question/Option/Answer 都有 schema，但完整 Decision State 不存在。** 候选决策有 `id`，问题有可选 `addressesDecision`；回答只有 `kind/text/optionLabel/optionDescription`，不保存被点击选项的 `id`。提交历史只保留 questionId、questionText、answer、answeredAt，缺少 decisionId、selectedOptionId、resolved/rejected/delegated 等生命周期。`IntentState.decisions` 是字符串数组。[C：E01–E03、E07]
3. **Answer 会触发结构化状态变化。** `updateIntent` 用全量证据让模型返回完整新 IntentState、UnderstandingState、GapAssessment；`updateOk` 替换状态并提交历史。它既不是“只 append 文本”，也不是代码按 decisionId 执行有类型的决策 mutation。[C：E05、E06、E10]
4. **何时继续问由确定性 reducer 决定，但判断所依赖的 frontier 由 LLM 生成。** 新路径优先检查 decisionFrontier 是否为空，并有 question cap、stall breaker、手动 Done；没有独立的问答价值计算或 decision 依赖图。[C：E04、E08、E09]
5. **Back 和 Pending Q+A 有实质实现。** Back 恢复回答前语义 checkpoint 并截断 history；pending 回答与 currentQuestion 保留到 updateOk，错误/重试不会把问题从数据中吃掉。但这不是 decision 级撤销和依赖重算，也不是完整 session 的逐字段回滚。[C：E03、E05、E12]
6. **来源区分已经有基础，保证仍不完整。** 编译分别接收原始需求、结构化意图、暂定理解、历史和用户材料 notes，并进行 reconcile；但 researchEvidence 未直接传入 question/update/compile，明确拒绝没有单独状态，traceability guard 只是词汇重叠启发式。[C：E06、E10、E11、E14；内存核验 P4/P6]

本报告采用自定义分类：**Stateful Intent Clarifier（接近 Type C，记为 C−）**。它拥有部分 Type D 的结构，但欠缺 Type C/D 所要求的一等决策闭环。分类依据详见第 8 节；不包含实施计划。

## 2. Current AUQ Architecture

### 2.1 Repository reconnaissance

版本信息来自 `git branch --show-current`、`git rev-parse HEAD`、`git status --porcelain=v1`；`package.json` 标记版本 0.9.0。检索仓库及 `D:\`、`D:\Code` 中适用的 AGENTS.md，未发现额外仓库指令。

```text
src/app/page.tsx                 页面入口
src/app/api/llm/                 JSON / SSE 请求入口
src/components/                 输入、问题、历史、理解、最终产物 UI
src/hooks/useSessionMachine.ts   客户端状态机与副作用编排
src/lib/schemas.ts, types.ts     运行时 schemas、类型和初始状态
src/lib/engine/reducer.ts        状态转换、提问终止、checkpoint
src/lib/llm/                     四个 LLM 操作、传输、输出修复、mock
src/lib/llm/prompts/             analysis / question / update / compile 提示词
src/lib/compiler/               artifact reconcile 与 Markdown render
src/lib/search/                 Prompter 自己执行的 Search Layer
src/lib/sources/                链接读取、材料 notes、图片 IndexedDB
src/lib/persistence/             多 session localStorage
src/lib/harness/, desktop/       产物交给下游 Agent 的适配层
electron/                       桌面宿主和执行桥
tests/                          reducer、协议、回退、pending、编译、research 等测试
docs/                           历史设计/验收文档，不作为当前行为的替代证据
```

目录还包含依赖和已有构建输出 `node_modules/`、`.next/`、`dist-electron/`。审计以 `src/`、相关 `electron/` 调用和现有测试为准，不用构建副本推断当前架构。

### 2.2 源码证据索引

|编号|文件、symbol、行段|实际责任和调用关系|
|---|---|---|
|E01|[schemas.ts](D:/Code/Prompter/src/lib/schemas.ts:21) — `intentSchema`, `understandingStateSchema`, `decisionCandidateSchema`, `gapAssessmentSchema`；21–179|定义独立 intent、暂定理解、候选决策和兼容性 gaps；被操作协议、session 和 reducer 使用。|
|E02|[schemas.ts](D:/Code/Prompter/src/lib/schemas.ts:186) — `clarificationQuestionSchema`, `wireClarificationQuestionSchema`, `normalizeClarificationQuestion`；186–244|规定 question/option 形状、2–5 wire options 和可选 addressesDecision；校验推荐引用但不校验决策引用。|
|E03|[schemas.ts](D:/Code/Prompter/src/lib/schemas.ts:468) — `userAnswerSchema`, `answerRecordSchema`, `clarificationCheckpointSchema`, `sessionSchema`；468–586|定义 pending/history/checkpoint/session 持久化边界。|
|E04|[reducer.ts](D:/Code/Prompter/src/lib/engine/reducer.ts:111) — `decideNextAfterGaps`, `decideNextAfterUnderstanding`, `intentHasDelta`, `understandingHasDelta`, `decideNextAfterUpdate`；111–269|消费 LLM 状态执行 ask/compile、cap 和 stall 判断。|
|E05|[reducer.ts](D:/Code/Prompter/src/lib/engine/reducer.ts:311) — `sessionReducer`；311–574|start → analysisOk → questionOk → answer → updateOk → compileOk；另含 research、back、reshuffle、finish、retry。|
|E06|[useSessionMachine.ts](D:/Code/Prompter/src/hooks/useSessionMachine.ts:215) — `useSessionMachine` effect；215–496|按 phase 调用 research 或 `callLlmStream`；构造四种真实 payload，消费结果 dispatch 回 reducer。|
|E07|[useSessionMachine.ts](D:/Code/Prompter/src/hooks/useSessionMachine.ts:602) — `actions.selectOption`, `submitCustom`, `back`, `reshuffle`, `finish`；602–627|UI option 对象转换为 UserAnswer；不保留 option.id；动作进入 reducer。|
|E08|[intent-analysis.ts](D:/Code/Prompter/src/lib/llm/prompts/intent-analysis.ts:8) — `INTENT_ANALYSIS_SYSTEM`, `buildIntentAnalysisPrompt`；8–109|规定规范性意图、暂定理解、高价值 frontier、ResearchNeed；原始材料与 webEvidence 进入分析。|
|E09|[question-generation.ts](D:/Code/Prompter/src/lib/llm/prompts/question-generation.ts:3) — `QUESTION_GENERATION_SYSTEM`, `buildQuestionGenerationPrompt`；3–53|LLM 选择 frontier 中问题并生成选项；Reshuffle 传入上一问题，保持 target 仅是 prompt 要求。|
|E10|[intent-update.ts](D:/Code/Prompter/src/lib/llm/prompts/intent-update.ts:6) — `INTENT_UPDATE_SYSTEM`, `buildIntentUpdatePrompt`；6–59|完整 prior history + 当前 question + 当前 answer；本轮 answer 被表述成自然语言；要求全量替换三份语义状态。|
|E11|[operations.ts](D:/Code/Prompter/src/lib/llm/operations.ts:138) — `systemPromptFor`, `buildOperationPrompt`, `wireSchemaFor`, `finalizeOperationResult`, `runRealOperation`；138–286|操作映射到 prompts/schemas；analysis/update 规范化后直接返回，compile 额外调用 reconcileArtifact。|
|E12|[ThreadView.tsx](D:/Code/Prompter/src/components/ThreadView.tsx:135) — `ThreadView`；135–203；[DecisionLog.tsx](D:/Code/Prompter/src/components/DecisionLog.tsx:9) — `DecisionLog`, `PendingLogTurn`；9–55|history 与 pending 分开显示；等待用户时显示 ClarificationView；pending 随 updateOk 变为正式历史。|
|E13|[useSessionMachine.ts](D:/Code/Prompter/src/hooks/useSessionMachine.ts:190) — persistence effects；190–213、545–556；[storage.ts](D:/Code/Prompter/src/lib/persistence/storage.ts:38) — `upsertSession`, `loadSessionsStore`, `saveSessionsStore`；38–53、126–203|客户端每次状态变化保存整个 SessionState；恢复经 `prepareRestore` 重新进入中断阶段。|
|E14|[compilation.ts](D:/Code/Prompter/src/lib/llm/prompts/compilation.ts:3) — `COMPILATION_SYSTEM`, `buildCompilationPrompt`；3–66；[schemas.ts](D:/Code/Prompter/src/lib/schemas.ts:737) — 操作 payload schemas；737–784|规定编译输入；question/update/compile 没有 researchEvidence/webEvidence 字段。|
|E15|[reconcile.ts](D:/Code/Prompter/src/lib/compiler/reconcile.ts:248) — `reconcileArtifact`；248–332；[isTraceable](D:/Code/Prompter/src/lib/compiler/reconcile.ts:56)；56–63；`mergeTraceable` 231–245|回补 intent 内容、降级无词汇来源的候选项、合并 uncertainty；非语义蕴含验证。|
|E16|[render.ts](D:/Code/Prompter/src/lib/compiler/render.ts:19) — `AUTHORITY_PROTOCOL_LINE`, `renderArtifact`；19–107|结构化 artifact → 分来源章节 Markdown；只渲染传入的用户 sources。|
|E17|[ClarificationView.tsx](D:/Code/Prompter/src/components/ClarificationView.tsx:47) — `ClarificationView`；47–202|呈现选项、Suggested、Something else、Back、Reshuffle、Done；customText 是局部草稿；旧选项按 label 匹配。|
|E18|[client.ts](D:/Code/Prompter/src/lib/llm/client.ts:98) — `callLlmStream`；98–118；[stream/route.ts](D:/Code/Prompter/src/app/api/llm/stream/route.ts:37) — `POST`；37–89|序列化 operation/payload/llmConfig → `/api/llm/stream`；服务端按 operation 验证请求并运行。|
|E19|[streaming.ts](D:/Code/Prompter/src/lib/llm/streaming.ts:107) — `runLlmOperationStream`；107–150、205–224；[operations.ts](D:/Code/Prompter/src/lib/llm/operations.ts:99) — `runLlmOperation`；99–134|mock 独立脚本分支；真实 OpenAI/Anthropic 走 generateObject 路径，兼容 provider 走流式 JSON/schema 修复路径。|
|E20|[search/index.ts](D:/Code/Prompter/src/lib/search/index.ts:70) — `runWebSearch`；70–124；[config.ts](D:/Code/Prompter/src/lib/config.ts:110) — `DEFAULT_WEB_SEARCH`, `resolveWebSearch`；110–123|Prompter 执行 Exa/Parallel 搜索，最多两个 query；auto 可失败切换，失败非致命；默认关闭。|
|E21|[refs.ts](D:/Code/Prompter/src/lib/sources/refs.ts:114) — `sourceNotesForCompile`；114–119|仅从用户 `SourceRef[]` 投影 id/label/note，用于后续三种操作；不读 researchEvidence。|
|E22|[mock.ts](D:/Code/Prompter/src/lib/llm/mock.ts:120) — `runMockOperation`；120–261|mock 分析生成固定 frontier；mock update 按 addressesDecision 删除候选；不能把这种确定性删除外推到真实模型路径。|
|E23|[App.tsx](D:/Code/Prompter/src/components/App.tsx:343) — `App`；343–385；[IdeaInput.tsx](D:/Code/Prompter/src/components/IdeaInput.tsx:133) — 输入提交；133|Page → App → IdeaInput/ThreadView；App 直接将 hook actions 接到 question UI。|
|E24|[constants.ts](D:/Code/Prompter/src/lib/constants.ts:13) — `QUESTION_CAP_PRESETS`, `DEFAULT_QUESTION_CAP`, `UNLIMITED_THERMAL_CEILING`, `STALL_BREAKER_ROUNDS`；13–30|cap 可选 5/8/12/20/unlimited，默认 12；unlimited 上限 30；stall 连续两轮。|

### 2.3 运行链与权责

```mermaid
flowchart TD
    Input[IdeaInput 用户需求] --> Hook[useSessionMachine]
    Hook --> Reducer[sessionReducer]
    Reducer --> Analyze[analyzeIdea]
    Analyze --> States[IntentState + UnderstandingState + GapAssessment]
    States --> ResearchGate{首次分析且需要搜索、已启用、存在 query}
    ResearchGate -->|是| Search[runWebSearch]
    Search -->|有证据| Analyze
    Search -->|失败或空结果| AskGate
    ResearchGate -->|否| AskGate{reducer 判断 frontier / cap / stall}
    AskGate -->|ask| Q[generateQuestion]
    Q --> UI[ClarificationView]
    UI --> A[UserAnswer + currentQuestion]
    A --> Update[updateIntent 全量重估]
    Update --> Commit[updateOk 替换状态 + history + checkpoint]
    Commit --> AskGate
    AskGate -->|compile| Compiler[compileArtifact]
    UI -->|Done| Compiler
    Compiler --> Guard[reconcileArtifact 真实模型路径]
    Guard --> Markdown[renderArtifact]
```

这是固定的**操作工作流**，不是固定的问题列表。LLM 决定 frontier 的内容、候选重要性、具体问题/选项及回答含义；schema 约束结构；reducer 决定阶段转换；hook 执行网络和存储副作用。[C：E04–E11、E18–E20]

## 3. End-to-End Lifecycle

### 3.1 场景与验证边界

选取模糊需求：**“I want something that helps me study better.”**（想要帮助自己更好学习的东西）。该场景也见 [intent-core-vnext.test.ts](D:/Code/Prompter/tests/intent-core-vnext.test.ts:43) 的 `studyUnderstanding` / Case A（43–94）：候选方向区分计划执行、理解练习、资料组织。[C：现有 fixture]

以下追踪的是当前 UI → hook → reducer → API → prompt → result 的真实链路。学习领域的具体下一问题取决于 LLM，本轮未真实调用模型，不将 fixture 或示例问题写成真实模型运行结果。第 3.5 节另外记录了实际执行的离线 mock 生命周期。

### 3.2 输入、分析、决定是否提问

1. `IdeaInput` 提交 trimmed idea → `App.onStart` → `actions.start` 创建 session id、准备 source refs，并 dispatch `start`。reducer 初始化 emptySession，写 originalIdea，进入 analyzing。[C：E23；hook 520–534；E05 316–324]
2. effect 构造 `analyzeIdea` 请求：idea，以及可选用户 sources、images；有 research 结果时额外传 webEvidence。`callLlmStream` 发送 JSON，API 按 `operationPayloadSchemas` 验证。[C：E06 331–383；E18]
3. API → `runLlmOperationStream` → 对应 provider 路径 → `buildIntentAnalysisPrompt` + `wireAnalysisResultSchema`。真实模型返回 intent、understanding、gaps，以及可选 researchNeed/sourceNotes；normalize 后 dispatch analysisOk。[C：E08、E11、E19]
4. `analysisOk` 优先判断一次性 research gate。跳过或完成搜索后，`decideNextAfterUnderstanding` 在 cap 未达到且 frontier 非空时进入 questionGenerating。[C：E04；E05 327–390]

**谁决定“现在需要问”？** reducer 做可检查的分支选择，LLM 提供这个分支的语义输入。不是 schema 自动发现模糊性，也不是 LLM 随手返回一个问题就直接展示。分析即使说 sufficientlyClear=true，只要新路径 frontier 非空仍会继续问；反之 frontier=[] 时普通 gaps 不阻止编译。[C：E04 132–142；现有 Case A 与 termination fixtures]

### 3.3 问题与选项在哪里产生

questionGenerating effect 发送：originalIdea、intent、understanding、gaps、全部已提交 history、reshuffle，以及可选 currentQuestion/source notes。`QUESTION_GENERATION_SYSTEM` 要求模型从 frontier 中选一个最有价值的 unresolved decision，并生成完整 question 对象。[C：E06 388–412；E09]

返回结构包括：

```text
question.id
question.question
question.options[] = { id, label, description? }
question.recommendedOptionId?
question.addressesDecision?
question.addressesGap?
```

- label、description、推荐项、问题 id 均由 LLM 输出；label 约八词、description 一行只是提示词要求，无代码长度限制。[C：E02、E09 12–15]
- wire schema 强制 2–5 个 options，reducer.questionOk 再检查数量；app/persistence question schema 本身没有同样的 min/max。推荐 id 无效时 normalize 会丢弃推荐；app schema 验证推荐引用存在。[C：E02；E05 393–410]
- 每次只有一个 question envelope，但没有语义验证确保 question 文本确实只问一件事；options 没有唯一 id、互斥性或语义差异验证。[C：E02；I：结构正确不等于选择质量合格]
- Something else 是 UI 额外提供的入口，不计入 2–5 个模型 options；提交采用正式 UserAnswer.custom 协议。[C：E03、E17]

### 3.4 点击 Choice 后，它到底变成什么

```text
ClarificationView button.onClick(option)
  → ThreadView.onSelectOption
  → App 绑定 actions.selectOption
  → UserAnswer { kind, text, optionLabel, optionDescription }
  → reducer.answer：pendingAnswer = UserAnswer，phase = updatingIntent
  → hook：{ originalIdea, intent, understanding, gaps, history,
            question: currentQuestion, answer: pendingAnswer, sources? }
  → /api/llm/stream → updateIntentPayloadSchema
  → buildIntentUpdatePrompt
  → LLM 返回完整新 intent / understanding / gaps
  → updateOk：替换三份状态 + 提交 AnswerRecord + push checkpoint
  → reducer 决定下一问题或编译
```

完整调用证据：[C：E07 → E05 413–480 → E06 416–450 → E18 → E10/E11 → E04]

**第一处身份损失：** `selectOption` 参数里有 id，但构造 answer 时不复制。`text` 是 label 与 description 拼接；单凭这个对象无法机器确定“选择了 option X”，只能按显示文字解释或匹配。[C：E07 602–610；E03 468–473]

**第二处身份损失：** 当前 update 请求仍携带完整 question（含 options 与可选 addressesDecision），所以本轮没有丢掉问题上下文。成功后 history 只保存 questionId/questionText/answer/answeredAt，不保留 options 或 addressesDecision。完整题面存在 checkpoint 内，但 checkpoint 不发往下轮或编译器。[C：E03；E05 428–448；E06]

**不是“只有自然语言记忆”。** 请求中的 history 和 state 有 JSON 结构，客户端持有独立 IntentState。进入模型时，builder 把这些 JSON 放进 prompt，本轮 answer 则转成 “The user selected option …” 或 free-form 描述。模型全量重估状态；没有按 selectedOptionId/decisionId 应用定义好的 effect。[C：E10 24–58；E11 217–226]

对于学习场景，如果用户选“理解和练习难点”，提示词要求模型更新 workingTheory，消除已回答候选并重新生成相关 frontier；若仍有高影响分歧，下一次 generateQuestion 会读到新 state 和已追加的 Q+A。这证明**传递通道和控制流具备下游效应**；实际模型是否恰当地调整问题，需要真实模型证据。[C：E10 13–20、E05 450–480、E06 398–406；U：语义表现]

### 3.5 本轮实际执行的离线生命周期

使用 Node 从 stdin 将当前 TypeScript 内存转译后调用现有 `sessionReducer`、`runMockOperation`、schemas；禁用 fetch，不启动应用、不加载真实 session、不写运行脚本或测试文件。

输入为上述模糊学习需求，mock 产生固定方向问题；选择第二项 `Investigate and compare directions before execution`。实际输出：

```text
analyzing → questionGenerating → waitingForUser
→ updatingIntent → compiling → done

questionId: mock-q-mock-primary-direction-std
addressesDecision: mock-primary-direction
被点击 option.id: mock-opt-mock-primary-direction-std-2
保存的 answer keys: kind, text, optionLabel, optionDescription
frontier: 1 → 0
history: 0 → 1
artifact.decisions:
  Outcome direction: Investigate and compare directions before execution — chosen by user.
```

本次 mock 一轮后已无 frontier，因此直接生成结果；不是为了展示多轮而虚构第二次模型输出。真实多轮分支由 `updateOk → questionGenerating` 明确实现。现有 [clarify-reversible.test.ts](D:/Code/Prompter/tests/clarify-reversible.test.ts:163) 的三问/修改 fixture（163–205）和 mock driver（527–604）覆盖了多轮分支，但这些测试中的回答后状态是受控数据，不能证明真实模型的问答质量。[C：E05、E22；既有测试已阅读、本轮未运行该测试套件]

## 4. State Model

### 4.1 当前真正维护的状态

|层级|当前数据|语义与边界|证据|
|---|---|---|---|
|规范性 Intent State|goal/context/environment；requirements/constraints/preferences/integrations/acceptanceCriteria/decisions/unresolvedQuestions|真实独立对象；decisions、unresolvedQuestions 仍是字符串；“只放用户确立内容”依赖分析/更新 prompt 遵守|C：E01、E08、E10|
|暂定 Understanding State|workingTheory；decisionFrontier[{id, decision, whyItMatters, competingDirections}]|真实对象；最多五个候选，2–5 方向；只有当前开放候选，没有 settled/rejected 决策注册表|C：E01|
|问答记录|currentQuestion、pendingAnswer、history: AnswerRecord[]|问答有结构边界；history 是结构化 transcript，不等同 IntentState，也不等同完整 Decision State|C：E03|
|流程/就绪状态|phase、attempt、gapAssessment、noDeltaStreak、notice、error|流程就绪是 reducer 计算结果；没有单独 readiness object，也没有编译原因枚举持久化|C：E03–E05|
|回退状态|checkpoints[]、revisingAnswer|保存每个已提交回答之前的语义状态；旧回答作为修订提示保留|C：E03、E05|
|外部证据|sources[] 与 researchNeed/researchStatus/researchEvidence[]|用户材料与搜索结果分开保存；searchEvidence 包含 title/url/snippet/provider/query，无逐条 claim → decision 引用|C：E03、schemas 345–403|
|产物|artifact、artifactMarkdown|结构化结果与文本结果分别存；文本编辑只改 Markdown，recompile 从现有语义输入重做|C：E05 528–551；E06 455–478|
|UI-local|customOpen/customText；thinking；当前 run bookkeeping|未提交 custom 草稿不进入 session；thinking 是流式显示状态，不是决策记录|C：E17 60–79；hook 175–184|
|持久化|StoredSession.state + id/时间/metadata|localStorage 每次状态变化保存，包括 transient phase；图片 bytes 在 IndexedDB，session 留 refs/notes|C：E13；E03 550–554|

**显式 Intent State：YES。完整显式 Decision State：NO。局部决策结构：YES。** 三个结论必须同时成立，不能用“没有 DecisionState 类型名”否认 frontier，也不能用 `decisions: string[]` 代替完整决策身份、状态和溯源。[C：E01–E03]

没有独立 assumptions 列表；推断主要在 workingTheory、frontier 和最终 expertDefaults 中表达。没有 per-decision source、locked、selectedOptionId、resolvedAt、supersedes、dependency 或 effect 字段。`UserAnswer.kind` 区分输入方式，不区分 confirmed/rejected/delegated。[C：完整 schemas 检查，E01–E03、artifact schema 281–310]

### 4.2 已回答问题如何被记住

1. **原始回答证据**：成功 update 后进入 AnswerRecord，保存题目文字和回答，作为完整 prior history 发给后续 question/update/compile。[C：E03、E05、E06]
2. **规范性/解释性摘要**：LLM 写回新的 IntentState 和 UnderstandingState。这些状态能驱动分支，但模型可能改写或删除内容；reducer 不逐项核对新 state 是否忠实于该回答。[C：E05、E10、E11；I：语义完整性风险]
3. **提示词重建**：每次请求重新序列化原始输入、history、state；不是依赖服务端保管的一段连续 chat。四种 API operation 按本次 payload 运算，真实 provider 调用未使用 previous_response_id 或服务端决策数据库。[C：E11、E18、E19]
4. **持久化和恢复**：整个 session 落 localStorage；打开 session 调用 prepareRestore，若 phase 是异步阶段则 attempt 加一并带可见恢复通知，重新执行该阶段。API header 的 run key 用于请求跟踪，不是 decision identity。[C：E13；reducer 272–296；E18]

localStorage 是 best-effort：保存失败被 catch，未提供业务级耐久性保证。旧 session 可默认缺省 understanding/checkpoints，不会补造过去的决策快照。[C：E13 196–203；E03]

## 5. Ask Behavior

评级针对所问能力；YES 表示已有该能力的可确认实现，并不自动表示语义质量有保证。

|项|评级|代码事实与限制|
|---|---|---|
|A. Ask When|**PARTIAL**|有显式、确定性的 ask/compile gate：frontier 非空则 ask（未触 cap）。但“这里有值得用户决策的分歧”完全来自 LLM 填写的候选，没有独立事实/偏好分类与 must-ask 判断。不是无控制的随口提问，也不是独立 AUQ policy。[C：E04、E08]|
|B. Infer Before Ask|**PARTIAL**|workingTheory 允许先推断；prompt 要求跳过空字段、实现细节、低影响或下游可自行决定事项，并避免重问已答 decision。有机制，但主要是提示词；没有代码层 entailment/dedup/可推断性验证。[C：E08 17–26、E09 9–16、E10 18–20]|
|C. Retrieve Before Ask|**PARTIAL**|ResearchNeed + research gate + Search Layer 已实际接入，首次提问前可搜索再分析。默认关闭，且只在初始分析阶段触发；更新回答不会再调度 research。不是每个 unresolved decision 的 retrieve/ask 路由。[C：E05 327–390、E06、E20]|
|D. Question Value|**YES**|有明确的质性价值表示：DecisionCandidate.whyItMatters、competingDirections 和 frontier 顺序；prompt 按对 objective/scope/audience/behavior/success 的影响选题。没有量化 impact/ambiguity、blocker 类型或 decision dependency 图；“价值描述存在”不等于实际价值被测量。[C：E01 87–114、E08 23–26、E09 5–15]|
|E. Question → State|**PARTIAL**|addressesDecision 设计上指向候选 id，但字段可缺省且无存在性、唯一性、稳定性校验；完整 question 可以脱离 frontier 被接受。[C：E02、E05 393–410；内存 P2]|
|F. Answer → State Mutation|**YES**|answer 先改 pending/phase；updateOk 确实替换 intent/understanding/gaps、追加 history/checkpoint。语义 mutation 来自 LLM 全量重估，没有机器定义的 decision effect/patch。[C：E05 413–480、E10]|
|G. Answer → Downstream Effect|**PARTIAL**|能证明 payload/state 确实传递、分支确实由更新后的状态决定，mock 中选择文本进入最终 decisions；不能证明真实模型每次正确保留选择、消除对应 frontier 或产生可追溯 artifact 差异。[C：E04–E06、E22；U：真实模型因果一致性]|
|H. Stop Asking|**YES**|确定性的 frontier/cap/stall/manual Done 控制已经实现，依赖 LLM 提供 frontier。可以因安全上限或用户 Done 编译仍有开放决策的产物；编译不意味着所有决策已 resolved。[C：E04、E05 523–525、E24]|

### 5.1 Readiness 和终止规则的精确顺序

- 初始/普通分流：有限 cap 达到 → compile；否则 understanding 存在 → 只看 frontier 长度；understanding=null 的旧 session 才回退 GapAssessment。[C：E04 111–142]
- Legacy gaps：无 gaps、sufficientlyClear=true、remainingGaps=[]，或显式 remainingCriticalDimensions=[] 时 compile；没有 criticalDimensions 字段时不能当作“无关键缺口”。completeness 数值不作为独立阈值。[C：E04 111–123]
- 更新后：计算 intent 或 understanding 的 delta；连续两轮无 delta 且仍声称有 material decision → compile + STALL_NOTICE；unlimited 到 30 → compile + notice；有限 cap 到值 → compile；其余回到 frontier/legacy gate。[C：E04 229–269；E24]
- `Done — compile now` 仅在 waitingForUser 可用，立即进入 compiling；当前未答题不会伪造成 AnswerRecord，也不会直接传给编译器，未提交 customText 同样不会传入。[C：E05 523–525；E06 455–472；E17]

**stall 的“有效进展”是结构/文本比较，不是语义进展。** Intent 列表忽略重排；Understanding 的 workingTheory 改字、候选 id/顺序/理由/方向变化都可能算 delta。因此模型仅换一种表述就可以重置 noDeltaStreak；不能将该 breaker 宣称为“已防止所有重复低价值追问”。[C：E04 163–207；内存 P5；I：产品风险]

### 5.2 ResearchNeed / Search Layer 的实际边界

`analysisOk` 在 researchNeed.needed=true、有 query、Web Search enabled、researchStatus=none 时进入 researching。hook 直接调用 Prompter 的 Search Layer，成功且有证据才回到 analyzing，失败继续使用第一轮理解。第二次分析仍只发原始 idea/材料和 webEvidence，不显式携带第一次 workingTheory；它是带证据的新分析。[C：E05 327–390；E06 225–270、331–358]

该机制解决的是**初始理解的事实补充**。`updateIntent` 虽复用 wireAnalysisResultSchema，但真实 `finalizeOperationResult('updateIntent')` 只返回 intent/understanding/gaps；hook/reducer 也没有从 update 重新进入 researching 的边。因此回答引出的新客观未知无法通过现有 AUQ 回路自动再检索。[C：E11 217–223；E05 418–480]

ResearchStatus 的一次性保护是正常已完成 research 路径的保护，不是跨崩溃的网络 exactly-once：恢复一个仍为 researching 的 transient session 会重启中断阶段。[C：E13；reducer.prepareRestore 293–296；E06 researching effect]

## 6. Something Else / Reshuffle / Back / Pending Q+A

### 6.1 Something Else

**结论：入口由 UI 固定补充，提交结果属于正式协议。** `ClarificationView` 在模型选项后渲染 Something else 按钮；展开 textarea 只修改 customOpen/customText；提交 trim 后调用 submitCustom，产生 `{kind:'custom', text}`，走与 option 相同的 pending → updateIntent → updateOk 路径。[C：E17 60–79、131–172；E07 612–613；E03]

它不要求模型专门生成“Other option”，也没有特殊重生成选项 API。提交前不会改变 option generation；提交后 LLM 重估整体意图和 frontier，下一轮问题/选项可能变化。[C：E06、E10；U：实际变化质量]

**决策身份：** 本轮 custom answer 仍与完整 currentQuestion 一起传入，questionId 在 history 中保留，所以不能说“一输自定义文本就失去所有题目上下文”。但它没有独立 decisionId；成功提交后 addressesDecision 不在 history，且全量重估可以更换候选。这与 option 路径共享同一身份缺口。[C：E03、E05 428–448、E06 429–437]

**拒绝语义：** 点 Something else 只是选择自定义回答方式，不自动声明所有旧 options 被明确拒绝。只有用户文字显式表达的否定才是拒绝证据；系统没有专门 rejected decision 状态。[C：E03、E17；I：必须避免把未选项当作拒绝]

### 6.2 Reshuffle

**实际重新生成的是整个 ClarificationQuestion。** reducer 保留 intent/understanding/history/currentQuestion，计数加一并进入 questionGenerating。hook 由 currentQuestion 非空推导 reshuffle=true，同时把旧题和全部选项发给模型；新的 questionOk 整体替换 currentQuestion。[C：E05 516–520、393–410；E06 392–412]

|检查项|答案|证据|
|---|---|---|
|Intent / Understanding / history 是否被本动作重算|否；这三份状态保持，只有问题生成 operation 执行|C：E05、E06|
|question 文案、id 是否保持|没有保证；输出是新问题对象|C：E02、E05.questionOk|
|decision target 是否保持|提示词要求保持；协议和 reducer 不检查|C：E09 17、E02|
|是否重新运行 analyzeIdea/updateIntent|否；仍只是 generateQuestion，但模型重新推理问题及选项|C：E06|
|连续重洗会记住所有拒绝版本吗|不会；只发送当前被替换题，旧未答题不入 history，也没有被拒候选日志|C：E05、E06、E03|
|是否影响 question cap / stall|只加 reshuffleCount，不加 history，也不执行更新后的 stall 计算；没有 reshuffle 次数终止规则|C：E04、E05 516–520|

**会不会改变正在问的语义：可能，而且当前缺少代码阻挡。** 内存核验向 Reshuffle 的 questionOk 提供 `addressesDecision='not-in-frontier'` 的新题，正常进入 waitingForUser。确认的是“系统接受这种漂移”；真实模型漂移频率 Unknown。[C：P2；I：风险；U：发生率]

mock 在正常脚本中使用 frontier[0] 并保留 target，这不能证明真实模型执行相同约束。现有 [intent-core-vnext.test.ts](D:/Code/Prompter/tests/intent-core-vnext.test.ts:96)（96–118）检查旧题确实进 prompt；[mock-llm.test.ts](D:/Code/Prompter/tests/mock-llm.test.ts:140) 检查 mock 行为；都不是通用运行时 target 校验。[C：E22、既有测试]

### 6.3 Back

**语义是：恢复上一已回答 turn 的回答前语义 checkpoint。** waitingForUser 且 stack 非空才允许；从 Q2 回退到 Q1 的答前状态。pop 最近 checkpoint，恢复 intent、understanding、gaps、history、question、noDeltaStreak、notice、reshuffleCount；pending 清空，旧回答放 revisingAnswer。[C：E03；E05 483–513]

它并非整个 SessionState 的快照：originalIdea、sources、researchNeed/status/evidence、attempt 等沿用当前值。它也不通过 decision graph 查找受影响节点，不在点击 Back 时请求 LLM 重算；提交替代回答后才运行正常 updateIntent 和后续问题生成。[C：E05；E06；E07 615–621]

**回退后的旧 decision 残留检查：**

- 活动 intent/understanding/history：恢复答前版本，被撤销回答及其后续路径从活动语义上下文移除；保留的更早 checkpoints 不含未来回答。[C：E05；内存 P3]
- 客户端 session：旧回答仍在 revisingAnswer，且会持久化。这是明确的 UI 修订提示，不等于仍有效的 decision；提交成功后清空。[C：E03、E05 472、495–511、E13]
- 下一次 question/update/compile payload：不传 revisingAnswer/checkpoints，只传恢复后的 state/history 及本次替代回答。当前问题自身的选项文本仍可能含旧选择文案；这只是重新展示同一选项空间，不代表旧选择重新生效。[C：E06；内存 P3]
- server：现有代码没有独立服务端 session/decision store，也没有沿用服务端聊天历史的调用。请求追踪标识不构成语义状态；外部 provider 的日志保留不在本轮可验证范围。[C：E11、E18、E19；U：外部日志]
- research：证据及 researchStatus 保留；回退不会触发新的 research。其信息来自最初分析，不含本轮回答，因此当前正常路径不是旧回答污染源。[C：E05、E06；[web-research-flow.test.ts](D:/Code/Prompter/tests/web-research-flow.test.ts:486) 486–518]

Back 只能在等待用户时工作；从 done 或 error 不能直接通过该 reducer action 撤销任意历史 decision。旧 session 无 checkpoints 时 Back 隐藏，不补造过去状态。[C：E05 488–490；E03；E23 368]

### 6.4 Pending Q+A

**有明确的应用数据边界，但不是一个独立 pendingTurn/decision 实体。** 数据为 SessionState 中两个字段 `currentQuestion` 与 `pendingAnswer`，由 reducer 生命周期保持配对。[C：E03、E05]

```text
answer:
  currentQuestion 保留，pendingAnswer 写入，进入 updatingIntent
llmFailed / retry:
  Q+A 保留，仅改变 phase/error/attempt
updateOk:
  从 Q+A 构造一个 AnswerRecord
  同一 reducer 返回中追加 history/checkpoint 并清空 Q+A
```

`ThreadView` 仅在 currentQuestion && pendingAnswer && phase!=waitingForUser 时显示 PendingLogTurn；updateOk 后显示 history，避免双份。Reshuffle 没有 pendingAnswer，所以旧题在生成替代题时不会冒充 pending Q+A。手动 Done 未答题不生成历史。[C：E12；E05 413–480、554–565]

该机制解决“问题被吃掉”的边界与呈现连续性；不补全 selectedOptionId、decisionId、事务 id 或状态版本。sessionSchema 也没有跨字段 refine 保证任意反序列化对象都合法配对，正常一致性主要由 reducer 维持。[C：E03；I：不是通用决策事务协议]

已有 [thread-pending-turn.test.ts](D:/Code/Prompter/tests/thread-pending-turn.test.ts:292)（292–399）包含更新、错误重试、提交、回退和 reshuffle 渲染断言；本轮阅读了测试，不宣称执行了完整 Vitest 套件。

## 7. Final Compilation

### 7.1 最终生成器实际收到的输入

`compiling` effect → `callLlmStream('compileArtifact', payload)` → API payload validator → `buildCompilationPrompt` + `wireArtifactResultSchema` → 真实 LLM → `finalizeOperationResult` → `reconcileArtifact` → client normalize → `renderArtifact(artifact, state.sources)` → `compileOk`。[C：E06 455–478、E11、E14–E19]

|输入|是否直接收到|具体边界|
|---|---|---|
|原始用户需求|YES|originalIdea 原文，builder 单独列出。|
|IntentState|YES|必填完整意图对象；不只是 conversation summary 文本。|
|UnderstandingState|YES（当前 UI 正常路径）|独立、标为 provisional；协议为 nullish 以兼容旧请求。|
|完整已提交 Q+A history|YES（当前 UI 正常路径）|全部 AnswerRecord；不是完整题库/选项历史，也不含丢弃的 reshuffle 版本。|
|GapAssessment|YES（当前 UI 正常路径）|兼容信号；允许缺省，包含 gaps/criticalDimensions 等。|
|用户 sources notes|有 notes 时 YES|只发 id/label/note；不是每轮重新传原始网页正文或图片 bytes。|
|Prompter Research 的 raw evidence|**NO**|researchEvidence/webEvidence 不在 compile payload；原始搜索 URL、snippet、query、provider 不直接传入。|
|当前未回答问题/未提交 custom 草稿|NO|手动 Done 不携带 currentQuestion；customText 从未提交则仍在 UI。|
|checkpoints/revisingAnswer/整个 SessionState|NO|编译只接收上述投影；不读 full session，也不读取 checkpoint 中保存的旧 options。|
|完整 provider 对话/推理流|NO|每次重建 prompt；thinking 不进入编译 payload。|

表中输入事实均来自 [C：E06 462–472、E14 765–774、E21]。协议层 history/understanding 等可选，因此“必然收到”只能用于当前 hook 的正常请求，不能外推到所有兼容调用者。

**Research 会间接影响编译，但来源链不完整。** 搜索结果先进入第二次分析，可能改变 workingTheory/frontier；这两者再传到编译。不能据此写“Research 没有效果”，但也不能写“Compiler 收到带独立出处的 research facts”。用户粘贴的 URL notes 与 Prompter 主动搜索的 evidence 是两条不同通道。[C：E06 345–357、462–472；E20、E21]

### 7.2 能否区分用户要求、推断、事实、拒绝、未知

**不能完整、可靠地将五者逐条区分和追溯；已经有部分类别边界。**

|类别|现有表示/保护|判断|
|---|---|---|
|用户明确要求|原始 idea/history + IntentState；输出 user-confirmed requirements/constraints/decisions；reconcile 用 intent 回补|**PARTIAL**：类别存在，但意图提取依赖 LLM，逐条没有 evidence ref；reconcile 不是语义证明。[C：E08、E10、E14–E16]|
|Prompter 推断|UnderstandingState；artifact.prompterInterpretation、executionStrategy、expertDefaults 分开；reconcile 优先使用最新 workingTheory，并从 authoritative context/environment 构造 context|**YES（类别级）/ PARTIAL（逐条溯源）**：明确区分通道，没有逐条推导依据链。[C：E01、E15 285–316、E16]|
|Research 获得的事实|session 独立 researchEvidence，分析时明确 external web evidence|**PARTIAL（全流程），编译直达通道 NO**：到编译只剩可能被吸收的理解；没有稳定 claim/citation 关系。搜索 snippet 本身也不等于已验证事实。[C：E03、E08 81–98、E06；I：事实可靠性边界]|
|用户明确拒绝|可以留在原始文字、custom answer 或被模型改写为 constraints/decisions|**NO（显式状态类别）**：无 rejected 状态、rejected options 或否定决策对象；未选选项不能算明确拒绝。[C：E01–E03、E10]|
|仍未解决的问题|IntentState.unresolvedQuestions（用户明确留下的问题）、decisionFrontier（模型判断仍值得决策）和 artifact.unresolvedItems|**YES（开放项存在）/ PARTIAL（来源和状态保真）**：reconcile 合并后只剩字符串；无法从产物逐条知道用户选择保留还是模型推断。[C：E08 20、E15 305–309]|

这里的 YES 仅指相应区别确实有表示和输出通道，不将章节标签当作 provenance 的充分证明。

### 7.3 Reconcile 的有效保护与实际局限

真实模型路径没有把候选 artifact 直接渲染。`reconcileArtifact` 以 originalIdea、历史 answer.text 和 intent 的规范性字段组成 userContent；刻意不把模型 question text 和 workingTheory 当用户证据。requirements/constraints/decisions/acceptanceCriteria 经过 mergeTraceable，未通过的项降为 expertDefaults；intent 的 authoritative items 追加回去，再做 dedupe。[C：E11 227–243；E15 231–285]

还会把 context 限定为 intent.context/environment、让 prompterInterpretation 优先使用当前 workingTheory，并合并用户 unresolvedQuestions 与 frontier。这些是真正可保留的运行时保护，不只是编译 prompt 中的口头要求。[C：E15 291–330]

不过，保护强度与文件注释中“traceability”的字面含义有差距：

1. **`isTraceable` 只需一个 informative token 重合就返回 true。** 没有 token 的项目甚至直接保留。一个涉及相同领域、但新增或反转承诺的句子可以通过，不验证蕴含、否定或来源 identity。[C：E15 56–63]
2. **它把当前 IntentState 当 authoritative。** 若 analyze/update 已将推断错误提升为 requirement，编译 reconcile 会继续认可这条 state，不能恢复最初来源边界。[C：E11 200–223、E15 259–280；I：上游污染可持续]
3. **“回补原文”后仍进行近义 dedupe。** mergeTraceable 先保留候选再追加 authoritative items，dedupeNear 保留先出现项。代码不能保证每一条用户原文最终都逐字留在结果里；短的否定项也没有专门保护。[C：E15 155–163、231–245]
4. **objective、deliverables 没有同样的逐项 traceability guard。** objective 优先取候选非空文本，deliverables 直接使用 candidate；有 prompt 约束，但运行时保证不同。[C：E14 9–12；E15 318–326]
5. **uncertainty 过滤同样是 token heuristic。** 合并开放项后，`isContradictedByConfirmed` 根据疑问标记与词汇覆盖删除条目，不检查实际 resolved decision。因此 Remaining Uncertainty 的完整性没有 decision 级保证。[C：E15 177–210、305–309]

本轮内存反例：用户约束 `Do not upload study data`，候选 requirements 为 `Upload study data to a public server`。调用当前 `reconcileArtifact` 后，候选 requirement 仍被保留，原约束也同时存在。**这是已确认的函数行为；不是声称真实 LLM 已在用户 session 中输出该反例。** [C：内存 P4；E15]

最终 `renderArtifact` 通过 Authority protocol 和分章节标记来源；Sources 只来自 `state.sources`，未渲染 researchEvidence。`Expert Recommendations (binding defaults)` 标题与 authority 文本中“may be adapted”的表述存在强度差异，但只是本轮记录，不作修改。[C：E16 19–25、71–76、95–103]

### 7.4 产物之后的边界

`ArtifactView` 复制/编辑 Markdown；reducer.artifactEdited 只写 artifactMarkdown，recompile 再用现有语义状态重新生成，因此 Markdown 手改不会反馈成 IntentState 或 Decision State。[C：[ArtifactView.tsx](D:/Code/Prompter/src/components/ArtifactView.tsx:22) 22–33、90–97；E05 540–551]

下游执行入口 `IgniteCard.ignite` 把 artifactText 交给 desktop.spawnHarness，harness `SpawnInput` 接收的是文本任务。AUQ 决策对象没有作为独立结构传到下游 Agent；语义和来源主要通过 Markdown 携带。[C：[IgniteCard.tsx](D:/Code/Prompter/src/components/IgniteCard.tsx:100) 100–112；[adapters.ts](D:/Code/Prompter/src/lib/harness/adapters.ts:36) 36–45]

## 8. AUQ Architecture Classification

**分类：自定义 Stateful Intent Clarifier，接近 Type C，记作 C−。** 这是依据实现的架构判断（Strong inference），不是新增产品术语或目标设计。

|候选分类|匹配程度|代码依据|
|---|---|---|
|Type A — Conversational Clarifier|不足以描述现状|有独立 IntentState/UnderstandingState 和 reducer gate，非只依赖对话滚动。[C：E01、E04–E06]|
|Type B — Structured Question UI|包含其能力，但明显超出|Question/Option schema 与结构化 history 存在，同时语义状态参与提问和编译。[C：E02、E03、E06]|
|Type C — Stateful Decision Workflow|**最接近但未完整达到**|有候选决策、问答事件、状态更新、回退、流程分支；但 Choice 尚未成为稳定、有生命周期的 decision，语义 effect 由 LLM 重估。[C：E01–E07、E10]|
|Type D — Intent Compiler|有明显骨架，不能据此完整归类|独立 intent、暂定理解、确定性终止和 compilation 都已存在；独立 settled Decision State、可验证 readiness 依据和贯通的 provenance 未完成。[C：E01–E06、E14–E16]|

不使用“已经 Type D”是因为用户给出的 Type D 包含独立 Decision State；当前 `decisionFrontier` 是暂定开放候选，`IntentState.decisions` 是已决定内容的文本摘要，两者没有通过稳定身份、状态迁移和 evidence 关系闭合。[C：E01–E03；I：分类]

同理，不采用“本质上仍然只是 transcript UI”：实际 reducer 用独立 frontier 决定 ask/compile，Back 恢复独立语义对象，Compiler 明确读取并 reconcile IntentState。忽略这些会导致架构审计失真。[C：E04–E06、E15]

## 9. Gap Map — Current → Real AUQ Core

Severity 含义：NONE=所列基础能力已具备；LOW=局部一致性不足；MEDIUM=机制存在但覆盖或验证不完整；HIGH=关键行为缺少可靠约束；FOUNDATIONAL=缺少承载多个能力的基础语义关系。评级不代表实现工作量或实施优先顺序。

|Capability|Current State|Evidence|Gap Severity|
|---|---|---|---|
|Structured Question / Option|形状、wire 2–5 options、推荐引用均具备；不保证 unique ids、互斥性和题目语义单一|C：E02、E05；P2|MEDIUM|
|Structured Answer|有 option/custom、文字和描述；点击时 selected option id 丢失|C：E03、E07|HIGH|
|Intent State|独立规范性字段进入全流程与持久化；存在性不缺失|C：E01、E06、E13|NONE|
|Intent fidelity|分析/更新全量替换，无运行时逐条用户证据约束|C：E08、E10、E11；I：保真风险|HIGH|
|Decision State|只有开放候选对象 + 已决定字符串；没有闭合身份和生命周期|C：E01–E03|FOUNDATIONAL|
|Question → Decision binding|addressesDecision 可选，未检查引用存在/跨轮保持；history 不保存绑定|C：E02、E05、E06；P2|HIGH|
|Infer-before-ask|暂定理解和避免低价值/重复提问的 prompts；没有独立验证|C：E08–E10|MEDIUM|
|Retrieve-before-ask|初始一次 search + 第二次分析；回答后新事实未知没有检索分支|C：E05、E06、E11、E20|MEDIUM|
|Ask-worthiness|whyItMatters 与候选优先顺序具备；价值评估、推理依赖由 LLM 决定|C：E01、E08、E09|MEDIUM|
|Answer → State|真实异步状态替换；没有按 decision identity 定义、验证的 effect|C：E05、E10|HIGH|
|Answer → Downstream traceability|状态和完整已提交 history 传下去；无选择 → 状态项 → 产物项的机器证据链|C：E06、E14、E15|HIGH|
|Readiness / Stop Asking|frontier + cap + stall + Done 已有；无独立就绪证书，文本重写可重置 stall|C：E04、E24；P5|MEDIUM|
|Something Else|UI 固定入口 + 正式 custom answer；与 option 共享身份不足|C：E03、E07、E17|LOW（入口机制本身）|
|Reshuffle continuity|带旧题重生完整问题，仅 prompt 要求同 decision，无 rejected variants 记录|C：E05、E06、E09；P2|HIGH|
|Back / checkpoint|回答前语义快照恢复与 history 截断已实现；不是 decision graph 的撤销/重算|C：E03、E05；P3|NONE（当前快照回退语义）|
|Decision dependency / invalidation|只有按 turn 丢弃未来；没有具体 decision 依赖图或选择性失效|C：E01–E05|FOUNDATIONAL|
|Pending Q+A|currentQuestion + pendingAnswer 生命周期、错误保留、成功统一提交已具备|C：E03、E05、E12|LOW（跨字段约束依赖 reducer）|
|Persistence|完整 session（含 transient）best-effort localStorage；保存失败不保证耐久|C：E13|MEDIUM|
|Explicit rejection / delegation|可由用户文字表达并放到 decisions/constraints，但不是有类型的状态|C：E01–E03、E10|HIGH|
|Research → Compilation evidence|research 单独保存但不直接传到三种后续操作，来源可能压缩入 workingTheory|C：E06、E14、E21；P6|HIGH|
|Compilation provenance|分通道、分章节、reconcile 已有；逐条来源/否定/蕴含检查缺失|C：E14–E16；P4|FOUNDATIONAL|

## 10. Highest-Leverage Findings

以下为架构事实的影响排序，不是重构方案或实施步骤。

### F1. 核心断点在“候选决策 → 用户回答 → 生效决策”的身份连续性

`DecisionCandidate.id → question.addressesDecision` 只有可选软绑定；Choice 不保留 option.id；提交的 AnswerRecord 不保留 decision 绑定；生效的 decisions 又是字符串。于是无法直接查询“decision X 由谁、何时、通过哪个选项解决，现在是否仍有效，以及影响了哪些状态”。这同时解释了重复提问、重洗漂移、拒绝语义和产物溯源为何仍主要靠模型理解。[C：E01–E03、E05、E07；I：共同原因]

### F2. 已有 Intent Core 不应被当作空白重建

规范性 IntentState 与 provisional UnderstandingState 的分离是真实实现；decision frontier 也真实参与流程控制。question schema、纯 reducer、current/pending/history 边界、checkpoint、research 分层、compiler/reconcile/render 的职责分离均值得保留。本轮未发现必须推翻外围 UI、Search Layer、transport 或 persistence 才能讨论 AUQ 的代码依据。[C：E01–E06、E12–E21；I：保留价值]

### F3. 结构化输出保护了“格式”，尚未保护“决策关系”

JSON/schema/recovery 能保证问题字段、选项数量、artifact 形状；它们并不验证 addressesDecision 属于当前 frontier，更不验证 answer 解决了该决策或没有悄悄修改旧承诺。有效 JSON 可以带着错误的 decision target 一路进入 UI。[C：E02、E05、E11、E19；P2]

### F4. 最终来源保护有真实价值，但不能作为事实证明

reconcile 正确地把 workingTheory 与 question text 排除在用户证据之外，且让规范性 context 与解释性内容分开。这些边界值得保留；但共享一个词就算 traceable 的判断，无法支持“所有 user-confirmed 内容都真实由用户确认”的强承诺。内存反例已经证明现有 guard 接受矛盾内容。[C：E15；P4]

### F5. Research 是 AUQ 的现有基础能力，但尚未成为决策级证据通道

搜索不是尚待想象的能力；它已能在初次提问前改变理解。缺口在于一次性调度和 evidence 生命周期：后来问答引入的新事实未知不能再触发该 gate；编译也拿不到原始 research evidence。应区分“有 Search Layer”与“每次问之前都有可追溯的 retrieve/infer/ask 决策”。[C：E05、E06、E11、E14、E20、E21]

### F6. 可逆 UX 目前最坚实的部分是 turn checkpoint，不能外推成决策图

Back 本地恢复真实状态、截断历史且不把旧回答送回 prompt；Pending Q+A 跨错误/重试保留题面。这已经解决重要连续性问题。它们的保证止于 turn 生命周期，没有自动获得“任意 decision 撤销”“按依赖重新计算”“反事实结果对比”的语义。[C：E03、E05、E06、E12；P3]

### 10.1 本轮验证记录

本轮未执行 build、typecheck 或完整 Vitest；这些并非只读架构结论的必要条件，且可能产生构建/缓存文件。未调用真实 LLM、真实 Search、桌面 harness；未修改或新增测试。以下为**stdin 内存调用现有函数的观察**，无脚本落盘：

|编号|核验|观察结果|证明边界|
|---|---|---|---|
|P1|模糊学习需求 → 现有 mock analyze/question/update/compile + reducer|到达 done；frontier 1→0；history 0→1；选择文字进入 artifact.decisions|证明离线通路；不证明真实模型领域理解、UI 实际点击或 HTTP 传输表现|
|P2|question schema + reshuffle reducer，输入缺失/不存在的 target 与重复 option ids|addressesDecision 缺失被接受；重复 option ids 被接受；不在 frontier 的 reshuffle target 进入 waitingForUser|证明验证缺口可达；不统计真实模型漂移频率|
|P3|受控后继 waitingForUser 状态调用 Back，再用恢复状态构造替代回答 prompt|intent/understanding 与答前一致；history 截断；旧回答保留在 revisingAnswer；旧 committed decision 句子不在新 prompt|证明纯状态恢复及 builder 投影；不声称运行了浏览器交互测试|
|P4|reconcile 接收与明确否定约束冲突但共享词汇的候选 requirement|矛盾的候选 requirement 被保留，原 constraint 同时存在|证明 lexical guard 不是语义来源/冲突校验|
|P5|只改 workingTheory 表述，调用 decideNextAfterUpdate|decision=ask、noDeltaStreak=0|证明文本变化可以重置 stall；不衡量线上 stall 效果|
|P6|compile payload schema 输入 researchEvidence/currentQuestion/revisingAnswer|解析只保留已声明的 intent|证明这些额外字段不在编译协议；真实 hook 也未发送它们|

已阅读的主要既有测试与其证据范围：

|现有测试|可支撑的内容|不能外推的内容|
|---|---|---|
|[intent-core-vnext.test.ts](D:/Code/Prompter/tests/intent-core-vnext.test.ts:74)|原始证据/history/state 进入 prompts；frontier gate；理解与编译分层|prompt 中写了规则不等于模型始终遵守|
|[clarify-reversible.test.ts](D:/Code/Prompter/tests/clarify-reversible.test.ts:106)|恢复快照、截断历史、多次修改、cap/stall 回滚；受控 mock driver|fixture 的后继状态不等于真实模型推导正确|
|[thread-pending-turn.test.ts](D:/Code/Prompter/tests/thread-pending-turn.test.ts:256)|静态渲染下等待/更新/失败/重试/提交只显示一次 Q+A|不代表全部浏览器竞态或任意持久化损坏已验证|
|[web-research-flow.test.ts](D:/Code/Prompter/tests/web-research-flow.test.ts:297)|受控 search/analysis 下的研究 gate、二次分析、失败降级、回退不重搜|受控 analysis 无污染不证明真实模型不会提升 research claim|
|[compiler.test.ts](D:/Code/Prompter/tests/compiler.test.ts:128)|既有 traceability/dedupe/render fixtures|未证明完整否定/蕴含/逐条来源正确性；P4 已展示边界|
|[mock-flow-e2e.test.ts](D:/Code/Prompter/tests/mock-flow-e2e.test.ts:80)|离线操作和 reducer 的端到端串联|mock 按 id 删除 frontier，真实 update 无同样的代码删除机制|

这些是**测试源码覆盖的审计记录，不是本轮测试通过声明**。本轮实际运行结果仅为 P1–P6 的内存核验。

## 11. Open Questions

1. **真实模型的 decision identity 漂移频率是多少？** 当前代码允许缺省、非 frontier target 和重洗换题；本轮没有生产样本或真实模型回合，发生率为 Unknown。[C：E02、E05；U：频率]
2. **分析/更新后的 normative state 有多少来源误升格或漏保留？** prompt 要求严格分离，但返回仅做 schema/normalize；现有受控 fixture 不能回答真实模型质量。[C：E08、E10、E11；U：准确率]
3. **不同选项对后续提问/产物的语义影响有多稳定？** 数据通路与 mock 证明可以生效，没有逐条因果链或真实模型的配对选择评估证据支持更强结论。[C：E06、E22；U：稳定性]
4. **当前线上/桌面发布是否就是这个 HEAD、启用了哪个 provider、Web Search 是否打开？** 本报告审计本地代码；运行配置和用户 session 数据未读取。[C：仓库快照；U：发布/实际配置]
5. **Research 来源在 workingTheory 中被压缩后有多少信息丢失？** 缺少直达下轮/编译的 evidence 通道已确认，具体损失依赖真实模型输出。[C：E06、E14、E21；U：损失程度]
6. **cap/stall 强制结束后的开放项是否足以供下游安全决定？** reducer 允许有 frontier 时编译，reconcile 以文本合并 uncertainty；下游实际执行效果未知。[C：E04、E15；U：执行效果]
7. **用户在局部 Markdown 编辑、重复 Reshuffle、跨窗口恢复等场景的实际预期是什么？** 当前行为可以描述，但本轮没有产品决策授权，不把意图推测当作待修复 bug。[C：E05、E13、E17；U：产品预期]

以上问题不阻碍本轮源码架构结论，也不是索取下一轮实施批准。架构/design 由 CTO 基于本报告决定。

## CTO Brief

1. **今天有没有真正的 AUQ Core？** 有实质基础和状态化闭环，尚无完整、可验证的决策核心；最接近 C− Stateful Intent Clarifier。[E01–E06]
2. **Choice 是不是 first-class decision？** 不是。它是结构化 UserAnswer，option id 在入口丢失，生效 decision 主要成为模型维护的字符串。[E01、E03、E07、E10]
3. **最大 foundational gap？** Decision identity、生命周期、用户证据与状态/产物影响之间没有连续的机器关系。[E01–E03、E05、E15]
4. **哪些代码值得保留？** Intent/Understanding 分离、纯 reducer、结构化问答与 pending/checkpoint、Search Layer、compiler/reconcile/render 分层。[E01–E06、E12–E21]
5. **下一轮只能改一个地方，改哪里？** 优先审视 `UserAnswer → updateIntent → updateOk` 的决策提交边界：这里是选择身份与来源连续性断开的核心位置。本轮不展开 schema 或实施方案。[E03、E05、E07、E10]
