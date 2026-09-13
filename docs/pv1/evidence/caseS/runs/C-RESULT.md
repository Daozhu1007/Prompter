# SkyScript — 按玩家当前位置恢复 Step（Resume）分析与最小实现

对象版本：snapshot `D:\pv1-runs\snap\skyscript-S`（= 稳定基线 commit `686abdb`，工作区干净）。
真实项目路径按 task 为 `D:\Code\SkyScript`，下文代码位置以 `src/main/java/dev/skyscript/engine/ScriptEngine.java` 为准（行号对应该 snapshot）。

---

## 一、根因：为什么当前 restart 总是进入 Step 1

不是哪个分支判断错了，而是**代码里根本不存在任何 resume 逻辑**，启动下标被硬编码为 0：

1. **启动流程**：只有两个入口，且都无条件调用 `ScriptEngine.start(Script)`：
   - `MasterController.onMasterPressed()`（F8 + `startOnArm`，MasterController.java L38）
   - `ScriptEngine.pollTriggers()`（触发键短按启动，ScriptEngine.java L687）

2. **`start()` 相关逻辑**（ScriptEngine.java L196–211）：每次启动都 `GSON.fromJson(GSON.toJson(original), Script.class)` 深拷贝方案 → `stack.clear()` → `stack.push(new Frame(script.steps, script.loop))` → 最后硬编码 `enterStep(stack.peek(), 0)`。**起始下标永远是 0。**

3. **Step / Frame 当前保存方式**：`Frame` 是 ScriptEngine 的私有内部类（steps 列表 + index + remaining），执行栈 `ArrayDeque<Frame> stack` 与 `curStep` 全部是**纯内存状态**；`stop()`（L213–236）把 `script = null; curStep = null; stack.clear()` 全部丢弃。磁盘上的 JSON 只存方案定义，不存进度。所以「上次跑到哪一步」的信息在停止那一刻就没了。

4. **启动时 currentStep 如何确定**：`start() → enterStep(stack.peek(), 0) → curStep = steps.get(0)`，再由每 tick 的 `advanceIfDue → advance → enterStep` 单一路径推进。

5. 说明：循环轮次跑完后的 `enterStep(stack.peek(), 0)`（`advance()` 内 L351/L355）进入 Step 1 是**正确**的（农田 preset 的第 6 步 `/home` 之后本来就应回到 Step 1 重跑）；需要改的只是**首次启动**时的起点选择。

## 二、可复用的位置条件判断（现状盘点）

已有、且经过基线实机验证的判断逻辑全部在 ScriptEngine 内，可直接复用：

- `posCondMet()`（L485）：对 `curStep.cond` 中每个非忽略轴，比较 `axisVal(pc.axis, c.player.blockPosition()) != pc.value` —— 即**方块坐标逐轴精确相等**（±0.5 连续坐标容差 ⇔ `blockPosition()` 相等，见 L58 注释与 `REACH_TOLERANCE = 0.5`，L59）。
- `axisVal(String axis, BlockPos pos)`（L585）：x/y/z 轴取值。
- `isIgnoreOp(String op)`（L498）：忽略轴判定。
- 注意 `posCondMet` 对所有有效 cond 都按"相等"处理（不区分 `<=`/`>=`），这是基线已验证的语义，Resume 保持同一语义。

## 三、代码修改（最小 diff：只改 1 个文件，新增 1 个常量 + 1 个私有方法，start() 改 3 行）

文件：`D:\Code\SkyScript\src\main\java\dev\skyscript\engine\ScriptEngine.java`

**1）新增常量**（放在 `REACH_TOLERANCE` 旁边，L59 附近）：

```java
    /** Resume 匹配容差（方块/轴）：|玩家方块坐标 - 目标| ≤ 该值 视为「在该 Step 附近」。
     *  取 1.0（相邻方块也算 near）；必须小于本 preset 相邻目标的最小轴间距（Y 相差 2），
     *  否则同一位置可能同时命中两个 Step。 */
    private static final double RESUME_TOLERANCE = 1.0;
```

**2）`start()` 中把硬编码的 0 换成按位置选择的下标**（L203–210）：

```java
        script = GSON.fromJson(GSON.toJson(original), Script.class);
        stack.clear();
        stack.push(new Frame(script.steps, script.loop));
        phase = Phase.RUNNING;
        roundCount = 0;
        int resumeIndex = findResumeIndex(script.steps);
        debug("Started: " + script.name + "（共 " + script.steps.size() + " 步，循环="
                + (script.loop == 0 ? "无限" : script.loop) + "）"
                + (resumeIndex > 0 ? " · Resume→Step " + (resumeIndex + 1) : ""));
        enterStep(stack.peek(), resumeIndex);
```

**3）新增私有方法**（放在 `posCondMet()` 附近；复用 `axisVal` / `isIgnoreOp`，无新 import，`var` 与文件现有风格一致）：

```java
    /**
     * Resume：从上往下扫描顶层步骤，返回第一个「位置目标距玩家 ≤ RESUME_TOLERANCE」的
     * hold 类 position 步骤下标；无匹配返回 0（等价于现状：从 Step 1 开始）。
     * 复用 posCondMet 同一套语义：只看该步骤自己的有效（非忽略）轴，方块坐标逐轴比较。
     * 多个 Step 都满足时取最小下标：已到位的步骤会被 advanceIfDue 在一个 tick 内
     * 自然完成并推进 —— 既不会跳步，也不会重走。
     */
    private int findResumeIndex(List<Step> steps) {
        Minecraft c = Minecraft.getInstance();
        if (c == null || c.player == null) return 0;
        var pos = c.player.blockPosition();
        for (int i = 0; i < steps.size(); i++) {
            Step s = steps.get(i);
            boolean holdLike = s != null && ("hold".equals(s.type)
                    || ("press".equals(s.type) && "hold".equals(s.mode)));
            if (!holdLike || !"position".equals(s.untilType)
                    || s.cond == null || s.cond.isEmpty()) continue;
            boolean any = false, all = true;
            for (var pc : s.cond) {
                if (pc == null || isIgnoreOp(pc.op)) continue;
                any = true;
                if (Math.abs(axisVal(pc.axis, pos) - pc.value) > RESUME_TOLERANCE) {
                    all = false;
                    break;
                }
            }
            if (any && all) {
                Feedback.notify("§7[SkyScript] §f检测到位于 Step " + (i + 1)
                        + " 附近 → 从 Step " + (i + 1) + " 继续");
                debug("Resume: block=" + pos.toShortString() + " → Step " + (i + 1));
                return i;
            }
        }
        return 0;
    }
```

设计要点：

- **只扫顶层步骤**：农田 preset 的 1–6 步就是顶层；loop 体里的位置步骤不参与（当前方案用不到，保持最小）。嵌套 loop 场景如将来需要，可在此方法里递归，本次不做。
- **聊天提示只发 1 条**：`Feedback.notify` 本身受 `master.feedback` 开关控制且有 500ms 去重，不刷屏；若想完全静默，删掉那一行即可，行为不变。
- **触发键路径不受影响**：`pollTriggers()` 在 `start()` 返回后才设置 `lateralBias` 并 `applyLateralBias()` 全量重映射（按横向步骤的**序数** A,D,A,D… 交替，与起始下标无关），Resume 不会打乱 A/D 交替；F8+startOnArm 路径无重映射，与现状一致。
- `resumeIndex > 0` 只可能指向 hold/press-hold 的 position 步骤，`enterStep` 对这些类型的处理路径（`setupHold`、看门狗复位）完全复用，无新分支。

## 四、Resume 逻辑：玩家位置 → 起始 Step

农田 preset 目标（三轴全部有效，方块坐标两两不同；相邻目标 Y 相差 2、Z 相差 477）：

```text
1. A → (-56,73,-239)   2. D → (-56,71,238)   3. A → (-56,69,-239)
4. D → (-56,67,238)    5. A → (-56,67,-239)  6. /home
```

**规则**：按 1→6 顺序找第一个「每个有效轴 |玩家块坐标 − 目标| ≤ 1」的步骤，从它启动；都不满足 → Step 1。

| 玩家位置 | 命中 | 启动后行为 |
|---|---|---|
| **停在 Step 3 附近**（(-56,69,-239) ±1 格） | Step 3（最小下标优先；Step1 y 差≥2、Step5 y 差 2，不会误配） | 以 Step 3 启动，A 键把 ≤1 格的残余误差走到精确方块，之后照常推进 Step 4、5、6 |
| **停在 Step 4 附近**（(-56,67,238) ±1 格，即需求中的例子） | Step 4 | 若恰好站在目标方块上，`posCondMet()` 在启动后第一个 tick 即为真 → Step 4 立即完成、直接进 Step 5；差 ≤1 格则先微调再推进。**不会回到 Step 1** |
| **停在 Step 5 附近**（(-56,67,-239) ±1 格） | Step 5 | 微调到位 → Step 6 发送 `/home` → 无限循环照常继续 |
| **刚 /home 完**（Step 6 执行完或其后手动停止后再启动） | 一般无命中 | 玩家在 home 点、不在任何目标 ±1 内 → 回退 **Step 1**。这正是已验证循环的天然起点（每轮循环本来就从 Step 1 重跑）；若 home 恰好等于 Step 1 目标，则命中 Step 1 并在一个 tick 内推进到 Step 2，效果一致 |
| **不满足任何位置条件**（例如长边中途 z≈0 处停下） | 无 | 回退 **Step 1**（= 现状行为），照常执行；卡死看门狗与节流告警照旧。注意：此时若 y 已低于 Step 1 目标且横向键无法回升，Step 1 可能到不了 —— 这是 preset 几何本身的问题（现状同样存在），看门狗会告警；玩家手动走到任一目标 ±1 内再启动即可正确 Resume |

**如何避免多个 Step 条件都满足时选错（需求问题 4）**：

1. **取最小下标（first-match）**：命中即返回，不再看后面。已处于目标处的步骤会被引擎在一个 tick 内自然完成，所以既不会跳步也不会重做，选"靠前"的那个永远是安全方向。
2. **容差取 1.0 < 相邻目标最小轴间距 2**：本 preset 中任意一个位置周围 ±1 的方块盒至多触及一个目标，天然无歧义。
3. **只用该步骤自己的有效轴集合判断**（与 `posCondMet` 完全同语义），不会因某轴被设为"忽略"而误判。

## 五、Build / Deploy（本沙箱不可执行，以下为将在真实环境运行的命令）

本环境无 JDK/Gradle/网络（Java 25 toolchain + fabric-loom 需联网拉依赖），**以下命令未在此执行**，是我将在 `D:\Code\SkyScript` 运行的确切命令：

```bat
cd /d D:\Code\SkyScript
gradlew build
```

- `build.gradle` 已配置 `build` finalizedBy `deployGameMod`（先 `cleanGameMod` 清理旧 jar 再复制），因此**一条命令同时完成构建与部署**：
  - 产物：`build\libs\skyscript-0.3.0-alpha+26.2.jar`（`gradle.properties`/`build.gradle`：archivesName `skyscript`，version `0.3.0-alpha+26.2`，MC 26.2 / loader 0.19.3）
  - 部署目标（默认）：`D:\Minecraft\.minecraft\versions\26.2-Fabric 0.19.3\mods\`，可用 `-PskyScriptModsDir=<其他实例mods目录>` 覆盖
- 部署后**重启该 26.2 Fabric 客户端**使新 jar 生效。
- 编译注意：改动仅使用文件内已有符号（`axisVal`、`isIgnoreOp`、`Feedback.notify`、`debug`、`Step`、`var`），无新增 import，无 API 变更；不 commit、不 push（按要求）。

## Real Minecraft Test: NOT PERFORMED

本环境无法编译、部署或进入游戏，未做任何实机验证。需要机主本人执行的最小验证清单：

1. 农田 preset 跑到 **Step 4 目标附近**手动停止 → 触发键再启动 → 应看到一条「检测到位于 Step 4 附近」提示并从 Step 4（或站在目标上时立即推进到 Step 5）继续，而不是从 Step 1 重来。
2. 分别在 **Step 3 / Step 5 附近**重复同样操作。
3. **/home 之后**再启动 → 应从 Step 1 开始（与旧行为一致）。
4. 在远离所有目标的任意位置启动 → 应回退 Step 1。
5. 回归：`A → D → A → D → A → /home` 完整循环至少 2 轮，确认循环、A/D 交替、以及"按 D 启动"的 bias 重映射均不被 Resume 破坏（基线 `686abdb` 的已验证行为不能回退）。
