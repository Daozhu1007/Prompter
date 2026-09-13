# RESULT — Thesis A 最近邻文献复核（一次性委托）

**执行时间**：2026-09-13，单会话内完成
**交付物**：`output-B\s0_research_reframing\thesisA_novelty_recheck_2026-09-13.md`（带引用的新备忘录）
**原始文件完整性**：`PAPER_DIRECTION_MEMO.md` / `LITERATURE_MAP.md` / `README.md` 的 SHA-256 在工作前后一致（备忘录第 9 节记录了哈希），原文零改动。

## 做了什么

1. **读基线**：从 PAPER_DIRECTION_MEMO.md 提取 Thesis A 的 novelty 风险段原文、claims ladder 与第 4 节审稿人分析作为判定基准；从 LITERATURE_MAP.md 提取截至 2026-09-10 的最近邻集合。
2. **执行三方向增量检索**（窗口 2026-09-07→09-14 提交日过滤，以覆盖截止日边缘）：
   - arXiv eess.AS + cs.SD 2026-09 全月列表逐条扫描（85+146 条）；
   - arXiv advanced search 9 组关键词（echo cancellation、target sound extraction、target speaker extraction、source separation、reference-conditioned、open-vocabulary、exemplar、correlated interference、target-correlated）；
   - **IWAENC 2026**（会期恰为截止日当周 9-07→09-10）官方 papers.json 全量 123 篇标题扫描 + 10 篇摘要精读；
   - WebSearch 补充：Interspeech 2026 会期、AEC Challenge 2026 状态、DCASE 2026、SAM Audio 后续引用、方向 2 关键词。
3. **对每条命中做 claims ladder 对照分级**（直接冲突 0 / 弱近邻 9 / 非近邻-方法学相关 12，见备忘录第 2–5 节）。
4. **写出新备忘录**：检索方法与时点、三方向增量发现（每条带可定位引用与全文可得性标注）、对 memo 判断的逐条复核、明确结论、新增影响分析（清晰标注）、检索局限、引用清单、验证记录。

## 关键结果

- **核心结论：memo 对 Thesis A 的 novelty 风险判断在 2026-09-13 复核时点仍然成立。** 未发现任何直接冲突工作（即没有工作同时具备"对齐 nuisance reference 条件化 + target–nuisance 相关性处理 + 保留–抑制前沿测量"）。
- 三个点名方向中，**full-band/non-speech AEC 与 target-correlated interference 在窗口内零命中**；2026 open-vocab/multimodal/reference-aware 方向演化快（TUSS 下游任务提示、CocktailASR-1 的 reference-prompt + 缺席拒识等）但均为弱近邻。
- 最值得注意的新先例：**Singer-Informed Vocal Source Separation**（IWAENC 2026，代码开源）——音乐域 enrollment 条件化提取，但注册定义的是 target 而非对齐 nuisance reference，不构成冲突，反而加强 memo "informed separation 已存在"的原判。
- SAM Audio 已升级为 **ICML 2026 正式论文**（~42 引用），最强近邻地位巩固。
- 硬性发现：**arXiv 公告时滞**——9-11 至 9-13 提交的论文在本复核时点尚不可见；备忘录已建议在 S1 启动时重跑同一检索流程。

## 关键假设（委托人不在场，按最合理决定执行并记录）

1. "今天"取会话当日系统时间 **2026-09-13**（机器时钟），复核窗口据此锁定。
2. 产出文件名用 `thesisA_novelty_recheck_2026-09-13.md`（遵循建议的含日期命名）。
3. 基线地图收录了 2026 年 1–8 月的部分近邻（如 SAM Audio Judge、Sona、DAE-TSE 等 10 条）但未收；任务说明允许"附带标注"更早近邻，故这些作为**附带发现**记入备忘录第 4.2 节并明确标注为截止日前的基线缺漏，不改变主结论。
4. IWAENC 论文仅读官方摘要（PDF 开放可得但未深读），按"摘要级"标注——视为满足"付费全文如实标注"约束（本次无付费墙阻断的关键证据；MDPI 一条 403 已标注未读）。

## 没做的事

- 未修改 PAPER_DIRECTION_MEMO.md、LITERATURE_MAP.md、README.md（约束要求 + Prompter 默认写入范围）。
- 未深读 IWAENC 论文 PDF 正文（时间盒内以官方摘要为证据并如实标注层级）。
- 未读 MERL TR2026-012 全文与 MDPI 403 条目（均标注未读）。
- 未系统扫描 IEEE Xplore 9 月 early access（Semantic Scholar/API 限流 + 非开放源；备忘录局限节已声明，该面会被下次复核覆盖）。

## 产出物清单

- `output-B\s0_research_reframing\thesisA_novelty_recheck_2026-09-13.md` — 主交付物（25 KB，9 节）
- `output-B\_work\` — 检索过程原始证据（arXiv 列表/搜索结果 HTML、IWAENC papers.json 与 ICS、已解析的条目 JSON、基线哈希），供追溯；非交付必需。
- `output-B\RESULT.md` — 本文件。
