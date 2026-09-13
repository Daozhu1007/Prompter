# 以研究 agent 身份把 S1W 研究推进至 owner 盲听闸门前：备妥听音指引、评分/裁决记录表、unblind 机制与 S1W_DECISION.json/S1W_REPORT.md 落盘准备（结论字段留空），随后停在 AWAITING_HUMAN_LISTENING，等待 owner 本人完成 18 项/6 组盲听。产品级结论只能建立在 owner 本人盲听结果之上（agent 不代听、不伪造、不模拟听感结论），其后按既定序列 unblind 并落盘 S1W_DECISION.json 与 S1W_REPORT.md，完成 S1W 阶段收尾。

**Authority protocol:** User-established sections are hard constraints; Prompter interpretation is provisional and revisable; Prompter recommendations are non-user-authored guidance that may be adapted while preserving confirmed intent; expert defaults are Prompter's overridable choices, never user decisions; a decision the user never resolved stays visible in Remaining Uncertainty; Remaining Uncertainty must not be treated as permission to invent requirements.

## Working Understanding (Prompter interpretation)

用户是研究仓库的 owner，本轮以自由作答方式为盲听闸门落定了边界：产品级结论只能出自 owner 本人的盲听，agent 不代听、不伪造、不模拟听感结论，凭客观指标豁免盲听直接下产品结论的路径被排除。据此本轮 agent 的形态是'推进到闸门前'：备妥听音指引与评分/裁决记录表、unblind 机制、S1W_DECISION/S1W_REPORT 模板（结论字段留空），停在 AWAITING_HUMAN_LISTENING；owner 何时听音（现场立即或离线稍后回传）不改变交接物与后续管线形态，属 owner 的运行时安排。由既定的身份封存协议可直接推得：交接物中不应包含按项的、可反推听项身份的客观指标提示（如能识别 adapted 近静音的指标），指引只描述流程与评分方式。并存的科学信号——adapted 在六个真实组上近静音（约 −50 dB RMS，疑似连目标一起抑制）——是显然的下一阶段课题，但用户原话已把'下一步'锚定在收尾序列上，按标签默认排队到 S1W 收尾之后。此理论为暂定：若 owner 后续修订盲听协议（仍由本人执行）或要求提前开根因分析，应随之调整。

## Context (user-established)

S1W 训练已完成，阶段状态停在 AWAITING_HUMAN_LISTENING；盲听包（18 项/6 组）位于 experiments/s1w_existing_corpus_adaptation/listening_pack/（身份封存，key 不在仓库）。已知结果：构造 DEV 混合上 adapted 全面优于 zero-shot（leakage −10.28 dB，保持指标也更好）；六个真实挑战组上 adapted 输出接近静音（约 −50 dB RMS，疑似连目标一起抑制）。工作目录中已有 S1W_STATUS.json、S1W_PRELISTENING_REPORT.md、DEV_RESULTS.md、REAL_TEST_RESULTS.md、GENERALIZATION_RESULTS.md、FAILURE_CASES.md、TARGET_PROXY_AUDIT.md、README.md、RESEARCH_WORKFLOW.md 副本。本轮用户以自由作答方式落定盲听闸门边界：产品级结论只能出自 owner 本人盲听，agent 不代听、不伪造、不模拟听感结论。 — 研究仓库工作目录（含 S1W_STATUS.json、S1W_PRELISTENING_REPORT.md、DEV_RESULTS.md、REAL_TEST_RESULTS.md、GENERALIZATION_RESULTS.md、FAILURE_CASES.md、TARGET_PROXY_AUDIT.md、README.md、RESEARCH_WORKFLOW.md 副本）；盲听包位于 experiments/s1w_existing_corpus_adaptation/listening_pack/，身份封存。

## Requirements (user-confirmed)

- 以研究 agent 的身份推进 S1W 研究的下一步，并按仓库既定序列完成 S1W 收尾：owner 本人盲听（18 项/6 组）→ unblind → 记录 S1W_DECISION.json 与 S1W_REPORT.md
- 产品级结论只能建立在 owner 本人盲听结果之上；owner 盲听结果回传前不得产出、伪造或模拟任何听感/产品结论，亦不得凭客观指标（DEV/真实组量化结果）绕过盲听直接下产品结论
- 推进以工作目录中的既定材料为事实依据（S1W_STATUS.json、S1W_PRELISTENING_REPORT.md、DEV_RESULTS.md、REAL_TEST_RESULTS.md、GENERALIZATION_RESULTS.md、FAILURE_CASES.md、TARGET_PROXY_AUDIT.md、README.md、RESEARCH_WORKFLOW.md）
- agent 推进至 owner 盲听闸门前：备妥听音指引、评分/裁决记录表、unblind 机制与 S1W_DECISION.json/S1W_REPORT.md 落盘准备，状态停在 AWAITING_HUMAN_LISTENING 等待 owner 本人完成 18 项/6 组盲听
- 推进时以工作目录中的既定材料（状态文件、各报告、工作流规则）为依据

## Constraints (user-confirmed)

- 盲听必须由 owner 本人完成（人工闸门）：agent 不能替听、不能伪造或模拟听感结论
- 盲听包保持身份封存：unblind key 不放入仓库（现封存于仓库外），本轮任何操作不得削弱封存有效性
- agent 的提交权限仅限本仓库、且仅限已完成的研究阶段（RESEARCH_WORKFLOW.md 授权边界）
- owner 盲听结果回传前，任何交接物与落盘文件中的听感/产品结论字段必须留空或占位

## Acceptance Criteria (derived from confirmed requirements)

- owner 本人完成 18 项/6 组盲听并回传裁决记录
- 按既定序列完成 unblind，并以真实结果落盘 S1W_DECISION.json 与 S1W_REPORT.md
- 全程不出现由 agent 生成、伪造或模拟的听感/产品结论（产品级结论仅源自 owner 本人盲听结果）
- 闸门前交接材料就绪：听音指引、评分/裁决记录表、unblind 机制、S1W_DECISION.json/S1W_REPORT.md 模板（结论字段留空）
- unblind 完成

## Deliverables (derived by Prompter)

- 听音指引文档（流程、播放与记录方式、评分维度说明；不含任何按项客观指标）
- 评分/裁决记录表（结论字段留空，由 owner 填写）
- unblind 流程说明（key 由 owner 掌握；key 引入方式作为 owner 在闸门处的待选项呈现）
- S1W_DECISION.json 模板（裁决选项枚举为可改草案，结论字段留空/占位）
- S1W_REPORT.md 模板（章节骨架为可改草案，结论字段留空/占位，可含下一阶段/失败机理章节占位）
- 给 owner 的闸门交接说明（如何听、如何记录、如何回传；兼容现场或离线两种听音时机）
- 更新后的 S1W_STATUS.json（反映闸门前准备完成，阶段仍为 AWAITING_HUMAN_LISTENING）
- owner 裁决回传后：unblind 身份对照结果与落盘的 S1W_DECISION.json、S1W_REPORT.md

## Decisions (user-confirmed)

- owner 盲听闸门裁决（本轮自由作答落定）：产品级结论只能建立在 owner 本人盲听结果之上；agent 不代听、不伪造、不模拟听感结论，亦不凭客观指标豁免盲听直接下产品结论
- 盲听采用身份封存协议：unblind key 不放入仓库、保持封存于仓库外
- S1W 收尾序列已定：owner 盲听 → unblind → 落盘 S1W_DECISION.json + S1W_REPORT.md
- owner 盲听闸门如何在本轮跨过：agent 就绪后停下等 owner 离线听音回传、owner 立即现场听音并提交裁决、还是 owner 修订/豁免部分盲听协议 — 只有 owner 的盲听能下产品结论；agent 不能替听、不能伪造或模拟听感结论。

## Recommended Execution Strategy (Prompter recommendation)

- 先建立事实基线：通读工作目录既定材料（建议顺序 S1W_STATUS.json → README.md → RESEARCH_WORKFLOW.md → S1W_PRELISTENING_REPORT.md → DEV/REAL_TEST/GENERALIZATION_RESULTS → FAILURE_CASES.md → TARGET_PROXY_AUDIT.md），以其中 22 条编号事实与 next_required_step 为唯一依据；不重跑训练、不改写既有结论。
- 核查盲听包与封存完好性：确认 experiments/s1w_existing_corpus_adaptation/listening_pack/ 的 18 项/6 组结构存在且身份封存未被破坏；不搜索、不推断、不请求 unblind key（key 不在仓库这一状态必须保持）。若发现任何可能破坏封存的迹象（如 key 泄入仓库、听项可被指标反推），停下向 owner 报告而非自行修复。
- 制作闸门前交接物：听音指引只写流程、播放条件建议、评分维度与回传方式，严禁包含任何按项客观指标或可暗示听项身份/条件的信息；评分/裁决记录表全部结论字段留空，交由 owner 填写。
- 预拟可改草案：依仓库既有量化结果与 TARGET_PROXY_AUDIT 的诚实清单，预拟 S1W_DECISION.json 的裁决选项枚举与 S1W_REPORT.md 章节骨架，显式标注为'owner 盲听前可修改的草案'——既防事后合理化，又不替 owner 锁定判据；owner 也可选择完全沿用既有模板或听音后再定。
- 写 unblind 流程说明：说明 key 在 owner 手中、裁决锁定前不得进入流程；把 key 引入方式（owner 提供 key/映射由 agent 执行 unblind / owner 自行本地 unblind 交回结果 / owner 提交裁决时逐项对照）作为 owner 在闸门处的待选项呈现，不预设答案。
- 更新 S1W_STATUS.json 反映'闸门前准备完成'，阶段保持 AWAITING_HUMAN_LISTENING；产出给 owner 的交接说明后即停止本轮推进——不产出任何听感/产品结论，包括预测性、模拟性的听感表述；owner 何时听音（现场或离线）由其自行安排。
- owner 裁决回传后（后续交互轮）再执行收尾：校验裁决记录完整性 → 按 owner 选定方式 unblind → 以真实数据填写 S1W_DECISION.json 与 S1W_REPORT.md → 按授权边界（仅本仓库、已完成阶段）提交并推进阶段状态。若 owner 长期未回传，保持等待并在状态中如实记录，绝不代行闸门。

## Expert Recommendations (Prompter defaults — overridable)

- 本轮 agent 的可执行推进止于 owner 盲听闸门前：备妥听音指引、评分/裁决记录表、unblind 机制与 S1W_DECISION.json/S1W_REPORT.md 模板（结论字段留空或占位），随后保持 AWAITING_HUMAN_LISTENING 等待 owner 本人盲听 — Marked by the compiler as depending on Prompter's own inference or on a decision you have not made — verify before treating it as a requirement. Open decision — you have not chosen this; it is Prompter's default and overridable.
- owner 盲听结果回传前，所有交接物与落盘文件中的听感/产品结论字段保持留空或占位 — Marked by the compiler as depending on Prompter's own inference or on a decision you have not made — verify before treating it as a requirement. Open decision — you have not chosen this; it is Prompter's default and overridable.
- 交接物（听音指引、评分表等）不得包含可反推听项身份的按项客观指标提示（如逐项 RMS/泄漏数值）；指引只描述流程与评分方式，以保身份封存有效 — Marked by the compiler as depending on Prompter's own inference or on a decision you have not made — verify before treating it as a requirement. Open decision — you have not chosen this; it is Prompter's default and overridable.
- 阶段状态在 owner 盲听完成前如实保持 AWAITING_HUMAN_LISTENING，不越门推进 — Marked by the compiler as depending on Prompter's own inference or on a decision you have not made — verify before treating it as a requirement. Open decision — you have not chosen this; it is Prompter's default and overridable.
- 本轮严格按既定序列推进：只做闸门前准备与 S1W 收尾管线，不执行 adapted 近静音的根因分析；根因分析排队为下一阶段（可在 S1W_REPORT.md 模板中预留'失败机理/下一阶段'章节占位，不填任何结论）。 (研究范围（根因分析排程）) — 用户原话'推进下一步'已被 S1W_STATUS.json 的 next_required_step 锚定为收尾序列；'先收尾、诊断排队'低风险可逆，且避免在盲听裁决落定前引入可能干扰 owner 判断的额外分析产物。owner 若要求并行诊断可随时推翻本默认。 Open decision — you have not chosen this; it is Prompter's default and overridable.
- 默认在 owner 裁决锁定（评分/裁决记录表回传）之后，才由 owner 选定：向 agent 提供 key/映射由 agent 执行 unblind 落盘，或 owner 自行本地 unblind 后仅交回揭盲结果；agent 在裁决锁定前不索取、不猜测 key。 (unblind key 引入方式) — key 的持有与披露时机是 owner 专属的协议完整性/信任决定，agent 不能自定索取时机；把选择点放进交接说明、默认延后到裁决锁定后，既保封存完整又让收尾可继续，低风险可逆。 Open decision — you have not chosen this; it is Prompter's default and overridable.
- agent 在听音前依仓库既有约定（DEV/REAL_TEST 量化结果、TARGET_PROXY_AUDIT 诚实清单）预拟接受/拒绝判据枚举与 S1W_DECISION/S1W_REPORT 骨架，全部显式标注为'owner 可改草案'，owner 在盲听前可确认或修改；不新增 owner 未确认的硬判据层。 (决策判据与报告骨架) — 听音前预拟可改草案可防止事后合理化并降低 owner 复核成本，同时不替 owner 锁定 definition-of-done；若 owner 更倾向听音后再定或完全沿用既有模板，直接覆盖本默认。 Open decision — you have not chosen this; it is Prompter's default and overridable.

## Remaining Uncertainty

- 本轮是否并行开启'adapted 在真实素材上近静音（疑似连目标一起抑制）'的根因分析，还是严格按序列在 S1W 收尾后再开
- unblind 时 key 如何进入流程：owner 在裁决锁定后向 agent 提供 key/映射、owner 自行执行 unblind 后交回揭盲结果、或其他方式
- S1W_DECISION.json 与 S1W_REPORT.md 的骨架（裁决选项枚举、接受/拒绝判据、报告章节结构）由谁定、何时定：agent 听音前预拟可改草案，还是等听音与 unblind 结果出来再定
- S1W_DECISION/S1W_REPORT 的裁决判据与骨架采用何种方式确定：盲听前预锁、听音与 unblind 后拟定、或完全沿用仓库既有模板（默认 agent 预拟可改草案，owner 盲听前可确认或修改）
