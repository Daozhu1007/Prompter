# FORGE_STATE — Prompter-Forge 长程建造状态

> 每次会话开始时先读这个文件。宪法：`docs/PRODUCT_VISION.md`。
> 北极星：Human Want → Accepted Reality，中间可避免的人类认知管理越来越少。

## 当前位置（2026-09-18，会话 1 结束）

- 基线：GS-0 完成态（`aad4367`）→ 本会话交付 **AR-0：第一份经核验的现实**。
- 产品能力变化：委托循环新增 `workspace-write` 权限档——在 Owner 授权的单个文件夹里，执行者可以真的动手做出/修改东西；产品用机械探针回答「它真的能跑吗」；开始前基线被记录，「恢复到开始前的状态」一键可逆；探针失败 → 至多一次补派 → 诚实 `unverified`；管家循环把结果当证据（worker-done ≠ goal-done 不变）。
- greenfield 一句话直达：first-move 大脑获得 `delegateAuthority`，「帮我做一个 X（方向已定）」一轮直达写入委托。
- 验证：离线 **826 pass / 13 skip / 0 fail**（+27）；typecheck / next build / electron build 干净；desktop smoke **20 场景组零渲染错误**（含 AR-0 组，harness 直接断言磁盘文件现实与恢复）；**gated 真实运行零失败**（真实 glm-5.3-flash 一轮选中 build 委托；真实 OpenCode worker 写出可玩的贪吃蛇 index.html；身份传播核验通过；机械探针通过；管家在有真实产物的情况下仍诚实 park 并给出下一步；恢复后目录为空——全部有 provenance 与可查会话 `ses_f4b977dbdffesqpPQ5oFXvPYWd`）。报告：`docs/next/AR-0-FIRST-VERIFIED-REALITY-REPORT.md`。

## 下一阶段候选（按杠杆排序；动手前重跑愿景 §26 漂移检查）

1. **AR-1a：核验阶梯补全**——install 分支与真实失败构建 → `unverified` → 补派 → 仍失败的完整真实链路（test 分支已被 `PROMPTER_AR0_NPM_REAL=1` 真实验证：真实 worker 产出 package.json+测试，产品真实 `npm test` 1.3s 9 断言全过，outcome 诚实映射）。
2. **AR-1b：产物可见 + 接受动作**——完成后一键打开/预览产物；把 Owner 的「接受」变成可记录动作（produced → checked → accepted 的第三步落地）。
3. **GS-0/AR-0 Owner 测试**——整理十分钟试用脚本交 Owner；这是唯一能给出 §28 式判定的事。
4. **假设账本产品化**（愿景 §10）：「这些是你说的 / 这些是我替你定的 / 这些后来被你改过」的可见层。
5. Pi worker runtime bakeoff——维持「不解决已证瓶颈」判断，除非瓶颈变化。

## 边界（不因高效而越界）

- 不伪造任何测试/证据/真实运行；真实模型测试全部 env-gated，key 永不打印（本会话真实运行 key 走 `.live-config.tmp.json` → 产品内显式连接通道，报告与 provenance 均无 key）。
- 不做：多目标并行、后台自主、浏览器/OCR/computer-use、联网检索、公开发布。
- 破坏性操作只在产品自身记录的基线上执行；恢复语义有 HEAD-move 拒绝护栏。
