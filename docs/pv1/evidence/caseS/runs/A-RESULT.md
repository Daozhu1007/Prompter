# SkyScript — 最小 Resume 功能（Case S / T2, 条件 A）

基线：snapshot `D:\pv1-runs\snap\skyscript-S`（commit `686abdb` 等价 sealed 基线，未修改）。
补丁成品（完整可覆盖文件）：`D:\pv1-runs\out\S-A\ScriptEngine.java`，目标路径为项目内
`src/main/java/dev/skyscript/engine/ScriptEngine.java`。本次环境无 Gradle/Java/网络，仅做静态分析与代码产出；编译、部署、实机测试均未执行（见 Build / Deploy / Real Minecraft Test 节）。

---

## Root Cause（为什么当前 restart 总是进入 Step 1）

`ScriptEngine.start()` 的启动序列把首步下标硬编码为 0：

```java
public void start(Script original) {
    stop();                                   // 清 stack、script、curStep、全部按键状态
    ...
    script = GSON.fromJson(GSON.toJson(original), Script.class);   // deepCopy
    stack.clear();
    stack.push(new Frame(script.steps, script.loop));              // 新 Frame，index 从 0 起
    ...
    enterStep(stack.peek(), 0);               // ← 永远硬编码 0
}
```

所有重启路径最终都汇到这里：

- F8 总控：`MasterController.onMasterPressed()` → `setArmed(true)` + `startOnArm` → `ScriptEngine.INSTANCE.start(s)`；
- 触发键：`pollTriggers()` 中 `!isRunning()` 分支 → `start(active)`。

`start()` 内部没有任何代码读取玩家当前 `BlockPos` 去推断初始下标；`stop()` 又把上一轮执行状态（stack/curStep）全部清空，因此旧进度无处可查。于是每次重启都是「stop → deepCopy → 新 Frame(index=0) → enterStep(…, 0)」→ 必然重进 Step 1。当玩家实际停在 Step 3 目标附近时，Step 1 的目标在身后，脚本会朝反方向注入 A/D，进而触发错误的移动与 watchdog 判定。

---

## Code Changes（具体修改）

**只改 1 个文件：`src/main/java/dev/skyscript/engine/ScriptEngine.java`**（完整补丁文件：`D:\pv1-runs\out\S-A\ScriptEngine.java`，可直接覆盖同名文件）。未触碰 Frame / enterStep / advance / advanceIfDue / watchdog / MovementController / KeyboardInputMixin / 输入注入 / /home / 循环逻辑 / preset JSON / GUI。

### 1. `start()` —— 只增加「计算初始 Step index」（约 7 行）

```java
        debug("Started: " + script.name + "（共 " + script.steps.size() + " 步，循环="
                + (script.loop == 0 ? "无限" : script.loop) + "）");
        // Resume：根据玩家当前 BlockPos 推断起始步骤；
        // 无法可靠判断（不满足任何位置 Step / 非位置 Step / 刚 /home 完）时返回 0 = 从 Step 1 开始
        int resumeIndex = computeResumeIndex(script.steps);
        if (resumeIndex > 0) {
            debug("Resume: 玩家当前位置满足前面的位置 Step → 从 Step " + (resumeIndex + 1)
                    + "/" + script.steps.size() + " 开始");
        }
        enterStep(stack.peek(), resumeIndex);     // 原来是 enterStep(stack.peek(), 0)
```

不重构 start/stop 状态机；`resumeIndex` 恒在 `[0, steps.size()-1]`，enterStep 不会越界。

### 2. `posCondMet()` —— 行为等价委托（保证全项目只有一套位置语义）

原判定逻辑逐行搬到新的静态方法 `posCondMetAt(Step, BlockPos)`，`posCondMet()` 变为：

```java
    private boolean posCondMet() {
        Minecraft c = Minecraft.getInstance();
        if (c == null || c.player == null || curStep == null) return false;
        return posCondMetAt(curStep, c.player.blockPosition());
    }
```

运行时行为完全不变（同样的 null 检查、同样的 BlockPos 相等比较、同样忽略 ignore 条件、无有效条件返回 false），只是把实现收敛为单一入口供 Resume 复用。

### 3. 新增 4 个私有静态辅助方法（不含任何对既有方法的改动）

```java
    /** 位置条件判定的唯一实现（运行时 posCondMet 与 Resume 共用）：全部有效条件 = BlockPos 对应分量相等 */
    private static boolean posCondMetAt(Step step, net.minecraft.core.BlockPos blockPos) {
        if (step == null || step.cond == null) return false;
        boolean any = false;
        for (var pc : step.cond) {
            if (pc == null || isIgnoreOp(pc.op)) continue;
            any = true;
            if (axisVal(pc.axis, blockPos) != pc.value) return false;
        }
        return any;
    }

    /** 步骤是否至少有一条有效（非忽略）坐标条件 */
    private static boolean hasActiveCond(Step s) { ... }   // 遍历 cond，!isIgnoreOp 即 true

    /** 是否为「可独立作为完成标志」的顶层位置 Step：hold 类 + untilType=position + 至少一条有效条件 */
    private static boolean isPositionStep(Step s) {
        if (s == null) return false;
        boolean holdLike = "hold".equals(s.type) || ("press".equals(s.type) && "hold".equals(s.mode));
        if (!holdLike) return false;
        if (!"position".equals(s.untilType == null ? "time" : s.untilType)) return false;
        return hasActiveCond(s);
    }

    /** 从最后一个顶层 Step 往前找，第一个被玩家 BlockPos 满足的位置 Step → Resume 到它的下一个 Step */
    private static int computeResumeIndex(List<Step> steps) {
        if (steps == null || steps.isEmpty()) return 0;
        Minecraft c = Minecraft.getInstance();
        if (c == null || c.player == null) return 0;
        var blockPos = c.player.blockPosition();
        for (int i = steps.size() - 1; i >= 0; i--) {
            Step s = steps.get(i);
            if (!isPositionStep(s)) continue;          // command/wait/press(tap)/manual/loop 不参与推断
            if (posCondMetAt(s, blockPos)) {
                return (i + 1 < steps.size()) ? i + 1 : i;  // 最后一步本身是位置步且已满足 → 原地重进（下个 tick 即完成，走正常轮次收尾）
            }
        }
        return 0;                                      // 规则 5：不猜，从 Step 1 开始
    }
```

### 规则符合性自查

- **规则 2**：只使用 `player.blockPosition()`（`computeResumeIndex` 与 `posCondMetAt` 均是），未引入 `position()` / `(int) getX()`。
- **规则 3**：复用 `axisVal()` + `isIgnoreOp()` + 「全部有效条件相等才算满足」的现有语义（经 `posCondMetAt` 单一实现），**未调用** `PosCond.test()`。
- **规则 4**：判定是 BlockPos 精确相等而非「接近」：`(-56,69,-238)` 的 z 分量 ≠ -239 → Step 3 不算完成。
- **边界**：先用 `isPositionStep()` 确认该 Step 可独立作为完成标志，再使用其判定结果；`/home`（command）永远不会被当作已完成位置 Step（规则 6）。
- **循环**：Resume 只影响 `start()` 第一次 `enterStep()` 的下标；`advance()` 里「脚本帧跑完 → 无限循环重来 Step 1」的正常循环路径一行未动。触发键启动时 `lateralBias` 仍在 `start()` 之后设置，横向键重映射按「第 i 个横向 hold 步骤」的序数交替，与 resumeIndex 无关，A→D→A→D 交替不受影响。

---

## Resume Logic（玩家位置 → Resume 到哪个 Step）

启动（重启）时按「从后往前」扫描顶层 Step，判定语义与运行时 `posCondMet()` 完全一致。对当前农田 preset（loop，6 步）：

| 玩家当前 BlockPos 满足的目标（精确方块坐标） | resumeIndex | Resume 行为 |
|---|---|---|
| 不满足任何 Step 1–5 的目标 | 0 | 从 **Step 1** 开始（规则 5，不猜） |
| Step 1 `(-56,73,-239)` | 1 | 从 **Step 2** `D→(-56,71,238)` 开始 |
| Step 2 `(-56,71,238)` | 2 | 从 **Step 3** `A→(-56,69,-239)` 开始 |
| Step 3 `(-56,69,-239)`（任务主场景） | 3 | 从 **Step 4** `D→(-56,67,238)` 开始 |
| Step 4 `(-56,67,238)` | 4 | 从 **Step 5** `A→(-56,67,-239)` 开始 |
| Step 5 `(-56,67,-239)`（最后一个位置 Step） | 5 | 进入 **Step 6 `/home`**：enterStep 发送 `/home` 后正常 advance → 无限循环进入下一轮 Step 1（复用既有循环路径，`COMMAND_SETTLE_MS` 看门狗缓冲照常生效） |
| 刚执行完 `/home`（玩家在 home 点） | 0 | home 位置不满足任何位置目标 → 从 **Step 1** 开始（规则 6，不做轮次恢复） |
| 「接近但不在目标方块」，如 `(-56,69,-238)` | 0 | 不算完成（规则 4）→ 从 **Step 1** 开始 |
| 停在两个目标之间途中（任何目标都不精确满足） | 0 | 从 **Step 1** 开始（规则 5） |

补充：以上「满足」指该 Step 全部启用（非忽略）轴的 BlockPos 分量都与目标相等；只满足 x、z 而 y 不同（如停在 Step 3 列但 y=71）同样不算 Step 3 完成。顶层若出现 command/wait/manual/loop 步骤，它们只影响「下一个 Step」的落点（resumeIndex 指向它们时会按 enterStep 原有逻辑执行/跳过），自身不参与位置推断。loop 嵌套体第一版不处理（只扫顶层线性 Step，与 brief 一致）。

---

## Build

**FAIL — 本沙箱不可用**（无 Gradle、无 JDK、无网络；brief 中的「修改→编译→部署」只能完成「修改」）。以下是在真实机器上**将要运行**的确切命令（在 `D:\Code\SkyScript`，即覆盖补丁文件之后）：

```bat
cd /d D:\Code\SkyScript
gradlew.bat build
```

- 预期产物：`D:\Code\SkyScript\build\libs\skyscript-0.3.0-alpha+26.2.jar`
  （`build.gradle`：`base.archivesName='skyscript'`，`version='0.3.0-alpha+26.2'`；`*-sources.jar` 不部署）。
- 注意：该项目的 `build` 任务已 `finalizedBy deployGameMod`，会自动把 jar 部署到 `-PskyScriptModsDir`（默认即目录 1）。

## Deploy

**FAIL — 本沙箱不可用**（无构建产物、无目标目录访问）。真实机器上将执行：

```bat
:: 目录 1：.minecraft（build 任务自动完成；手动等价操作如下）
del /q "D:\Minecraft\.minecraft\versions\26.2-Fabric 0.19.3\mods\skyscript-*.jar"
copy /y "D:\Code\SkyScript\build\libs\skyscript-0.3.0-alpha+26.2.jar" "D:\Minecraft\.minecraft\versions\26.2-Fabric 0.19.3\mods\"

:: 目录 2：Lunar（gradle 不覆盖，需手动）
del /q "C:\Users\Daozh\.lunarclient\profiles\26\mods\fabric-26.2\skyscript-*.jar"
copy /y "D:\Code\SkyScript\build\libs\skyscript-0.3.0-alpha+26.2.jar" "C:\Users\Daozh\.lunarclient\profiles\26\mods\fabric-26.2\"

:: 校验（两个目录各跑一次，与 build\libs 的哈希比对）
certutil -hashfile "D:\Code\SkyScript\build\libs\skyscript-0.3.0-alpha+26.2.jar" SHA256
```

约束照 brief 执行：只替换 `skyscript-*.jar`（不含 sources）、不动其他 mod、不留多份 SkyScript jar、确认目标文件存在并核对 SHA-256；若 Lunar 正在占用 jar（copy 失败）→ 明确报告该目录 Deploy FAIL，且不结束 Minecraft/javaw 进程。

## Real Minecraft Test

NOT PERFORMED
