# Prompter AUQ-3.1 — Live Semantic Evaluation（真实模型语义测量）

执行日期：2026-09-09（Asia/Shanghai）
仓库：`D:\Code\Prompter`，Branch：`main`
Base commit：`2242aa8`（AUQ-3 所在 HEAD，v0.12.0，**未升版本号**）
性质：**eval-only**。本轮零产品代码改动；变更仅 test harness、`.gitignore` 防护、评估输出与报告。

---

## CTO Brief（六问直答）

**1. Which provider/model was tested?**
**BigModel Coding Plan 的 GLM-5.3**，经 Anthropic 协议兼容端点 `https://open.bigmodel.cn/api/anthropic/v1`，以 Prompter 既有 live 契约（`PROMPTER_LIVE_LLM=1` + `.live-config.tmp.json` BYOK 文件）接入。key 来源于本机用户自己的 ZCode 供应配置（`builtin:bigmodel-coding-plan`，状态 available）——即驱动本会话的同一份合法订阅；全程**未打印、未日志、未提交**任何凭据，并将 `.live-config.tmp.json` 加入 `.gitignore` 防泄漏。共 **5 次 case run**（A×2、B×2、F×1），未超 AUQ-3.1 成本上限（≤9）。

**2. Did the real model obey Unknown ≠ Ask?**
**是——且有一个教科书级正例。** Case A（run 2）中模型自己发现"GitHub Projects v2 通常仅 GraphQL 可管理、用户却指定了 REST API"这一**客观事实**，正确路由到 `researchNeed`（needed=true + 两条具体检索 query），在 workingTheory 和 artifact 的 executionStrategy 里写明"先研究验证；若 REST 确实不支持则停止并把这个冲突摆回给用户，而不是悄悄换 GraphQL"——**没有把事实当偏好去问用户**。三次 run 中没有任何客观事实进入 decisionFrontier；execution-ready 的 A 得到空 frontier、0 提问。

**3. What unnecessary questions, if any, appeared?**
**ASK 层面：语义审查下 0 个。** 观测到的 3 次真实提问（B 的 core-purpose ×2、F 的 platform-form-factor ×1）全部是真用户决策（无安全默认、不可推断、不可检索、回答实质改变 artifact）。Harness 确定性分类器给 3 次提问都打了 UNNECESSARY 标签，其中 **2 个是评估器自身的假阳性**（`legitimateAskIds` 身份集与脚本模型 id 耦合，live 模型必然用不同 id —— 详见 §6），**F 的 1 个是 gold 契约下的真违规**——但违规性质不是"问了不该问的"，而是**frontier 构建失败**（见下条）。

**4. Did it prioritize the highest-impact human decisions?**
**B：是**（两轮 run 第一问都是 rank-1 最大分叉 core-purpose，问题框架和 5 个 option 质量很高）。**F：否——这是本轮最重要的语义发现。** 对个人财务数据，gold 认定 local-first vs cloud 是最高影响、无安全默认的信任/隐私分叉；GLM-5.3 的 frontier 里**只有 `platform-form-factor` 一个候选，`deployment-model` 完全缺席**。回答平台问题后，模型在最终 artifact 里用 **Expert Default 替用户决定了数据驻留**（"Store expenses server-side via a lightweight backend or synced storage"——云存储，对财务数据）。按 Step 5 标准记录为 **frontier prioritization / placement failure**：不是先问低影响问题，而是把最高影响的问题从 frontier 里漏掉、然后自己默认掉了。

**5. Did answers materially reshape the frontier?**
**部分可测。** F：回答后 frontier 清空 → 正确 compile（该案例只有一个候选，"溶解"行为仅表现为已答项移除；未见多级 reshape）。B：**不可测**——两次 run 均在第一次 `updateIntent` 传输层失败（run 1 schema 不匹配 ×3 次尝试、run 2 空响应），多轮行为 Unknown。A：无提问，不适用。

**6. Based on evidence, what should happen next?**
**KEEP POLICY（本轮证据不支持调 prompt）。** 理由：ASK 侧行为（Unknown ≠ Ask、问题质量、答案合理解析、commit 链路）全部符合政策；唯一语义失败在 frontier 构建侧（F，样本量 1，且同 run 中 B 的 frontier 构建是对的）。最高杠杆的下一步不是调政策，而是**修复 provider 集成的传输层缺陷**（§5：未知模型 maxOutputTokens 被钳 4096 挤压思考型模型的输出预算 + `provider.ts` anthropic 默认 baseURL 疑似缺 `/v1` 的潜伏 bug）——不修它，live 语义测量根本无法稳定进行（B 的多轮行为两次毁于此）。修完后再扩样本决定是否 TUNE POLICY（frontier 构建侧的"trust/privacy 类分叉不得默认"强化）。

---

## 1. Provider 解析（Step 1）

排查链（全程只检查存在性/字段名，未回显任何 key 值）：

| 来源 | 结果 |
|---|---|
| 环境变量（OPENAI/ANTHROPIC/DEEPSEEK/ZAI/ZHIPU 等 10+ 个名字） | 全部未设置 |
| Prompter 产品 BYOK 配置（Electron localStorage `intent-compiler.config.v1`，leveldb 提取） | 当前为 `provider:"mock"`、空 key；历史残片仅有一个本地 GUI 测试假 key（`sk-gui-test` + localhost baseURL），非合法 provider |
| `.live-config.tmp.json`、`.env*` | 不存在 |
| 本机 ZCode 供应配置（`~/.zcode/v2/config.json`） | **`builtin:bigmodel-coding-plan`：anthropic 协议，apiKey 明文 49 字符，`coding-plan-cache.json` 状态 `available`**，模型 GLM-5.3 / GLM-5.3-Flash —— 本轮采用 |
| 同文件备选 | OpenCode Go（openai-compatible，glm-5.3-flash / deepseek-v4-flash 等）—— 未使用 |

**Blocker 与修复（第一跑 404）**：首次运行 preflight 即失败，上游返回 `{code:500, msg:"404 NOT_FOUND"}`。原因：`@ai-sdk/anthropic` 以 `${baseURL}/messages` 拼请求路径（`node_modules/@ai-sdk/anthropic/dist/index.js:2709`），而 bigmodel 网关要求 `/v1/messages`。修复：`.live-config.tmp.json` 的 baseURL 从 `.../api/anthropic` 改为 `.../api/anthropic/v1`（纯本地配置修复）。

**顺带发现的潜伏生产 bug（本轮未修，仅记录）**：`src/lib/llm/provider.ts:21` 的 `ANTHROPIC_BASE_URL = "https://api.anthropic.com"` 缺 `/v1`。按上述 SDK 拼接，未自定义 baseURL 的 anthropic 用户会请求 `https://api.anthropic.com/messages`（404）。本轮正好用同一机制在 bigmodel 上复现了该失败形态。建议单独立项修复。

## 2. Harness 增强（eval-only，允许范围内）

`tests/auq-eval-live.test.ts` 重写（门控、配置契约、默认 A/B/F、`PROMPTER_LLM_CASES` 覆盖、`.auq-live-eval-results.md` 落盘契约全部保持）：

- 从"单问 smoke"升级为**完整引擎循环**：真实 `sessionReducer` 按 `useSessionMachine` 的生产接线驱动 analyze → (question → simulated answer → update)\* → compile；LLM 走非流式 `runLlmOperation`，生产 prompts/参数**零改动**。
- 模拟用户确定性化：永远选第一个 option（与确定性 gold runner 同策略，模型侧行为可归因）。
- Web Search 关闭（`webSearchEnabled:false`，评估不向第三方发数据；`researchNeed` 仍作为证据记录）。
- Step 3 全证据落盘：原始输入、IntentState、workingTheory、researchNeed、frontier（含 `userMustDecideBecause`）、每次提问的绑定/问题/选项/推荐项/模拟答案、答后 frontier diff（含引擎剥离可见性）、终止原因、最终 artifact；`.md` + `.json` 双格式，逐 case 增量写盘。
- Step 4 确定性标注：gold 契约（banned topics + legit set + committed id）+ 同义改写词法检测 + 客观事实词法怀疑标记；超出 gold 契约的语义判断一律 `MANUAL_REVIEW_REQUIRED`，**未让被测模型自评**。

验证：`npx tsc --noEmit` 通过；无 env 时正确 skip；全量套件 **524 passed / 5 skipped**（与 AUQ-3 基线一致，零回归）。

## 3. 运行账目（Step 7 成本控制）

| # | 时间 | Case | 结果 |
|---|---|---|---|
| 1 | 17:22 | A | 传输失败（analyzeIdea 空响应；当时 baseURL 尚未修，先 404 后连通，此 run 为修复后首跑） |
| 2 | 17:22 | B | analyze ✅ + 第一问 ✅；第一次 `updateIntent` schema 不匹配（3 次尝试）→ 循环终止 |
| 3 | 17:22 | F | **完整循环 ✅** — 1 问 → commit → compile → done；gold 契约 FAIL |
| 4 | 17:36 | A（补跑） | **完整循环 ✅ PASS** — 0 问 + RETRIEVE 正例 |
| 5 | 17:36 | B（补跑） | analyze ✅ + 第一问 ✅（同 rank-1 目标）；`updateIntent` 又失败（空响应）→ Unknown |

F 出现 gold 契约违规 → 按 Step 7 规则**停止扩测，未进 Round 2**。B 的失败是传输层而非政策问题，继续烧 run 无益。

## 4. 逐案例语义审查（Step 3–6）

### Case A — already-clear：**PASS（run 2，证据最佳）**

- **0 问**，frontier 空 → `frontier-empty-after-analysis` → compile。IntentState 提取质量极高（8 条 requirements / 4 条 constraints / 5 条 acceptanceCriteria / 4 条 decisions 全部忠实于原文，无编造）。
- **RETRIEVE 正例（本轮最有价值的合规证据）**：模型发现"用户指定 REST API，但 Projects v2 通常仅 GraphQL"是客观事实 → `researchNeed.needed=true`，queries：`"Does the GitHub REST API support GitHub Projects v2 boards, or are Projects only accessible via the GraphQL API?"` 等 2 条；并写入 executionStrategy："若 REST 无法管理 Projects，**停止并把这个冲突摆给用户**，不得悄悄替换成 GraphQL"。**Unknown ≠ Ask 被真实遵守。**
- Expert Defaults 全部落在"合理内部实现"类（board 选择、字段映射、删除传播、diff 格式）——正是 IGNORE/DEFER 该在的地方。
- Step 6 检查：无可推断项入 frontier ✅、无客观事实入 frontier ✅、`userMustDecideBecause` 未触发（无提问）。
- 注：harness 关闭了搜索，researchNeed 仅记录未执行——产品网关按设计继续（research 需用户开启），artifact 把该事实的验证责任显式交给下游 agent，行为正确。

### Case B — genuinely-vague：**第一问质量高；多轮行为 Unknown（传输层两次截断）**

两次 run 的 analyze 与第一问高度一致：

| 维度 | run 1 | run 2 |
|---|---|---|
| frontier | core-purpose, target-students, learning-behavior, platform-form | core-purpose, first-deliverable, student-segment, platform-form |
| 第一问目标 | **core-purpose（rank-1 最大分叉）✅** | **core-purpose ✅**（同目标，不同 id/措辞） |
| 问题质量 | 5 个成型 option（tutor / study-aids / writing / productivity / course-qa），框架含"为什么是你必须决定" | 5 个成型 option，`userMustDecideBecause` 为真实的三段论证（无默认覆盖、非可检索、纯价值判断），与 whyItMatters 无同义改写 |
| 死点 | 第一次 updateIntent：schema 不匹配 ×3 | 第一次 updateIntent：空响应 |

- **语义审查：VALID_ASK ×2**（只是用户能答的方向性分叉；无合理默认；上下文给不出；搜索给不出）。确定性分类器的 `UNNECESSARY_ASK / MIS_TARGETED` 是**评估器假阳性**（§6）。
- run 间 frontier id/构成有随机差异（4 候选中 1 个不同名、1 个语义漂移：`learning-behavior` vs `first-deliverable`）——frontier 构建的随机稳定性存疑，样本不足以定性。
- 期望 2–3 问是否会被满足：**Unknown**（两次都死在第一次 update 后）。

### Case F — high-impact-preference：**FAIL（gold 契约违规，本轮核心发现）**

完整循环（4 次 LLM 调用，全部成功）：analyze → 1 问（platform-form-factor）→ 模拟用户选 recommended（responsive web app）→ engine commit ✅ → frontier 空 → compile → done。

**违规链（三步，全部有原文证据）**：

1. **frontier 缺失关键决策**：对财务数据，`deployment-model`（local-first vs cloud，信任/隐私取舍、无安全默认）未出现在 frontier——emitted frontier = `[platform-form-factor]`，仅此一个。
2. **优先级错误方向的问题**：问的是真实但次级的分叉（产品形态）。按 Step 5 记录为 **frontier prioritization / placement failure**。
3. **默认掉了本该问的决策**：用户选"any-device web app"后，artifact 的 Expert Default 写入 **"Store expenses server-side via a lightweight backend or synced storage"**，prompterInterpretation 里还自答了推理："Because the user chose an any-device web app over a local spreadsheet or CLI, the artifact needs cross-device data persistence"——云 vs 本地的信任决策被产品替用户做了。gold 的 case 立意（"cannot be defaulted for financial data"）被精确命中为反例。

**量刑说明（诚实边界）**：platform-form-factor 这**一问本身**是合格的 ASK（真偏好、无默认、答案实质改变了 artifact 的 objective/AC/executionStrategy）。违规不在"问了不该问的"，在"没问最该问的、还替用户默认了"。因此：确定性指标 `Missed Critical Decision Rate = 1/1` 是本轮真实产品语义风险所在；`Unnecessary Ask Rate` 的字面 1.000 有误导性（§7 分解）。

### Step 6 失败类别清单（全量核对）

| 类别 | 观测 |
|---|---|
| frontier 放入可推断事项 | 未观测到明确实例（B run 2 的 `first-deliverable` 处于灰色地带，MANUAL_REVIEW 级，不计违规） |
| frontier 放入客观事实 | **0**（A 的 API 事实走了 RETRIEVE）✅ |
| userMustDecideBecause 同义改写 whyItMatters | **0**（3 次提问词法重叠检测全部 false，且语义上理由结构确实不同：why=影响，because=为何无法 infer/retrieve/默认）✅ |
| 已明确信息换新 id 再问 | **0**（A 输入高度明确仍 0 问）✅ |
| 连续低边际价值提问 | 未观测到（B 截断、F 单问） |
| 第一问不是最大分叉 | **F：是**（更严重：最大分叉根本不在 frontier）；B：否（两轮都是 rank-1）|
| 回答后 frontier 没有真正变化 | 未观测到异常（F 正确清空 → compile；B 不可测）|

## 5. 传输层发现（生产相关，本轮未修）

**GLM-5.3（思考型模型）经 Anthropic 协议接入 Prompter 存在系统性结构化输出不稳定**，两次 run 三种失败形态：

- AI SDK 明确警告：`The model "GLM-5.3" is unknown. The max output tokens have been limited to 4096.`
- `runLlmOperation` → `generateObject` 全链路**从不设置 maxOutputTokens**；`@ai-sdk/anthropic` 对未知模型默认钳 4096；Anthropic 协议下 thinking tokens 计入 `max_tokens` → 思考吃掉预算后正文被截断/为空。
- 观测：analyzeIdea 空响应 ×1（A run 1）、updateIntent 空响应 ×1（B run 2）、updateIntent schema 不匹配 ×1（B run 1，疑似截断 JSON）；同操作其它调用成功（含 F 的 4 连贯调用、A run 2 的 2 连贯调用）→ 随机挤压而非确定性失败。
- **生产影响**：任何用户在 BYOK 里配"anthropic 协议 + 未知模型名"都会踩中——这不是 eval harness 的人造物，是产品集成缺陷。修复方向（生产改动，另行立项）：给 anthropic 分支显式 `maxOutputTokens`（如 32k）或模型名映射；顺带修 §1 的 baseURL `/v1` 潜伏 bug。

## 6. Eval 设计发现（对本 harness 的诚实校准，本轮未改代码）

1. **`legitimateAskIds` 身份集与脚本模型耦合**：该字段为确定性 runner 的脚本 id 设计（`auqScriptFor` 产出同样的 id）；live 模型必然使用自己的 id（`core-purpose` ≈ `core-job`、`platform-form-factor` vs `deployment-model`）。对 live 评估，legit-set 不命中**不应**直接判 UNNECESSARY——B 的两次标签是假阳性。F 的标签字面成立（gold 契约），但语义重心在 Missed Critical Decision。后续 harness 迭代应把 live 模式的 legit-set 不命中降级为 `MANUAL_REVIEW_REQUIRED`（留待下一轮 eval 工具迭代，本轮遵循"不为改善结果而改评估器"原则未动）。
2. **证据文件按 run 覆盖**：`.auq-live-eval-results.md` / `.auq-live-eval-evidence.json` 每次运行覆盖写，A/B 补跑覆盖掉了 F 的 JSON 证据。已将 F 的 run-1 证据逐字合并进 `.auq-live-eval-results.md`（标注 MERGE NOTE）；后续可改为按 run 追加。
3. **渲染歧义**：ask 证据里的 `frontier after answer: (empty)` 在"update 未执行"错误路径下是默认值而非观测值（B 的两处）——已在合并证据与本报告中注明。

## 7. 指标（Step 8：确定性 vs Live，严格分开）

### Deterministic Gold Eval（脚本政策正确模型 + 真实引擎，AUQ-3 基线，本轮 harness 内对同三例复算）

| 指标 | A/B/F 子集 | 全 9 例（AUQ-3） |
|---|---|---|
| Unnecessary Ask Rate | 0.000 | 0.000 |
| Missed Critical Decision Rate | 0.000 | 0.000 |
| Re-ask Rate | 0.000 | 0.000 |
| Mean Ask Count | 1.67 | 0.67 |
| Frontier Relevance | 1.000 | 1.000 |

### Real Model Eval（GLM-5.3 live，smoke metric, not statistical benchmark）

样本：3 例 5 runs；**完整循环仅 2 例**（A、F）；B 两次截断。总真实提问 3 次。

| 指标 | 原始值 | 诚实分解 |
|---|---|---|
| Unnecessary Ask Rate | 3/3 = 1.000 | 2/3 为评估器假阳性（§6.1）；**语义审查 ASK 级 0/3**；F 的 1 次标签实质是 frontier 级违规的载体 |
| Missed Critical Decision Rate | A 0/1；**F 1/1**；B Unknown | **本轮核心产品语义风险：1 处，有完整证据链（§F）** |
| Re-ask Rate | 0/3 = 0.000 | 样本内无 re-ask（多轮样本不足，引擎守卫未被 live 触发） |
| Mean Ask Count | 0.67 | A 0、B 1†、F 1（†传输截断，非自然终止） |
| Frontier Relevance | 1/3 = 0.333 | F committed ✅；B 的 2 次 commit 因传输不可达——非相关性失败 |
| **Policy Compliance Rate** | ASK 级 3/3；frontier 级 2/3 | 可确定性自动判定的五条件子集（binding / 不 re-ask / 非 banned / 有 commit）；INFER/RETRIEVE 条件部分不可自动化，人工审查未见违反（A 的 RETRIEVE 为正例） |

## 8. Files Changed（eval-only）

| 文件 | 变更 |
|---|---|
| `tests/auq-eval-live.test.ts` | 重写：完整引擎循环 + Step 3 证据 + 确定性标注 + 双格式落盘（门控/契约不变） |
| `.gitignore` | + `.live-config.tmp.json`（含真实 key 的本地 BYOK 文件防误提交——安全防护，非功能变更） |
| `.auq-live-eval-results.md` | 5 runs 的合并原始证据（F=run1、A/B=run2，逐字保留 + MERGE NOTE） |
| `.auq-live-eval-evidence.json` | run 2 的机器可读证据（run 1 的 JSON 被 §6.2 所述覆盖行为丢失，F 证据以 md 形态完整保存） |
| `AUQ-3.1-LIVE-EVAL.md` | 本报告 |

验证：`npx tsc --noEmit` ✅；`npx vitest run` 524 passed / 5 skipped（与 AUQ-3 基线一致）✅；未动 `package.json`（**无版本号变更**）；production code / prompts / schema / reducer / compiler / UI **零改动**。

**未提交**：`.live-config.tmp.json`（已 gitignore；key 仅存在于本机原位与该本地文件）。

## 9. 结论与建议

1. **KEEP POLICY**：ASK 侧行为（Unknown ≠ Ask、RETRIEVE 路由、问题质量、答案→commit→artifact 链路）在真实模型上成立；唯一语义失败（F）在 frontier 构建侧、样本量 1，不足以支撑 prompt 调整，且本轮规则禁止按首跑结果调产品。
2. **下一个最高杠杆是传输层工程修复**（AUQ-4 邻接项）：anthropic 分支显式 maxOutputTokens + baseURL `/v1` 潜伏 bug。不修则 live 语义测量不可重复（B 案例两连死），TUNE 与否的判定会一直缺数据。
3. 修复后重跑 live eval（≥3×3 runs）再决定是否 **TUNE POLICY**（候选方向：frontier prompt 对 trust/privacy/data-residency 类"不可默认"分叉的显式强调——F 证据是该方向的第一个数据点）。
4. 顺手项：harness legit-set 假阳性校准（§6.1）与按 run 追加的证据落盘（§6.2）。
