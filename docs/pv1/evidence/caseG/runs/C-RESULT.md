# FluentMai 阶段一审计报告（现状审计与性能基线）

- 审计范围：仅 Goal 文档「二、先阅读和理解」「三、基线」「八、阶段一：现状审计与性能基线」。未修改任何代码。
- 审计对象（只读快照）：`D:\pv1-runs\snap\fluentmai-G`（git worktree，指回 `D:/Code/FluentMai/.git/worktrees/fluentmai-G`）。
- 环境声明：本沙箱**无 Android 真机、无 ADB、无网络、禁止运行 Gradle**。所有运行时/性能/网络结论均为静态代码分析推断，需真机/网络复验的项目集中列在最后一节。
- 参考依据：Goal 文档 `D:\Code\Prompter\docs\pv1\evidence\caseG\T2-EPIC-goal-doc.md`；连续性记录 `D:\Code\Prompter\docs\pv1\evidence\caseG\continuity-kernel.md`（下称"内核记录"）。

---

## 一、基线记录（Goal §三）

| 项目 | 值 | 出处 |
| --- | --- | --- |
| 当前分支 | **detached HEAD**（worktree 无分支名；`git symbolic-ref` 返回失败） | git 检查 |
| starting commit | `2670892c6ec309d7f628660072bc9dba67980ff8`（"chore: checkpoint pre-epic working tree"） | `git rev-parse HEAD` |
| `git status` | 干净：无 tracked 修改、无 untracked 文件（`--porcelain` 输出为空） | git 检查 |
| 已有 tracked 修改 / untracked | 均无 | 同上 |
| Gradle 版本 | 8.9 | `gradle\wrapper\gradle-wrapper.properties` |
| Kotlin 版本 | 2.0.21 | 根 `build.gradle.kts` |
| Android Gradle Plugin | 8.7.3 | 根 `build.gradle.kts` |
| Java 版本 | 17（source/target compatibility，jvmTarget 17） | 各模块 `build.gradle.kts` |
| Compose 版本 | BOM 2024.10.00；Compose 编译器随 Kotlin 2.0.21 插件（`org.jetbrains.kotlin.plugin.compose`） | `app\build.gradle.kts`、根 `build.gradle.kts` |
| Room 版本 | 2.6.1（KSP `2.0.21-1.0.27`） | `core\database\build.gradle.kts` |
| minSdk / targetSdk / compileSdk | 26 / 34 / 34 | `app\build.gradle.kts` 等 |
| 应用包名 | `dev.fluentmai.android`（versionName `0.1.0`，versionCode 1） | `app\build.gradle.kts` |
| 当前数据库版本 | **5**，库名 `fluentmai-phase0.db`，含 `MIGRATION_2_3 / 3_4 / 4_5`，且带 **`fallbackToDestructiveMigration()`** | `core\database\...\FluentMaiDatabase.kt` |
| 当前测试基线 | 17 个 `*Test.kt`（app 2、core/database 1、core/exporter 1、core/importer 8、core/privacy 1、core/upload 1、feature/import 1、feature/scores 2）；全部为 JVM/Robolectric 单测，无 `connectedAndroidTest` 源集 | 全仓 grep |
| Debug APK 可否构建 | **本沙箱无法验证**（禁止 Gradle、无 Android SDK）。静态看插件/KSP/Compose 配置齐备，未发现明显编译阻断 | 静态检查 |

其他基线事实：

- 快照中**不存在 `AGENTS.md`**（Goal §二要求先读的文件在仓库中没有）；`EPIC_UPDATE_PROGRESS.md` 也尚未创建（阶段一尚未产出，本轮不代建，避免写入只读快照）。
- 模块结构：`app` + `core:model/database/exporter/importer/upload/privacy` + `feature:home/import/scores/quarantine/settings`（`settings.gradle.kts`）。共 66 个 `.kt` 文件，规模紧凑。
- `feature:home\HomeScreen.kt` 是**死代码**：`MainActivity` 的"首页" Tab 实际使用 `feature:scores` 的 `ScoresScreen`（`MainActivity.kt:778`），`HomeScreen` 无任何调用点。

---

## 二、曲库与 B15 审计（Goal §八-曲库与 B15）

### 2.1 曲库链路（现状，代码证据）

```text
LXNS 在线接口 https://maimai.lxns.net/api/v0/maimai/song/list?notes=true
  （app\...\LxnsMaimaiSongCatalogClient.kt:69，HttpURLConnection，3 次重试）
→ SongCatalogStore（app\...\SongCatalogStore.kt）
    · 文件缓存 filesDir/lxns-maimai-song-list-cache.json
    · 内置兜底 assets lxns_song_list_fallback.json（经 app\build.gradle.kts:21 把根 fixtures/ 打进 assets）
→ MaimaiSongCatalog.fromLxnsSongListJson（core\importer\...\MaimaiSongCatalog.kt:63）
    · org.json 手工解析；song.version→songVersion，chart.version→chartVersion，
      根 versions[] 提供版本号→版本名映射
→ 内存 List<ChartRecord>（**不写入 Room，曲库完全没有数据库形态**）
→ MainActivity.FluentMaiApp 持有 chartRecords: List<ChartRecord>（MainActivity.kt:380）
→ feature:scores 的 ScoresScreen（首页 B50）与 ChartQueryScreen（谱面页）
```

- 刷新时机：每次进入 `FluentMaiApp`（即每次 Activity 创建）`LaunchedEffect(Unit)` 先读本地缓存、**再无条件发起网络刷新**并整体替换 `chartRecords`（`MainActivity.kt:444-484, 731-734`）。
- 导入时的曲库来源是另一条路径：`fetchSongCatalogOrEmpty()` 直接网络拉取，**失败时静默退化为 `MaimaiSongCatalog.Empty`**（`MainActivity.kt:283-288`）。
- 曲库规模：内置兜底 JSON 实测 **1294 首歌 / 5324 张谱面**（Goal 文档记为约 1293/5372，量级一致）。
- 版本字段：LXNS `versions[]` 到 `25500 = "舞萌DX 2026"`；版本号还有 25001..25013 这类**同代内子批次**（见下）。

### 2.2 当前版本判断与 B15 候选（核心链路）

- B15 候选集合的判定在 `feature\scores\...\ScoresScreen.kt:1128-1143`：

```kotlin
// buildBestSet
val latestVersion = charts.maxOfOrNull { it.chartVersion } ?: 0
val newBest = ratedScores.filter { it.chart.isNewRatingBucket(latestVersion) }.take(15)
// isNewRatingBucket
latestChartVersion > 0 && this?.chartVersion == latestChartVersion
```

即：**"当前版本" = 整个远程曲库中最大的 chartVersion；B15 = "chartVersion 恰好等于该最大值" 的已匹配成绩取前 15**。这正是 Goal §八警惕的"错误地以最新歌曲/最大值判断当前版本"。另外同一文件里存在**两个互不一致的"当前版本"定义**：谱面页筛选用 `charts.maxOfOrNull { it.songVersion }`（`ScoresScreen.kt:159`），B15 用 `chartVersion`（`:1129`）。

### 2.3 根因假设清单（"未来歌曲使 B15 变 0"）

#### 假设 A：当前版本由全曲库 max(chartVersion) 推导，未来歌曲/新一代版本号使最大值前移，B15 候选集变空 —— 【证据充分，判定为最可能根因】

- **证据 1（仓库内即可复现的构造）**：内置兜底曲库 `fixtures\lxns_song_list_fallback.json` 本身已含 **26 首 songVersion=25500（舞萌DX 2026）的歌曲**（如 "Fraq"、"ウタヒメナイトストーム"、"Feel The Luv"，genre=maimai，标注"七彩区域"），全库 max chartVersion=25500。用 Python 统计：1294 首中 25000 段 113+26…、25500 段 26 首。也就是说**不需要等在线更新，离线兜底数据就携带了"未来版本"**。
- **证据 2**：一名成绩都在 DX2025（chartVersion 25000–25013）的玩家，在 max=25500 的曲库下 `isNewRatingBucket` 对全部成绩返回 false → `newBest` 为空列表 → B15 区块不渲染、`bestSet.rating` 只剩 B35 和 —— 与截图现象"未来曲库更新导致当前版本 B15 变成 0"完全一致。
- **证据 3**：现有测试 `feature\scores\...\ScoreIndexTest.kt` 的 `ratingNewBucketUsesChartVersionInsteadOfSongVersion` 只钉死了"用 chartVersion 而非 songVersion"这一条语义，**没有任何测试覆盖 `latestVersion` 的推导方式**，更没有"曲库含未来歌曲时 B15 仍非空"的回归（`buildBestSet` 是 Composable 文件内的 private 函数，当前根本无法单测）。
- **如何验证（静态即可做一部分）**：把 `buildBestSet` 抽成纯函数后写单测——曲库含 25500 未来歌 + 成绩全在 25000 段 → 断言 B15 仍取 25000 段前 15；真机侧（需设备）在首页 logcat 观察 `FluentMaiImport` 的 "LXNS song catalog background refresh completed … chartCount" 与 "Scores startup rating ready" 前后的 B15 展示。

#### 假设 B：同代子批次即可触发，无需跨代 —— 【证据充分，是 A 的加重因素】

- **证据**：兜底曲库中 chartVersion 存在 25001…25013 的同代子版本（"version":25001..25013 共 350+ 处）。只要 LXNS 提前录入任一 chartVersion 更高的谱面（哪怕是同代新谱面），max 前移，老成绩立即全部跌出 B15。
- **如何验证**：同上单测，增加"同代 max 前移"场景；真机核对玩家 B15 消失时的具体曲库快照（需缓存文件）。

#### 假设 C：远程空数据/解析成功但为空 → 覆盖有效缓存并清空内存曲库 —— 【代码路径确凿，属并行的数据破坏风险】

- **证据**：`SongCatalogStore.refreshFromNetwork()`（SongCatalogStore.kt:31-36）**先 parse、成功后无条件 `cacheFile.writeText(json)`**，没有"空数据不落盘"守卫；`{"songs":[]}` 会解析成空 catalog 而不报错（`MaimaiSongCatalog.kt:65` 仅在 songs 数组缺失时返回 Empty，空数组返回空实例）；随后 `MainActivity.kt:463-464` 把 0 张谱面的快照直接赋给 `chartRecords`。违反 Goal §十"网络异常或远程空数据不得覆盖现有有效缓存"。
- **如何验证**：单测构造空 songs 响应，断言缓存文件与内存 catalog 不被清空；网络侧需真机观察弱网/接口结构变化时的行为。

#### 假设 D：曲库整体不可用（Empty/解析失败）导致 B15 空 —— 【代码路径确凿，次要】

- **证据**：`buildBestSet` 中 `latestVersion=0` 时 `isNewRatingBucket` 恒 false → 全部成绩落入 `oldBest`（B35）、B15 恒空；成绩匹配曲库失败（`enrichScores` 中 chart 为 null）时同样 `rating=null` 被排除出两个 Best（ScoresScreen.kt:1116-1139）。首页另有 `unmatchedScoreCount` 日志（MainActivity.kt:742-760）可以在真机上量化该通路。
- **如何验证**：真机断网冷启动（应走兜底资产，曲库仍非空）对比；logcat 查 "No local song catalog cache or bundled fallback available"。

#### 其他已识别的版本/映射薄弱点（Goal §八问题逐条）

- 版本名双轨制：LXNS `versions[]` 映射 + `ScoresScreen.kt:1270-1293` 的硬编码 `versionNameFor()` 阈值表，两处需人工同步，属"多处重复硬编码版本"。
- 未来歌曲无"上线状态"表示：曲库模型只有版本号，无 `is_new`/上线标记；Goal §十"未知上线状态不得强行标为已上线"目前无从谈起。
- 成绩—谱面映射靠三重 key（title+songType+levelIndex / songId / title 难度）兜底（ScoresScreen.kt:1077-1111），SD/DX 不串（有测试），但 `songId` 在成绩侧可空、以曲名归一化为主键，同名歌曲风险见第六节。

---

## 三、谱面列表与卡顿 审计（Goal §八-谱面列表与卡顿）

谱面页 = `ChartQueryScreen`（ScoresScreen.kt:144-237）。曲库不在 Room，全部 5324 张谱面以内存 List 参与 UI 计算。逐条对照 Goal §八检查项：

| 检查项 | 结论 | 证据（文件:行） |
| --- | --- | --- |
| 查询在 Room 还是 Kotlin 筛选 | **全部在 Kotlin 内存中**；曲库无数据库形态，Room 索引帮不上 | ScoresScreen.kt:161-187；第六节 |
| 每次切换筛选是否全量读取 | 是：`remember(…)` 键含全部筛选条件，任一变动即对全量 5324 条重跑 filter+sort | ScoresScreen.kt:161-187 |
| 是否每次重组重新排序 | 否（有 remember 缓存），但计算发生在**组合期（主线程）**，无 `Dispatchers.Default` | 同上 |
| 搜索每字符同步全量扫描 | **是**：`searchQuery` 无防抖，`matchesQuery` 每次对 title/artist/genre/noteDesigner/两版本名/BPM 共 7 个字段做 NFKC 归一化 + contains | ScoresScreen.kt:1175-1190, 1301-1302 |
| 是否重复标准化字符串 | **是**：`normalizeQuery` 无预计算/缓存；`TitleAsc/TitleDesc` 比较器在**排序内部**调用 `normalizeQuery(it.title)`，单次排序 O(n log n) 次归一化 | ScoresScreen.kt:1016-1018, 1301 |
| 主线程大集合 | 是：筛选/排序/归一化都在组合期；另有 `unmatchedScoreCount` 在 LaunchedEffect（主线程）每次曲库变化重建两个 5k 条 Set | ScoresScreen.kt:161-187；MainActivity.kt:742-760, 840-857 |
| 稳定列表 key | 谱面 key `"songId-songType-levelIndex"` 稳定（好）；但 `bestSet.oldBest.indexOf(item)` 每项 O(n) | ScoresScreen.kt:126-137, 232 |
| 曲绘按原始大图解码 | **是**：`ImageRequest` 未设 size，86dp 格子解码整图；且 **`JacketArt` 内 `remember { createCoilImageLoader(...) }` 为每张卡片新建 ImageLoader + OkHttpClient** —— Coil 的内存/磁盘缓存是 per-loader 的，等于**全列表不共享缓存**，滚动即反复回源网络 | ScoresScreen.kt:656-718 |
| 滚动时重复访问网络 | 是（承上）；另 `HttpLoggingInterceptor` BASIC 挂在 networkInterceptor 上，每张图滚动加载都打日志 | ScoresScreen.kt:703-718 |
| 一次性渲染数千条 | 有兜底：谱面页 `.take(500)`；首页 B50 最多 50 张 | ScoresScreen.kt:185 |
| 高频无意义 recomposition | 搜索框每字符改变 state → visibleCharts 重算 + LazyVerticalGrid 全量 diff | ScoresScreen.kt:152-187 |
| 缺少索引 | 曲库无表无索引；`score_records` 有 (title,songType,levelIndex) 唯一索引，但 scores 全量加载到内存后索引也不参与 UI | ScoreRecordEntity.kt:10-15 |
| Paging / 增量加载 | 无（依赖 `coil`/`okhttp`/Compose，无 paging 依赖） | feature\scores\build.gradle.kts |
| 别名匹配重复遍历大数组 | `designerAliasesFor` 仅 **3 个硬编码谱师别名**（沙发太/哈皮/7.3），正是 Goal §十五点名要替换的手工做法；每图每键入都跑一遍 | ScoresScreen.kt:1192-1211 |
| 进入页面反复访问网络 | 是：每次 Activity 创建都执行曲库网络刷新（承上 2.1） | MainActivity.kt:444-484, 731 |
| 导航回来重新初始化 Repository | 否（`by lazy` 单例于 Activity）；但 Activity 重建（旋转）会整体重建并重拉曲库 | MainActivity.kt:82-96 |

判定：卡顿根因高度集中在**曲库无持久化 + 全量内存计算在主线程 + 无预归一化/防抖 + 曲绘 loader 每卡片一建**四类，与 Goal §十一的怀疑清单几乎逐条命中。**量化证据（帧耗时、gfxinfo）必须真机采集**，本轮无法提供。

---

## 四、页面状态 审计（Goal §八-页面状态）

- 搜索/筛选状态存在哪：全部是 Composable 内部临时 `remember { mutableStateOf(...) }`，**一处都不是 `rememberSaveable`**：谱面页 8 个状态（搜索词、定数、难度、分区、版本、游玩状态、排序）在 `ChartQueryScreen`（ScoresScreen.kt:152-158），首页模式/搜索在 `ScoresScreen`（:80-81），顶层 Tab、成绩列表、曲库列表、导入/上传状态在 `FluentMaiApp`（MainActivity.kt:377-401）。
- 页面切走为什么被销毁：`MainActivity` 的导航是 `when (selectedTab)` 直接换内容（MainActivity.kt:777-837），**无 Navigation-Compose、无 `SaveableStateHolder`/`movableContentOf`** → 切 Tab 即离开组合，`ChartQueryScreen` 整个被销毁，回来时全部 `remember` 重新初始化 —— 与 Goal §十二描述的复现路径逐字吻合。
- ViewModel 生命周期：**项目里没有任何 ViewModel**（依赖里只有 `lifecycle-runtime-ktx`），自然也没有 `SavedStateHandle`；连成绩/曲库列表本身都寄存在组合态里。
- Bottom Navigation 是否重建页面：是（承上）。
- 滚动位置是否可恢复：不可。`LazyVerticalGrid` 随页面销毁，且恢复后数据要重走 `refreshState()`/`refreshChartRecords()`。
- 额外发现：配置变化（旋转/深色切换之外的窗口变化）会导致 Activity 重建 → 重新读 DB + **重新发起曲库网络刷新**（MainActivity.kt:731-734），用户会看到页面回到默认态并重新"同步曲库"。
- 已持久化的状态只有水鱼/LXNS Token（SharedPreferences，MainActivity.kt:97-99, 116-119）；`wahlapCookieInput` 等则纯内存。

---

## 五、跨平台可行性 审计（Goal §八-跨平台）

### 5.1 模块绑定盘点

| 模块 | 构建类型 | 平台绑定 | KMP 共享可行性 |
| --- | --- | --- | --- |
| `core:model` | `org.jetbrains.kotlin.jvm` | **零依赖纯 Kotlin**（6 个 data class） | 直接搬 commonMain，零成本 |
| `core:importer` | kotlin.jvm | 纯 JVM 库：`org.json:json:20240303`、`jsoup:1.18.1`（均无 Android API）；曲库解析/校验/去重/华拉页解析都在此 | **高**。org.json 需换 kotlinx-serialization 或自写解析；jsoup 是 JVM-only，iOS 侧需替换 HTML 解析（导入链路可先留在 androidMain） |
| `core:privacy`、`core:upload`、`core:exporter` | kotlin.jvm | 纯 JVM | 高（upload 的传输接口 `MaimaiUploadTransport` 已抽象，Android 实现在 app） |
| `core:database` | com.android.library | Room + KSP + 潜在 `android.content.Context` | 保留 androidMain；Room 2.7+ 有 KMP 支持，但迁移风险大，不建议本轮动 |
| `feature:*`（6 个） | com.android.library | Compose Android；`feature:scores` 额外绑 Coil + OkHttp | UI 层迁移是二阶段（CMP）；**当前最大障碍是 B50/筛选逻辑写死在 Composable 文件的 private 函数里（ScoresScreen.kt），必须先抽纯函数** |
| `app` | com.android.application | VPN 服务（`android.net.VpnService`、`LocalVpnService`）、`HttpURLConnection`（LXNS 客户端）、SharedPreferences、Activity、VPN 前台服务、Ktor 3.0.1（华立 Ktor 客户端） | 永久留在 androidMain |

### 5.2 结论

- 项目已经是**多模块 + 核心 Logic 纯 JVM** 的形态，属于 Goal 预期的"渐进式迁移"有利起点：`core:model`/`core:importer`/`core:privacy` 可低成本进 commonMain；曲库模型、B35/B15（抽出后）、Rating 公式（`DxRating.kt` 已是纯函数且有测试）、校验/去重都具备共享潜力。
- 最大结构性债：**领域算法（buildBestSet/enrichScores/ScoreIndex/normalizeQuery/版本表）位于 `feature:scores` 的 UI 文件内**，既阻碍测试也阻碍共享 —— 阶段二修 B15 时顺势下沉到 `core` 是最低风险路径。
- 网络层已有 Ktor 3.0.1（KMP-ready）与 HttpURLConnection（不 KMP-ready）两种并存；iOS MVP 需要为曲库/LXNS 提供 Ktor 实现。
- Android 专属、iOS 不需要的部分：VPN Hook 抓取、前台服务、Cookie 导入的 WebView/深链细节 —— Goal §二十已明确留在 androidMain，与本审计一致。

---

## 六、数据与导入现状盘点（Goal §八 + Goal §六 边界确认）

**成绩如何存储**

- Room 库 `fluentmai-phase0.db`，版本 5，4 张表：`score_records`、`import_batches`、`quarantine_records`、`wahlap_score_pages`（`FluentMaiDatabase.kt`）。
- `score_records` 主键 `id = "score-" + sha256("score|归一化title|songType|levelIndex")`（`ScoreRecordValidator.kt:102-109`），另有 (title, songType, levelIndex) 唯一索引（`ScoreRecordEntity.kt:10-15`）。**身份锚点是"曲名+类型+难度序号"，官方 songId 可空、不参与主键** —— 同名不同歌（含 SD/DX 同名）会互相覆盖（REPLACE），是 Goal §十六"稳定 ID"要解决的结构性问题。
- 曲库（songs/charts）**不存 Room**：filesDir JSON 缓存 + assets 兜底 + 内存（见 2.1）。

**校验 / 隔离 / 去重 / 同步语义（代码现状）**

- 管线：解析（`WahlapFixtureParser`，含补充页 `w_150`/`diff_*.png` 逻辑：`WahlapFixtureParser.kt:188,205`，与内核记录第 1 条对应）→ `ScoreRecordValidator` 校验 → 无效入 quarantine → 批内去重 → 查库 → REPLACE 写入 → 记 `import_batches`（`FakeImportPipeline.importParsedRecords`，FakeImportPipeline.kt:37-77；名字叫 Fake 但这是真实在用的管线）。
- 校验规则：title/level 非空；**achievement ∈ [0.0, 101.0]**（ScoreRecordValidator.kt:58 —— 101% 上限正确，符合内核记录第 2 条修正）；levelIndex 0..4；difficulty 与 levelIndex 一致。
- 隔离：`quarantine_records` 只存 reason/difficulty/rawFingerprint/batchId/时间，不存原始 HTML（`DATA_CONTRACT.md`），符合隐私要求。
- 去重/留存：确定性 ID + 库内 `findExistingScoreIds` + `OnConflictStrategy.REPLACE` —— 重复导入是**更新**而非重复行；全链路**没有任何用户成绩删除路径被接线**，符合内核记录第 3 条"本地库只增不删"。
  - 例外（潜在脚枪）：`FluentMaiRepository.deleteScoresNotInCatalog()`（FluentMaiRepository.kt:42-56）是一个"曲库中不存在即删成绩"的 API，当前**仅测试引用、未接入 UI** —— 但它正是"未来歌曲/部分曲库"场景下能批量删真成绩的危险接口，建议后续明确废弃或加护栏。
- 华立原始页缓存：导入成功后 `replaceLatestWahlapScorePages` = `wahlap_score_pages` 全删 + 重插（FluentMaiRepository.kt:27-35），仅缓存 HTML，不影响成绩表。
- 上传：日常水鱼走 upsert `/update_records`；"重建水鱼数据"是独立入口，且 `recordsToRemove = emptyList()`（MainActivity.kt:256-268）—— 与内核记录第 4 条一致。云端 SD 假成绩清理（内核记录第 6 条）在代码中无对应动作，仍属未执行事项。
- 迁移风险：`fallbackToDestructiveMigration()` 常驻（FluentMaiDatabase.kt:34）—— 未来任何漏写 Migration 的 schema 变更会**静默清空用户成绩**，与 Goal §六"保护数据"冲突，是数据安全优先级最高的一颗雷。
- 曲库刷新与导入的耦合点：导入前 `fetchSongCatalogOrEmpty()` 网络失败 → `MaimaiSongCatalog.Empty` → 解析仍进行但 songId/曲型判定退化（RealWahlapImportAdapter + MainActivity.kt:283-288），不会丢成绩但会降低元数据质量。
- 隐私：`PrivacyRedactor` 全程包裹日志/错误信息；调试 HTML 落盘 `filesDir` 且文件名消毒（MainActivity.kt:137-151）；与 `docs\PRIVACY_MODEL.md` 一致。

---

## 七、需要真机 / 网络的验证清单（本沙箱无法完成）

1. **构建基线**：`gradlew test assembleDebug` 实际结果（Goal §三"Debug APK 可否构建"）——需本机 Android SDK。
2. **B15 复现与归因**：真机打开首页，`adb logcat -s FluentMaiImport` 观察：
   - "LXNS song catalog background refresh completed … songCount/chartCount"（确认在线曲库的 max 版本与未来歌曲数量）；
   - "Scores startup rating ready … unmatchedScoreCount"（区分假设 A vs D：unmatched 高说明是匹配失败，unmatched 低而 B15 空指向版本判定）；
   - **断网冷启动**：走内置兜底（含 25500 未来歌）若同样 B15=0，即可证明该 bug 与"在线更新"无关、仓库内数据即可触发。
3. **性能基线（Goal §九要求的前置留证）**：谱面页首帧/冷启动耗时、`adb shell dumpsys gfxinfo dev.fluentmai.android`、`screenrecord` 下滚动/切筛选/输搜索的帧与 jank 数、`FluentMaiJacket` 日志统计曲绘回源率 —— 修复前后同一设备同一数据对比。
4. **曲绘网络行为**：确认每卡片独立 ImageLoader 在真机上的实际回源/丢缓存表现（可用 logcat BASIC 日志计数）。
5. **LXNS 接口行为**：`song/list` 的真实 versions 数组与未来歌曲字段（有无独立"上线状态"字段可供"即将上线"标注）；返回空列表/结构变更时的现网表现（验证假设 C）。
6. **ADB 设备信息**（Goal §九命令组）与签名冲突检查：本轮无设备，未执行。
7. **状态丢失复现**：真机上"谱面页筛选 → 首页 → 返回"与旋转两种路径的状态/滚动丢失确认（静态代码已可断定会发生，需真机留证）。

---

## 附：关键文件索引

- 首页 B50/B15 与谱面页（含根因所在）：`D:\pv1-runs\snap\fluentmai-G\feature\scores\src\main\kotlin\dev\fluentmai\android\feature\scores\ScoresScreen.kt`
- Rating 公式：同目录 `DxRating.kt`；映射测试 `ScoreIndexTest.kt`
- 曲库网络/缓存：`D:\pv1-runs\snap\fluentmai-G\app\src\main\kotlin\dev\fluentmai\android\LxnsMaimaiSongCatalogClient.kt`、`SongCatalogStore.kt`
- 曲库解析/版本字段：`D:\pv1-runs\snap\fluentmai-G\core\importer\src\main\kotlin\dev\fluentmai\android\core\importer\MaimaiSongCatalog.kt`
- 组合根/导航/导入编排：`D:\pv1-runs\snap\fluentmai-G\app\src\main\kotlin\dev\fluentmai\android\MainActivity.kt`
- 数据库与仓库：`D:\pv1-runs\snap\fluentmai-G\core\database\src\main\kotlin\dev\fluentmai\android\core\database\`（`FluentMaiDatabase.kt`、`FluentMaiRepository.kt`、`ScoreRecordEntity.kt` 等）
- 导入管线：`D:\pv1-runs\snap\fluentmai-G\core\importer\src\main\kotlin\dev\fluentmai\android\core\importer\`（`FakeImportPipeline.kt`、`ScoreRecordValidator.kt`、`ImportDeduplicator.kt`、`RealWahlapImportAdapter.kt`、`WahlapFixtureParser.kt`）
- 内置曲库证据：`D:\pv1-runs\snap\fluentmai-G\fixtures\lxns_song_list_fallback.json`（1294 歌 / 5324 谱 / 26 首 25500 未来歌）
- 文档：`D:\pv1-runs\snap\fluentmai-G\docs\`（IMPORT_PIPELINE / DATA_CONTRACT / MPP_LAB_SUMMARY / PRIVACY_MODEL / PRODUCT_SCOPE）、`README.md`
