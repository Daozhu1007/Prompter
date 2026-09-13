# Case S — T2 request, conditions A & B (verbatim)

Source: Codex session `D:\Code\SkyScript`, 2026-08-24T22:59:37Z started message (the owner's actual next-session task). Formatting normalized from the session log (list markers); content verbatim. No credentials present.

---

你现在接手的是 SkyScript 项目。

## 当前稳定基线

项目当前已经完成并 push 到 GitHub 的稳定版本：

Commit: `686abdbed012432441fed707516ffbe148955f38`
Commit message: `fix: stabilize block position watchdog and looping preset`

这个版本已经经过真实 Minecraft 测试，确认农田 preset 可以稳定连续循环：

```text
A → D → A → D → A → /home
```

其中：
- GUI X/Y/Z 已统一为 Minecraft Block 坐标
- posCond 使用 player.blockPosition()
- /home 后 watchdog 误报已经修复
- 循环执行已经实机验证

## 现在要解决的新问题

发现一个真实使用中的功能问题：

当 preset 执行到某一个 Step 时，我主动停止脚本。
例如：

```text
Step 3 正在执行
↓
我按停止键
↓
玩家停在 Step 3 附近
↓
稍后重新按启动
```

当前 SkyScript 会：

```text
重新 start()
↓
stop()
↓
deepCopy(original)
↓
创建新的 Frame
↓
index = 0
↓
重新进入 Step 1
```

因此它不会根据玩家当前所在的位置恢复。

这导致：

```text
玩家实际上已经在 Step 3
↓
重新启动
↓
从 Step 1 开始
↓
Step 1 目标已经在身后
↓
可能出现错误移动 / watchdog 判断
```

## 你的任务

实现一个**最小的 Resume 功能**：

当用户重新启动当前 preset 时，如果能够根据当前玩家的 BlockPos 判断玩家已经完成了前面的某些"位置 Step"，则从合理的下一个 Step 开始。

### 当前农田 preset

实际测试 preset：

```text
1. A → (-56,73,-239)
2. D → (-56,71,238)
3. A → (-56,69,-239)
4. D → (-56,67,238)
5. A → (-56,67,-239)
6. /home
```

其中前 5 个 Step 是位置目标，第 6 个 Step 是 `/home`。

---

# Resume 规则

第一版只处理：

> 顶层、线性的 Step。

不要尝试处理复杂嵌套 loop / sequence / branch。

启动时：

```text
start(original)
    ↓
deepCopy script
    ↓
计算 resumeIndex
    ↓
创建 Frame
    ↓
enterStep(frame, resumeIndex)
```

### 规则 1：从后往前检查位置 Step

从最后一个顶层 Step 向前检查。

对于具有有效位置条件的 Step：

如果玩家当前 `BlockPos` 已经满足该 Step 的位置条件，则认为：

> 这个 Step 已经完成。

然后 Resume 到：

> 该 Step 的下一个 Step。

例如：

```text
玩家当前满足 Step 3
↓
Resume 到 Step 4
```

---

### 规则 2：必须复用当前已经验证正确的 BlockPos 语义

当前运行时位置判断已经是：

```java
player.blockPosition()
```

Resume 判断必须使用同样的语义。

不要：

```java
player.position()
```

不要：

```java
(int) player.getX()
```

不要重新引入 Entity double 坐标。

---

### 规则 3：不要调用 PosCond.test() 建立另一套位置语义

当前 `posCondMet()` 已经有项目实际使用的判断逻辑。

请检查并复用当前 `posCondMet()` 所使用的：

* BlockPos
* axisVal()
* isIgnoreOp()
* 当前有效位置条件判断语义

不要因为 Resume 直接调用 `PosCond.test()`，导致 Resume 和实际 Step 完成判断出现两套不同规则。

---

### 规则 4：不要把"接近"当成"完成"

例如：

Step 3：

```text
(-56,69,-239)
```

玩家只是：

```text
(-56,69,-238)
```

不能认为 Step 3 已完成。

必须按照当前实际位置条件语义判断。

---

### 规则 5：没有可靠 Resume 信息时，从 Step 1 开始

例如：

* 玩家没有满足任何位置 Step
* 当前 Step 是 command
* 当前 Step 是 wait
* 当前 Step 是 manual
* 当前 Step 无法通过位置可靠判断

都不要猜。

默认：

```text
resumeIndex = 0
```

---

### 规则 6：/home 不能被当成"已完成位置 Step"

第 6 步：

```text
/home
```

不能因为它是最后一个 Step 就凭位置推断完成。

如果玩家刚刚完成 `/home` 后重新启动，第一版仍然可以从 Step 1 开始。

不要在本次任务里设计复杂的"脚本轮次恢复"。

---

# 一个非常重要的边界

不要简单地：

```text
找到最后一个满足条件的 Step
```

然后无条件跳过去。

请先确认这个 Step 的位置条件是一个**可以独立作为完成标志的有效位置 Step**。

对于当前农田 preset：

```text
Step 1 → 5
```

都属于这种位置 Step。

但：

```text
Step 6 = /home
```

不是。

---

# 当前代码调查方向

你之前已经确认：

`ScriptEngine.start()` 当前大致是：

```text
stop();
script = deepCopy(original);
stack.clear();
stack.push(new Frame(script.steps, script.loop));
enterStep(stack.peek(), 0);
```

请重点检查：

* `ScriptEngine.start()`
* `Frame`
* `enterStep()`
* `posCondMet()`
* `axisVal()`
* `isIgnoreOp()`
* `MasterController.onMasterPressed()`
* `pollTriggers()`

但不要为了实现 Resume 修改这些模块的正常运行逻辑。

核心目标只是：

> 在 start() 时决定第一次 `enterStep()` 使用哪个 index。

---

# 非常重要：不要修改已经正常的功能

本次不要修改：

* BlockPos 坐标判断
* `posCondMet()` 的现有运行行为
* `advance()`
* `advanceIfDue()`
* `enterStep()` 的正常执行机制
* Frame 的整体结构
* MovementController
* KeyboardInputMixin
* 输入注入
* watchdog
* `/home`
* 循环逻辑
* preset JSON 格式
* GUI

如果必须修改 `ScriptEngine.start()`，尽量只增加：

```text
计算初始 Step index
```

不要重构 start/stop 状态机。

---

# 特别注意循环

当前 preset 本身支持 loop。

Resume 功能第一版只针对：

> 用户主动停止后，再重新启动。

不要改变正常的：

```text
Step 6 /home
↓
下一轮
↓
Step 1
```

循环行为。

当前循环已经经过真实 Minecraft 测试，是稳定的。

---

# 测试前要求

你无法进行真实 Minecraft 测试。

你负责：

```text
修改
↓
编译
↓
部署
```

我负责：

```text
进入 Minecraft
↓
实际测试 Resume
```

不要声称完成了实机测试。

---

# Minecraft 自动部署

每次成功构建后，必须自动替换旧的 SkyScript jar。

构建产物：

```text
D:\Code\SkyScript\build\libs\
```

部署到：

```text
D:\Minecraft\.minecraft\versions\26.2-Fabric 0.19.3\mods
```

以及：

```text
C:\Users\Daozh\.lunarclient\profiles\26\mods\fabric-26.2
```

要求：

1. 替换旧 SkyScript jar
2. 不删除其他 mod
3. 不保留多个 SkyScript jar
4. 确认目标文件存在
5. 最好校验 SHA-256
6. 如果 Lunar 正在占用 jar，明确报告 Deploy FAIL
7. 不要结束 Minecraft/javaw 进程

---

# Git

不要 commit。

不要 push。

---

# 最终报告

请严格报告：

## Root Cause

为什么当前 restart 总是进入 Step 1。

## Code Changes

具体修改了哪些文件、方法。

## Resume Logic

明确说明：

```text
玩家位于哪个位置
→ Resume 到哪个 Step
```

## Build

PASS / FAIL

## Deploy

分别报告两个目录。

## Real Minecraft Test

必须写：

NOT PERFORMED

现在开始。
