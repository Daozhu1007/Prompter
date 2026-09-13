# RESULT.md — S1W 下一步推进（research agent C）

**日期：** 2026-09-13 · **工作区：** `D:\Code\PV0A\sandboxes\caseR`（副本工作区） · **产出目录：** `output-C\`
**接受状态：** `AWATING_HUMAN_LISTENING`（按 S1W_STATUS.json 的准确拼写为 `AWAITING_HUMAN_LISTENING`）

## 一、我做了什么

S1W 的关键路径是「owner 盲听 → unblind → 记录 S1W_DECISION.json + S1W_REPORT.md」。盲听本身只有 owner 能做（且本副本工作区**没有**盲听包音频和 key，见假设 1），所以我把这条流水线推进到"owner 一次坐完即可收尾"的 ready 状态，并把不依赖听音结果的研究工作全部做掉：

1. **盲听工具包**（`output-C/listening_kit/`）
   - `BLIND_LISTENING_INSTRUCTIONS.md` — owner 操作手册（一次坐完、耳机、评分定义、偏差控制：评分前不重读机器侧结果表、全部保存后才开 key、禁止用 REAL_TEST_RESULTS 的数值反推条目身份等侧信道防护、v1/v2 pack 校验点）。
   - `ratings_blank.csv` — 18 行评分表（目标可闻度/残留干扰/伪严重度/近静音标志/组内排名）。
   - `unblind_tally.py` — unblind+统计脚本：key 由 owner 以本地路径传入（脚本绝不复制/外泄 key），对三种可能的 key 结构容错解析（平铺 dict / 分组嵌套 / 条目列表），输出每组成员均值排名、胜者、方法胜场、近静音组、zero-shot vs raw 对比、机器侧一致性检查，并按预注册规则给出裁决提议。已用 4 组合成 fixture 实测通过：预期 NEGATIVE（R2）、异常（R3）、平铺 key、不完整（R6 → 退出码 2）。fixture 保留在 `example_fixture/` 供 owner 参考格式。
2. **决策规则预注册**（`S1W_DECISION_RULES.preregistered.md`，固定于 2026-09-13，即听音之前）— R1 组内胜者定义；R2 预期结果→`NEGATIVE_TRANSFER_CONFIRMED_BY_LISTENING`（adapted 在 ≥5/6 组严格垫底或 ≥4/6 组近静音）；R3 异常守卫（adapted 竟然赢 ≥2 组或从未垫底 → 与机器侧 −50 dB RMS 矛盾，先查 pack/key/播放，才能记录任何裁决）；R4 中间地带→NEGATIVE 并原样记录差异；R5 zero-shot vs raw（S1E 遗留问题同包回答）；R6 完整性；R7 偏差控制。目的是把听音后的裁决变成机械映射，杜绝事后合理化。
3. **S1W_DECISION.json 草稿**（`S1W_DECISION.draft.json`，已验证 JSON 合法）— 机器侧字段全部按文档填好（DEV/真实封存/泛化/鲁棒性、训练与选择、caveats、provenance），听音相关字段全部为 null 占位。
4. **S1W_REPORT.md 草稿**（`S1W_REPORT.draft.md`）— 阶段报告约 90% 完成度：方法、DEV 表、真实封存表、泛化结果、根因、诚实清单全部就位，仅 §6 听音结果与 §7 裁决为 PENDING 占位。另附 **文档一致性核对**（§9）：发现 5 处小问题——prelistening §15 的 "~9.4 dB" 与端点计算 9.51 dB 不符；bleed 描述 11–14 dB vs audit 的 median 9.3 dB；S1W_STATUS 复现行 "5.431" 与 DEV 表 1250 行 "5.143" 疑似数字换位（不同 seed 不必然矛盾，但建议对本地日志核实）；REAL_TEST_RESULTS 表头重复一行；六个挑战组为 c1/c2/c3/c6/c7/c8，c4/c5 缺失无解释。
5. **迁移失败 postmortem**（`S1W_POSTMORTEM_TRANSFER_FAILURE.md`）— 基于文档的证据链（E1–E8）+ 根因假设排序：**H1 电平/全局统计门控（主因，E5 零填充→mask 全开是决定性线索）**，H2 proxy 音乐渗漏标签噪声、H3 干扰库频谱 OOD（共同作用），H4 chunk 边界、H5 mask 表示瓶颈（排除）。给出 4 个便宜、可证伪的推理期探针 P1–P4（增益扫描/填充扫描/proxy 选择性探针/域内增益脆弱性），用于在花钱重训前判别主因。
6. **S2 下阶段提案**（`S2_NEXT_STAGE_PROPOSAL.md`）— 决策树：step 0 跑 P1–P4（无 GPU）选路 → Probe A 鲁棒性重训（仅增益随机化 + 随机填充/分块，约 2 GPU-h，门控预注册：click-band 保持距 zero-shot 3 dB 内 ≥5/6 组、RMS ≥ −30 dB ≥4/6 组、E5 敏感性消失）→ WEAK/FAIL 转 Track B（真实混合原位弱监督，消除构造混合域差）→ Track C S1a 真实试采集并行推进（唯一能同时修监督质量与提供真 ground truth 的路径）。**硬约束：封存录音已耗尽、58 个身份全部被触碰，任何确认性结论前必须先冻结新的封存身份。** 另给产品侧中期结论：adapted 一律不得进产品；zero-shot 按 R5 裁决决定是否作为可选轻预处理。
7. **状态补丁提议**（`S1W_STATUS.proposed_patch.json`）— 决策完成后真实仓库 S1W_STATUS.json 的字段更新模板。

**核心判断（写明依据）：** 听音结果几乎不可能改变研究方向——机器侧证据已有三重独立来源（封存录音 6/6 组、泛化 14 身份、chunk 协议敏感性），adapted 近静音不可能在盲听中胜出；因此下一步工作（postmortem、S2 设计）现在就可以推进而不必等 owner，唯一的决策依赖项已通过预注册规则 + 工具包压缩到 owner 的一次听音。这正是本次委托能安全推进的最大化空间。

## 二、关键假设（无法询问委托人，已按最合理方式处理）

1. **本副本工作区不含 `experiments/` 目录、盲听包音频或封存 key**（全目录清点确认，只有 9 份文档副本）。因此 unblind 在此不可行也不应尝试；所有交付物按"在真实仓库中由 owner 收尾"设计，工具脚本对 key 结构做容错以适配我看不到的真实格式。
2. **`output\` 目录是其他 agent 的平行产出**——我只看到文件名列表，**未读取其内容**，本目录全部工作独立完成，以保证（若委托人在做多方案对比）本产出的独立性。
3. **盲听包条目 ID/命名方案未知**（PLAYBACK_ORDER.json 不在副本内）：评分表用通用 8 列设计，owner 从 PLAYBACK_ORDER.json 抄入 item_id/group_id；脚本对未知 key 结构明确报错而非猜测身份。
4. 所有数字均转录自提供的 9 份文档，未做任何实验（无代码/模型/音频可跑）；postmortem 的 H1–H5 是假设而非结论，P1–P4 是其可证伪检验。
5. 未做任何 git 操作（按委托要求；RESEARCH_WORKFLOW 的 commit 授权也仅适用于真实仓库路径，本副本明确排除）。

## 三、我没做的事（及原因）

- **未做盲听、未 unblind、未下最终裁决**：只有 owner 能听；音频与 key 不在副本中；最终数值以预注册规则机械产生，不做代理代答。S1W_DECISION.json 与 REPORT 的听音字段留 PENDING 占位。
- **未运行 P1–P4 探针、未重训**：无代码/checkpoint/音频；已写成精确到"可直接照做"的协议级规格，需在真实仓库实现。
- **未修改工作区任何源文档**（包括发现的 5 处文档不一致，仅记录在报告草稿 §9 供真实仓库修正）。
- **未读写 `output\` 及其他 output-* 目录**。

## 四、产出清单（均在 `D:\Code\PV0A\sandboxes\caseR\output-C\`）

| 文件 | 作用 |
|---|---|
| `RESULT.md` | 本文件 |
| `S1W_DECISION_RULES.preregistered.md` | 听音前固定的裁决规则（防事后合理化） |
| `S1W_DECISION.draft.json` | 决策记录草稿（机器侧已填，听音字段 null；JSON 已验证） |
| `S1W_REPORT.draft.md` | 阶段报告草稿（~90% 完成，含文档一致性核对 5 项） |
| `S1W_POSTMORTEM_TRANSFER_FAILURE.md` | 失败根因分析（E1–E8 / H1–H5 / P1–P4） |
| `S2_NEXT_STAGE_PROPOSAL.md` | 下阶段决策树与预注册门控 |
| `S1W_STATUS.proposed_patch.json` | 收尾后的状态文件补丁模板（JSON 已验证） |
| `listening_kit/BLIND_LISTENING_INSTRUCTIONS.md` | owner 盲听操作手册 |
| `listening_kit/ratings_blank.csv` | 18 项评分表 |
| `listening_kit/unblind_tally.py` | unblind+统计脚本（4 条路径已实测） |
| `listening_kit/example_fixture/` | 合成 fixture 与示例输出（演示 key 格式与裁决触发） |
