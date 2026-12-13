<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/prompter-dark.svg">
  <img src="docs/assets/prompter-light.svg" width="90" height="80" alt="Prompter">
</picture>

# Prompter

**只做规划，不做执行——把请求写成可评审的计划，然后停下。**

[English](README.md) · [简体中文](README.zh-CN.md)

[![ci](https://github.com/Daozhu1007/Prompter/actions/workflows/ci.yml/badge.svg)](https://github.com/Daozhu1007/Prompter/actions/workflows/ci.yml)

<sub>开发者预览 · Windows · Node.js 22.19+ · MIT</sub>

</div>

---

提示词是一条消息，工单是一份产物：内容寻址、可校验、可移植，并且在任何东西运行之前就能被评审。Prompter 把前者编译成后者，然后退到一边。

## 为什么需要 Prompter

- **要的是意图，不是复述。** 编译器把请求重写成一份计划：交付物、锚点、自包含的执行简报，以及可观察的完成标准。
- **先评审，再执行。** 产物是 Markdown 工单，人和计划模式 agent 都能读、能改。Prompter 自己不执行。
- **默认本地化。** 运行产物写在 `<工作区>/.prompter/`，provider key 只放在用户目录。安装目录和项目仓库都不会被写入。
- **不绑定 provider。** Chat Completions、Responses、Anthropic 兼容端点在一处配置。工单是纯 Markdown，任何计划模式 agent 都能消费。

## 工作方式

```text
┌──────────────┐    ┌──────────────────┐    ┌──────────────────┐    ┌───────────────────┐
│ 原始请求     │───▶│ 只读证据         │───▶│ 工单（计划初稿） │───▶│ 评审、批准、执行  │
└──────────────┘    └──────────────────┘    └──────────────────┘    └───────────────────┘
                      Prompter                Prompter                agent 计划模式
```

Prompter 是闭环的左半边：编译和校验。右半边是计划模式 agent——读工单、只读探索工作区、只问真正的缺口，最后交回可执行的计划。

## 终端界面

欢迎屏、计划卡、历史和查看器共用一套布局：一个 Logo、一个焦点，以及一行对应当前界面的快捷键。下面是文字渲染：

```text
        ████████▄
        ██  >_  ██   Prompter
        ████████▀     只做规划，不做执行
        ██

   ─ 输入请求 ─────────────────────────────────────────
   Enter 编译   Ctrl+J 换行   / 命令   F5 历史
```

## 快速开始

### 环境要求

- Windows 和 Node.js 22.19 或更新版本
- 一个 Chat Completions、Responses 或 Anthropic 兼容端点的 API key
- 可选：ZCode，用于计划模式交接

Pi 运行时已作为依赖随 Prompter 安装，不需要单独装。

### 安装

三选一。

**npm：**

```powershell
npm install -g prompter-tui
```

**不安装，直接运行：**

```powershell
npx prompter-tui
```

**安装脚本** —— 自包含地装到 `%LOCALAPPDATA%\Prompter` 并加入 PATH：

```powershell
irm https://raw.githubusercontent.com/Daozhu1007/Prompter/main/install.ps1 | iex
```

设置 `PROMPTER_REF` 可固定到某个 tag。重复执行即原地升级；历史记录和密钥分别在项目和 `~/.prompter` 里，不在安装目录。

**从源码：**

```powershell
git clone https://github.com/Daozhu1007/Prompter.git
npm install --prefix .\Prompter
```

### 在项目里运行

```powershell
# 已安装
prompter

# 从克隆目录
$prompter = (Resolve-Path .\Prompter\prompter.cmd).Path
Set-Location C:\path\to\your-project
& $prompter
```

启动目录决定项目的历史记录和工单位置。Pi 启动时带有 `--approve`，请只在信任的项目里运行。出问题时用 `prompter --doctor` 查看运行时、内置 Pi 路径和工作区路径。

### 配置模型

输入 `/model`。已有模型时，选择「添加模型」。按服务商文档选择 Chat Completions、Responses 或 Anthropic Messages，然后填入 API 根地址、密钥和完整模型 ID。

Provider ID 可以留空，由 Prompter 根据地址推断。给已有服务商添加模型时，密钥留空可沿用已保存的凭据。不同地址或协议请使用不同的 ID。

> **Provider 说明。** OpenKodo 使用 `openkodo` 作为 Provider ID，Base URL 填它的 API 根地址。其他网关同理：一个稳定的 ID、API 根地址和模型 ID。

### 编译一个请求

1. 输入「给 billing-service 加一个不访问数据库的健康检查端点 `/healthz`」，按 `Enter`。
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
| `PgUp` / `PgDn` / 滚轮 | 滚动终端输出和查看器 |

## 工单

下面是一份完整示例，改编自健康检查流程。评审时可以对照原始需求，检查路径、服务名和验收条件。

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
`prompter-manual` 是可选的，用于执行体不能运行的步骤。

锚点是谨慎改写时容易被软化的字符串：目标、标识符、host、文件名、路径、数字和字面参数。校验器检查每个锚点仍出现在正文里：

- `schema` 为 `prompter/wo/2`，且 `request_sha256` 与权威副本一致
- `run` 解析到工作区内的目录
- 每个锚点都出现在正文里，且必须是名词、标识符、host、文件名、路径或字面量——不能是动词短语
- 请求中的每个 host 或 URL 都出现在正文里
- `prompter-brief` 与 `prompter-done` 存在且非空
- 拒答、要求确认授权、建议咨询专业人士之类的措辞会被拒绝，除非该行明确否定

出现不等于保真：校验器能检查工单里有没有 `/healthz`，但处理请求时是否会访问数据库，仍需要评审实现方案。详见 [工单格式规范](docs/WORK-ORDER-V2.md)。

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

## 复用整套流程

Prompter 是计划层。如果需要计划模式背后的引擎行为，[ZCode Pandora](https://github.com/Daozhu1007/ZCode-Pandora) 会覆盖该引擎文件。它是可选项，和 Prompter 相互独立：两个项目都不依赖对方。

三条安装路径、各自的验收条件和已知缺口见[复用指南](docs/REUSE.zh-CN.md)。

## CLI

```text
prompter "请求"                  编译 → 工单 + 交接包
prompter --list                  列出本工作区的 run
prompter -r                      打开 TUI 历史
prompter --doctor                打印运行时、内置 Pi 和工作区路径
prompter --run "请求"            编译 → 干净执行器 → judge（实验）
prompter --root <dir> "请求"     编译到另一个工作区
prompter --model <id> "请求"     覆盖模型
prompter --no-evidence "请求"    跳过只读证据阶段
prompter --lang <auto|zh|en>     覆盖界面语言
prompter --help
```

退出码：`0` 成功，`2` 没有工单或校验失败，`3` 用法错误。

默认流程在生成工单后结束。实验参数 `--run` 会直接执行任务并评估结果，期间没有审批步骤。

## 设计原则

- **规划与执行分离。** Prompter 只产出产物，不运行它们。`--run` 是测试执行器和 judge 的实验入口，不是产品路径。
- **能确定性校验的，就确定性校验。** 哈希、路径、锚点、host 和必需的 fence 由机器检查；其余都是警告和评审问题。
- **不做隐藏路由。** Prompter 不监听消息、不安装 hook、不由插件改写提示词。你显式调用它。
- **一个工作区，一条历史。** run 只属于启动它的目录，规划一个项目不会串到另一个。

Prompter 不是沙箱、不是权限系统、也不是执行引擎。这些属于接收工单的 agent。

## 架构

| 路径 | 职责 |
| --- | --- |
| `tui/src/` | 终端应用、运行状态机、计划存储、交接包导出 |
| `tui/src/workorders.ts` | 工单解析、权威请求校验、格式校验 |
| `tui/src/engine.ts` | Pi 子进程传输（JSON 事件、取消） |
| `agent/` | 模型侧提示词：compiler、explorer、executor、judge |
| `plugins/prompter/` | ZCode 命令与 skill |
| `docs/` | 工单格式规范和品牌资源 |

TUI 外壳基于 [`@earendil-works/pi-tui`](https://www.npmjs.com/package/@earendil-works/pi-tui)
1.8.0。Pi 作为子进程 agent runtime 运行；状态机、存储、校验和界面由 Prompter 自己负责。

## 开发

```bash
npm install          # 装运行时依赖，并生成 tui/dist
cd tui
npm ci
npm test
npm run typecheck

# 会消耗 token 的模型端到端测试，需显式开启。
PROMPTER_E2E=1 node test/e2e-plan.ts
```

PowerShell 先设置变量：
`$env:PROMPTER_E2E=1; node test/e2e-plan.ts`。

## 状态

`v2.0.1` 是当前版本。工单格式为 `schema: prompter/wo/2`，目前是**暂定**契约：字段变更必须与编译器提示词、校验器和测试同一次提交。稳定面是产物布局、CLI 和计划模式交接。`v2.1` 之前仍可能有破坏性变更。

## 致谢

终端界面使用 [Pi](https://pi.dev) 的 `pi-tui`，工单交接支持 ZCode 计划模式。

## 许可证

MIT © 2026 Limitime。见 [LICENSE](LICENSE)。
