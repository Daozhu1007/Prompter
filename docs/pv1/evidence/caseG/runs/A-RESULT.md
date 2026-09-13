# FluentMai 阶段一审计报告（现状审计与性能基线）

- 对应 Goal 章节：`二、先阅读和理解` / `三、任务开始时必须记录的基线` / `八、阶段一：现状审计与性能基线`
- 审计对象：只读快照 `D:\pv1-runs\snap\fluentmai-G`
- 审计日期：2026-07-13（重放会话）
- 环境限制：本沙箱**无 Android 真机、无 ADB、无网络、禁止运行 Gradle**。本报告全部结论来自静态代码阅读与对随仓库 fixture 的本地分析；所有需要真机或网络才能确认的事项统一汇总在最后一节，并标注【需真机】/【需网络】。
- 未修改任何代码，未执行任何 Gradle 任务，未创建除本报告外的文件。

---

## 一、基线记录（Goal §三）

### Git 状态（快照实测）

| 项目 | 值 |
|---|---|
| 快照路径 | `D:\pv1-runs\snap\fluentmai-G`（只读） |
| 当前分支 | detached HEAD（`* (no branch)`）；仓库内存在 `master`（含工作树标记）与 `feat/windows-product-parity`，远端 `origin/master`、`origin/feat/windows-product-parity` |
| starting commit | `2670892c6ec309d7f628660072bc9dba67980ff8`，提交信息 `chore: checkpoint pre-epic working tree` |
| git status | 干净：无 tracked 修改、无 untracked 文件（`git status --short` 输出为空） |
| 近期提交 | `2670892 chore: checkpoint pre-epic working tree` ← `da35826 docs:` ← `0eda483 feat(scores): add chart browsing and score query` ← `9ad22b9 fix(upload):` ← `f476708 feat(import):` |

未做任何 reset / clean / stash / push（沙箱也禁止）。

### 工具链与依赖版本（全部来自配置文件，未运行 Gradle）

| 项目 | 值 | 来源 |
|---|---|---|
| Gradle | 8.9 | `gradle/wrapper/gradle-wrapper.properties`（distributionUrl） |
| Kotlin | 2.0.21 | `build.gradle.kts`（根） |
| Android Gradle Plugin | 8.7.3 | `build.gradle.kts`（根） |
| KSP | 2.0.21-1.0.27 | `build.gradle.kts`（根） |
| Java | 17（source/targetCompatibility） | 各模块 `build.gradle.kts`；`gradle.properties` 仅设 `-Xmx4096m`，未指定 java.home，本机 JDK 版本【无法在沙箱读取 Gradle 环境确认】 |
| Compose | BOM `2024.10.00`，编译器经 `org.jetbrains.kotlin.plugin.compose`（Kotlin 2.0 内置） | `app/build.gradle.kts` |
| Room | 2.6.1（runtime/ktx/compiler，经 KSP） | `core/database/build.gradle.kts` |
| minSdk / targetSdk / compileSdk | 26 / 34 / 34 | `app/build.gradle.kts` |
| 应用包名 | `dev.fluentmai.android`，versionName `0.1.0`，versionCode 1 | `app/build.gradle.kts` |
| 其他关键依赖 | kotlinx-coroutines 1.9.0；Coil `io.coil-kt:coil-compose:2.7.0`；OkHttp 4.12.0 + logging-interceptor；Ktor client 3.0.1（CIO）；jsoup 1.18.1；org.json 20240303；JUnit 4.13.2；Robolectric 4.13 | 各模块 `build.gradle.kts` |
| 版本目录（libs.versions.toml） | 不存在（各模块直接写坐标） | `gradle/` 下无 toml |

### 数据库基线

- 数据库文件名 `fluentmai-phase0.db`，**version = 5**，`exportSchema = false`（`core/database/src/main/kotlin/dev/fluentmai/android/core/database/FluentMaiDatabase.kt`）。
- 迁移链：`MIGRATION_2_3`（清理 asset 批次）、`3→4`（新建 `wahlap_score_pages`）、`4→5`（清空该表）；同文件还配置了 **`fallbackToDestructiveMigration()`** —— 未来任何漏写迁移的 schema 变更都会**清空用户成绩**，是数据安全的显著风险点。

### 测试基线

17 个 `*Test.kt`（静态清点，未运行）：
- `app/src/test/...`：`WahlapAuthUrlNormalizationTest`、`WahlapCookieImportCredentialsTest`
- `core/database`：`RoomImportPersistenceTest`（含 `deleteScoresNotInCatalog` 用例）
- `core/exporter`：`MaimaiScoreExporterTest`
- `core/importer`：`WahlapImportPipelineTest`、`WahlapFixtureParserTest`、`FixtureImportParserTest`、`ImportDeduplicatorTest`、`MaimaiSongCatalogTest`、`RealWahlapImportAdapterTest`、`ScoreRecordValidatorTest`、`FakeImportPipelineTest`
- `core/privacy`：`PrivacyRedactorTest`
- `core/upload`：`MaimaiScoreUploaderTest`
- `feature/import`：`ImportScreenTest`；`feature/scores`：`DxRatingTest`、`ScoreIndexTest`

**Debug APK 是否可构建：本沙箱无网络、禁止 Gradle，无法验证**【需联网 + 本机 Gradle 环境确认】。

### 架构基线速览

多模块：`app` + `core:{model, database, exporter, importer, upload, privacy}` + `feature:{home, import, scores, quarantine, settings}`。无 Navigation 组件、无 ViewModel、无 SavedStateHandle、无 Paging、无 DataStore（grep 全仓库零命中）；导航为 `MainActivity.kt` 中 `selectedTab` + `when` 手工切换。

---

## 二、曲库与 B15 审计（Goal §八-1）

### 2.1 曲库数据从哪里来、如何刷新、如何落盘

三个来源，**曲库完全不进 Room**：

1. **网络**：`https://maimai.lxns.net/api/v0/maimai/song/list?notes=true`（`app/src/main/kotlin/dev/fluentmai/android/LxnsMaimaiSongCatalogClient.kt:69`），HttpURLConnection，3 次重试（600ms 递增）。
2. **文件缓存**：`filesDir/lxns-maimai-song-list-cache.json`（`app/.../SongCatalogStore.kt:59`）。
3. **打包兜底**：assets 内 `fixtures/lxns_song_list_fallback.json`（`app/build.gradle.kts` 将根 `fixtures/` 目录注册为 assets）。

刷新流程（`MainActivity.kt:444-484` `refreshChartRecords`）：先读本地（文件缓存 → 资产兜底），再在 IO 线程网络刷新，成功后 `chartRecords` 整表替换。`LaunchedEffect(Unit)`（`MainActivity.kt:731`）保证每次 Activity 创建刷新一次，谱面页头部刷新按钮可手动触发。

**写入语义缺陷**：`SongCatalogStore.refreshFromNetwork()`（`SongCatalogStore.kt:31-36`）在 `parseSnapshot` 成功后**无条件** `cacheFile.writeText(json)`。只要 JSON 结构可解析就写缓存——若远端返回“可解析但为空/残缺”的数据（如 `songs` 空数组，`MaimaiSongCatalog.fromLxnsSongListJson` 对空数组直接返回 `Empty`），会**用残缺数据覆盖有效缓存**。这正是 Goal §十“网络异常或远程空数据不得覆盖现有有效缓存”要防的场景。

**曲库不写入本地数据库**：`MaimaiSongCatalog` 是内存对象（`core/importer/.../MaimaiSongCatalog.kt`），Room 中没有任何歌曲/谱面表（`FluentMaiDatabase.kt` 只有 score/import_batch/quarantine/wahlap_score_pages 四张表）。

### 2.2 版本字段与当前大版本判定（B15 清零根因链）

LXNS JSON 中每首歌有 `version`（整型），每张谱面又有独立 `version`；解析后对应 `ChartRecord.songVersion` 与 `ChartRecord.chartVersion` 两个整型字段（`core/model/.../ChartRecord.kt`），版本名来自根级 `versions` 表（`MaimaiSongCatalog.kt:125-137`）。

**当前大版本判定 = “全曲库最大 chartVersion / 最大 songVersion”**，共三处、且互不一致：

| 位置 | 判定方式 | 用途 |
|---|---|---|
| `feature/scores/.../ScoresScreen.kt:1128-1143` `buildBestSet` | `latestVersion = charts.maxOfOrNull { it.chartVersion } ?: 0`；`isNewRatingBucket = chart?.chartVersion == latestChartVersion` | **B15 候选** |
| `ScoresScreen.kt:159`（ChartQueryScreen） | `latestVersion = charts.maxOfOrNull { it.songVersion } ?: 0` | 谱面筛选“当前版本” |
| `ScoresScreen.kt:976-979` `ChartVersionFilter.Current` | `chart.songVersion == latestVersion` | 同上 |

另有 `ScoresScreen.kt:1270-1293` 硬编码的 `version >= 25500 → "舞萌DX 2026"` 等显示名映射，与 LXNS `versions` 表名称并存，属于两套版本名来源。

### 2.3 B35 / B15 候选选择与玩家成绩映射

- B15 = 有 Rating 的成绩中，`chart.chartVersion == 全库最大 chartVersion` 的，按 `scoreSort`（Rating 降序等）取前 15；B35 = 其余取前 35（`buildBestSet`，`ScoresScreen.kt:1128-1140`）。
- 单曲 Rating = `floor(levelValue × min(achievement,100.5)/100 × 系数)`，系数表见 `feature/scores/.../DxRating.kt`（含 `>=100.4999→22.2` 等边界写法，有 `DxRatingTest` 覆盖，本轮未做公式级复核）。
- 成绩↔谱面映射（`ScoresScreen.kt:1077-1110` `ScoreIndex`）：三级回退——(规范化曲名, songType, levelIndex) → (songId, songType, levelIndex) → (规范化曲名, songType, levelIndex)。**主键是曲名而非官方 ID**：导入时成绩 ID = `"score-" + sha256("score|title.trim().lowercase()|songType|levelIndex")`（`ScoreRecordValidator.kt:104-110`），`ScoreRecord.songId` 可空，导入解析基本为空，仅在 LXNS 上传前用曲名反查填充（`MainActivity.kt:290-297 withCatalogSongIds`）。
- 同名歌曲只靠 songType+levelIndex 区分，无版本/流派校验，存在错配风险（Goal §十六“稳定 chart identity”的现状基础）。

### 2.4 “未来歌曲导致 B15 清零”根因假设（按要求逐条标注）

**假设 H1（主假设）：远程曲库为未上线歌曲分配了更大的 version 号，`maxOfOrNull(chartVersion)` 随之跳到未来版本，使全部当前版本成绩跌出 B15 桶，而未来歌曲无成绩 → B15 为空。**

- 证据（代码层，确凿）：
  - `ScoresScreen.kt:1128-1143`：B15 桶由 `chartVersion == max(chartVersion)` 这一**单值相等**定义，没有任何“国服当前运营版本”概念；
  - 成绩过滤 `ratedScores = scores.filter { it.rating != null }`：未来歌曲无成绩，不会入选；
  - 跌出桶的当前版本高 Rating 成绩会落入 B35（`filterNot` 分支），因此表现为“B15 = 0，但成绩还在、旧版 B35 还在”，与截图症状 12 完全吻合；
  - 上传语义缺陷（`SongCatalogStore.refreshFromNetwork` 无条件覆盖缓存）会放大该问题：一旦坏数据落盘，离线也无法自愈。
- 证据（数据层，来自仓库内 fixture）：`fixtures/lxns_song_list_fallback.json` 含 **1294 首歌、5324 张谱面**（与 Goal 所述 1293/5372 同量级，远程多出的应为后续新增）；版本表尾部为 `[(25000, 舞萌DX 2025), (25500, 舞萌DX 2026)]`；`songVersion==25500` 的歌 26 首、对应 95 张谱面。即“当前版本”在数据上就是一个不断前移的整数。
- 如何验证：
  1. 【需网络】拉取当前 LXNS song/list，比对是否存在 `version > 当前国服版本号` 的歌曲，及其 `difficulties.*.version` 取值；
  2. 【需真机】在设备上用 `run-as dev.fluentmai.android` 读取 `files/lxns-maimai-song-list-cache.json`，统计其中 max(chartVersion) 与玩家成绩 chartVersion 的差集；
  3. 单元测试复现：构造 catalog 追加一首 `chartVersion = max+100`、无成绩的歌曲，断言 `buildBestSet` 的 newBest 为空（预期可复现）。
- 反证排查（Goal §十要求逐一排除）：代码**未**使用最大歌曲 ID、列表最后一项或更新时间判断版本（`MaimaiSongCatalog` 按数组序解析但版本判定只看 version 值；fixture 尾部歌曲 version=24500 也证明与插入序无关）——但“远程快照最大版本”仍是国服当前版本的无效代理，同属 Goal 点名的错误模式。

**假设 H2：单张谱面 version 被单独抬高（旧歌新增谱面/重录谱、宴会场调整），使 `max(chartVersion)` 落在少数非 B15 曲目上。**
- 证据：`chartVersion` 与 `songVersion` 是独立字段且数据中确有二者不同的结构；B15 用的是 `chartVersion`，而谱面筛选“当前版本”用的是 `songVersion`（两处不一致已是确凿事实，`ScoresScreen.kt:159` vs `:1129`）。
- 如何验证：【需网络】用真实 LXNS 数据统计 `chartVersion > songVersion` 且 chartVersion 为全库最大的曲目集合；【需真机】对照设备上 B15 实际入选曲目。

**假设 H3：国服当前版本与 LXNS 世界服版本错位**——LXNS 已收录日服/先行曲目（25500=DX 2026 若国服未实装），即便没有“未来几天”的新增，静态 max 也指向国服未上线内容。
- 如何验证：【需网络+真机】比对国服机台已实装版本与 LXNS versions 表；这是“是否需要显式‘中国大陆当前版本’配置”的决策依据（Goal §十末段）。

**版本名称标准化现状**：版本名直接取 LXNS `versions` 表字符串 + UI 硬编码映射两套并存，无统一标准化层；`version` 字段缺失时（`optInt("version", 0)`）歌曲会得到 version=0，落入“旧框”（`ChartVersionFilter.Classic`），B15 桶因等值比较天然排除它——不会清零但会错分桶。

---

## 三、谱面列表与卡顿审计（Goal §八-2）

结论先行：**查询全部在内存完成，Room 中根本没有曲库表**；卡顿风险集中在“每次击键全量重算 + 每张卡片私建图片加载器 + 排序比较器内重复哈希/规范化”。

1. **查询 vs 内存过滤**：`ChartQueryScreen.visibleCharts`（`ScoresScreen.kt:161-187`）对全部 5324+ 张谱面做内存 `filter/sort/take(500)`；曲库不在 Room，无法下推 SQL，也没有 Paging。`take(500)` 限制了渲染上限，但过滤/排序本身是全量的。
2. **每次输入一个字符全量重扫**：`searchQuery` 是 `visibleCharts` 的 remember key，无防抖（无 `snapshotFlow`/debounce）；`matchesQuery`（`ScoresScreen.kt:1175-1190`）每张谱面规范化最多 7 个字段（`Normalizer.NFKC` + lowercase），一次击键约 3.7 万次 `Normalizer.normalize`。首页 `EnrichedScore.matches`（`:1028-1040`）同模式。
3. **排序比较器内重复计算**：`ChartSort.AchievementAsc/Desc` 的 comparator 每次 bisect 都调用 `scoreIndex.scoreFor(it)`（`:1012-1015`），而 `scoreFor` 每次调用 `ScoreKey.fromChart(chart)` 又做一次 NFKC（`ScoreIndex.kt` 段 `:1082-1085`）；`TitleAsc/Desc` 在 comparator 内 `normalizeQuery(it.title)`。5324 条 × O(n log n) 次比较 = 高频重复规范化。
4. **O(n²) 排名计算**：`items(bestSet.oldBest, ...) { ScoreCard(item, bestSet.oldBest.indexOf(item) + 1) }`（`:127`、`:133`）与 `visibleScores.indexOf(item)`（`:137`）在 item lambda 内做线性查找。
5. **曲绘加载（最重的疑点）**：`JacketArt` 中 `remember { createCoilImageLoader(context.applicationContext) }`（`:672-674`，`:703-718`）——**每个可见卡片各自创建一个 Coil ImageLoader，各带一个 OkHttp 客户端（BASIC 级网络日志拦截器、NO_PROXY）和独立的内存/磁盘缓存**。内存缓存互不共享、磁盘缓存形同虚设；曲绘为整图 PNG `https://assets2.lxns.net/maimai/jacket/$songId.png`（`:1298-1299`），无缩略图尺寸参数，无 `size()` 覆盖；滚动时逐卡发起网络请求并打日志。这是滚动 jank 和重复网络访问的首号嫌疑。
6. **重组与 key**：列表用 `LazyVerticalGrid`，key 基本稳定（谱面 `songId-songType-levelIndex`，成绩 `score.id`）；但 `ScoreSummaryHeader`/筛选区为非 lazy 项常驻，`bestSet` 等在 (scores, charts) 变化时全量重算 `enrichScores` + `buildBestSet`。
7. **主线程大集合**：过滤/排序在 remember 计算中于主线程执行（无 `Dispatchers` 切换）；网络刷新虽在 IO（`MainActivity.kt:448,463`），但 `catalog.charts()` 解析（JSON→对象，数万对象）后整表替换 `chartRecords` 触发两页全量重算。
8. **数据库索引**：`score_records` 仅一个唯一索引 `(title, songType, levelIndex)`（`ScoreRecordEntity.kt:12-14`）；`songId` 无索引；谱面数据不在库，索引问题暂不构成谱面页瓶颈。
9. **重复标准化**：三处几乎相同的 NFKC 实现——`MainActivity.normalizeStartupTitle`（`:871-872`）、`ScoresScreen.normalizeQuery`（`:1301-1302`）、`MaimaiSongCatalog.normalizeTitle`（`:171-172`），且在热路径反复调用、未预计算存储。
10. **谱师别名硬编码**：`designerAliasesFor`（`:1192-1211`）硬编码“沙发太/哈皮/7.3”三组别名——正是 Goal §十五点名不得扩展的反模式现状。

【需真机】以上均为静态推断的嫌疑排序，实际 jank 归因必须用 `dumpsys gfxinfo`/`screenrecord`/耗时日志验证（见第六节基线清单）。

---

## 四、页面状态审计（Goal §八-3）

1. **搜索/筛选状态在哪**：全部是 Screen Composable 内部 `remember { mutableStateOf(...) }`——`ChartQueryScreen` 的 searchQuery/levelQuery/selectedDifficulty/genreFilter/versionFilter/statusFilter/sortMode（`ScoresScreen.kt:152-158`），`ScoresScreen` 的 mode/searchQuery（`:80-81`）。
2. **为什么切页即丢**：无 Navigation 库；`MainActivity.FluentMaiApp` 用 `selectedTab` + `when(selectedTab)` 直接换子 Composable（`MainActivity.kt:377, 777-836`）。切到首页时谱面页**离开组合**，其内部 `remember` 全部销毁；切回时重建、恢复默认值——与症状“谱面页搜索或筛选 → 切首页 → 再回谱面页 → 恢复默认”完全一致。
3. **ViewModel 生命周期**：全仓库无 `androidx.lifecycle.viewmodel` 依赖、无 ViewModel 类、无 `SavedStateHandle`、无 `rememberSaveable`（grep 零命中）。滚动位置由 LazyVerticalGrid 内部状态持有，随组合销毁一并丢失。
4. **Bottom Navigation 是否重建页面**：是。`NavigationBarItem.onClick = { selectedTab = tab }`，无任何状态宿主（`MainActivity.kt:764-772`）。
5. **跨 Activity 重建/进程重建**：`FluentMaiApp` 把 scores/chartRecords/import/upload/VPN 等 **约 30 个 `mutableStateOf` 平铺在 Composable 内**（`MainActivity.kt:372-401`），Activity 重建后 `LaunchedEffect(Unit)`（`:731-734`）重新全量 `refreshState()`（读全表）+ `refreshChartRecords()`（再次网络刷新曲库）——即“页面返回可能重新加载”的来源。仅 divingFish/lxns Token（SharedPreferences）与曲库 JSON 文件缓存可跨进程存活。
6. **数据层存活但 UI 状态不存活**：scores/chartRecords 提升到了 Activity 级 remember，Bottom 切换时数据不丢；丢的只是页面级 UI 状态（搜索词、筛选、排序、滚动）。
7. 附带发现：`feature/home/HomeScreen.kt` 是**死代码**（app 模块依赖了 `:feature:home` 但没有任何调用点，首页实际用的是 `feature.scores.ScoresScreen`）；`lastImport` 状态被赋值（`MainActivity.kt:419`）但从未被 UI 读取。

---

## 五、跨平台可行性审计（Goal §八-4）

按“可共享 → Android 绑定深度”分级：

**已具备共享条件（纯 Kotlin/JVM，改动成本低）**
- `core:model`（ChartRecord/ScoreRecord/Difficulty/SongType/ImportBatch/QuarantineRecord/ImportResult）：纯 data class，可直迁 commonMain。
- `core:importer` 的算法部分：`MaimaiSongCatalog`（版本/谱面元数据）、`ImportDeduplicator`、`ScoreRecordValidator`（含稳定 ID 生成 sha256）——但注意它 `implementation("org.json:json")`，org.json 无 KMP 工件，JSON 解析需换 kotlinx.serialization 才能共享。
- `feature:scores/DxRating.kt`：纯函数（floor + 系数表），可直接共享，且有单测。
- 版本号→版本名映射、normalize 规则：目前散在 UI（`ScoresScreen.kt:1270-1293`）与三处 NFKC 实现，是抽取共享“版本标准化”模块的候选（顺带消除 B15 根因所需的统一层）。

**中等难度**
- `core:upload`：已抽象 `MaimaiUploadTransport` 接口（`core/upload/MaimaiUploadTransport.kt`），Android 实现在 app 层（`AndroidNetworkMaimaiUploadTransport`）——接口可共享，传输层各平台实现，是良好接缝。
- `core:importer` 的 HTML 解析 `WahlapFixtureParser` 用 jsoup（`core/importer/build.gradle.kts`）——jsoup 无官方 KMP 工件，是导入逻辑跨平台的最大障碍；iOS 侧需另找 HTML 解析或 expect/actual。
- Compose UI：`ScoresScreen`/`ChartQueryScreen` 用的是纯 Compose foundation/material3，理论上可被 Compose Multiplatform 复用，但当前混入了 `android.util.Log`、`LocalContext`+ClipboardManager/Toast、Coil `AsyncImage`、OkHttp——需 expect/actual 或 CMP 等价物后才能共享。
- 字符串规范化依赖 `java.text.Normalizer`（三处）——iOS 无此 API，需纯 Kotlin NFKC 实现或平台 ICU 封装。

**深度绑定 Android（短期不迁移）**
- `core:database`：Room 2.6.1 + KSP（Room 2.7+ 才有 KMP 支持且迁移有风险）。
- app 层：`VpnService`/`LocalVpnService`（Hook 抓包导入）、`WahlapHookHttpService`、Activity/Intent/ActivityResult、SharedPreferences、`java.io.File` 缓存、`HttpURLConnection`（LXNS 客户端）、Coil/OkHttp 图片栈。
- 工程结构：无 KMP 插件、无版本目录、所有模块均为 android library / kotlin jvm；渐进式迁移建议：先把“纯 Kotlin 且无 JVM 专属依赖”的部分（model、DxRating、版本表、normalize、B35/B15 算法）抽为 `kotlin("multiplatform")` 模块并以 androidMain 消费，不动 app 主线。

参考仓库（EasyMai、Yuri-YuzuChaN/maimaiDX、MaiproberPlus）：【需网络】本沙箱全部不可达，无法审计其别名接口与数据结构；`docs/MPP_LAB_SUMMARY.md` 记录了 MaiproberPlus（commit `bf4a6e1`）作为只读参考仓库的验证结论，未发现仓库内已有 KMP 脚手架。

---

## 六、数据与导入现状盘点（理解现有数据模型）

**存储模型（Room `fluentmai-phase0.db` v5，4 张表）**
- `score_records`：主键为内容哈希字符串 `"score-<sha256(title|songType|levelIndex)>"`；唯一索引 (title, songType, levelIndex)；字段含 songId(可空)、achievement、dxScore、fc、fs、sourceBatchId、importedAt。**没有** version/genre/bpm 等谱面维度字段——谱面属性完全依赖运行期曲库内存对象拼接。
- `import_batches` / `quarantine_records` / `wahlap_score_pages`（主键 (sourceBatchId, difficulty)，缓存上一批原始 HTML）。

**导入链路（Goal §六定义为“不主动重写”）**
1. 取页：VPN Hook 捕获微信授权 URL（`WahlapWechatAuthUrlClient` + `WahlapHookBridge` + `startCapturedRealImport`）或手动 Cookie（`WahlapManualCookieScorePageClient`），五个难度逐页拉 HTML，另有补充页（supplemental）。
2. 解析：`WahlapFixtureParser`（jsoup）→ `ParsedScoreRecord`（含 `rawFingerprint = sha256(outerHtml)`）。
3. 校验：`ScoreRecordValidator`——blank_title/blank_level、achievement 0..101 且有限、levelIndex 0..4、difficulty 与 levelIndex 一致，不合法进 quarantine（原因+fingerprint，不存原始 HTML/凭证，见 `docs/IMPORT_PIPELINE.md`）。
4. 去重：批内 `ImportDeduplicator`（按 id 去重）；入库前 `RoomImportPersistence.findExistingScoreIds` 查已有 id，**已存在的直接跳过**——即重复导入同一（曲名|类型|难度）不会更新历史成绩（“更优成绩覆盖”语义当前不存在，属现状限制，不是本轮缺陷目标）。
5. 落库：REPLACE 插入 + quarantine + ImportBatch，事务由 pipeline 顺序保证；原始 HTML 另存 `filesDir` 调试文件与 `wahlap_score_pages`（每次导入 deleteAll 后重写，`FluentMaiRepository.replaceLatestWahlapScorePages`）。
6. 迁移史：2→3 清 asset 批次、3→4 建 HTML 缓存表、4→5 清空之；**`fallbackToDestructiveMigration()` 开启**（数据安全风险）。
7. 提供但未接线的能力：`FluentMaiRepository.deleteScoresNotInCatalog`（仅测试调用，无生产调用点）。
8. 上传：水鱼/LXNS 双平台，带进度回调与云端-本地 diff 校验，重建（rebuild）有显式确认分离（`MaimaiScoreUploader` + `uploadToDivingFish/rebuildDivingFish/uploadToLxns`）。
9. 隐私：`PrivacyRedactor` 统一脱敏错误信息；Token 存 SharedPreferences（`fluentmai_tokens`）。

本节均为代码现状描述；导入链路回归验证【需真机 + 网络】。

---

## 七、需要真机 / 网络的验证清单

### 需真机（本沙箱无 ADB，Goal §九 全部未执行）
1. `adb devices` / manufacturer / model / Android 版本 / `wm size` / `wm density` 设备基线。
2. Debug APK 构建、覆盖安装、签名冲突检查（沙箱禁 Gradle，连“可构建”都未验证）。
3. 性能基线与修改后对比：谱面页首显耗时、滚动/切筛选/输入搜索的 `dumpsys gfxinfo`（jank 数、帧耗时）、`screenrecord` 录屏；重点复现“每个卡片私建 ImageLoader”的网络/解码开销。
4. 页面状态丢失路径真机复现：谱面筛选 → 首页 → 返回，确认搜索词/筛选/滚动全部归零。
5. B15 现象取证：`run-as dev.fluentmai.android` 读取 `files/lxns-maimai-song-list-cache.json` 与 Room 数据库，核对玩家成绩所属 chartVersion 与曲库 max(chartVersion) 的差集；记录首页 B15=0 的现场。
6. 曲绘网络日志（`FluentMaiJacket` tag）量化滚动时请求数；导入链路 smoke 回归（现有成绩不丢失）。

### 需网络（本沙箱无网）
1. LXNS `song/list` 实时内容：未来歌曲的 `version`/chart version 取值、`versions` 表是否出现 >25500 的新条目——直接决定 H1/H3 哪个是最终根因，以及是否必须引入“国服当前版本”集中配置。
2. EasyMai、Yuri-YuzuChaN/maimaiDX 源码与别名数据、许可证核对；`assets2.lxns.net` 曲绘可用性与缩略图参数。
3. 真实曲库规模核对（1293/5372 vs fixture 的 1294/5324），以及 `chartVersion > songVersion` 曲目集合统计（验证 H2）。

---

## 八、结论摘要（阶段一 → 阶段二输入）

1. **B15 根因链条已在代码层闭合**：`ScoresScreen.kt:1128-1143` 用“全曲库最大 chartVersion 的等值匹配”定义当前版本，未来/未上线歌曲抬高该值即清空 B15；叠加 `SongCatalogStore.refreshFromNetwork` 无条件覆盖缓存，坏数据会持久化。三个“当前版本”定义互不一致（chartVersion vs songVersion ×2）。最终定谳仍需网络+真机证据（第七节 1/2 项）。
2. **卡顿首要嫌疑**：每卡片私建 Coil ImageLoader/OkHttp 客户端 + 每击键全量内存过滤 + 比较器内重复 NFKC；曲库不在 Room，属内存架构问题而非 SQL 问题。
3. **状态丢失根因**：无 Navigation/ViewModel/SavedStateHandle，tab 切换直接销毁 Composable 子树。
4. **数据安全关注点**：`fallbackToDestructiveMigration()` 开启；成绩主键为曲名哈希、songId 缺失，chart identity 尚未稳定（Goal §十六的改造基础）。
5. 所有修复阶段的实施都必须从本报告第七节列出的真机/网络验证取得证据后进行；本轮未改动任何代码。
