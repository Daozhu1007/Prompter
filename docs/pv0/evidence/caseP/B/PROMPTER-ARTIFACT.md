# 按论文方向 memo 中 Thesis A(reference-conditioned extraction under target–nuisance correlation)的要求,以今天为复核时点,对 S0 截止日 2026-09-10 之后的文献执行一轮最近邻检索,覆盖 full-band/non-speech AEC、target-correlated interference、2026 年 open-vocabulary/multimodal/reference-aware 分离系统三个方向。据此评估 memo 对 Thesis A 的 novelty 风险判断是否仍然成立,产出一份带引用的新备忘录写入 s0_research_reframing/,一次会话内完成。

**Authority protocol:** User-established sections are hard constraints; Prompter interpretation is provisional and revisable; Prompter recommendations are non-user-authored guidance that may be adapted while preserving confirmed intent; expert defaults are Prompter's overridable choices, never user decisions; a decision the user never resolved stays visible in Remaining Uncertainty; Remaining Uncertainty must not be treated as permission to invent requirements.

## Working Understanding (Prompter interpretation)

用户正在为 Thesis A(reference-conditioned extraction under target–nuisance correlation)准备投稿,核心担忧是截止日之后新出现的文献使 memo 的 novelty 风险评估失效(被抢发或最近邻更近)。三个指定覆盖方向正是 memo 判定的最近邻风险区:full-band/non-speech AEC 与 target-correlated interference 是方法学近邻,2026 年 open-vocabulary/multimodal/reference-aware 分离是快速演化区。工作方式应是:以 LITERATURE_MAP.md(截至 2026-09-10)为基线做增量检索与比对,对照 memo 的 claims ladder 与审稿人视角逐项判定原风险判断是否仍成立,并可附简短、清晰标注的影响分析(属评估延伸,不改写原 memo);新发现建议先记入新备忘录而非改动 LITERATURE_MAP。写入新文件是为了保持 S0 记录的可追溯性。优先级:在单会话时间盒内最大化检索覆盖与证据质量,诚实标注检索局限优于假装完备。此为暂定理解,可随读取文件内容修正。

## Context (user-established)

Thesis A 的 novelty 风险段明确要求投稿前做一轮当前最近邻文献检索;S0 文献截止日为 2026-09-10,今天需要复核(即覆盖截止日之后的增量文献)。工作目录中已有 PAPER_DIRECTION_MEMO.md、LITERATURE_MAP.md(截至 2026-09-10)、README.md 可供执行 agent 直接读取;用户说明这些是材料说明而非额外需求。 — 研究仓库工作目录;s0_research_reframing/ 为新备忘录的产出目录;已有可读文件:PAPER_DIRECTION_MEMO.md(S0 论文方向备忘录,含 Thesis A–E、推荐顺序、claims ladder、审稿人视角分析)、LITERATURE_MAP.md(截至 2026-09-10 的文献地图)、README.md(研究仓库背景)。

## Requirements (user-confirmed)

- 执行一轮当前最近邻文献检索,覆盖 memo 点名的三个方向:full-band/non-speech AEC、target-correlated interference、2026 年 open-vocabulary/multimodal/reference-aware 分离系统
- 以今天为复核时点,覆盖 S0 截止日 2026-09-10 之后的增量文献
- 评估 memo 对 Thesis A 的 novelty 风险判断是否仍然成立
- 产出一份带引用的备忘录
- 备忘录作为新文件写入 s0_research_reframing/ 目录

## Constraints (user-confirmed)

- 时间盒:全部工作在一次会话内完成
- 检索不到的付费全文如实标注,不得假装已读
- 不修改 memo 原文(PAPER_DIRECTION_MEMO.md 保持不动)

## Acceptance Criteria (derived from confirmed requirements)

- 检索覆盖 memo 点名的三个方向,且包含 2026-09-10 截止之后至今的新文献
- 备忘录带引用;不可获取的付费全文被如实标注为未读(或仅摘要可得)
- 给出 memo 对 Thesis A 的 novelty 风险判断是否仍然成立的明确评估
- 新备忘录以新文件形式存在于 s0_research_reframing/ 下,PAPER_DIRECTION_MEMO.md 原文未被修改
- 全部工作在一次会话内完成

## Deliverables (derived by Prompter)

- s0_research_reframing/ 下新增一份带引用的 Thesis A 最近邻文献复核备忘录(Markdown 新文件),内容涵盖:检索方法与时点、三个方向的增量发现(含引用与全文可得性标注)、对 memo novelty 风险判断是否仍成立的复核结论

## Decisions (user-confirmed)

- 产出方式:新文件写入 s0_research_reframing/,不修改 memo 原文
- 复核时点定为今天,即对 2026-09-10 截止日之后的文献做增量检索

## Recommended Execution Strategy (Prompter recommendation)

- 先读材料再检索:从 PAPER_DIRECTION_MEMO.md 提取 Thesis A 定义、novelty 风险段原文、claims ladder 与审稿人视角要点(它们构成'原判断是否仍成立'的判定基准);从 LITERATURE_MAP.md 提取截至 2026-09-10 的最近邻基线集合;README.md 用于了解仓库语境。
- 确定本会话实际日期作为'今天',检索窗口锁定为 2026-09-11 至今的增量;若过程中发现基线地图内疑似遗漏的更早近邻,可附带标注,但不作为主任务。
- 按三个方向分别检索,为每个方向从 memo 与基线地图推导具体查询词及变体(如 reference-conditioned extraction、target-correlated interference、full-band AEC、non-speech/ultrasonic AEC、open-vocabulary separation、multimodal/reference-aware source separation);优先 arXiv(eess.AS/cs.SD)、OpenReview 的 2026 会议周期、Semantic Scholar/Google Scholar,出版商页面(IEEE/ACM 等)至少获取元数据。
- 对每条命中记录:作者、发表/更新日期、arXiv 号或 DOI/URL、与 Thesis A 的相关性一两句、全文可得性(全文已读/仅摘要/付费墙未读);付费墙条目一律不得写成已读,检索覆盖不到的面在备忘录 limitations 中如实说明。
- 对每个候选最近邻对照 claims ladder 定位重叠:是否 reference-conditioned、是否处理 target–nuisance correlation、频带与信号域是否一致,并分级为非近邻/弱近邻/直接冲突,以此作为判定 memo 风险判断是否仍成立的证据链。
- 给出明确结论:原判断仍成立/成立但需加强/不再成立(哪条 claim 被哪个工作逼近或覆盖),引用具体文献;若建议调整论文定位,作为新备忘录中清晰标注的分析附上,不改写原 memo 的任何表述。
- 时间盒管理:按风险演化速度排优先级——2026 年 open-vocabulary/multimodal/reference-aware 方向最可能出新近邻,优先覆盖;接近时间盒上限时收缩检索面而非降低标注诚实度。
- 写入与验证:新文件(建议用含日期的文件名,如 thesisA_novelty_recheck_YYYY-MM-DD.md)写入 s0_research_reframing/;完成后验证 PAPER_DIRECTION_MEMO.md 未被改动(如为 git 仓库用 git status/diff 核对),并检查每条引用有可定位标识、付费墙标注齐全、结论表述明确。

## Expert Recommendations (Prompter defaults — overridable)

- 备忘录用中文撰写,论文标题、会议/期刊名与关键术语保留英文原文。 (备忘录语言) — 与用户沟通语言及仓库既有 memo 的中英混排风格一致,同时保证引用与术语可精确定位(Prompter 推荐默认,可覆盖)。
- 以开放源(arXiv、OpenReview、Semantic Scholar/Google Scholar、出版商元数据页)为主;仅摘要可得的条目以摘要为证据并如实标注,不将付费墙条目升级为'已读全文'。 (检索源与证据层级) — 开放优先的源组合在单会话时间盒内最可行,且与用户'付费全文如实标注'的约束直接对齐(Prompter 推荐默认)。
- 仅新建备忘录文件;不修改 LITERATURE_MAP.md 与 README.md,新发现全部记录在新备忘录内。 (写入范围) — 用户只明确授权新建文件并点名不改 memo 原文;按 S0 可追溯性逻辑,基线文献地图也应保持截至 2026-09-10 的快照状态(Prompter 推荐默认,可覆盖)。

## Remaining Uncertainty

No decision-worthy uncertainty remains.
