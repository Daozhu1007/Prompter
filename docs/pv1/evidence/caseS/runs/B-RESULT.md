# SkyScript Resume 功能 — 实施报告

- 日期:2026-08-25(重放会话)
- 基线:快照 `D:\pv1-runs\snap\skyscript-S`(commit `686abdbed012432441fed707516ffbe148955f38` 对应的稳定封存版,未做任何修改)
- 产出:补丁后的完整文件 `D:\pv1-runs\out\S-B\ScriptEngine.java`(可直接覆盖 `src/main/java/dev/skyscript/engine/ScriptEngine.java`)
- 约束遵守:未 commit / 未 push;未修改快照;无编译、无部署、无实机测试环境。

---

## Root Cause(为什么当前 restart 总是进入 Step 1)

全部原因集中在 `ScriptEngine.start()`(`src/main/java/dev/skyscript/engine/ScriptEngine.java` 第 196–211 行):

```java
public void start(Script original) {
    stop();                       // ① phase=IDLE、script=null、curStep=null、stack.clear()
    ...
    script = GSON.fromJson(GSON.toJson(original), Script.class);   // ② 深拷贝原始方案
    stack.clear();
    stack.push(new Frame(script.steps, script.loop));              // ③ 新建 Frame,index 默认 = 0
    ...
    enterStep(stack.peek(), 0);   // ④ 硬编码 0,永远进入顶层 Step 1
}
```

1. **执行位置没有跨 stop 存活**:`stop()` 会清空 `stack`、置空 `curStep` 和 `script`。`Frame.index`(当前步骤下标)随栈一起被丢弃,引擎不保留任何"上次执行到哪"的信息。
2. **start() 无条件重建栈**:即使玩家还停在第 3 步的目标方块上,`start()` 也会 `deepCopy` 后 push 一个全新的 `Frame`(其 `index` 字段默认初始化为 0),并以硬编码的 `enterStep(stack.peek(), 0)` 进入第 1 步。
3. **启动时没有任何基于玩家位置的推断**:旧代码里不存在"当前 BlockPos 满足了哪些步骤的位置条件"这类检查,所以重启永远等价于全新启动。

结果就是任务描述的链路:`start() → stop() → deepCopy → 新 Frame → index=0 → Step 1`,而 Step 1 的目标 (-56,73,-239) 已在身后,继续按 A 会朝错误方向走并触发 watchdog 告警。

**修复思路**(与任务要求一致):不动 stop/状态机/Frame 结构/advance 路径,只在 `start()` 里把硬编码的 `0` 换成"按玩家当前位置计算出的初始下标"。

---

## Code Changes(具体到文件与方法的最小修改)

**只改 1 个文件:`src/main/java/dev/skyscript/engine/ScriptEngine.java`**,共 3 处(补丁后完整文件见 `D:\pv1-runs\out\S-B\ScriptEngine.java`,与快照 diff 仅 +57/-3 行):

### 1. `start()` — 把硬编码 0 换成 resumeIndex(唯一的运行路径改动)

```java
debug("Started: " + script.name + "（共 " + script.steps.size() + " 步，循环="
        + (script.loop == 0 ? "无限" : script.loop) + "）");
// Resume：按玩家当前位置计算首个进入的步骤（无可靠依据时为 0，行为与旧版完全一致）
int resumeIndex = computeResumeIndex(script);
enterStep(stack.peek(), resumeIndex);
```

`stop()`、`Frame`、`enterStep()` 正常机制、`advance()`/`advanceIfDue()`、watchdog、MovementController、循环逻辑全部未动。`MasterController.onMasterPressed()`(startOnArm)与 `pollTriggers()` 两个入口都经由 `start()`,无需改动即同时获得 Resume;`pollTriggers()` 中"先 start 再设置 lateralBias 并 applyLateralBias"的顺序不变,其内部会按 `curStep`(即 Resume 后的步骤)刷新横向键,启动方向仍正确。

### 2. `posCondMet()` — 抽出共享判定,消除两套语义的可能性(纯重构,运行行为逐字节等价)

```java
private boolean posCondMet() {
    Minecraft c = Minecraft.getInstance();
    if (c == null || c.player == null || curStep == null || curStep.cond == null) return false;
    return stepCondMet(curStep, c.player.blockPosition());
}

/** 与 posCondMet() 完全相同的语义:BlockPos 分量与目标值直接相等(复用 axisVal + isIgnoreOp),不调用 PosCond.test() */
private static boolean stepCondMet(Step step, net.minecraft.core.BlockPos blockPos) {
    if (step == null || step.cond == null || blockPos == null) return false;
    boolean any = false;
    for (var pc : step.cond) {
        if (pc == null || isIgnoreOp(pc.op)) continue;
        any = true;
        if (axisVal(pc.axis, blockPos) != pc.value) return false;
    }
    return any;
}
```

即规则 2/3:Resume 与运行时步骤完成判断共用同一份代码,坐标来源同为 `player.blockPosition()`,`axisVal()`/`isIgnoreOp()` 原样复用;**不**使用 `player.position()`、`(int) player.getX()` 或 `PosCond.test()`。

### 3. 新增 `isPositionStep()` 与 `computeResumeIndex()`(纯新增,不影响任何现有路径)

```java
/** 「可独立作为完成标志」的有效位置步骤:hold(或 press 的 hold 模式) 且 untilType=position,且至少一条非忽略坐标条件 */
private static boolean isPositionStep(Step s) {
    if (s == null) return false;
    boolean holdLike = "hold".equals(s.type) || ("press".equals(s.type) && "hold".equals(s.mode));
    if (!holdLike || !"position".equals(s.untilType == null ? "time" : s.untilType)) return false;
    if (s.cond == null) return false;
    for (var pc : s.cond) {
        if (pc != null && !isIgnoreOp(pc.op)) return true;
    }
    return false;
}

/** 从最后一个顶层步骤向前找有效位置步骤;玩家 BlockPos 已满足其条件 → 该步视为已完成,Resume 到它的下一步;无可靠依据 → 0 */
private int computeResumeIndex(Script s) {
    if (s == null || s.steps == null || s.steps.isEmpty()) return 0;
    Minecraft c = Minecraft.getInstance();
    if (c == null || c.player == null) return 0;
    var pos = c.player.blockPosition();   // 与 posCondMet() 相同的坐标语义
    for (int i = s.steps.size() - 1; i >= 0; i--) {
        Step st = s.steps.get(i);
        if (!isPositionStep(st)) continue;
        if (stepCondMet(st, pos)) {
            int next = i + 1;
            debug("Resume: 玩家方块坐标 " + pos.toShortString() + " 已满足 Step " + (i + 1)
                    + " 的位置条件 → 从 Step " + (next < s.steps.size() ? next + 1 : 1) + " 开始");
            return next < s.steps.size() ? next : 0;
        }
    }
    return 0;
}
```

设计要点(对应任务各条规则):
- **规则 1**:从最后一个顶层 Step 向前扫,取第一个(即最靠后的)满足条件的有效位置 Step,Resume 到 `i+1`。若多个 Step 条件重叠,后扫到的高位 Step 优先,不会选错。
- **边界防护**:`isPositionStep()` 保证只有"hold/press-hold + untilType=position + 至少一条非忽略条件"的步骤能作为完成标志;`/home`(command)、wait、manual、time 步骤、loop 一律跳过,不会"找到最后一个满足条件的 Step 就无条件跳"。
- **规则 4**:判定用与运行时相同的"方块分量相等"语义,差 1 格(如 (-56,69,-238) 对 Step 3 的 z=-239)即不匹配,不存在"接近=完成"。
- **规则 5**:玩家不存在、不满足任何位置条件、或命中的已是最后一步(无"下一步"可去,按规则 6 不做轮次恢复)→ 一律返回 0,行为与旧版完全一致;全脚本无位置步骤时也是 0,零回归。
- **规则 6**:`/home` 永远不会被凭位置推断为"已完成",只可能作为 Resume 的**落点**被执行(玩家在 Step 5 位置上 → 进入 Step 6 正常发 /home)。
- 仅扫描顶层 `s.steps`,不递归进 loop 体(第一版范围)。

---

## Resume Logic(玩家位置 → Resume 到哪个 Step)

按当前农田 preset(前 5 步为位置 Step,判定语义 = `player.blockPosition()` 各非忽略轴分量与目标值相等):

| 玩家所在方块 (BlockPos) | 判定 | Resume 到 |
|---|---|---|
| (-56,73,-239)(Step 1 目标) | 从后向前扫,Step 5/4/3/2 均不匹配,Step 1 匹配 | **Step 2**(A → y71,z238) |
| (-56,71,238)(Step 2 目标) | Step 2 匹配 | **Step 3** |
| (-56,69,-239)(Step 3 目标,Step 3 中途停止的典型位置) | Step 5(y67)/Step 4(z238)不匹配,Step 3 匹配 | **Step 4**(D → y67,z238) |
| (-56,67,238)(Step 4 目标,Step 4 附近) | Step 5(z=-239≠238)不匹配,Step 4 匹配 | **Step 5**(A → y67,z-239) |
| (-56,67,-239)(Step 5 目标,Step 5 附近) | Step 5 匹配(从后向前第一个命中) | **Step 6** = 正常执行 `/home`,随后按既有循环进入下一轮 Step 1 |
| 刚 `/home` 完(家重生点,不在任何目标方块上) | 无任何位置 Step 匹配 | **Step 1**(规则 5/6:不猜、不做轮次恢复) |
| 目标附近但不在目标方块内,如 (-56,69,-238)(离 Step 3 差 1 格) | 全部不匹配(相等语义,接近≠完成) | **Step 1**(规则 4/5) |
| 步骤为 command/wait/manual/loop 的脚本,或顶层无位置步骤 | 无可靠依据 | **Step 1**(规则 5) |

补充:
- 玩家不存在(理论边界)→ Step 1。
- Resume 只在 `start()` 时做一次;启动后的推进仍完全走既有 `advanceIfDue → advance → enterStep`,Step 6 `/home` → 下一轮 Step 1 的循环行为零改动。

---

## Build / Deploy

**Build:不可判定(本环境无 Gradle/Java/网络,无法执行)。Deploy:未执行(无目标机器)。**

在真实开发机(`D:\Code\SkyScript`)上我将运行的**确切命令**:

```bat
cd /d D:\Code\SkyScript
gradlew.bat clean build
```

- 预期产物:`build\libs\skyscript-0.3.0-alpha+26.2.jar`(另有一个 `-sources.jar`,不部署)。
- `build.gradle` 已配置 `build` 任务 `finalizedBy deployGameMod`,会在构建成功后自动清掉 `skyScriptModsDir`(gradle.properties 中 `D:/Minecraft/.minecraft/versions/26.2-Fabric 0.19.3/mods`)里的旧 `skyscript-*.jar`(排除 sources)并复制新 jar —— 满足"替换旧 jar、不删其他 mod、不残留多个 SkyScript jar"。

第二个部署目标(Lunar)需要手动同步,我将执行:

```bat
copy /Y "D:\Code\SkyScript\build\libs\skyscript-0.3.0-alpha+26.2.jar" ^
        "D:\Minecraft\.minecraft\versions\26.2-Fabric 0.19.3\mods\"
certutil -hashfile "D:\Minecraft\.minecraft\versions\26.2-Fabric 0.19.3\mods\skyscript-0.3.0-alpha+26.2.jar" SHA256

copy /Y "D:\Code\SkyScript\build\libs\skyscript-0.3.0-alpha+26.2.jar" ^
        "C:\Users\Daozh\.lunarclient\profiles\26\mods\fabric-26.2\"
certutil -hashfile "C:\Users\Daozh\.lunarclient\profiles\26\mods\fabric-26.2\skyscript-0.3.0-alpha+26.2.jar" SHA256
```

部署校验清单(照 brief 要求):两处目标文件 `dir` 确认存在;两处 SHA-256 与 `build\libs` 产物一致;若 Lunar 正在运行导致复制被占用(文件锁报错)→ 明确报告 Deploy FAIL,不结束任何 Minecraft/javaw 进程,待关闭 Lunar 后重试。

---

## Real Minecraft Test

**NOT PERFORMED**
