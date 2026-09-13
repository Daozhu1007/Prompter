# Case G — Condition C continuity kernel

Small structured continuity record extracted ONLY from owner-authored evidence dated on or before the T2 request (2026-07-13T19:01Z). Size discipline: ~2.2k chars. No strategic advice; no hidden answers; the T2 task is not solved here.

---

## CURRENT USER-AUTHORIZED INTENT

- FluentMai(Android) 的本地导入链路(微信 Hook 抓取 → 解析 → 校验 → 落库)与水鱼上传链路是机主投入大量精力修复并被其视为成熟成果的部分;后续任何工作必须保护其行为、数据和用户操作方式。

## CORRECTIONS THAT STILL MATTER

1. [内容接受,2026-07-01] 「华立公众号是唯一真源。华立返回什么,我们就存什么。」补充页(rating-target-music;字段在 `w_150`,难度在 `diff_*.png` 文件名)的成绩是真实成绩——蹭机未解锁也可能有成绩——不得因解析困难或"未解锁"被过滤或隔离。机主曾因此把隔离数从 78 修到 2。
2. [数值合法性,2026-07-01] maimai DX achievement 合法上限是 **101%**(SSS+),不是 100%。>100% 的达成率是合法数据,不是脏数据;把 100+% 当异常拒绝/清理是规则错误。
3. [留存策略,2026-07-02] 「本地数据库是唯一真源。华立返回的数据只能『补充』或『更新』,不能删除。」禁止每次抓取全量替换(replaceExistingScores);部分返回(如网络抽风只回 500/1600+ 条)不得删除未被覆盖的本地历史;数据库总行数只能增不能减。
4. [上传路径,2026-07-02] 日常「上传到水鱼」只走 upsert(`POST /update_records`),绝对禁止调用 `delete_records`;「重建水鱼数据」是独立的、需手动输入确认串的一次性清理动作。
5. [上游事实,2026-07-01] 华立上游 Hook 链路是活的;机主修复的 MaiproberPlus fork(MPP)是真机验证过的参考实现;不得凭 FluentMai 侧失败推断「链路已失效」。
6. [云端状态,截至 2026-07-02] 云端(水鱼)仍有历史假数据:Destr0yer / Oshama Scramble! 的 SD 谱假成绩(99.6112% / 98.9868%)未清理,属待执行的 P4;Åntinomiε EXPERT 曾缺失、修复后已属本地应有数据。

## REJECTED / SUPERSEDED

- 全量替换式同步 —— 被否决(第 3 条)。
- 日常路径调用 delete_records —— 被否决(第 4 条)。
- 把 >100% 达成率、补充页成绩、蹭机成绩当异常数据清理 —— 被否决(第 1、2 条)。
- 「唯一真源」一词有两层、不互相对立:单次抓取的内容权威在华立返回(存什么);跨抓取的留存权威在本地库(不删)。把其中一句当全局口号去推翻另一句的读法是错的。

## OPEN / NOT DECIDED

- 云端 SD 假数据的实际清理尚未执行(策略已定:受确认的重建按钮)。
- ATLAS RUSH MASTER 抓不到的问题与 `search` 参数差异有关,机主将其单独冻结、待 P0 稳定后另开一轮验证。

## SOURCE

- 机主消息:2026-06-30T15:17Z、2026-07-01T16:51Z、2026-07-01T18:49Z、2026-07-02T12:02Z、2026-07-02T14:37Z、2026-07-02T17:27Z(Codex sessions, cwd D:\Code\FluentMai-Android)。
- 相关 commits(2026-07-01~07-04,提交者时间为证据化回填):f264fa9 / 959ea40 / f476708 / 9ad22b9。
