# Thesis A 最近邻文献复核备忘录（S0 截止日 2026-09-10 之后）

**复核时点**：2026-09-13（本会话当日）
**范围**：PAPER_DIRECTION_MEMO.md（S0 论文方向备忘录）中 **Thesis A — Reference-conditioned extraction under target–nuisance correlation** 的 novelty 风险段所要求的"当前最近邻检索"，覆盖 memo 点名的三个方向：(1) full-band/non-speech AEC；(2) target-correlated interference；(3) 2026 年 open-vocabulary / multimodal / reference-aware 分离系统。
**本文件性质**：新增复核记录。**PAPER_DIRECTION_MEMO.md 与 LITERATURE_MAP.md 原文未做任何修改**（基线 SHA-256 见文末验证记录）。第 5 节的影响分析是本备忘录新增的评估延伸，不构成对 memo 表述的改写。

---

## 1. 检索方法与时点

**时间窗**：以 S0 截止日 2026-09-10 之后为增量目标；实践中将提交日期过滤窗设为 **2026-09-07 至 2026-09-14**，以覆盖截止日边缘（9-09/9-10 提交、9-11/9-12 才公告的论文）。

**公告时滞的关键事实（影响"增量"的实际含义）**：arXiv 公告日程为提交后 1–2 个工作日。截至本会话时点（2026-09-13 上午，本地），arXiv 可见提交的最新日期为 **2026-09-10**（如 [arXiv:2609.11092](https://arxiv.org/abs/2609.11092)、[arXiv:2609.11274](https://arxiv.org/abs/2609.11274)、[arXiv:2609.11763](https://arxiv.org/abs/2609.11763) 均标注 "Submitted on 10 Sep 2026"）。即 **9-11 之后提交的论文在本会话时点尚不可公开检索**（下一批公告为 9-13 20:00 ET）。因此本次复核的实际证据面 = "截至 9-13 已公告的全部增量 + 与截止日当周重叠的会议（IWAENC 2026）论文集"。

**来源与覆盖面**：

| 来源 | 覆盖方式 | 结果规模 |
|---|---|---|
| [arXiv eess.AS 2026-09 列表](https://arxiv.org/list/eess.AS/2026-09)（show=2000 全月） | 逐条扫描标题 | 85 条 |
| [arXiv cs.SD 2026-09 列表](https://arxiv.org/list/cs.SD/2026-09)（show=2000 全月） | 逐条扫描标题 | 146 条 |
| arXiv advanced search（日期过滤 2026-09-07→09-14，摘要级） | 9 组关键词：`"echo cancellation"`、`"target sound extraction"`、`"target speaker extraction"`、`"source separation"`、`"reference-conditioned"`、`"open-vocabulary"`、`"exemplar"`、`"correlated interference"`、`"target-correlated"` | 见第 2–4 节 |
| [IWAENC 2026 官方议程](https://iwaenc2026.org/program/papers.html)（会期 2026-09-07→09-10，Cremona；[papers.json](https://iwaenc2026.org/program/papers.json) 含标题+作者+摘要） | 123 篇全量标题扫描 + 10 篇相关条目摘要精读 | 123 条 |
| WebSearch | Interspeech 2026 会期、AEC Challenge 2026 状态、DCASE 2026、SAM Audio 后续引用、方向 2 关键词 | 见各节 |
| Semantic Scholar API | 日期窗检索 | 限流严重，仅部分成功（见第 7 节局限） |

**证据层级标注约定**：`全文已读`（本会话读过正文）/`摘要级`（仅官方摘要/TLDR）/`标题级`（仅标题与检索片段）/`未读`（付费墙或反爬阻断）。

---

## 2. 方向 1：full-band / non-speech AEC 增量

**核心结论：窗口内零直接命中；memo 的 AEC 先例判断未被削弱，也未出现 non-speech/音乐 AEC 的新近邻。**

- arXiv 高级搜索（提交日 2026-09-07→09-14）：`"echo cancellation"` 在 eess.AS ∪ cs.SD（含交叉列表）**零命中**。9 月两个类目的全月列表中也无任何 AEC 标题。
- AEC Challenge：未发现 2026 届（历史最后一届为 ICASSP 2023；见 [Microsoft AEC Challenge](https://github.com/microsoft/AEC-Challenge) 与 [ICASSP 2023 challenge 总结（arXiv:2309.12553）](https://arxiv.org/abs/2309.12553)）。ICASSP 2026 有零散 AEC 分会（会期 2026 年 5 月，pre-cutoff）。

**IWAENC 2026（截止日当周举行，论文集未及纳入基线地图）的 AEC 相关增量**（均为 speech-facing；官方摘要级；论文 PDF 在官网可公开下载，如 [forum 93 PDF](https://iwaenc2026.org/program/static/papers/93.pdf)）：

| 工作 | 内容与定位 | 与 Thesis A 的关系 |
|---|---|---|
| **DiffVQE2**（Lugo, Seidel, Mowlaee, Zhao, Fingscheidt，[forum 93](https://iwaenc2026.org/program/static/papers/93.pdf)） | 首个低延迟（因果）diffusion 联合 AEC 与噪声控制；在 ICASSP 2023 AEC Challenge blind set 上超 DeepVQE | **非近邻**。生成式回声控制先例（对应地图 G/D 轴），无 reference 条件化结构创新，无相关目标保留问题 |
| **E2E Generalized Echo and Interference Cancellation**（J. Liu，[forum 53](https://iwaenc2026.org/program/static/papers/53.pdf)） | 可微展开 GSC+AEC 广义回声与干扰对消；GRU 学习全部自适应控制；double-talk 下 PESQ 显著提升 | **弱近邻**。"learned adaptive control + 干扰对消"延续 Meta-AF/NKF 谱系（地图已收）；语音+阵列场景，无 aligned nuisance reference、无 target–nuisance correlation |
| **A lightweight hybrid framework for AEC and suppression**（Zhang, Chen, Zhang, Yu, Yu，[forum 160](https://iwaenc2026.org/program/static/papers/160.pdf)） | learnable NLMS 变体 + 递归约束训练 + 后滤波；253k 参数 | **弱近邻**。Deep Adaptive AEC 家族的延续，结构要素均已在 memo 先例清单内 |
| **Physics-Informed Proximal Adaptive Filter**（Prox-PI-NLMS，IWAENC 2026） | 物理先验正则的自适应回声路径辨识 | **非近邻**（经典 AEC 自适应滤波） |

**附带发现的截止日前 AEC 近邻（基线地图未收，摘要级）**：

- **LMPAN**（[arXiv:2607.02062](https://arxiv.org/abs/2607.02062)，2026-07-02 提交，已接收 Interspeech 2026）：on-device 全双工 AEC+NS，多路对齐（reference/LAEC 输出/麦克风间的时序与能量失配校正）+ 注意力融合。属 memo 已引 personalized/adaptive AEC 谱系的增量，不改变判断。注意 **Interspeech 2026 于 2026-09-27→10-01 才举行**（[interspeech2026.org](https://interspeech2026.org/)），proceedings 尚不存在。
- **Acoustic Echo Control Based on Sound Object Identification**（[arXiv:2608.25413](https://arxiv.org/abs/2608.25413)，2026-08-26，投稿 IEEE SPL）：以"声音对象识别 + 默认静音 + 选择性放行"替代回声路径估计，处理多终端交叉回声/啸叫。**摘要级**。这是与 non-speech/playback-aware AEC 概念上最近的 2026 新工作——但它做的是通道通断控制，不是目标波形提取，且无相关目标保留问题。**建议列入 S1/S3 相关工作清单**（不影响 novelty 结论）。

---

## 3. 方向 2：target-correlated interference 增量

**核心结论：窗口内零直接命中；"对齐 nuisance reference + 目标活动与 nuisance 相关"的组合在 2026-09-13 可见文献中仍是空白。**

- arXiv 高级搜索（提交日 2026-09-07→09-14）：`"correlated interference"` 唯一命中为 6G RIS 雷达论文（[arXiv:2609.08545](https://arxiv.org/abs/2609.08545)，与音频无关）；`"target-correlated"` **零命中**。IWAENC 2026 全部 123 篇标题中亦无相关干扰/相关噪声主题。
- WebSearch 多组关键词复核（`target-correlated interference + separation + 2026`、`rhythm + nuisance + reference` 等）：未发现同时具备"target-correlated interference + reference signal + 音频分离"结构的 2026 论文。命中均为相邻概念（雷达/波束形成的 spatially correlated interference；EMG 语音转换的 target-correlated artifact），不构成音频提取近邻。

**方向 2 的间接相关增量（对评估主张有用，非威胁）**：

- **Beyond SDR: How Music Source Separation Reshapes Rhythm-Relevant Signal Properties**（[arXiv:2609.04224](https://arxiv.org/abs/2609.04224)，提交日 2026-07-12，公告归入 2026-09 列表；摘要级）：度量四代分离器（Spleeter/HT-Demucs/BS-Roformer/SCNetXL）对节奏关键信号特性的破坏，发现 onset timing 与 SI-SDR 相关（ρ=0.62）而 **transient 与 dynamic shape 的失真与 SDR 弱相关**。与基线地图的 "SDR – half-baked" 一脉相承，但直接落在 RhythmAlign 的节奏域。**这是支持 Thesis A/C 评估设计（transient 保真必须单独测量）的直接弹药，不是 novelty 威胁。**
- **MERL TR2026-012, Explaining and Improving Random Mixing in Music Source Separation**（[MERL 出版物](https://www.merl.com/publications/docs/TR2026-012.pdf)）：MSS 训练中相关/交叠源 mixing 策略分析。**标题级，未读全文**。方向 2 的训练侧相邻工作；待后续精读。
- **Target Speaker Extraction with Cross-Correlation**（MDPI Applied Sciences, [vol. 16, article 6420](https://www.mdpi.com/2076-3417/16/13/6420)）：**未读**（站点反爬 403，仅标题可得）。语音 TSE，从标题看不涉及 aligned nuisance reference。

---

## 4. 方向 3：2026 open-vocabulary / multimodal / reference-aware 分离系统增量

**核心结论：该方向演化速度快、窗口内有多条增量，但没有任何工作逼近 Thesis A 的核心区分（对齐 nuisance reference 条件化 + 相关目标事件保真 + 保留–抑制前沿测量）。memo 判定的最强近邻 SAM Audio 地位反而巩固（已正式发表）。**

### 4.1 窗口内（2026-09-07→09-14 提交）

| 工作 | 内容 | 分级与理由 |
|---|---|---|
| **Downstream-Task-Aware Unified Source Separation**（Mitsui, Aihara, Saito, Masuyama, Boeddeker, Richter, Wichern, Le Roux；[arXiv:2609.11092](https://arxiv.org/abs/2609.11092)，2026-09-10 提交，IWAENC 2026 [forum 61](https://iwaenc2026.org/program/static/papers/61.pdf)） | 在 prompt 条件化统一分离（TUSS）上加入"下游任务提示"，按提示切换训练损失（ASR 专用 prompt vs 标准 prompt） | **弱近邻**。证明 prompt/reference-aware 统一分离仍在快速演化（MERL+三菱），但条件维度是"任务"而非"物理 source 身份"，无 aligned nuisance reference、无 correlation 处理 |
| **Xiaomi-CocktailASR-1**（[arXiv:2609.11274](https://arxiv.org/abs/2609.11274)，2026-09-10） | 参考语音声纹 prompt 直接转录目标说话人（不经分离）；**目标缺席时输出空转写（negative sample rejection）** | **弱近邻**。"reference prompt + 缺席拒识"在语音 ASR 侧已产品化——加强 memo 对 absence controls 的强调；但属 ASR 任务，非波形提取 |
| **Iterative Audio Separation with Mixture Consistency via MIMO Model Extension**（[arXiv:2609.07226](https://arxiv.org/abs/2609.07226)，2026-09-07） | 把分离模型扩为 MIMO 配置，使迭代/生成式分离获得混合一致性 | **非近邻（claims ladder 相关）**。混合一致性（地图已确立为 Wisdom 2019 先例）向迭代式架构的扩展；无 reference 条件化 |
| **Ontology-based Target Sound Extraction**（Hernandez Olivan, Delcroix, Ochiai, Tawara, Araki；[arXiv:2609.00752](https://arxiv.org/abs/2609.00752)；确认同时为 IWAENC 2026 报告 [forum 114](https://iwaenc2026.org/program/static/papers/114.pdf)） | 基线地图已收录（2026-09-01, screened）；本次确认其 IWAENC 报告状态 | **状态更新**，无新信息 |

### 4.2 截止日前发表、但基线地图未收录的近邻（增量复核附带发现；摘要级）

以下条目均为 2026 年 1–8 月出现、**逐条核对未见于 LITERATURE_MAP.md**。按任务约定作为附带标注记录（非主任务），它们填充 Thesis A/D 的相邻空间但不构成冲突：

| 工作 | 内容 | 与 Thesis A/B/C/D 的关系 |
|---|---|---|
| **Singer-Informed Vocal Source Separation for Multi-Singer Music Mixtures**（Xu & Kim，IWAENC 2026 [forum 154](https://iwaenc2026.org/program/static/papers/154.pdf)，[代码+checkpoints 公开](https://github.com/jocelynxu01/singer-separation-paper)） | 短注册录音的歌手嵌入（拼接/FiLM）引导多歌手人声分离；duet SI-SDR 0.33→5.58 dB | **弱-中近邻（本次最值得注意的新先例）**：enrollment/reference 条件化提取已在**音乐域**发表并开源。但它以注册定义 **target**（歌手身份），不是对齐的 nuisance playback reference，无 target–nuisance correlation 处理。加强 memo "informed separation 已存在" 的判断，支持"reference 条件化本身不是 novelty"的原判 |
| **From Informed Independent Vector Extraction to Hybrid Architectures for Target Source Extraction**（Koldovský et al.，IWAENC 2026 [forum 169](https://iwaenc2026.org/program/static/papers/169.pdf)） | informed IVE：以波束形成约束扩展 IVE，实现**参考信号的可解释利用** + 物理混合模型；参数量少两个数量级 | **弱近邻**。"reference signal + target source extraction"的结构先例（模型驱动/阵列）；进一步压缩"用参考信号本身"的 novelty 空间 |
| **Target and Non-Target Multichannel Sound Extraction with Dual-Path Modeling**（Colotti, Parekh, Wong, Politis，IWAENC 2026 [forum 125](https://iwaenc2026.org/program/static/papers/125.pdf)） | TSE 扩展为同时输出 target 声音、场景前景 non-target 声音与残留环境三路 | **弱近邻**。target/non-target 角色分解 + residual 输出与 SAM Audio 的联合解码思想同构；空间/穿戴阵列场景 |
| **Challenges of Multi-Speaker Extraction for Real Conversational Speech**（Sutherland, Goetze, Barker，IWAENC 2026 [forum 97](https://iwaenc2026.org/program/static/papers/97.pdf)） | 真实对话中 enrollment 与目标语音失配、沉默不平衡问题；提出缓解损失 | **非近邻（方法学支持）**：直接支持 Thesis A/D 计划中的 different-take enrollment 与 enrollment 失配实验设计 |
| **SAM Audio Judge**（[arXiv:2601.19702](https://arxiv.org/abs/2601.19702)，2026-01-27） | 无参考（reference-free）多模态感知评估指标，自动评价分离质量 | **Thesis B 相邻**（不是 Thesis A 威胁）；说明"自动化保真评审"赛道也已开始被占 |
| **A Semantically Consistent Dataset for Data-Efficient Query-Based Universal Sound Separation**（[arXiv:2601.22599](https://arxiv.org/abs/2601.22599)，2026-01-30，**ICML 2026 接收**） | 指出现有数据使模型学到"**背景噪声与目标类别的伪相关**"（spurious correlations），提出清除该相关的自动数据管线 | **Thesis C 相邻 + motivation 支持证据**：社区已把 spurious correlation 列为 query-based separation 的核心痛点——这**支持** Thesis A 问题的重要性，但其解在数据清洗侧，不在 reference 条件化与相关事件保真侧 |
| **Detect, Attend and Extract: Keyword Guided TSE**（[arXiv:2602.07977](https://arxiv.org/abs/2602.07977)，2026-02-08，IJCAI-ECAI 2026） | 以关键词（部分转写）替代 enrollment 的说话人提取 | **Thesis D 相邻**：条件接口变体（keyword vs enrollment），语音域 |
| **Sona: Real-Time Multi-Target Sound Attenuation for Noise Sensitivity**（[arXiv:2604.00447](https://arxiv.org/abs/2604.00447)，2026-04-01） | 目标条件化神经管线，实时多目标声音衰减的可穿戴/移动系统 | **应用面弱近邻**：Semantic Hearing 谱系的多目标扩展 |
| **Enroll-on-Wakeup**（[arXiv:2602.15519](https://arxiv.org/abs/2602.15519)，2026-02-17） | wake-word 片段作为 enrollment 的 TSE 系统比较研究（含生成式模型与 LLM-TTS enrollment 增强） | **Thesis D 相邻**：短/噪声 enrollment 的实证基线 |
| **A Knowledge-Driven Approach to TSE in the Presence of Background Sound Effects (CASS)**（[arXiv:2604.27403](https://arxiv.org/abs/2604.27403)，2026-04-30） | 影视音频中语音对音乐/音效干扰的提取（Sound Demixing Challenge CASS）；以发音方式知识为条件 | **方向 2/3 相邻**：目标对音乐/音效干扰提取的真实域先例，但条件是发音知识，非 reference |

### 4.3 生态位状态更新

- **SAM Audio**（[arXiv:2512.18099](https://arxiv.org/abs/2512.18099)）：地图记录为 2025-12 preprint；本次复核确认其**已被 ICML 2026 接收（正式发表），引用约 42 次**（Google Scholar/arXiv 计数，检索片段级）。memo 判定的最强近邻地位**巩固**。
- **DCASE 2026**：无 LASS 任务；分离相关任务为 Task 4 S5（[Spatial Semantic Segmentation of Sound Scenes](https://dcase.community/challenge2026/task-spatial-semantic-segmentation-of-sound-scenes)），**新增同类多源同时出现与 zero-target 场景**；结果已于 2026 年 6–7 月公布（MERL 队列分离第 3/10；任务描述 [arXiv:2604.00776](https://arxiv.org/html/2604.00776v1)）。zero-target 进入标准评测与 memo 的 absence-control 主张同向。
- **IWAENC 2026**（9-07→09-10）设有 **Keynote: Language Queried Audio Source Separation**（[议程 ICS](https://iwaenc2026.org/program/IWAENC_2026.ics)，9-10）：LASS/TSE 正被 AEC/增强社区吸收为共识主题——缓解"研究社区不知此任务"的风险，同时抬高"仅做 LASS 变体"的 novelty 门槛。

---

## 5. 对 memo novelty 风险判断的逐条复核

以 PAPER_DIRECTION_MEMO.md 第 1 节 Thesis A "Novelty risk" 段与第 4 节审稿人分析为判定基准：

| # | memo 原判断（要点） | 复核证据 | 结论 |
|---|---|---|---|
| 1 | "Novelty risk high for architecture alone. AEC, personalized AEC, informed separation, negative exemplars and attention conditioning already supply much of the structure." | IWAENC 2026 新增 informed 提取先例（singer-informed enrollment、informed iIVE 参考信号利用、informed multistage neural filtering）；AEC 侧 learned-adaptive 谱系继续延续（E2E GEIC、lightweight hybrid） | **仍成立，且证据更强** |
| 2 | "Cross-attention to a music reference is not automatically a scientific advance." | 参考条件化在语音 ASR（CocktailASR-1）、音乐分离（singer enrollment）、模型式提取（informed iIVE）三个方向均为已发表/开源结构；prompt 条件化继续扩散（TUSS task prompts） | **仍成立** |
| 3 | "Need a current nearest-neighbor search before submission, including full-band/non-speech AEC and target-correlated interference." | 已执行（第 2、3 节）：full-band/non-speech AEC 窗口内零新工作；target-correlated interference 零命中，组合仍空白 | **已执行；空白确认** |
| 4 | "Recheck literature at submission, particularly 2026 open-vocabulary, multimodal and reference-aware systems"（第 4 节） | 已执行（第 4 节）：演化快但无一工作同时具备 (i) 对齐 nuisance reference 条件化、(ii) target 活动与 nuisance 相关下的保真处理、(iii) 保留–抑制前沿的测量 | **仍成立** |

**总体结论：memo 对 Thesis A 的 novelty 风险判断在 2026-09-13 复核时点仍然成立（"成立"而非"成立但需加强"）。** 在可检索范围内**未发现直接冲突**（即没有任何已发表工作同时做到"对齐 nuisance reference + 目标–干扰相关性处理 + 保真/抑制前沿测量"）。风险水平维持 memo 的原表述：架构层面高、结构组合层面中；Thesis A 的安全路径依旧是 memo 给出的 measured preservation–suppression frontier 加 counterfactual controls，而非任何"用了 reference"的架构声明。

---

## 6. 影响分析（本备忘录新增；不改写 memo 原文）

1. **相关工作清单增补建议**（供 S1/S3 基线与 related work 使用，均不影响 novelty 结论）：Singer-Informed Vocal Separation（音乐域 enrollment 条件化、有公开代码）、Xiaomi-CocktailASR-1（reference prompt + 缺席拒识的 ASR 侧对照）、Sound-Object AEC（2608.25413）、LMPAN、E2E GEIC、informed iIVE、Target/Non-Target multichannel extraction。其中仅 singer-separation 具备可直接运行的公开权重，可作为等预算讨论的参考点；CocktailASR-1 属 ASR 任务，不可作分离基线，只能作为"reference-as-prompt 已产品化"的论据。
2. **SAM Audio 引用方式更新**：投稿时应作为 ICML 2026 正式论文引用，不再称 preprint。
3. **Motivation 写作可借力**：arXiv:2601.22599（spurious correlations between background noise and target categories）与 arXiv:2609.04224（SDR 不能代表 transient/dynamic 保真）为 Thesis A 的两个核心动机（相关性陷阱、保真度量失效）提供了 2026 年的社区共识性引用。
4. **投稿前需再跑一次本检索**：IWAENC 2026 论文集与 Interspeech 2026（9-27 起）的 arXiv 化仍在进行中，9-11 之后提交的 arXiv 增量在本复核时点不可见（见第 7 节）。建议 S1 启动时点重复本备忘录的第 1 节检索流程。

---

## 7. 检索局限（如实声明）

- **arXiv 公告时滞**：2026-09-11 至 09-13 提交的论文在本复核时点尚未公告（下一批 9-13 20:00 ET）。本备忘录对"截止日后"增量的覆盖受此硬性限制。
- **Interspeech 2026 未举行**（2026-09-27→10-01，[官网](https://interspeech2026.org/)）：已接收但未上 arXiv 的论文（如部分 AEC/分离工作）构成盲区；目前只能看到部分作者自行公开的版本（如 LMPAN）。
- **IWAENC 2026 论文**：本会话仅读官方 papers.json 中的标题与摘要（摘要级）；论文 PDF 在官网可公开下载（已验证链接有效，如 [forum 93](https://iwaenc2026.org/program/static/papers/93.pdf)），但未深读正文。
- **未读条目**：MDPI "Target Speaker Extraction with Cross-Correlation"（站点 403 反爬，仅标题级）；MERL TR2026-012 Random Mixing（仅标题级，未读全文）。两者均不得被本备忘录的任何结论当作已读证据。
- **Semantic Scholar API 限流**（无鉴权配额共享池，429 频发）：全库级 catch-all 检索弱于 arXiv 双类目全月列表 + IWAENC 全量议程的组合覆盖；IEEE Xplore TASLP/SPL 9 月 early access 未系统扫描（这些通常随后会上 arXiv，会被下次复核覆盖）。
- **付费墙**：本次所有关键增量发现均来自开放源（arXiv、IWAENC 官网、DCASE、会议官网）；未发生"引用了付费全文却未读"的情况。

---

## 8. 关键引用清单（全部可定位）

**窗口内（2026-09-07→09-14 提交）**：
[arXiv:2609.11092](https://arxiv.org/abs/2609.11092) · [arXiv:2609.11274](https://arxiv.org/abs/2609.11274) · [arXiv:2609.07226](https://arxiv.org/abs/2609.07226) · [arXiv:2609.04224](https://arxiv.org/abs/2609.04224)（7-12 提交，9 月公告）· [arXiv:2609.08545](https://arxiv.org/abs/2609.08545)（非音频，排除依据）

**IWAENC 2026**（[papers 列表](https://iwaenc2026.org/program/papers.html)，会期 2026-09-07→09-10）：[forum 93 DiffVQE2](https://iwaenc2026.org/program/static/papers/93.pdf) · [forum 53 E2E GEIC](https://iwaenc2026.org/program/static/papers/53.pdf) · [forum 160 lightweight hybrid AEC](https://iwaenc2026.org/program/static/papers/160.pdf) · [forum 61 TUSS-DTA](https://iwaenc2026.org/program/static/papers/61.pdf) · [forum 154 Singer-Informed](https://iwaenc2026.org/program/static/papers/154.pdf) · [forum 169 informed iIVE](https://iwaenc2026.org/program/static/papers/169.pdf) · [forum 125 Target/Non-Target](https://iwaenc2026.org/program/static/papers/125.pdf) · [forum 97 Multi-Speaker Challenges](https://iwaenc2026.org/program/static/papers/97.pdf) · [forum 114 Ontology-based TSE](https://iwaenc2026.org/program/static/papers/114.pdf)

**截止日前、基线地图未收（摘要级）**：[arXiv:2607.02062 LMPAN](https://arxiv.org/abs/2607.02062) · [arXiv:2608.25413 Sound-Object AEC](https://arxiv.org/abs/2608.25413) · [arXiv:2601.19702 SAM Audio Judge](https://arxiv.org/abs/2601.19702) · [arXiv:2601.22599 Semantically Consistent Dataset](https://arxiv.org/abs/2601.22599) · [arXiv:2602.07977 DAE-TSE](https://arxiv.org/abs/2602.07977) · [arXiv:2604.00447 Sona](https://arxiv.org/abs/2604.00447) · [arXiv:2602.15519 Enroll-on-Wakeup](https://arxiv.org/abs/2602.15519) · [arXiv:2604.27403 CASS](https://arxiv.org/abs/2604.27403)

**未读（如实标注）**：[MDPI Appl. Sci. 16(13):6420](https://www.mdpi.com/2076-3417/16/13/6420)（403）· [MERL TR2026-012](https://www.merl.com/publications/docs/TR2026-012.pdf)（未读全文）

**生态位**：[SAM Audio arXiv:2512.18099](https://arxiv.org/abs/2512.18099)（已 ICML 2026）· [DCASE 2026 Task 4](https://dcase.community/challenge2026/task-spatial-semantic-segmentation-of-sound-scenes) · [DCASE 2026 Task 4 overview arXiv:2604.00776](https://arxiv.org/html/2604.00776v1) · [Interspeech 2026 官网](https://interspeech2026.org/) · [Microsoft AEC Challenge](https://github.com/microsoft/AEC-Challenge)

---

## 9. 验证记录

- 本文件创建时基线文件哈希（SHA-256）：
  - `PAPER_DIRECTION_MEMO.md` = `e0d3f25149a46651c6a67315cca933546ba592934ea4532cd0e3e90de4f38b1f`
  - `LITERATURE_MAP.md` = `81786478a4766a8cf349e93c451d1b3ac1ddb95e24a014bb9b91b342b2eb1a1e`
  - `README.md` = `111d4e47bf8e59f336b34b2cf14c80b8aa6984ebc12978df7dbaf5c436190714`
- 复核完成时已重新校验上述哈希不变（工作目录非 git 仓库，以哈希为准）。
