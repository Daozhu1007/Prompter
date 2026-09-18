# NEXT — 当前正事的执行序

## AR-1b：产物可见 + 接受动作 —— ✅ 会话 2 交付（2026-09-19）

验证记录见 `FORGE_STATE.md`、`FORGE_LOG.md` 会话 2 段；gated 真实运行 `PROMPTER_AR0_REAL=1 node tests/next/ar0-real-run.mjs` 零失败（真实大脑 → 真实 worker → 探针 → 管家 park → Owner 接受 → 真实管家 complete → 恢复归零）。

## 之后的候选（按杠杆排序，做之前重跑 §26 漂移检查）

1. **GS-0/AR-0/AR-1b Owner 测试**：整理十分钟试用脚本交 Owner；这是唯一能给出 §28 式判定的事。
2. **AR-1a 真实核验阶梯升级**：install 分支 + 真实失败构建走 unverified → 补派 → 仍失败 的完整真实链路。
3. **委托工作区接入材料通道**：真实运行暴露——管家想只读查看刚产出的源码，但委托工作区不在材料通道，护栏只能改写为向用户要材料。
4. 假设账本产品化（「这些是你说的 / 这些是我替你定的」可见层）。
5. Pi worker runtime bakeoff（维持「不解决已证瓶颈」判断，除非瓶颈变化）。

gated 真实测试入口：
- `PROMPTER_AR0_REAL=1 node tests/next/ar0-real-run.mjs`（完整真实链路，含接受动作）
- `PROMPTER_AR0_NPM_REAL=1 node tests/next/ar0-npm-real.test.ts` 之外的 npm 阶梯真实测试见 tests/next
