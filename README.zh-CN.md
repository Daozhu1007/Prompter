<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/prompter-dark.svg">
  <img src="docs/assets/prompter-light.svg" width="90" height="80" alt="Prompter">
</picture>

# Prompter

**把请求写成可评审的计划**

Prompter 在终端里生成 Markdown 工单。你可以逐条检查需求、修改方案，再把工单交给编码 Agent。

[English](README.md) · [简体中文](README.zh-CN.md) · [发布说明](RELEASES.md)

<sub>开发者预览 · Windows · Node.js 22.19+ · MIT</sub>

</div>

---

## 工作方式

```text
┌──────────────┐    ┌──────────────────┐    ┌──────────────────┐    ┌───────────────────┐
│ 原始请求     │───▶│ 只读证据         │───▶│ 工单（计划初稿） │───▶│ 评审、批准、执行  │
└──────────────┘    └──────────────────┘    └──────────────────┘    └───────────────────┘
                      Prompter                Prompter                agent 计划模式
```

Prompter 把原始请求、工作区证据和工单保存在项目的 `.prompter/` 目录。工单里有两段可以直接拿来用的内容：执行简报和验收标准。按 `F2` 复制简报，或用 [ZCode 插件](#zcode-插件)打开整份工单。

## 快速开始

### 从源码运行

需要 Windows、Git 和 Node.js 22.19+。Prompter 调用 [Pi](https://pi.dev) 运行模型。请在 PowerShell 中执行以下命令，把最后的项目路径换成你的项目目录。

```powershell
npm install -g @earendil-works/pi-coding-agent@1.8.0
git clone https://github.com/Daozhu1007/Prompter.git
npm ci --prefix .\Prompter\tui
$prompter = (Resolve-Path .\Prompter\prompter.cmd).Path

Set-Location C:\path\to\your-project
& $prompter
```

启动目录决定项目的历史记录和工单位置。Pi 启动时带有 `--approve`，请只在信任的项目里运行。把 Prompter 的克隆目录加入 PATH 后，就能直接使用下文的 `prompter` 命令。

### 配置模型

输入 `/model`。已有模型时，选择「添加模型」。按服务商文档选择 Chat Completions、Responses 或 Anthropic Messages。

使用 OpenKodo 时，Provider ID 填 `openkodo`，Base URL 粘贴服务商给出的 API 根地址，再输入密钥和完整模型 ID。显示名可以留空。即使用的是代理域名，模型也会列在 OpenKodo 下。

Provider ID 留空时会根据地址推断。给已有服务商添加模型时，密钥留空可沿用原值。不同地址或协议请使用不同的 ID。

### 编译一个请求

1. 输入需求，按 `Enter`。例如「给 billing-service 加一个不访问数据库的健康检查端点 `/healthz`」。
2. 在计划卡上按 `F3` 阅读[工单](#工单)。需要调整时按 `F4` 补充说明，重新编译。
3. 按 `F2` 复制执行简报。使用 ZCode 时，按 `F7` 复制 `/prompter <id>`，粘贴到同一项目的计划模式中。

## 键位

| 按键 | 作用 |
| --- | --- |
| `Enter` | 编译当前请求 |
| `Ctrl+J` | 插入换行 |
| `Esc` | 中断当前编译，或返回上一层 |
| `F2` | 复制执行简报 |
| `F3` | 打开工单 |
| `F4` | 带补充说明重编译 |
| `F5` | 运行历史 |
| `F6` | 展开模型原始输出 |
| `F7` | 复制 `/prompter <id>` |
| `F8` | 导出交接包 |
| `Ctrl+C` | 复制当前选区；没有选区时清空编辑器或退出 |
| `PgUp` / `PgDn` / 滚轮 | 滚动 transcript 和查看器 |

## 工单

下面节选了健康检查工单的主要字段。评审时可以对照原始需求，检查路径、服务名和验收条件。

````markdown
---
schema: prompter/wo/2
request_sha256: 9f2c…c41a
run: .prompter/runs/20261212-2310-ab12
language: zh
title: 为 billing-service 增加健康检查端点
anchors:
  - /healthz
  - billing-service
deliverables:
  - GET /healthz 返回 200 和 {"status":"ok"}
---

# 为 billing-service 增加健康检查端点

## 背景

负载均衡器需要一个不访问数据库的存活探针。

## 方法

在现有路由旁新增 handler，注册在鉴权中间件之前，并补一个请求测试。

## 执行简报（§5）

```prompter-brief
在 billing-service 中实现 GET /healthz...
```

## 用户自行执行

```prompter-manual
评审后应用生产环境的 manifest 变更...
```

## 完成标准

```prompter-done
测试套件和本地运行中，`GET /healthz` 都返回 200 和 {"status":"ok"}...
```
````

请求原文的权威副本在 `.prompter/requests/request-<sha8>.txt`。
`runs/<id>/request.txt` 是宿主管理的工作副本，哈希校验从不信任它。

校验器只做能确定性判断的检查：

- `schema` 为 `prompter/wo/2`，且 `request_sha256` 与权威副本一致
- `run` 解析到工作区内的目录
- 每个锚点都出现在正文里，且必须是名词、标识符、host、文件名、路径或字面量——不能是动词短语
- 请求中的每个 host 或 URL 都出现在正文里
- `prompter-brief` 与 `prompter-done` 存在且非空
- 拒答、要求确认授权、建议咨询专业人士之类的措辞会被拒绝，除非该行明确否定

例如，校验器能检查工单里有没有 `/healthz`。至于处理请求时是否会访问数据库，还需要评审实现方案。详见 [工单格式规范](docs/WORK-ORDER-V2.md)。

## 工作区

一次运行产生的所有内容都留在当前项目内：

```text
<项目>/.prompter/
  .gitignore                  # 内容为 "*"
  config.json                 # 可选的本地覆盖
  runs/<runId>/
    request.txt               # 工作副本，宿主管理
    meta.json
    evidence.md
    handoff/
  workorders/WO-<id>.md
  requests/request-<sha8>.txt # 权威请求字节
  logs/
```

新产物不会写进安装目录。安装目录只放 Prompter 自身：`agent/` 下的提示词、`tui/` 下的源码、`plugins/` 下的插件。v2 之前留在那里的 run 只作为只读历史保留。

## 配置

| 路径 | 内容 |
| --- | --- |
| `~/.prompter/config.json` | 选中的 provider/model、语言、证据策略 |
| `~/.prompter/pi/agent/models.json` | providers 与 models，API key 内联其中 |
| `~/.prompter/drafts/` | 未提交的编辑器草稿 |

API Key 以明文保存在用户目录，请勿分享 `models.json`。请求和相关上下文会发送给选定的模型。

## ZCode 插件

在 ZCode 的插件市场中添加本地目录 [plugins/](plugins/)，从 **dev-prompter** 安装 **prompter**。安装后，在计划模式中运行 `/prompter <id>` 加载工单。插件只在显式调用时运行。

## CLI

```text
prompter "请求"                  编译 → 工单 + 交接包
prompter --list                  列出本工作区的 run
prompter -r                      打开 TUI 历史
prompter --run "请求"            编译 → 干净执行器 → judge（实验）
prompter --root <dir> "请求"     编译到另一个工作区
prompter --model <id> "请求"     覆盖模型
prompter --no-evidence "请求"    跳过只读证据阶段
prompter --lang <auto|zh|en>     覆盖界面语言
prompter --help
```

退出码：`0` 成功，`2` 没有工单或校验失败，`3` 用法错误。

默认流程在生成工单后结束。实验参数 `--run` 会直接执行任务并评估结果，期间没有审批步骤。

## 架构

| 路径 | 职责 |
| --- | --- |
| `tui/src/` | 终端应用、运行状态机、计划存储、交接包导出 |
| `tui/src/workorders.ts` | 工单解析、权威请求校验、格式校验 |
| `tui/src/engine.ts` | Pi 子进程传输（JSON 事件、取消） |
| `agent/` | 模型侧提示词：compiler、explorer、executor、judge |
| `plugins/prompter/` | ZCode 命令与 skill |
| `docs/` | 工单格式规范和 Logo |

TUI 外壳基于 [`@earendil-works/pi-tui`](https://www.npmjs.com/package/@earendil-works/pi-tui)
1.8.0。Pi 作为子进程 agent runtime 运行；状态机、存储、校验和界面由 Prompter 自己负责。

## 开发

```bash
cd tui
npm ci
npm test
npm run typecheck

# 会消耗 token 的模型端到端测试，需显式开启。
PROMPTER_E2E=1 node test/e2e-plan.ts
```

PowerShell 先设置变量：
`$env:PROMPTER_E2E=1; node test/e2e-plan.ts`。

## 致谢

终端界面使用 [Pi](https://pi.dev) 的 `pi-tui`，工单交接支持 ZCode 计划模式。

## 许可证

MIT © 2026 Limitime。见 [LICENSE](LICENSE)。
