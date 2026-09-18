# FORGE_STATE — Prompter-Forge 长程建造状态

> 每次会话开始时先读这个文件。宪法：`docs/PRODUCT_VISION.md`。
> 北极星：Human Want → Accepted Reality，中间可避免的人类认知管理越来越少。

## 当前位置（2026-09-19，会话 2 结束）

- 基线：AR-0 完成态（`735fac2`）→ 本会话交付 **AR-1b：产物可见 + 接受动作**——北极星箭头（Want → **Accepted** Reality）的最后一环第一次落进产品。
- 产品能力变化：
  - 委托完成后，执行卡片可以直接**打开产物**（机械选出的入口文件，如 index.html）和**打开文件夹**；UI → IPC → shell 全链路真实接线，路径由主进程解析与校验。
  - 新增**接受动作**：「我看过产物，就用这个」。这是产品里唯一被记录的「accepted」——`checked`（机械核验通过）被诚实更名为产品的判定；`accepted` 只属于 Owner（§14 produced → checked → accepted 三分第一次完整落地）。接受落 provenance（`acceptance.at`）与持久任务，重启后保留。
  - 管家循环新增 `owner_acceptance` 结果：真实管家把它当作 complete 的最强依据（completionNote 写明「用户接受的版本」）；机械核验通过不再自动完成目标——管家 park 并把产物交给 Owner 亲眼看。
  - 诚实性修复：AR-0 旧记录里机械意义的 `accepted` 恢复时改写为 `checked`；接受后管家调用瞬时失败会自动重投一次（§15 触发永不静默丢弃），仍失败才显示诚实的重试提示。
- 验证：离线 **830 pass / 14 skip / 0 fail**；typecheck / next build / electron build 干净；desktop smoke **20 场景组零渲染错误**（AR-0 组改为新语义：park → 打开产物（stub shell 断言路径）→ 接受 → 目标完成 → 恢复归零）；**gated 真实运行零失败**（真实 glm-5.3-flash 一轮直达写入委托；真实 OpenCode worker 写出 index.html；身份核验通过；机械探针通过；管家 park 并明说「能不能玩只有你亲眼试才算数」；harness 点击接受后**真实管家 complete**「你看过也玩过了，明确说可以——那就成了」；恢复后目录为空；接受落 provenance；key 无泄漏。会话 `ses_f49fec589ffe6395O1hs5iZtyA`）。
- 本会话实现中发现并修复（无静默）：
  1. harness 判定谓词写错：等 goal 记录的 `updatedAt` 前移，但 store 的决策只推进 moveLog 的 `at`——顺带修复 store 缺陷：`updatedAt` 现在在每次 flush 时真实推进（此前只在 begin 时写，之后永远不变）。
  2. 首次真实运行暴露：接受后真实管家调用失败一次会让目标悬在 progressing——加入接受结果的一次自动重投。

## 下一阶段候选（按杠杆排序；动手前重跑愿景 §26 漂移检查）

1. **AR-1a：核验阶梯补全**——install 分支与真实失败构建 → `unverified` → 补派 → 仍失败的完整真实链路（test 分支已真实验证）。
2. **GS-0/AR-0/AR-1b Owner 测试**——十分钟试用脚本交 Owner；这是唯一能给出 §28 式判定的事。
3. **委托工作区接入材料通道**——真实运行暴露的结构缺口：管家想只读查看刚产出的源码，但委托工作区不在材料通道里，护栏只能改写为向用户要材料。把授权过的工作区作为材料 scope 接入 inspect_material。
4. 假设账本产品化（「这些是你说的 / 这些是我替你定的」可见层）。
5. Pi worker runtime bakeoff——维持「不解决已证瓶颈」判断，除非瓶颈变化。

## 边界（不因高效而越界）

- 不伪造任何测试/证据/真实运行；真实模型测试全部 env-gated，key 永不打印。
- 不做：多目标并行、后台自主、浏览器/OCR/computer-use、联网检索、公开发布。
- 破坏性操作只在产品自身记录的基线上执行；恢复语义有 HEAD-move 拒绝护栏。
