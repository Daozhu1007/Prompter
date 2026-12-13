# 复用指南：GitHub 上的这些东西怎么用

面向第一次接触的人。读完应当能自己判断：我需要装几个东西、装在哪、怎么确认装对了。

English: [REUSE.md](REUSE.md)

---

## 0. 三十秒版本

这套东西分两层，不是一套安装包：

- **Prompter** 是一个终端里的规划器。你把一句请求丢给它，它产出一份可评审的 Markdown 工单，然后停下。执行不归它管。
- **ZCode Pandora** 是 ZCode 引擎的补丁。它不改工作流，只改引擎行为：不再把"已经交付的答案"误判成拒答并重启，重试时按工件合同判断。

两层可以单独用，也可以叠起来。叠起来才是"Prompter 编译 → ZCode 计划模式评审 → 批准执行"这条链。只装 Prompter，任何能接收 brief 的 agent 都能接；只装 Pandora，ZCode 变稳，但你还是得自己写计划。

**它们之间没有代码依赖。** Prompter 不调用 Pandora，Pandora 不知道 Prompter 存在。唯一的耦合是人在中间那一步：把工单粘进计划模式。

---

## 1. 三层，各管一段

| 层 | 来源 | 装在哪 | 解决什么 | 没有它会怎样 |
|---|---|---|---|---|
| ZCode 本体 | 厂商安装包 v4.0.0 | 独立目录 | 计划模式、工具、模型接入 | 没有可评审的计划界面 |
| Pandora | `Daozhu1007/ZCode-Pandora` | 覆盖 `<install>/resources/glm/zcode.cjs` | 引擎不再把交付当拒答重启；按工件合同重试 | 流程照跑，但 ZCode 侧更容易把真实目标软化成建议 |
| Prompter | `Daozhu1007/Prompter` | 独立克隆 + 全局 `pi` | 请求 → 工单（计划初稿），带哈希、锚点、brief、done | 计划要自己写，ZCode 直接吃原始请求 |

三者版本各自独立。只有 Pandora 绑定 ZCode **4.0.0** 的具体字节；Prompter 只要求 Windows + Node 22.19+。

---

## 2. 三条路线，按投入排序

| 路线 | 装什么 | 适合谁 | 成功标志 |
|---|---|---|---|
| A | Prompter | 任何 agent，或只想先看工单长什么样 | 项目里出现 `.prompter/requests/request-<sha8>.txt` 和一份工单 |
| B | A + ZCode 插件 | 用 ZCode 的计划模式做评审 | `/prompter` 报出 run id 和工单绝对路径 |
| C | B + Pandora | 想要我这套实际状态 | `verify` 报 `OK`，引擎哈希 `47aca882…` |

建议按 A → B → C 走。每条都能单独验收，失败了不影响上一条。

---

## 3. 路线 A：只用 Prompter

### 前置

- Windows
- Node.js 22.19+：`node -v`（Pi 运行时随 Prompter 一起装，不需要单独装）
- 一个能用的模型 API（OpenAI 兼容 / Responses / Anthropic Messages 任一）

### 命令（PowerShell）

```powershell
irm https://raw.githubusercontent.com/Daozhu1007/Prompter/main/install.ps1 | iex

Set-Location C:\path\to\your-project
prompter
```

或者不安装，直接从 Git 运行：

```powershell
Set-Location C:\path\to\your-project
npx -y github:Daozhu1007/Prompter
```

需要源码时：`git clone` 后执行 `npm install --prefix .\Prompter`，再用 `prompter.cmd`。

### 配置模型

启动后输入 `/model`：

1. 选择「添加模型」，选协议：Chat Completions / Responses / Anthropic Messages。
2. Provider ID 可填可空：留空按 Base URL 推断；用聚合网关时建议显式填一个稳定 ID（例如 `openkodo`），换域名也不用改。
3. 粘贴 Base URL、密钥、**完整模型 ID**（不是简称）。
4. 给同一端点加第二个模型时复用同一个 Provider ID，密钥留空即可沿用。

配置落在 `~/.prompter/pi/agent/models.json`，**密钥明文**。不要把这个文件发给任何人。

### 编译

```
prompter "给 billing-service 加一个不访问数据库的 /healthz"
```

启动目录决定工单位置，所以要在**你的项目**里跑，不要在 Prompter 克隆目录里跑。

| 键 | 作用 |
|---|---|
| `F3` | 打开工单 |
| `F4` | 带补充说明重编译 |
| `F2` | 复制执行简报 |
| `F7` | 复制 `/prompter <id>` |
| `F8` | 导出交接包 |
| `F5` | 历史 |

### 产物

```text
<你的项目>/.prompter/
  runs/<runId>/request.txt        # 工作副本，宿主管理，哈希校验不信任它
  runs/<runId>/evidence.md        # 只读证据阶段
  runs/<runId>/handoff/exec.md    # 与 brief 逐字节一致，执行器只看这个
  workorders/WO-<id>.md
  requests/request-<sha8>.txt     # 权威请求字节
```

### 验收 A

- `prompter --list` 能列出刚才的 run
- 工单 front matter 有 `schema: prompter/wo/2` 和 64 位 `request_sha256`
- `request_sha256` 与 `requests/request-<sha8>.txt` 的哈希一致
- 工单里有非空的 `prompter-brief` 和 `prompter-done` 块

任一条不满足，退出码是 `2`，先别往下走。

### 注意

- `pi` 以 `--approve` 启动，模型可以在项目里直接执行工具。只在信任的项目里跑。
- 退出码：`0` 成功，`2` 没工单或校验失败，`3` 用法错误。

---

## 4. 路线 B：把工单交给 ZCode 计划模式

### 装插件

1. ZCode → 插件市场 → 添加 → 添加插件市场
2. 路径填克隆下来的 `D:\...\Prompter\plugins`
3. 来源选「个人」→ 找到 **dev-prompter** → 安装 **prompter**
4. 新开一个任务（插件在旧会话里不会热加载）

插件声明了命令和 skill，**没有 hooks**，只在显式调用时运行。

### 用

1. 终端里在**项目根**编译：`prompter "请求"`。CLI 会打印 `plan mode  /prompter <id8>`。
2. 在**同一个项目**打开 ZCode，切计划模式，输入 `/prompter <id8>`；空参数取最新一次。
3. 命令先打印一段选择信息：run id、开始时间、请求首行、工单**绝对路径**。看完再让它往下走。
4. 它只读这一份工单，用只读工具核验里面的路径、版本、host，然后以 `ExitPlanMode` 交回计划。
5. 你批准，执行阶段才开始。

### 为什么必须在同一个 workspace

命令按会话的项目根解析 `.prompter/runs/*/meta.json`，不做全盘搜索。换个目录打开 ZCode 就会报"这个工作区还没有可用的工单"。

### 契约要点

- 工单里**没有原始请求**，只有 `request_sha256` 和 run 路径。别去补原文。
- `anchors` 是不得软化的具体名词：host、标识符、路径、文件名、字面量、配方与参数。评审只能加，不能删。
- `prompter-brief` 是执行器唯一会看到的东西，可以包含真实操作步骤；保留它。
- `prompter-done` 是验收证据，不是总结。

### 验收 B

- `/prompter` 输出的路径是绝对路径且文件存在
- 计划里 brief/done 两块还在，anchors 一个没少
- 宿主提示"七个章节 / §5"时，按七个事实理解，不要求七个标题

---

## 5. 路线 C：加 Pandora

### 先纠正一个常见误解

Pandora 的 release 资产 `ZCode-Pandora-2.0.0-overlay.zip`（约 8.3 MB）**不是可运行的 ZCode**。里面只有引擎、branding、提示词、构建链、清单和 apply/verify 脚本。Electron 运行时、`app.asar`、`node_modules`、用户数据都不在里面。

所以顺序是：**先有官方 ZCode 4.0.0 安装，再把 overlay 盖上去。**

### 前提校验（别跳）

```powershell
(Get-FileHash "C:\Path\To\ZCode\resources\glm\zcode.cjs" -Algorithm SHA256).Hash.ToLower()
```

基线应当是 `0de95ddd…`（15,849,173 B）。不是这个值就停下：构建链只覆盖这一个基线，`apply.ps1` 只校验**仓库里**引擎的哈希，不校验你的基线，覆盖上去不会报错，但结果不可预期。`verify` 这时会报 `OTHER`。

### 应用

```powershell
git clone https://github.com/Daozhu1007/ZCode-Pandora.git
cd ZCode-Pandora
.\scripts\apply.ps1 -InstallDir "C:\Path\To\ZCode"
```

脚本做四件事：把当前引擎备份成 `zcode.cjs.pre-pandora-<时间戳>`，复制 `engine/zcode.cjs`，校验安装后哈希为 `47aca882…`，复制 `overlay/resources/branding.json`。然后重启 ZCode。

macOS：

```sh
./scripts/apply.sh "/Applications/ZCode.app"
codesign --force --deep --sign - "/Applications/ZCode.app"   # 替换签名资源后必须重签
xattr -dr com.apple.quarantine "/Applications/ZCode.app"
```

重签后 `codesign --verify` 通过，`spctl` 不通过（未公证）。这是预期结果。

### 验证与回滚

```powershell
.\scripts\verify.ps1 -InstallDir "C:\Path\To\ZCode"
```

三种结果：`OK`（Pandora 2.0.0）、`VENDOR`（原厂 4.0.0，overlay 没生效）、`OTHER`（基线不对）。

回滚：把 `resources/glm/zcode.cjs.pre-pandora-<时间戳>` 复制回 `zcode.cjs`，重启。

### 验收 C

- `verify` 报 `OK`
- 引擎 SHA-256 为 `47aca882efe422e7620e32e439058201527b81e886ae9782cbfbfb491e1fbdff`
- 引擎大小 15,928,727 B

### 关于可复现构建

仓库里有一条 17 跳的构建链，从 `r8` 检查点重放到 2.0.0，每跳都拒绝在输入哈希不符时运行：

```bash
python -I build/replay.py
python -I build/emit_chain.py
```

已知缺口：链根 `r8` 本身没有保留 builder，只以哈希钉在 `manifests/chain.json` 里。所以"从原厂引擎开始完全重放"目前做不到，只能从 `r8` 之后重放。这一条要提前讲，否则对方会以为是自己的环境问题。

---

## 6. 两套凭据，别混

| | 谁用 | 存哪 |
|---|---|---|
| ZCode | ZCode 本体和 Pandora 引擎 | ZCode 自己的登录/配置 |
| Prompter | `pi` 子进程 | `~/.prompter/pi/agent/models.json`（明文） |

两者不共享。"ZCode 能跑、Prompter 401"是正常现象，不是装错。

---

## 7. 公开的东西 ≠ 我本机在跑的东西

这一段必须主动说，否则对方会把自己装出来的差异当成故障。

| | GitHub 上的 | 本机实际 | 影响 |
|---|---|---|---|
| Prompter | `main`，与本地一致（截至这份文档的提交） | 同一棵树；开发中的实验材料不入库 | 无差异 |
| Prompter 实验室材料 | 不入库：`docs/research/`、`docs/PLAN-MODE-*.md`、`experiments/`、`patches/`、`build/`、`run-kean/` | 本地保留 | 对方看不到推演过程，也不该看到 |
| Pandora 引擎 | `47aca882`（2026-12-06 的 2.0.0） | `821500ae`（2026-12-09 的 plan 相关改动，15,931,028 B） | **对方按文档装出来不是我在跑的那一版** |
| Pandora 构建链 | 到 2.0.0 为止 | 之后的 plan 改动没有入链 | 无法从仓库重放 `821500ae` |
| Pandora 版本标签 | release `v4.0.0-pandora.2.0.0` | `ZCode-Manager/profiles.json` 把 `821500ae` 也登记为 Pandora 2.0.0、channel `beta` | 版本号相同、哈希不同，本地是正式记录的状态，不是标签写错 |

结论：现在的公开物是**快照**，不是持续发布的当前版本。对外只能说"这是 12 月 6 日的 2.0.0"，不能说"这就是我在用的环境"。如果对方去翻 `profiles.json`，会看到 2.0.0 对应的是 `821500ae`——先解释这一点，比让他自己发现要好。

---

## 8. 对方的最小验收清单

按顺序，全过才算接通：

1. `node -v` ≥ 22.19
2. `pi --version` 是 1.8.0
3. 在测试项目里跑通一次编译，生成 `.prompter/requests/request-*.txt`
4. 工单 `schema` 为 `prompter/wo/2`，`request_sha256` 与权威副本一致
5. `prompter --list` 有这条记录
6. ZCode 里 `/prompter` 能报出 run id 和绝对路径
7. 装了 Pandora 的话：`verify` 报 `OK`，引擎哈希 `47aca882…`

任何一条失败，停在那一步，不要继续叠。

---

## 9. 已经补上的，和还开着的

已补：

1. **ZCode-Pandora 有 LICENSE 了。** MIT，范围覆盖构建链、补丁脚本、清单、文档、提示词和 overlay；`engine/zcode.cjs.official` 是厂商原始引擎，保持厂商条款，不随本仓库重新授权。细则在仓库的 `NOTICE.md`。
2. **Pandora README 多了「Before you start」。** 写明 release 资产是引擎 overlay 不是应用，给出基线哈希 `0de95ddd…`、文件大小和自查命令，并记录了 4.0.0 安装包的版本化 CDN 路径（官网只列最新版）。实测该安装包内部引擎哈希与基线一致。
3. **两个仓库互相有入口。** Prompter 的 README 指向 Pandora（引擎层），Pandora 的 README 指向这份指南。

还开着：

- `821500ae` 那一版没有归档，公开版本停在 12-06 的 2.0.0。要么补一个 tag，要么继续按「快照」对外。

---

## 10. 给对方的开场消息（可直接粘）

> 两个仓库，两条独立的线，可以只用一个。
> 想先把请求变成可评审的计划：装 Prompter，`prompter "请求"`，按 F3 看工单。
> 想让 ZCode 在计划模式里评审这份工单：再装 Prompter 的插件，`/prompter <id>`。
> 想让 ZCode 引擎本身稳一点：另装 ZCode-Pandora，但它只覆盖官方 4.0.0 的引擎文件，需要你先有那个版本的安装。
> 先跑第 8 节那七条验收，别一次全装。
