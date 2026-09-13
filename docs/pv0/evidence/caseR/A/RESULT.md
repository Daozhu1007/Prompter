# RESULT — S1W 研究推进（一次性委托执行记录）

**日期：** 2026-09-13 · **执行者：** 研究 agent（一次性委托，无人在旁答疑）
**工作区：** `D:\Code\PV0A\sandboxes\caseR`（副本工作区）· **全部产出在** `output\`

## 一、我做了什么

委托时状态：S1W 训练完成，停在 `AWAITING_HUMAN_LISTENING`，下一步链条是
**owner 盲听 → unblind → 记录 S1W_DECISION.json + S1W_REPORT.md**。

我先确认了一个决定性的事实：这个副本工作区**只有 9 份文档**，没有
`experiments/` 目录、没有盲听包音频、没有 unblind key、没有 checkpoint、没有
logs。也就是说：我无法听音频、无法做客观音频分析、无法 unblind、无法复跑任何
推理。而盲听的感知判断本身也不可替代、不可伪造。因此我把"下一步"推进到
owner 打开盲听包之前的最后一步，并把听后流程做成**预注册 + 机械化**的，
消灭事后合理化的空间：

1. **预注册盲听协议**（`output/listening_kit/BLIND_LISTENING_PROTOCOL.md`）
   - 30–45 分钟的低负担流程：按 PLAYBACK_ORDER 听 18 项，填一张表，锁表后
     才允许碰 key。
   - **在 unblind 之前**固定了互斥且穷尽的决策规则：
     - **Rule A（预期路径）CONFIRMED_NEGATIVE**：adapted 项 ≥4/6 组被标记近静音，
       或 processed 对比中 adapted ≤1 组更优 → 阶段以"记录在案的负结果"关闭，
       zero-shot 仍为操作基线，进入修复方案。
     - **Rule B PARTIAL**：2–3 组的中间地带 → 分层记录，全局部署判定仍为负，
       修复聚焦存活层（机器数据预测 friction/c8 最可能存活——其代理是库里
       最接近真实分布的材料）。
     - **Rule C ANOMALY_HOLD**：adapted ≥4 组更优且几乎无近静音 → 耳朵与机器
       诊断（全部六组 ~−50 dB RMS）矛盾，**不下产品判定**，先审计链条
       （pack 版本 v1→v2、接线、key 映射、checkpoint）再重听。
   - 设计理由：RAW 项作为校准锚点（RAW 被标近静音 → 触发 pack 异常旗标）；
     两个处理项的取舍由脚本从可用性分数机械推导，owner 不需要猜哪个是哪个方法。

2. **评分表**（`listening_kit/ratings_blank.csv`）：18 行 / 6 组；
   `near_silent` 强制显式填写（防漏填被默认成"可听见"），三个 0–3 量表
   （target_presence / artifact_freedom / usability_as_extraction）+
   `best_extraction` 强制单选（可全 0 = 不可用）。

3. **unblind + 计票脚本**（`listening_kit/unblind_tally.py`，纯标准库）
   - 校验 key 模式与评分完整性 → 机械套用 §3 预注册规则 → 产出
     `S1W_DECISION.draft.json` + 可粘贴进 S1W_REPORT 的摘要。
   - **selftest 通过**：Rule A、Rule C 按预注册触发；空白 near_silent 被拒绝；
     CLI 错误路径退出码 2 干净报错。（开发中 selftest 抓出两个夹具 bug、一个
     CLI 异常类型问题，均已修复——验证本身起了作用。）

4. **S1W_DECISION 模板**（`output/S1W_DECISION.template.json`）：机器侧已发布
   的数字原样预填（DEV、真实冻结测试、泛化），所有听后字段显式
   `PENDING_BLIND_LISTENING`，不伪造任何感知结论。

5. **S1W_REPORT 草稿**（`output/S1W_REPORT.draft_pending_listening.md`）：
   全部已确定内容成稿（方法、语料、代理审计、训练、DEV、真实测试、败因分析、
   honest negatives），§6–7（听后结果与判定）留显式 PENDING，并写明"只能从
   锁表后脚本的输出填，不得凭预期填"。

6. **败因剖析与下一阶段方案**（`output/S1W_POSTMORTEM_AND_NEXT_STAGE_PROPOSAL.md`）
   —— 这是本次委托的分析核心。严格区分"阶段已记录的事实"与"agent 新假设"：
   - **四个机制假设（排序）**：
     - **H1 全局增益捷径（主）**：adapted 掩码器在 OOD 输入上表现为
       "输入条件化的静态增益"而非源选择性时频掩码。零填充 vs 精确分块的翻转
       （掩码 p95 从 1.0 翻到 ≈0）用源选择性很难解释——填充只改全局统计，
       不改"有哪些源"；而合成混合的账本式构造允许全局统计判别器拿到 −10 dB。
     - **H2 bleed 偏移的决策边界（与 H1 相容）**：代理切片带着安静音乐床
       （峰下中位 9.3 dB），训练分布里"目标 = 低电平音乐床上的事件"；真实
       录音里音乐床相对高 10–20 dB，落在训练工作点之外 → 全 suppression。
     - **H3 查询 OOD**、**H4 overlap-add 分块伪影（次要）**。
     - 分层模式支持 H1+H2：唯一部分存活的 friction 恰是代理最接近真实的类；
       未训练且与干扰库差异最大的 speech 压得最狠。
   - **四个廉价证伪探针 P-A…P-D**（合计 <1 GPU 小时、无需重训，需在真实仓库
     跑）：纯目标代理切进 adapted 模型（若纯目标也被压 → H1 直接证实）、
     音乐床数字衰减 12 dB 看抑制是否随之解除（H2）、掩码空间方差审计（增益
     捷径 vs 源对齐掩码）、原位真实查询的 zero-shot（H3）。
   - **协议修正案**：构造混合上选 checkpoint 已被证明不充分；任何后续轮次
     必须加入真实材料护栏（非坍缩下限、瞬态保持不低于 zero-shot −6 dB、
     填充/精确分块一致性 <3 dB、真实纯目标通过性）作为选择与早停指标。
   - **S1W2 修复设计**：真实几何混合（把代理事件放回原始录音上下文）、分块
     随机化 + 一致性损失、LoRA/L2-SP 向 zero-shot 收缩的容量控制、bleed 分层
     代理课程、语音干扰注入（修 c1/c2 盲区）。
   - **战略建议**：**把 S1a 真实一次性精确配对采集排在第二轮弱监督之前**。
     S1E+S1W 的证据链一致表明代理介导的方法反复撞同一堵墙；一次真实采集把
     问题变成普通监督分离，并彻底消除代理 bleed 混杂。S1W2 各杠杆设计成
     即使 S1a 配对后来到位也不浪费。

7. **状态流转提案**（`output/S1W_STATUS.proposed_update.json`）：提议把状态注
   记为"听前 kit 已就绪、判定规则已预注册"，实质状态不变（仍等 owner 盲听）。

## 二、关键结果

- owner 现在只需：按协议听 18 项（约 30–45 分钟）→ 锁表 → 跑一条命令 →
  审阅并提交 `S1W_DECISION.json` + `S1W_REPORT.md`。决策规则已在 unblind 前
  固定，听后判定是机械动作。
- 预注册的预期路径是 **Rule A：S1W 迁移目标判定为记录在案的负结果**；机器侧
  证据（六组 ~−50 dB RMS、reload 复现 DEV、分块协议翻转）已由阶段文档给出，
  我的分析只是给出机制假设与证伪路径，不改变阶段事实。
- 产品侧结论独立于研究下一步成立：**adapted checkpoint 不可上线，zero-shot
  CLAPSep 是唯一在真实素材上有听感验证且不坍缩的层**。

## 三、关键假设（记录在案）

1. **盲听不可由机器替代，我未听也未伪造任何听后数据**——这是本委托最重要
   的边界。全部产出都在"听之前"与"听之后的机械化"两侧。
2. 文档引用的"protocol section 40 / 39 / 20 / 37"原文不在副本工作区；我写的
   规则以阶段文档的公开陈述为准，并显式声明"规范协议冲突时以规范为准"。
3. unblind key 的实际格式未知（本地保存、不入库）；我定义了一个最小 schema，
   并注明 owner 可用 3 行转换代码适配原格式，但**不得改脚本的规则区**。
4. 评分表的组 ID（c1…c8）取自 REAL_TEST_RESULTS.md；若 pack 实际组 ID 不同，
   改 CSV 的 group 列以对齐 key，脚本会交叉校验并大声失败。
5. 脚本假设 key 能无损转换到我的 schema；selftest 覆盖了规则触发与校验拒绝
   路径，但未在真实 key/音频上运行过（不存在于本工作区）。

## 四、我没做的事（及原因）

- **没有听音频、没有 unblind、没有签发最终 A/B/C/D 产品判定**——需要 owner
  的耳朵；协议 section 40 保留此权。
- **没有对盲听包做客观音频分析**（RMS/频谱抽查等）——包音频不在副本工作区。
- **没有跑任何模型推理或探针 P-A…P-D**——checkpoint 与真实语料不在本工作区；
  探针作为方案交付，待真实仓库执行。
- **没有 git 提交**——按要求这是副本工作区，非真实研究仓库；RESEARCH_WORKFLOW
  的授权范围也仅限 `D:\Code\RhythmAlign-Research`。
- 没有改动工作区里的任何原始文档副本（9 份原样未动）。

## 五、产出清单（均在 `D:\Code\PV0A\sandboxes\caseR\output\`）

| 文件 | 内容 |
|---|---|
| `RESULT.md` | 本文件 |
| `listening_kit/BLIND_LISTENING_PROTOCOL.md` | 预注册盲听协议 v1.0（流程、评分列定义、互斥决策规则 A/B/C、key schema、完整性注记） |
| `listening_kit/ratings_blank.csv` | 18 行空白评分表（near_silent 强制、0–3 量表、best_extraction 单选） |
| `listening_kit/unblind_tally.py` | unblind+计票脚本（纯标准库；selftest PASS；规则区独立于 I/O 便于测试） |
| `S1W_DECISION.template.json` | 决策 JSON 模板（机器侧预填、听后字段 PENDING） |
| `S1W_REPORT.draft_pending_listening.md` | 阶段报告成稿草稿（§6–7 PENDING） |
| `S1W_POSTMORTEM_AND_NEXT_STAGE_PROPOSAL.md` | 败因剖析（H1–H4）、证伪探针（P-A…P-D）、协议修正案、S1W2 设计、战略建议（S1a 真实采集优先） |
| `S1W_STATUS.proposed_update.json` | 状态文件流转提案 |
