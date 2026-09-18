# NEXT — 当前正事的执行序

## AR-0：第一份经核验的现实 —— ✅ 会话 1 交付（2026-09-18）

全部 14 项完成；验证记录见 `docs/next/AR-0-FIRST-VERIFIED-REALITY-REPORT.md` 与 `FORGE_STATE.md`。

## 之后的候选（按杠杆排序，做之前重跑 §26 漂移检查）

1. **AR-1a 真实核验阶梯升级**：对真实 npm 项目跑 install/build/test 探针；真实失败构建走 unverified → 补派 → 仍失败 的完整真实链路。
2. **AR-1b 产物可见 + 接受动作**：完成后一键打开/预览产物；把 Owner 的「接受」变成可记录动作（produced → checked → accepted 三分的产品化）。
3. **GS-0/AR-0 Owner 测试**：整理十分钟试用脚本交 Owner；这是唯一能给出 §28 式判定的事。
4. 假设账本产品化（「这些是你说的 / 这些是我替你定的」可见层）。
5. Pi worker runtime bakeoff（维持「不解决已证瓶颈」判断，除非瓶颈变化）。
- gated 真实 AR-0 测试已建立：`PROMPTER_AR0_REAL=1 node tests/next/ar0-real-run.mjs`（零失败；eval config 机制同既有 gated 测试）。
