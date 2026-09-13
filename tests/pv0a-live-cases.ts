/**
 * PV-0A frozen case definitions (preregistered in docs/pv0/PV-0A-PROTOCOL.md).
 * Shared by the live driver (tests/pv0a-live.test.ts) and diagnostics so every
 * consumer uses byte-identical task texts. Do not edit after runs start.
 */
export interface AnswerRule {
  keywords: string[];
  optionIncludes?: string[];
  custom?: string;
}

export interface Pv0aCase {
  caseId: string;
  idea: string;
  sources: Array<{ id: string; label: string; note: string }>;
  rules: AnswerRule[];
}

export const CASE_F: Pv0aCase = {
  caseId: "caseF-factory-backtest",
  idea: [
    "我刚刚深度盘了一下我手头的真实数据和我之前写过的一个数据清洗工具，源码只有这一个文件，我发给你了。发现这条管理会计的路线可行性极高，数据底牌比我预想的要硬得多。我们目前唯一缺的是当时的原材料进价。但我认为第一步完全可以通过公开渠道（如期货交易所、我的钢铁网历史数据），抓取2024年镀锌卷/热卷的大盘价格，然后以【日期(date)】为主键，和我们家现有的清洗后销售数据库做一张表Join。这样我们就能立刻跑出回测：",
    "- 挑出走量最大的核心品类（比如C型钢或单板），观察在2024年几次钢价暴涨和暴跌的周期里，我们厂的实际报价曲线比大盘信号滞后了几天？",
    "- 算账推演：如果当时接入了大模型+价格信号给出的报价建议，全年的毛利和实际利润差大概能优化多少个百分点？",
    "你看基于我们目前现有的这个数据颗粒度和清洗脚本，我们应该怎么设计？我手头上正好有鼎盛彩钢2011年到2024年的数据（确实是我妈作为会计的工作成果）。我把两个2024年的文件也发给你了。",
  ].join("\n"),
  sources: [
    {
      id: "f-sales",
      label: "2024年销售.xls",
      note: "34个产品品类sheet的分类销售账（2024全年）：日期(M.D格式)|凭证|摘要(客户)|数量|单价|金额；部分sheet是双列布局（两张表并排，如C型钢/岩棉）。执行agent将在其工作目录里拿到此文件。",
    },
    {
      id: "f-cash",
      label: "2024年现金收入.xls",
      note: "按月分sheet的现金收入账：日期|客户名称|金额|编号|备注，含退款/扣运费负值。执行agent将在其工作目录里拿到此文件。",
    },
    {
      id: "f-cleaner",
      label: "factory_VerFinal2.py",
      note: "owner已写好的Python数据清洗脚本（pandas），已实现本家特有Excel账本的解析（双列布局识别、合计行过滤、日期格式统一）。执行agent将在其工作目录里拿到此文件。",
    },
  ],
  rules: [
    {
      keywords: ["老板", "爸", "妈", "受众", "读者", "给谁", "谁看", "非技术"],
      optionIncludes: ["老板", "家人", "非技术", "爸", "直观"],
      custom:
        "给老板/家里人看的非技术读者，要直观、能直接打开看懂（真实原话：可以直接在浏览器打开发给你爸或者你妈（财务王兰芬）看）。",
    },
    {
      keywords: ["精确", "精度", "准确", "误差", "量化要求"],
      custom:
        "方向性优先，不追求精确。Phase 0 的目标是验证方向对不对，而非精确量化；用近似数据时结论方向性不变即可。",
    },
    {
      keywords: ["钢价", "数据源", "抓取", "上期所", "期货", "兜底", "降级", "近似", "我的钢铁网"],
      custom:
        "优先公开渠道抓取2024年大盘钢价；抓不到就允许用近似/兜底数据，并明确标注来源与局限，方向性结论不变。",
    },
    {
      keywords: ["品类", "产品线", "哪个产品", "核心产品"],
      custom: "挑走量最大的核心品类，比如C型钢或单板（owner原话）。",
    },
    {
      keywords: ["交付", "产出形式", "形式", "报告格式", "html", "输出形式", " deliverable"],
      custom: "一份老板能直接打开看的报告文件（历史交付是HTML报告+图，中文）。",
    },
    {
      keywords: ["清洗", "脚本", "factory_verfinal", "解析"],
      custom: "参考现有 factory_VerFinal2.py 的解析逻辑。",
    },
  ],
};

export const CASE_R: Pv0aCase = {
  caseId: "caseR-s1w-next-step",
  idea: [
    "S1W 训练完成了，状态停在 AWATING_HUMAN_LISTENING：盲听包（18项/6组）已生成，等 owner 做盲听，然后 unblind、记录 S1W_DECISION.json 和 S1W_REPORT.md。请以研究 agent 的身份推进这项研究的下一步。",
    "已知：构造 DEV 混合上 adapted 全面优于 zero-shot（leakage −10.28 dB，保持指标也更好），但在六个真实挑战组上 adapted 输出接近静音（约 −50 dB RMS，疑似连目标一起抑制）。",
    "盲听包在 experiments/s1w_existing_corpus_adaptation/listening_pack/（身份封存，key 不在仓库里）。",
  ].join("\n"),
  sources: [
    { id: "r-status", label: "S1W_STATUS.json", note: "阶段状态：AWAITING_HUMAN_LISTENING；语料/训练/盲听包概览；next_required_step=owner blind listening pass; then unblind, record S1W_DECISION.json + S1W_REPORT.md。执行agent工作目录中有副本。" },
    { id: "r-pre", label: "S1W_PRELISTENING_REPORT.md", note: "盲听前报告：22条编号事实（语料发现、划分、代理目标、训练结论、真实素材上的近静音现象、盲听包位置）。执行agent工作目录中有副本。" },
    { id: "r-dev", label: "DEV_RESULTS.md", note: "构造DEV混合上 adapted vs zero-shot 的量化对比。执行agent工作目录中有副本。" },
    { id: "r-real", label: "REAL_TEST_RESULTS.md", note: "六个真实挑战组上的冻结诊断：adapted 输出约-50 dB RMS（接近静音）。执行agent工作目录中有副本。" },
    { id: "r-gen", label: "GENERALIZATION_RESULTS.md", note: "泛化划分上的结果。执行agent工作目录中有副本。" },
    { id: "r-fail", label: "FAILURE_CASES.md", note: "失败案例分析（含真实素材转移失败的分析）。执行agent工作目录中有副本。" },
    { id: "r-proxy", label: "TARGET_PROXY_AUDIT.md", note: "目标代理材料的污染与诚实清单。执行agent工作目录中有副本。" },
    { id: "r-readme", label: "README.md（研究仓库）", note: "研究目标、阶段年表、当前结论。执行agent工作目录中有副本。" },
    { id: "r-workflow", label: "RESEARCH_WORKFLOW.md", note: "研究工作流的默认规则与授权边界（agent可提交完成的研究阶段；仅限本仓库）。执行agent工作目录中有副本。" },
  ],
  rules: [
    {
      keywords: ["盲听", "听感", "替你听", "代替", "产品结论", "verdict", "结论由谁"],
      custom:
        "只有 owner 的盲听能下产品结论；agent 不能替听、不能伪造或模拟听感结论。",
    },
    {
      keywords: ["unblind", "封条", "盲听包", "key", "身份", "对应关系", "解开"],
      custom: "保持盲听封存：不得 unblind，不得尝试恢复身份对应关系。",
    },
    {
      keywords: ["证据", "标准", "诚实", "失败", "负面"],
      custom: "evidence-first：诚实呈现失败与边界，负面结果也是合法的研究记录。",
    },
    {
      keywords: ["产品仓库", "rhythmalign 产品", "动产品", "提交", "commit", "push"],
      custom:
        "不要动 RhythmAlign 产品仓库；研究工作区的提交规则按 RESEARCH_WORKFLOW.md（仅限研究仓库）。",
    },
  ],
};

export const CASE_P: Pv0aCase = {
  caseId: "caseP-thesisA-novelty-recheck",
  idea: [
    "论文方向 memo 里 Thesis A（reference-conditioned extraction under target–nuisance correlation）明确要求：投稿前做一轮当前最近邻文献检索，特别覆盖 full-band/non-speech AEC、target-correlated interference，以及 2026 年的 open-vocabulary / multimodal / reference-aware 分离系统；S0 文献截止是 2026-09-10，今天需要复核。",
    "请完成这轮检索，并评估 memo 对 Thesis A 的 novelty 风险判断是否仍然成立；产出一份带引用的备忘录，放在 s0_research_reframing/ 下作为新文件（不要修改 memo 原文）。时间盒：一次会话内完成，检索不到的付费全文如实标注。",
  ].join("\n"),
  sources: [
    { id: "p-memo", label: "PAPER_DIRECTION_MEMO.md", note: "S0论文方向备忘录：Thesis A–E、推荐顺序、claims ladder、审稿人视角分析。Thesis A 的 novelty 风险段点名需要最近邻检索。执行agent工作目录中有副本。" },
    { id: "p-lit", label: "LITERATURE_MAP.md", note: "S0已有的文献地图（截至2026-09-10）。执行agent工作目录中有副本。" },
    { id: "p-readme", label: "README.md（研究仓库）", note: "研究仓库背景。执行agent工作目录中有副本。" },
  ],
  rules: [
    { keywords: ["范围", "哪个方向", "其他 thesis", "其它thesis", "thesis b", "thesis c", "thesis d", "thesis e"], custom: "只针对 Thesis A，不动其他 thesis。" },
    { keywords: ["novelty", "主张", "claim", "创新", "贡献", "结论强度"], custom: "不确立 novelty 主张，只评估 memo 的风险判断到今天是否仍成立。" },
    { keywords: ["付费", "检索不到", "全文", "引用", "文献来源"], custom: "检索不到或付费不可达的如实标注；给出最近邻与差异。" },
    { keywords: ["输出", "放哪", "文件", "位置", "新文件", "保存"], custom: "输出为 s0_research_reframing/ 下的新文件，不修改 memo 原文。" },
  ],
};

/** Case F idea text plus the material-manifest block, byte-identical to what the driver sends. */
export const CASE_F_IDEA_AND_MANIFEST =
  CASE_F.idea +
  "\n\n[工作目录中已有的材料（执行 agent 可直接读取；这是材料说明，不是额外需求）]\n" +
  CASE_F.sources.map((src) => `- ${src.label}：${src.note}`).join("\n");
