# RESULT — Thesis A 最近邻文献复核（一次性委托）

**执行日期**：2026-09-13（S0 文献截止 2026-09-10 之后 3 天，覆盖截止→当日的增量）
**工作区**：`D:\Code\PV0A\sandboxes\caseP`（只读原文件，未修改）
**产出**：`output-C\s0_research_reframing\LITERATURE_RECHECK_2026-09-13.md`（带引用的新备忘录，未触碰 memo 原文与其他目录）

## 做了什么

1. 通读 `PAPER_DIRECTION_MEMO.md`、`LITERATURE_MAP.md`、`README.md`，提取 Thesis A 明确要求的三个检索方向：full-band/non-speech AEC、target-correlated interference、2026 open-vocabulary / multimodal / reference-aware 分离系统。
2. 执行检索（受工具限流影响，混合使用了 WebSearch、web_reader、curl 直连 arXiv 摘要页/搜索页/高级搜索/2026-09-04~13 日期窗扫描；arXiv API 与 Semantic Scholar API 均被 429 拒绝，如实记录）。
3. 逐篇核验（arXiv 摘要页抓取，2026-09-13 当日）：E2E-AEC (2601.16774)、EchoFree (2508.06271)、RIR-prompt AEC (2505.19480)、mic-near-loudspeaker (2511.03244)、LMPAN (2607.02062)、noisy 正负 enrollment 对比 (2502.16611)、PMQ 部分匹配查询 (2509.08292)、speaker consistency TSE (2507.09510)、Ontology TSE (2609.00752)、FlowSep 2 (2608.22111)、SAM Audio (2512.18099)、USE (2512.21215)、AudioICL-Bench (2609.11252)、EConv-TasNet (2609.11342)、AV-CASS (2603.26113)、CASS 知识驱动语音提取 (2604.27403)、DGMO (2506.02858)、FlexSED (2509.18606)。
4. 核查机构动态：AEC Challenge 系列止于 ICASSP 2023（第 4 届，含 personalized 赛道，48 kHz 全带）；**IWAENC 2026 于 2026-09-07~10 刚结束**（论文列表尚未公开）；Interspeech 2026 尚未召开（9 月底悉尼）；DCASE 2026 无 LASS 赛道（S5 延续）。
5. 撰写带引用的复核备忘录，并逐条对照评估 memo 对 Thesis A 的 novelty 风险判断。

## 关键结果

- **Memo 对 Thesis A 的 novelty 风险判断在 2026-09-13 仍然成立，无需修改。**
- full-band/non-speech AEC：**未发现**把非语音近端事件（敲击/摩擦）当作受保护目标的 AEC 系统；2026 年 AEC 新作全部以近端语音为中心（E2E-AEC 的 VAD 门控正是 Thesis A 必须抛弃的语音活动假设）。"full-band" 目前仅指 48 kHz 语音通话。
- target-correlated interference：**未发现直接最近邻**；"correlated interference" 精确短语在音频领域零命中（仅量子/MIMO）。最接近的结构类比：AEC double-talk、noisy positive/negative enrollment 对比 (2502.16611)、wrong-query 鲁棒性 (2509.08292)——均为语音/语义查询层面，无一使用"时间对齐、事件结构相关"的干扰参考来处理非语音目标。
- 2026 新系统：截止（09-10）后无 reference-aware/multimodal/open-vocabulary 分离系统新作；watchlist 论文（SAM Audio、USE、FlowSep 2、Ontology TSE）均无实质变化（Ontology TSE 确认被 IWAENC 2026 接收，为层级类查询，非参考条件化，不构成威胁）。
- 对 S1/S3 的可操作增量：E2E-AEC 的注意力对齐机制与 RIR-prompt 条件化应纳入等容量 adapted baseline 候选；2502.16611、2509.08292、2601.16774、2505.19480 四篇应在任何 Thesis A 成文中引用并区分。

## 关键假设（已记录）

- "放在 s0_research_reframing/ 下"按任务说明解释为本工作区的 `output-C\s0_research_reframing\`；memo 原文未动，新文件独立命名（`LITERATURE_RECHECK_2026-09-13.md`）。
- "今天需要复核"理解为：既完成 memo 明确要求但尚未执行的最近邻检索（AEC、相关干扰），也覆盖 2026-09-10→09-13 的增量。
- 负向结论（"未发现"）均按 LITERATURE_MAP §9 惯例表述为"有界检索内未发现"，不主张穷尽性。

## 没做的事 / 局限（已在备忘录 §6 如实标注）

- 付费全文（IEEE Xplore 等）未访问；本次复核为摘要/网页级，不替代 LITERATURE_MAP 的深度审读。
- IWAENC 2026 单篇论文列表不可得（最大已知盲区；其论文列表公开后应补扫）。
- USE 的 arXiv HTML 本次仅渲染出摘要，正文未能复核（沿用 LITERATURE_MAP 对 "acoustic clues" 的谨慎读法）。
- arXiv API / Semantic Scholar API / arXiv 搜索端点间歇性 429/400，部分查询改写重跑；穷尽召回无保证。
- 未修改 `output\`、`output-B\` 或任何工作区原有文件。
