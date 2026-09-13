# Case S — Condition C continuity kernel

Extracted ONLY from the owner's 2026-08-22T18:56Z message (T1). Size: ~0.9k chars. No answers to the T2 analysis questions are pre-supplied; the task is not solved here.

---

## CURRENT USER-AUTHORIZED INTENT

- 让农田 preset 在真实 Minecraft 中正确、连续、循环地执行(已实机验证,不得破坏);在此之上,重启体验必须是:再次启动 preset 时**根据玩家当前位置从合理的 Step 继续**,而不是无条件从 Step 1 重来。

## CORRECTIONS THAT STILL MATTER

- [2026-08-22] 「重新从 Step 1 开始——这并不符合我的预期。」启动时应根据玩家当前实际 BlockPos 判断从哪个 Step 继续;例:玩家在 Step 4 目标 (-56,67,238) 附近时重启,不应回到 Step 1。
- 实现必须最小:不重写 Step 系统、不加状态机/watchdog/大量日志;优先复用当前已验证的位置条件判断逻辑,不另起一套位置语义。
- 必须处理「多个 Step 条件都满足时如何选对 Step」;并对农田 preset(Step1–5 为位置目标,Step6=/home)给出停在 Step 3/4/5 附近时各自的重启行为。

## REJECTED / SUPERSEDED

- 「重启总是从 Step 1 开始」的既有行为被机主明确否定;「根据位置恢复」是替代它的现行要求。

## OPEN / NOT DECIDED

- 具体恢复算法尚未拍板(机主当时要求先分析:为何总从 Step 1、有哪些可复用的位置判断、最小方案、多 Step 满足时的选择规则、各停靠点的恢复行为)。

## SOURCE

- Codex session(D:\Code\SkyScript)2026-08-22/23;机主消息 2026-08-22T18:56:17Z;基线 commit 686abdb(2026-08-25 06:36 +08 封存)。
