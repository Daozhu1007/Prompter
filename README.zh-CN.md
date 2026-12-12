# Prompter

把一句需求整理成可评审的 Markdown 工单，在编码 Agent 动手前，先确认它理解了什么、准备怎么做、怎样算完成。

[English](README.md) · [安装](#安装) · [配置模型](#配置模型) · [工单格式](docs/WORK-ORDER-V2.md) · [发布说明](RELEASES.md)

> 给计费服务加个健康检查。数据库挂了，负载均衡器也得能探活。

这句话可以写成一条可验证的验收标准：**断开数据库后，GET /healthz 仍返回 200，并用请求测试覆盖这个场景。** 你可以先确认这个解释是否符合预期，再补充约束或把简报交给编码 Agent。默认流程到交接为止。

## 安装

使用 Windows PowerShell，准备好 Git 和 Node.js 22.19+。Prompter 通过子进程调用 [Pi](https://pi.dev)，当前启动器和 Pi 查找逻辑依赖 Windows 命令。

~~~powershell
npm install -g @earendil-works/pi-coding-agent@1.8.0
git clone https://github.com/Daozhu1007/Prompter.git
npm ci --prefix .\Prompter\tui
$prompter = (Resolve-Path .\Prompter\prompter.cmd).Path
~~~

在同一个窗口里切到**你信任的项目**，再启动 TUI。Prompter 会以 `--approve` 启动 Pi，信任项目本地资源。

~~~powershell
Set-Location C:\path\to\your-project
& $prompter
~~~

历史记录跟随当前目录。新开终端后，可以直接用完整路径调用启动器，也可以把克隆目录加入 PATH。

## 配置模型

输入 `/model`。已有模型时先选「添加模型」，再按服务商文档选择 Chat Completions、Responses 或 Anthropic Messages。

| 字段 | 填写方式 |
| --- | --- |
| Provider ID | 使用 OpenKodo 时可填 `openkodo`，自定义代理域名也能用。留空则从网址推断。 |
| Base URL | 粘贴服务商给出的 API 根地址。以 Chat Completions 为例，填类似 `https://gateway.example/v1` 的地址，省略末尾的 `/chat/completions`。 |
| API Key | 输入时隐藏。已有密钥时留空可沿用。 |
| 模型 ID | 使用服务商提供的完整 ID，保留命名空间。 |
| 显示名 | 可选，仅用于标识模型。 |

不同地址或协议请使用不同的 Provider ID。保存后重新打开 `/model` 可确认选中项。保存时不会联网验证密钥。

## 评审和交接

| 任务 | 操作 |
| --- | --- |
| 提交需求 | Enter 提交，Ctrl+J 换行，Esc 停止 |
| 检查结果 | F3 打开工单，F6 查看模型输出 |
| 调整计划 | F4 补充意见并重新编译，F5 查找历史记录 |
| 交给其他 Agent | F2 复制执行简报，F8 导出交接包 |
| 交给 ZCode | F7 复制 `/prompter <id>` |
| 查看帮助 | `/help` 查看命令，`/language` 切换中英文 |

使用 ZCode 时，把克隆目录下的 [plugins](plugins/) 添加为本地插件市场，从 **dev-prompter** 安装 **prompter**。在同一项目的计划模式里粘贴 F7 复制的命令，评审计划后再决定是否批准执行。

## 文件和隐私

- 工单保存在项目的 `.prompter/workorders/`。校验器会检查请求哈希、必要段落和锚点字符串，需求是否被准确理解仍需要人工判断。详见 [v2 暂定规范](docs/WORK-ORDER-V2.md)。
- 项目 `.prompter/` 下的 `requests/`、`runs/` 和 `logs/` 保存原始需求、证据和诊断信息。请求和相关上下文会发送给选定模型，分享交接包前请检查敏感内容。
- 偏好保存在 `~/.prompter/config.json`。**密钥以明文保存在 `~/.prompter/pi/agent/models.json`**，请勿分享该文件。

## 命令行

~~~powershell
& $prompter "加一个不依赖数据库的健康检查"
& $prompter --list
& $prompter -r
& $prompter --no-evidence --model "provider/model" "评审迁移计划"
& $prompter --help
~~~

实验选项 `--run` 会跳过审批，执行任务并评估结果。只做规划时请省略该选项。

## 开发

~~~powershell
cd tui
npm test
npm run typecheck
node test/app-smoke.ts
~~~

[终端界面](tui/src/ui/) · [Pi 通信](tui/src/engine.ts) · [校验器](tui/src/workorders.ts) · [Agent 提示词](agent/) · [MIT 许可](LICENSE)
