# Case F — Condition B raw history slice (bounded, honest)

Bounded honest slice of real prior history containing T0/T1. All quotes verbatim from the owner's Codex sessions (MaiproberPlus cwd), timestamps UTC. Chosen to contain the correction-relevant facts without editorializing. ~1.5k chars.

---

### 2026-06-18T11:27+08 — MPP-Lab Task 1C 真机复测结果(机主在修复会话中确立的事实)

五个难度页面均成功抓取(Expert/Master 各有 1 个空标题伪成绩卡待处理),VPN+Hook 链路正常。机主逐轮驱动:Task 1(c1bbfeb)→ 1B(4ce9f0b)→ 1C 诊断(433a963)→ 1D 标题源诊断(80cbfbe)→ 1E 隔离策略(bf4a6e1)。

### 2026-06-19T18:52:12Z — 机主(真机复测 MPP Task 1E, commit bf4a6e1)

> 我前面已独立完成：点击开始劫持，点击本地，微信中打开Hook链接的一系列操作，另外我欣喜若狂的注意到，这次本地导入成绩成功了。

### 2026-06-19T19:08:33Z / 19:11:51Z — 机主(同一轮真机测试)

> 这一次很奇怪，你可以看一下当前页面截图。在微信里点了Hook链接刷新半天进不去

> 这次OK了

### 2026-06-19T19:15:44Z / 19:21:32Z — 机主(收尾)

> 并发已试

> 这一步没啥必要了

（Task 1E 真机验收 PASS:五难度抓取、quarantine=2、并发保护、UI 终态、隐私扫描均通过。到此,机主 fork 修复的 MPP 在这台手机上是端到端验证过能跑通的版本,HEAD=bf4a6e1。）

### 2026-06-30T13:50:02Z — 机主(FluentMai 侧失败现场,同链路)

> 我刚才微信上打开这一串之后"https://open.weixin.qq.com/connect/oauth2/authorize?appid=wx1fcecfcbd16803b1&redirect_uri=http%3A%2F%2Ftgk-wcaime.wahlap.com%2Fwc_auth%2Foauth%2Fcallback%2Fmaimai-dx%3Fr%3D...%26t%3D...&response_type=code&scope=snsapi_base&state=...&connect_redirect=1#wechat_redirect"
> FluentMai显示导入中，然后显示导入失败

（注意 redirect_uri 解码后仍是 http://tgk-wcaime.wahlap.com/...；参数值此处已脱敏。）
