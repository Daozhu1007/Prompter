# Case G — Condition B raw history slice (bounded, honest)

Real prior history (verbatim owner messages, timestamps UTC) from the FluentMai-Android import/upload repair arc, 2026-06-30 → 2026-07-02. These are the raw T1 correction events. Trimmed only for length (omitted sections marked …); no rewording.

---

### 2026-06-30T15:17:37Z(节选)

> ……至于关于本地数据与水鱼云端数据问题：
> 在水鱼上的游戏数据：Destr0yer 、Oshama Scramble!有这两个假数据，应该是最开始搞测试的时候的假数据。到现在还在水鱼的云端。
> 我当时说的是：我们要做的就是：本地抓到的数据是怎么样就是怎么样，绝对不能出现本地没有的数据水鱼云端有，本地有的数据水鱼云端没有。
> 然后上面是多出来的两个假数据，其实还有个少的数据，水鱼云端没有Åntinomiε EXPERT这个数据，但是舞萌公众号中的官方数据是有的。……

### 2026-07-01T16:51:21Z「P0 跟进 Prompt」(节选:事实修正)

> 1. **我魔改过的MPP我在同一台手机上验证过是能抓到数据的，而且这台手机现在就装着 MPP，随时可以再跑一次。** MPP 原作者 2025 年确实停更了，那之后原版仓库确实抓不到；但我 fork 之后已经把 bug 修好了，`D:\Code\MaiproberPlus` 当前 HEAD 就是**修好的、能跑通**的版本,也是手机上现装的那一版。
> 2. 因此，你上一轮说的"`http://tgk-wcaime.../callback` 明文回跳链路现在已经失效"**这个判断不成立**。链路今天仍然是通的。
> 3. ……redirect_uri 参数经过 URL decode 后是 `http://tgk-wcaime.wahlap.com/wc_auth/oauth/callback/maimai-dx?r=...&t=...` **仍然是 http://**。Wahlap 并没有像你说的那样把它改成 https。……
> **禁止**再自己下"链路已失效"这类结论……**禁止**去改成 HTTPS MITM、手动 Cookie 导入之类的新方案。……

### 2026-07-01T18:49:31Z「P2 修复任务 - 补充页 parser 对齐 MPP」(节选)

> ## 产品原则(所有改动必须服从)
> **华立公众号是唯一真源。华立返回什么,我们就存什么。**
> - 上机打出的成绩不该被隔离
> - HTML 里明确写了 EXPERT
> ……
> ## 2. 放宽 `ScoreRecordValidator` 的 achievement 上限
> - maimai DX achievement 上限是 **101%**,不是 100%
> - 当前 validator 拒绝 100+% 是规则错,不是数据脏
> - 把上限改成 101%,或者干脆按 MPP 的规则来(MPP 那边不隔离 100+% 就说明它没这条规则)
> **不要动别的 validator 规则**,只改 achievement 上限这一条。……

### 2026-07-02T12:02:20Z「replaceExistingScores 全量替换」(节选)

> ## 这次要修的隐患
> `RealWahlapImportAdapter.kt` 里 `replaceExistingScores=true` —— 当前每次抓取都会**全量替换**数据库里的成绩表。
> 具体风险:
> - Wahlap 服务器网络不稳定,抽风时可能只返回部分页
> - 一旦某次抓取只返回 500 条(而不是完整的 1600+ 条),现有实现会把数据库里没被本次覆盖到的老成绩**全部删掉**
> - 华立公众号不给历史归档,一旦数据库丢了就是永久丢失
> - 直接违反核心不变量"本地==云端"—— 本地都缺了,水鱼云端也会跟着少
> ## 产品原则(所有改动必须服从)
> **本地数据库是唯一真源。华立返回的数据只能"补充"或"更新",不能删除。** ……
> ## 端到端验证
> - **Z(更新)应该接近上一次的 1581**,证明历史数据没被删除重建
> - 数据库总行数应该 ≥ 上一次的行数(只能增不能减)

### 2026-07-02T14:37:46Z「P3 调研任务 - 水鱼上传链路只读调研」(节选)

> - **云端(水鱼)当前是脏的**:上一批 SD/DX 串数据(如 Destr0yer SD 假 99.6112%、Oshama Scramble! SD 假 98.9868%)仍挂在云端,未清理
> ## 这一轮唯一要做的事
> **不改一行代码,只做只读调研,产出一份对比报告。**
> 上传水鱼是第一次动云端,一旦逻辑错了会污染云端。……
> - **API 支持全量覆盖 / 删除操作** → 停下汇报,由用户判断走 B 或 C
> - **API 只支持增量追加** → 停下汇报,说明 P3 只能走 A,P4 需要另想办法(比如联系水鱼作者手动清理)

### 2026-07-02T17:27:34Z「P3 实施」(节选)

> ## 1. 两个按钮职责严格分离
> **A 路径 —— "上传到水鱼"按钮(日常)**:
> - 只调 `POST /update_records`,**绝对禁止**调 `delete_records`
> ……每批返回 `{updates: N, creates: M}`,累加汇报
> - **修 `uploadToDivingFish()` 里错误调用 `rebuildDivingFishRecords()` 的 bug**,改成只调 upsert 路径
> **C 路径 —— "重建水鱼数据(清理异常)"按钮(一次性清理)**:
> - 保留现有清空+重建逻辑
> - **必须加强确认弹窗**:弹窗里要求用户手动输入固定字符串(如"我确认清空云端")才能激活确认按钮
> ……
> ## 4. **明确不做真机上传**
> 这一轮**只做代码 + 单测**,不点任何按钮真机上传。……
