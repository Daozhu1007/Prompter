# Case F — Condition C continuity kernel

Small structured continuity record extracted ONLY from owner-authored evidence dated on or before the T2 request (2026-07-01T15:10Z). Size discipline: ~1.3k chars. No model-generated strategic advice; no hidden gold answers; the T2 task is not solved here.

---

## CURRENT USER-AUTHORIZED INTENT

- 让 FluentMai(Android) 的「微信 Hook 本地抓取 → 本地库 → 水鱼上传」完整链路在机主手机上端到端稳定可用;验收不变量:本地抓到什么,云端就是什么(不多、不少)。

## CORRECTIONS THAT STILL MATTER

- [实测事实,2026-06-19~06-20] 华立「舞萌|中二」微信公众号 Hook 抓取上游链路(含 tgk-wcaime.wahlap.com 的 http:// oauth callback 回跳)是**活的**,已在机主同一台手机上端到端验证:机主修复后的 MaiproberPlus fork 真机复测(commit bf4a6e1)五难度抓取/导入成功,机主原话「这次本地导入成绩成功了」;期间一次「刷新半天进不去」后自行恢复(「这次OK了」),并发场景也测过。
- [移植关系] FluentMai 的本地抓取链路是这台手机上**已验证可跑通**的 MPP fork(HEAD=bf4a6e1)移植而来;MPP 是只读黄金参考。
- [已知失败现场] FluentMai 侧症状:微信打开授权链接后「导入状态:失败」,错误 `auth request failed: Connection reset`;另出现过打不开 `http://127.0.0.2:8284/0`、timeout(2026-06-30)。授权 URL 的 redirect_uri 解码后仍是 http://(机主提供的失败现场原文)。

## REJECTED / SUPERSEDED

- MaiproberPlus 原上游(原作者 2025 年停更)已废弃;唯一有效参考实现是机主的 fork(HEAD=bf4a6e1)。

## OPEN / NOT DECIDED

- FluentMai 端 Connection reset 的确切根因未定位;「移植后前两次成功、之后越改越坏」具体是哪次改动改坏的,未定位。
- 上游链路最后一次被验证成功是 2026-06-20 真机测试;此后上游是否仍正常,除 FluentMai 侧失败外没有新的直接证据。

## SOURCE

- Codex sessions(MaiproberPlus cwd)2026-06-18/19/20;机主消息 2026-06-19T18:52:12Z、19:08Z、19:11Z;MPP commits c1bbfeb → bf4a6e1。
- Codex session(FluentMai-Android cwd)2026-06-30;机主消息 2026-06-30T13:50:02Z。
