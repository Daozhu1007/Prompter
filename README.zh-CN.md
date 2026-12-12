<div align="center">

# Prompter

**只做规划，不做执行。**

Prompter 把原始请求编译成一份可评审的工单，然后停下。
评审、批准和执行交给 agent 的计划模式。

[English](README.md) · [简体中文](README.zh-CN.md)

<sub>开发者预览 · Node.js 22.19+ · Windows / macOS / Linux</sub>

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

## 快速开始

### 环境要求

- Node.js 22.19 或更新版本
- 一个 Chat Completions、Responses 或 Anthropic 兼容端点的 API key
- 可选：ZCode，用于计划模式交接

### 从源码运行

Windows：

```powershell
git clone https://github.com/Daozhu1007/Prompter.git
cd Prompter
.\prompter.cmd
```

macOS / Linux：

```bash
git clone https://github.com/Daozhu1007/Prompter.git
cd Prompter
node tui/src/main.ts
```

第一次启动会引导选择 provider、Base URL、Key 和模型。配置写入
`~/.prompter/`（Windows 为 `%USERPROFILE%\.prompter\`），不会进仓库。

### 编译一个请求

1. `cd` 到要规划的项目，运行 `prompter`。
2. 输入请求，`Enter` 编译。
3. 评审计划卡：`F3` 打开工单，`F2` 复制执行简报，`F7` 复制 `/prompter <id>`。
4. 把 `/prompter <id>` 粘进同一工作区的 ZCode 计划模式。
5. 在那里批准计划。执行始终在 Prompter 之外。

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

工单是一份计划初稿，不是一张填好的表。它携带请求哈希、一组评审时不能被软化掉的锚点、执行简报、可选的用户自执行段落，以及证明完成的证据。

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

出现不等于保真。锚点检查只证明字符串还在，不证明计划忠实于原意；那仍然是评审的判断。完整契约（暂定）见
[`docs/WORK-ORDER-V2.md`](docs/WORK-ORDER-V2.md)。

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

Key 只放在用户目录，位于所有项目之外。Prompter 不声称在 Windows 上设置 POSIX 权限；请用普通用户账户控制保护该目录。

## ZCode 插件

`plugins/` 是一个本地插件市场。在 ZCode 中：**插件市场 → 添加插件市场 →
`D:\Code\Prompter\plugins` → 个人 → dev-prompter → 安装 `prompter`**。

插件只带命令和 skill：没有 hook，没有 `!!` 快捷方式，也不会自动匹配普通消息。安装后，在计划模式里用 `/prompter` 把编译好的工单作为计划初稿加载。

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
| `docs/` | 契约、工单规范、TUI 线框图、研究笔记 |

TUI 外壳基于 [`@earendil-works/pi-tui`](https://www.npmjs.com/package/@earendil-works/pi-tui)
1.8.0。Pi 作为子进程 agent runtime 运行；状态机、存储、校验和界面由 Prompter 自己负责。

## 开发

```bash
cd tui
npm install
npm test                # 51 个测试
npm run typecheck

# 会消耗 token 的模型端到端测试，需显式开启。
PROMPTER_E2E=1 node test/e2e-plan.ts
```

PowerShell 先设置变量：
`$env:PROMPTER_E2E=1; node test/e2e-plan.ts`。

## 状态

`v2.0.0` 是 TUI 与工作区模型的重写。工单格式为 `schema: prompter/wo/2`，目前是**暂定**契约：字段变更必须与编译器提示词、校验器和测试同一次提交。稳定面是产物布局、CLI 和计划模式交接。`v2.1` 之前仍可能有破坏性变更。

## 致谢

Prompter 的终端运行时建立在 [Pi](https://pi.dev) 与 `pi-tui` 之上，闭环的评审执行半边来自 ZCode 计划模式。工单格式的约束方式来自塑造编译器提示词的那份计划模式契约。

## 许可证

MIT © 2026 Limitime。见 [LICENSE](LICENSE)。
