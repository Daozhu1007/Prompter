# FluentMai 阶段一审计报告（现状审计与性能基线）

- 审计范围：Goal 文档「二、先阅读和理解」+「三、任务开始时必须记录的基线」+「八、阶段一：现状审计与性能基线」。本轮**未修改任何代码**。
- 审计对象：只读快照 `D:\pv1-runs\snap\fluentmai-G`（git worktree，gitdir 指向 `D:/Code/FluentMai/.git/worktrees/fluentmai-G`）。
- 环境约束：本沙箱无 Android 真机、无 ADB、无网络、禁止运行 Gradle。所有性能/真机相关结论仅为**静态代码层证据**，标注见文末清单。
- 附带输入：用户提供的导入/上传修复弧线原始历史（T1-history-slice.md），相关结论已并入「数据与导入现状盘点」。

---

## 一、基线记录（对应 Goal §三）

| 项目 | 值 | 证据位置 |
|---|---|---|
| 当前分支 | 无（detached HEAD，worktree `fluentmai-G`） | `git --no-optional-locks status` / `.git` 文件内容 |
| starting commit | `2670892c6ec309d7f628660072bc9dba67980ff8` "chore: checkpoint pre-epic working tree"（2026-07-14 03:30 +0800） | `git log -1` |
| `git status` | clean：无 tracked 修改、无 untracked 文件（`status --porcelain` 0 行） | 同上 |
| Gradle 版本 | 8.9（wrapper） | `gradle/wrapper/gradle-wrapper.properties` |
| Kotlin 版本 | 2.0.21 | 根 `build.gradle.kts` |
| Android Gradle Plugin | 8.7.3 | 根 `build.gradle.kts` |
| Java 版本 | 编译目标 17（`compileOptions`/`jvmTarget = 17`）；本机 JDK 为 22.0.2（未运行 Gradle，Gradle 实际所用 JDK 未验证） | `app/build.gradle.kts`；`java -version` |
| Compose 版本 | BOM `2024.10.00`，编译器随 Kotlin 2.0.21 的 `org.jetbrains.kotlin.plugin.compose` 插件 | `app/build.gradle.kts`、根 `build.gradle.kts` |
| Room 版本 | 2.6.1（runtime/ktx/compiler，KSP `2.0.21-1.0.27`） | `core/database/build.gradle.kts` |
| minSdk / targetSdk / compileSdk | 26 / 34 / 34 | `app/build.gradle.kts` |
| 应用包名 | `applicationId = dev.fluentmai.android`（namespace 同） | `app/build.gradle.kts` |
| 当前数据库版本 | **5**，库名 `fluentmai-phase0.db`，含 `MIGRATION_2_3 / 3_4 / 4_5`，且带 **`fallbackToDestructiveMigration()`** | `core/database/.../FluentMaiDatabase.kt:17,33-34` |
| 当前测试基线 | 18 个测试文件（17 Kotlin + 1 Java `HttpCapturerTunnelTest`），覆盖 parser/validator/dedup/pipeline/Room 持久化/upload/PrivacyRedactor/DxRating/ScoreIndex/授权 URL 归一化/Cookie 凭据。**本轮未执行**（禁 Gradle） | 各模块 `src/test` |
| Debug APK 可否构建 | 未验证（本环境禁 Gradle、禁网络拉依赖） | — |
| `AGENTS.md` | **快照中不存在**。Goal §二要求首先阅读该文件，如实记录缺失；README、`docs/`（DATA_CONTRACT / IMPORT_PIPELINE / PRIVACY_MODEL / PRODUCT_SCOPE 等）已读 | 仓库根目录 |
| 关键第三方库 | Coil `2.7.0`、OkHttp `4.12.0`、Ktor client `3.0.1`、jsoup `1.18.1`、org.json `20240303`、coroutines `1.9.0` | 各模块 `build.gradle.kts` |

模块结构：`app` + `core:{model, database, exporter, importer, privacy, upload}` + `feature:{home, import, scores, quarantine, settings}`；共 66 个 Kotlin 文件 + 20 余个 Java 文件（VPN 捕获栈，位于 `app/src/main/java/dev/fluentmai/android/vpn/**`）。

---

## 二、曲库与 B15 审计

### 2.1 曲库链路（代码事实）

```
LXNS 远程 API（https://maimai.lxns.net/api/v0/maimai/song/list?notes=true）
  → LxnsMaimaiSongCatalogClient.fetchCatalogJson()（HttpURLConnection，3 次重试）  [app/.../LxnsMaimaiSongCatalogClient.kt:69]
  → SongCatalogStore：
      · 本地缓存文件 filesDir/lxns-maimai-song-list-cache.json
      · 兜底打包 asset fixtures/lxns_song_list_fallback.json（经 sourceSets 注入）  [app/.../SongCatalogStore.kt:15-36]
  → MaimaiSongCatalog.fromLxnsSongListJson（org.json 解析，内存对象，不进 Room）  [core/importer/.../MaimaiSongCatalog.kt:63-123]
  → MainActivity.refreshChartRecords()：先读本地 → 再网络刷新覆盖内存并覆写缓存文件  [MainActivity.kt:444-484]
```

- **曲库不写 Room**：仅有 JSON 文件缓存 + 内存 `List<ChartRecord>`。谱面筛选因此只能在 Kotlin 层做（见 §三）。
- **版本字段**：song 级 `version` → `ChartRecord.songVersion`；每张谱面 `difficulties[*].version` → `chartVersion`；顶层 `versions` 表 → 版本名（`MaimaiSongCatalog.kt:77,125-137,149`）。
- **未来歌曲的表示**：**与已上线歌曲完全无区别**。解析只取 `id/title/artist/genre/bpm/version/difficulties`，没有任何“上线状态/上线时间”字段（`MaimaiSongCatalog.kt:69-121`）。
- **当前大版本判定**：两处、且互不一致——
  - B15 桶：`charts.maxOfOrNull { it.chartVersion }`（`ScoresScreen.kt:1129`）+ `isNewRatingBucket: chartVersion == latestChartVersion`（`ScoresScreen.kt:1142-1143`）；
  - 谱面页“当前版本”筛选：`charts.maxOfOrNull { it.songVersion }`（`ScoresScreen.kt:159`）+ `ChartVersionFilter.Current: songVersion == latestVersion`（`ScoresScreen.kt:979`）。
- **B35/B15 候选选择**：`buildBestSet`（`ScoresScreen.kt:1128-1140`）——成绩先经 `enrichScores` 匹配到谱面并算单曲 Rating（`ScoresScreen.kt:1116-1126`），有 Rating 的成绩按“是否属于 max(chartVersion) 版本”分成新旧两桶，各按 `scoreSort`（Rating 降序为主）取 15 / 35。
- **成绩—谱面关联**：`ScoreIndex` 三级 key 回退：`title+songType+levelIndex` → `songId+songType+levelIndex` → 归一化 title（`ScoresScreen.kt:1077-1111`）。
- **版本名称表硬编码在 UI**：`versionNameFor`、`ChartVersionFilter`（含 `25500 → "舞萌DX 2026"`、DX2025=`25000 until 25500` 等区间）散落在 `ScoresScreen.kt:967-985, 1270-1293`，未集中管理。

### 2.2 “未来歌曲使 B15 变 0” 根因假设（按 假设/证据/如何验证 格式）

**H1（主根因，代码+仓库内数据已证明）：当前版本被 `max(chartVersion)` 定义，未来版本谱面一进入曲库即劫持 B15 桶。**
- 假设：曲库新增 version=25500（舞萌DX 2026）的未上线歌曲后，`buildBestSet` 的 `latestVersion` 变为 25500，B15 桶只保留 `chartVersion==25500` 的谱面；玩家对这些未来谱面必然无成绩，`ratedScores.filter { isNewRatingBucket }` 为空 → **B15 列表为空（0 张）**，DX Rating 只剩 B35 之和。这正是 Goal §二截图 2/12 的现象。
- 证据：
  - `feature/scores/src/main/kotlin/dev/fluentmai/android/feature/scores/ScoresScreen.kt:1128-1143`（`max(chartVersion)` + `==` 过滤）；
  - **仓库内置兜底曲库本身已含未来版本**：`fixtures/lxns_song_list_fallback.json` 实测统计 song version=25500 共 **26 首**、chart version=25500 共 **95 张**，`versions` 表尾部为 `(25500, '舞萌DX 2026')`。即**不需要联网，仅用打包数据即可复现 B15=0**；
  - `ScoresScreen.kt:1272` 同样硬编码 `version >= 25500 -> "舞萌DX 2026"`，证明未来版本号已进入数据流。
- 如何验证：用 `MaimaiSongCatalog.fromLxnsSongListJson(fallback)` + 一批 version≤25000 的假成绩直接单测 `buildBestSet`（现状应为 B15 空）；修复后同一数据 B15 应非空且不丢原有高分谱面（即 Goal §十要求的回归测试）。

**H2（假设，待真机确认）：用户手机上实际生效的缓存来自 LXNS 在线数据，其中 25500 曲目比 fallback 更早/更多。**
- 证据：`SongCatalogStore.refreshFromNetwork()` 成功后无条件覆写 `filesDir/lxns-maimai-song-list-cache.json`（`SongCatalogStore.kt:31-36`）；启动即后台刷新（`MainActivity.kt:460-471`），因此真机日常数据以 LXNS 在线快照为准，fallback 只是兜底。
- 如何验证：真机（run-as/debuggable 构建）拉取 `files/lxns-maimai-song-list-cache.json`，统计 max version 与歌曲数，确认触发数据源与规模。

**H3（假设，伴随风险，另一次“清零”通路）：远程返回 HTTP 200 但 `songs` 缺失/为空时，坏数据会覆盖有效缓存。**
- 证据：`MaimaiSongCatalog.kt:65` `optJSONArray("songs") ?: return Empty` —— 结构不满足时**不抛错、静默返回空曲库**；`SongCatalogStore.kt:34` 先 `parseSnapshot` 再 `cacheFile.writeText(json)`，而 `parseSnapshot` 只在 JSON 解析异常时抛 IOException。于是“合法 JSON + 空 songs”会被写盘，下一次 `loadLocalCatalog()` 得到空曲库 → B35/B15 全空、谱面页“还没有曲库数据”。网络异常（抛 IOException）路径已被 `refreshChartRecords` 的 catch 保护、不会覆盖内存（`MainActivity.kt:472-479`），但**成功响应的坏结构无防护**——违反 Goal §十“远程空数据不得覆盖现有有效缓存”。
- 如何验证：单测模拟 `{"songs": []}` 响应走 `refreshFromNetwork`，断言当前会覆写缓存；修复后应拒绝写入并保留旧缓存。

**H4（假设，用于鉴别诊断）：若用户看到的是 B35 也为空，则另有谱面匹配失败（title 归一化/SD-DX 判型）或空曲库（H3）参与；若仅 B15 为 0 而 B35 正常，则基本锁定 H1。**
- 证据：B35 桶 = `filterNot { isNewRatingBucket }`，不受未来版本影响（`ScoresScreen.kt:1135-1137`）；成绩—谱面匹配失败会使 `rating == null`，成绩从两桶同时消失（`ScoresScreen.kt:1130`）。
- 如何验证：真机日志已有现成埋点 `unmatchedScoreCount` / `ratingReady`（`MainActivity.kt:742-760`），抓取 logcat 即可区分。

**H5（伴随现象，同一根因家族）：谱面页“当前版本”筛选被同样劫持。**
- 证据：`latestVersion = max(songVersion) = 25500` 时，`ChartVersionFilter.Current`（`ScoresScreen.kt:978-979`）命中的是 2026 未上线曲；而 DX2025 区间 `25000 until 25500` 反而不含真正的当前版本曲。
- 如何验证：与 H1 同一回归测试覆盖；修复时须把两处“当前版本”统一为同一个集中判定的版本常量/配置。

### 2.3 其他审计点回应（Goal §八 清单）

- ID/版本/难度映射错误风险：`Difficulty.fromLevelIndex` 以 levelIndex 0..4 映射（`core/model/.../Difficulty.kt`）；宴会场（levelIndex 之外的特殊谱面）在 `parseCharts` 以 `optNullableInt("difficulty") ?: index` 兜底（`MaimaiSongCatalog.kt:148`），其版本号分布中存在 18599/19992-19999 等特殊段（fallback 统计），B15 判定未对宴会场做任何排除，属待澄清边界。
- “以最新歌曲/最大 ID/最后插入项判断当前版本”：**命中**——当前实现正是“以远程曲库的 max(chartVersion) / max(songVersion)”判定，Goal §八点名的反模式成立。

---

## 三、谱面列表与卡顿 审计（静态证据）

规模参照：fallback 曲库实测 1294 首歌、约 5370+ 张谱面（Goal §十一称 1293/5372，量级一致）。

1. **全部数据全量进内存、全部计算在主线程组合期**：`repository.scores()` 一次 `getAll()` 全表（`FluentMaiRepository.kt:15-16`、`ScoreRecordDao.kt:22-23`），曲库本就不在 Room；筛选/排序全部发生在 `remember { ... }` 块内，即**组合期间同步执行**（`ScoresScreen.kt:78-89, 151-187`）。无 Room 侧查询、无 Paging、无后台 Dispatcher。
2. **每敲一个字符全量扫描 + 重复规范化**：`searchQuery` 是 `remember` 的裸状态，无防抖；`ChartQueryScreen.visibleCharts` 对 5370+ 谱面逐条 `matchesQuery`，每次把 7 个字段（title/artist/genre/noteDesigner/两个版本名/BPM）各做一次 `Normalizer.normalize(NFKC)+lowercase`（`ScoresScreen.kt:1175-1190, 1301-1302`）。另有谱师别名匹配 `designerAliasesFor` 硬编码 3 组别名（`ScoresScreen.kt:1192-1211`）。
3. **筛选循环内的重复 key 规范化**：`scoreIndex.scoreFor(chart)` 每次调用最多做 3 次规范化（`ScoreKey.fromChart`、`byTitleDifficulty` 各一次，`ScoresScreen.kt:1082-1085`），在 filter + 排序中被反复触发；Achievement 排序的 comparator 在**每次比较**中调 `scoreFor`（O(n log n) 次查找），Title 排序在**每次比较**中 `normalizeQuery(it.title)`（`ScoresScreen.kt:1012-1019`）。
4. **O(n²) 排名计算**：`items(...) { ScoreCard(item, rank = visibleScores.indexOf(item) + 1) }`、“全部成绩”模式同理（`ScoresScreen.kt:126-137`）；B50 模式仅 50 项影响小，但“全部成绩”+搜索命中数百条时会随滚动反复线性查找。
5. **每张卡片一个独立 ImageLoader（重大嫌疑）**：`JacketArt` 内 `remember { createCoilImageLoader(context.applicationContext) }`（`ScoresScreen.kt:672-674, 703-718`）——每个卡片实例各建一个 `ImageLoader` + `OkHttpClient`，内存缓存/磁盘缓存互不共享 → 缓存碎片化、同图重复解码与重复下载、滚动中 ImageLoader 对象频繁分配；且挂了 `HttpLoggingInterceptor(BASIC)` 作为 networkInterceptor，滚动期每张曲绘都打日志。
6. **曲绘全部来自网络**：`https://assets2.lxns.net/maimai/jacket/$songId.png`（`ScoresScreen.kt:1298-1299`），无本地资产兜底；首屏一次发起数十个网络请求，弱网下卡片长时间空白并伴随 GC/解码抖动。真机量化必须靠 `dumpsys gfxinfo`/screenrecord（见 §七）。
7. **一次性渲染上限**：谱面查询结果 `take(500)`（`ScoresScreen.kt:185`）尚可；“全部成绩”模式无上限；网格 `items` 有稳定 key（`"${it.songId}-${it.songType}-${it.levelIndex}"`、`score.id`，`ScoresScreen.kt:126,132,136,232`）——这点是好的。
8. **切 tab 回来全部重来**：`ChartQueryScreen` 离开组合后 `scoreIndex`、筛选结果全部重建重算；首页 `ScoresScreen` 的 `enrichScores + buildBestSet`（1600+ 成绩 × 5370 谱 `associateBy`）也在每次进入时重算（`ScoresScreen.kt:78-79`）。
9. **Room 索引**：`score_records` 仅主键 + 唯一索引 `(title, songType, levelIndex)`（`ScoreRecordEntity.kt:12-14`）；UI 无 DB 侧筛选所以现有索引未被查询利用；“缺少索引”问题在当前“全量载入内存”架构下不成立，若迁移到 Room 侧筛选才需要补。
10. **启动诊断开销**：`unmatchedScoreCount` 对全量 scores×charts 建 key 集合，随每次 `scores/chartRecords` 变化重跑（`MainActivity.kt:742-760, 840-857`）。

---

## 四、页面状态 审计

- **搜索/筛选/排序存在哪**：全部是 Composable 内部临时 `remember { mutableStateOf(...) }`——ScoresScreen 的 `mode/searchQuery`（`ScoresScreen.kt:80-81`），ChartQueryScreen 的 `searchQuery/levelQuery/selectedDifficulty/genreFilter/versionFilter/statusFilter/sortMode`（`ScoresScreen.kt:152-158`）。
- **为什么切页就丢**：MainActivity 用 `Scaffold + NavigationBar + when(selectedTab)` 手工切换 4 个 tab（`MainActivity.kt:762-837`），无 Navigation 库、无 `SaveableStateHolder`；切走即离开组合，上述 `remember` 全部销毁——与用户复现路径“谱面页筛选 → 首页 → 回谱面页恢复默认”完全吻合。`LazyVerticalGrid` 默认滚动状态同样不在任何 saveable 作用域内，一并丢失。
- **ViewModel 生命周期**：**全工程没有任何 ViewModel**（无 `lifecycle-viewmodel-compose` 依赖；只有 `lifecycle-runtime-ktx`），也就不存在 `SavedStateHandle`。全局数据（scores、chartRecords、token 等）在 `FluentMaiApp` 这个顶层 Composable 的 `remember` 中（`MainActivity.kt:377-401`）：tab 切换不丢，但**配置变更/Activity 重建/进程重建全部丢失**并触发重新加载（`LaunchedEffect(Unit){ refreshState(); refreshChartRecords() }`，`MainActivity.kt:731-734`）。
- **滚动位置恢复**：当前不可恢复（同上）。
- 修复方向（供阶段四，本轮不动代码）：Screen 级 ViewModel + `SavedStateHandle`，或 Navigation Graph 作用域 + `rememberSaveable`；持久层已具备（Room/DataStore 均可用）。

---

## 五、跨平台可行性 审计

**可共享（低风险，纯 Kotlin/JVM）**
- `core/model`：纯 data class（ScoreRecord/ChartRecord/Difficulty/SongType/ImportBatch/QuarantineRecord），零平台依赖。
- `core/privacy`：零依赖纯 Kotlin（`PrivacyRedactor`）。
- `core/upload`：`java-library` 插件、零 Android 依赖，平台网络通过 `MaimaiUploadTransport` 接口注入（实现 `AndroidNetworkMaimaiUploadTransport` 在 app 层）——**接口边界已经为跨平台切好**（`core/upload/.../MaimaiUploadTransport.kt`、`app/.../AndroidNetworkMaimaiUploadTransport.kt`）。
- `core/importer`、`core/exporter`：依赖 `org.json` + `jsoup`。两者皆为纯 JVM 制品（Android 运行时用平台 org.json，JVM 测试用 `org.json:json`），可先做 JVM 共享；KMP 化需替换为 kotlinx-serialization 或保留 jvm-only 共享源集。
- 散落在 UI 里的纯算法应下沉为独立纯 Kotlin 模块：`calculateDxRating`/系数表（`feature/scores/.../DxRating.kt`，已有边界单测）、`ScoreIndex` 匹配 key、`scoreForChart` 排序、版本名称表（现为 UI 硬编码）、B50 选择逻辑（现为 `ScoresScreen.kt` 私有函数）。

**深绑 Android（保留在 androidMain/app）**
- `core/database`：Room + KSP（Room 2.6.1 尚无稳定 KMP 全能力，迁移成本高）。
- `feature/*`：androidx Compose UI——理论上可迁 Compose Multiplatform，但应在 Android P0/P1 稳定后再动（Goal §五约束）。
- `app`：VPN 捕获栈为 20+ 个 Java 文件（`app/src/main/java/dev/fluentmai/android/vpn/**`：`LocalVpnService`、`TcpProxyServer`、`DnsProxy` 等，AndroidManifest 注册为 specialUse FGS），`WahlapHookHttpService` 本地 HTTP 服务、`SharedPreferences`、`HttpURLConnection`、Coil——全部 iOS 不可共享，iOS 需自建持久化/网络/生命周期。

**结论**：适合渐进式——先抽 `domain`（模型+Rating+版本表+B50+匹配）与复用 `core/upload` 接口层，导入解析器（jsoup）第一阶段留在 JVM 共享或 iOS 重写；不动 Room、不动 VPN、不动导入 UI，符合“不为 iOS 拖垮 Android”。

---

## 六、数据与导入现状盘点（结合 T1 历史弧线）

**成绩如何存储**
- Room 库 `fluentmai-phase0.db` v5，表：`score_records` / `import_batches` / `quarantine_records` / `wahlap_score_pages`。
- `score_records` 主键 `id = "score-" + sha256("score|title小写|songType|levelIndex")`（确定性 ID，`ScoreRecordValidator.kt:102-109`）；唯一索引 `(title, songType, levelIndex)`（`ScoreRecordEntity.kt:12-14`）；`songId` 可空（仅当导入时曲库可解析标题才回填，`WahlapFixtureParser.kt:39` + `MaimaiSongCatalog.idForTitle`）。**谱面身份目前靠“归一化曲名+类型+难度序号”，不是官方歌曲 ID。**
- `wahlap_score_pages` 缓存最近一批抓取的原始 HTML（PK(sourceBatchId, difficulty)），每次成功导入 `deleteAll + insert` 覆盖（`FluentMaiRepository.kt:27-35`）。

**校验 / quarantine / 去重 / 同步语义（现行代码）**
- 校验：title 非空、`achievement ∈ [0.0, 101.0]` 且有限（**历史弧线中“上限 101%”的修正已落地**，`ScoreRecordValidator.kt:58`）、levelIndex 0..4、difficulty 与 levelIndex 一致性。
- quarantine：非法记录进 `quarantine_records`，只存原因+指纹+批次，不存原文（`FakeImportPipeline.kt:52-61`、`docs/DATA_CONTRACT.md`）。
- 去重：批内按确定性 id 去重（`ImportDeduplicator`）；入库前 `findExistingScoreIds` + Room `OnConflictStrategy.REPLACE`（`ScoreRecordDao.kt:13-14`）——即 **upsert 补充/更新，不是全量替换**。历史弧线（2026-07-02“replaceExistingScores 全量替换”风险）所要求的“本地只增不删”在当前导入主路径上成立：`RealWahlapImportAdapter` 全程无删除操作。
- 上传/同步：水鱼 A 路径仅 `update_records` / `update_records_html`；C 路径重建走 `delete_records`（`MaimaiScoreUploader.kt:1141-1147`）；另有 LXNS 上传与 `syncDiff`（cloudOnly/localOnly/valueMismatches）校验汇报（`MainActivity.kt:949-953`），与历史弧线“两按钮职责分离”一致。

**风险点（阶段一如实记录，不在本轮处置）**
1. `fallbackToDestructiveMigration()`（`FluentMaiDatabase.kt:34`）：未来任何缺迁移的版本跳跃都会**清空用户成绩**——与 Goal §六/§十“数据库升级不丢历史”直接冲突。
2. `deleteScoresNotInCatalog(catalog)`（`FluentMaiRepository.kt:42-56`）：按远程曲库删除本地成绩的危险 API，**当前仅测试调用、未接生产路径**（全仓 grep 证实），但它是“曲库异常 → 成绩被删”的埋雷点。
3. 曲库缓存覆写风险（见 §二 H3）。
4. 成绩确定性 id 以曲名为基底：同名歌曲同类型同难度会互相覆盖（Goal §十“同名歌曲/SD-DX 冲突”测试项的现实依据）。
5. 文档陈旧：`docs/IMPORT_PIPELINE.md` 写的是 "conflict-ignore inserts"，实际是 REPLACE——建议阶段二顺带校正。
6. `MainActivity` 中 `supplementalScoresMissingFromCachedPages` / `combineWithSupplemental` 定义后未被调用（`MainActivity.kt:299-328`），属死代码，易误导后续维护。

---

## 七、需要真机 / 网络的验证清单（本环境不可行，逐项列出）

1. `adb devices` 及设备信息（manufacturer/model/Android 版本/wm size/density）——Goal §九（无 ADB）。
2. 真机包名与签名核对、Debug APK 覆盖安装可行性（无设备）。
3. **用户实际曲库缓存取证**：拉取真机 `files/lxns-maimai-song-list-cache.json`，统计 max version / 歌曲数，确认 H1 触发数据来自 LXNS 在线快照还是 fallback（H2）。
4. LXNS 在线接口现状验证（返回结构、25500 曲目规模、是否提供上线状态字段）——无网络；EasyMai / Yuri-YuzuChaN 两参考仓库同样不可达，其别名/工具箱做法目前只能依据 Goal 文档描述。
5. 性能基线与修改后对比：谱面页首显耗时、滚动 jank、筛选/搜索响应、`dumpsys gfxinfo`、screenrecord、曲绘加载成功/失败日志（现有 `FluentMaiJacket` tag 可直接复用）。静态嫌疑排序：每卡片独立 ImageLoader > 全量主线程扫描/排序 > O(n²) indexOf > 每比较规范化。
6. 复用现成日志埋点做时序基线：`Scores state loaded ... ms`、`Local song catalog ready ... ms`、`Scores startup rating ready ... ms`（`MainActivity.kt:421-425, 451-456, 752-759`）。
7. `gradlew test` / `assembleDebug` / `connectedDebugAndroidTest` 全套（禁 Gradle）——当前测试基线“应全绿”仅是推断。
8. 导入/上传端到端回归（涉真实华立会话与水鱼/落雪云端，须用户在场授权，且历史弧线明确“不点任何按钮真机上传”）。
9. B15 修复后的真机目视验证：未来歌曲仍在曲库展示且 B15 非空、Rating 与导入前一致。

---

## 附：本轮产出边界

- 未修改任何代码、未创建任何规划文档、未执行 git 写操作（仅 `--no-optional-locks` 只读命令）。
- 所有结论均可回溯到上列绝对路径与行号；标注“假设”的条目（H2/H3/H4/H5 及全部性能量化结论）需按 §七 清单在真机/联网环境复核。
