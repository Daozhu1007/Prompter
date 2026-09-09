# GLM Coding Plan 1113 Provider Error — Root-Cause Investigation

日期：2026-09-10 · 范围：root-cause 调查 · 结论：**配置层 endpoint/计费通道错误，非 Prompter 代码 bug，无 production code 变更**

**凭据处理声明**：全程未打印、未日志、未提交任何 API key。授权测试 key 仅暂存于仓库外的本地临时文件（probe 结束后已删除），所有报告与终端输出只出现前 4 / 后 4 字符指纹（`d2a0...H3YZ`、`882f...IJMG`）。

---

## 1. Executive Summary

Prompter UI 选择 `glm-5.3-flash` 后报 `provider_error`（"余额不足或无可用资源包, 请充值。"）。调查结论：

- 用户在 Prompter UI 中填入的 key（指纹 `d2a0...H3YZ`）**是一把有效的、额度可用的 GLM Coding Plan key**，且 **GLM-5.3 与 GLM-5.3-Flash 两个模型都有调用权限**。
- 失败原因是该 key 被发往了**普通 PAYG 通道** `https://open.bigmodel.cn/api/paas/v4`。Coding Plan 额度只存在于两个专用通道：Anthropic 协议 `https://open.bigmodel.cn/api/anthropic` 与 OpenAI 协议 `https://open.bigmodel.cn/api/coding/paas/v4`（官方文档明确）。
- 用同一把 key 做最小 probe：PAYG 通道返回 **HTTP 429 + code 1113「余额不足或无可用资源包,请充值。」**——与 UI 显示逐字一致；两个 Coding Plan 通道均 **HTTP 200**。
- `provider_error` 是 Prompter 的本地兜底分类码；中文文案是 BigModel 上游 `error.message` 的逐字透传。
- Root cause 落入决策树 **A（wrong endpoint / billing channel）**，表现为 UI 手填配置指向了 PAYG endpoint。Prompter 的 provider 解析代码无缺陷（baseURL 原样透传），因此**不修改 production code**，只报告正确配置。

## 2. Current Prompter Route（实际代码追踪）

Prompter 是 BYOK 架构：provider 配置存在浏览器 localStorage（key `intent-compiler.config.v1`，`src/lib/config.ts:5`），每次请求随 body 发给 `/api/llm`，由 `src/lib/llm/provider.ts` 的 `resolveModel()` 解析：

| UI 选择的 provider | adapter | baseURL 处理 | 出站 URL |
|---|---|---|---|
| `openai` | `@ai-sdk/openai` | 默认 `https://api.openai.com/v1`，可覆盖 | `${baseURL}/chat/completions` |
| `anthropic` | `@ai-sdk/anthropic` | `resolveAnthropicBaseURL()` 补 `/v1`（AUQ-3.2 修复，`provider.ts:33`） | `${baseURL}/messages`（`provider.ts:21` 注释、SDK `index.js:2709`） |
| `openai-compatible` | `@ai-sdk/openai-compatible` | **必填、原样透传、零改写**（`provider.ts:84-99`） | `${baseURL}/chat/completions` |

UI 的 provider 下拉只有 OpenAI / Anthropic / OpenAI-compatible / Mock 四项（`SettingsDialog.tsx:16-37`），**没有任何 BigModel/GLM 预设**——失败的那条 glm-5.3-flash 配置是手工填写的。

失败 route 的判定（消除法，证据见 §5）：OpenAI 形态 adapter（`openai` 或 `openai-compatible`）+ baseURL `https://open.bigmodel.cn/api/paas/v4` + model `glm-5.3-flash`。解析代码把 baseURL 原样拼成出站请求 `https://open.bigmodel.cn/api/paas/v4/chat/completions`。

> 局限说明：UI 配置存在浏览器 localStorage，Electron userData 的 leveldb 停在 Sep 6（过期），无法从磁盘直接恢复当时手填的 baseURL。该 route 是由「UI 错误文案与 A1 probe 逐字一致 + 解析代码确定性透传 + 其余全部通道 200」三者共同锁定的，不是猜测，但属于强证据推断而非直接抓包。

## 3. Known-working ZCode / AUQ Route（本机合法配置，脱敏）

来源：`~/.zcode/v2/config.json` → `builtin:bigmodel-coding-plan`（`coding-plan-cache.json` 状态 **available**）：

| 字段 | 值 |
|---|---|
| provider type / kind | anthropic 协议 |
| baseURL | `https://open.bigmodel.cn/api/anthropic` |
| model ids | `GLM-5.3`、`GLM-5.3-Flash` |
| apiKey | `[REDACTED]`，指纹 `882f...IJMG`（len 49） |

历史 live 证据：AUQ-3.2 以 `provider=anthropic, baseURL=https://open.bigmodel.cn/api/anthropic/v1, model=GLM-5.3` 跑通 **9/9**；AUQ-3.4 以同 route + `GLM-5.3-Flash` 跑通 A×3+B×3 全部 case（配置文件即仓库内 gitignore 的 `.live-config.tmp.json`，key 与 ZCode 同一把）。Probe B1（今日）再次确认该 route 存活：**200 "OK"**。

## 4. Endpoint / Protocol Diff

| | Prompter 失败 route（推断） | ZCode working route |
|---|---|---|
| 协议 | OpenAI Chat Completion | Anthropic Messages |
| 配置 baseURL | `https://open.bigmodel.cn/api/paas/v4` | `https://open.bigmodel.cn/api/anthropic` |
| 实际出站 | `…/api/paas/v4/chat/completions` | `…/api/anthropic/v1/messages` |
| 计费通道 | **普通 PAYG（无余额）** | **GLM Coding Plan（有额度）** |

官方 Coding Plan endpoint 表（docs.bigmodel.cn/cn/coding-plan/quick-start，原文引用）：

| 协议类型 | Base URL |
|---|---|
| Anthropic Message 协议 | `https://open.bigmodel.cn/api/anthropic` |
| OpenAI Chat Completion 协议 | `https://open.bigmodel.cn/api/coding/paas/v4` |
| OpenAI Response 协议 | `https://open.bigmodel.cn/api/v1` |

官方同时明确：「团队套餐 Key 与平台其他 API Key 不通用」——套餐 key 与 PAYG key 不互通额度，这正是 1113 的机制基础。注意 `…/api/paas/v4` **不在** Coding Plan 表内，它是 BigModel 普通 API 的默认 endpoint（普通 key 的文档/控制台默认给出这个地址，极易照抄）。

## 5. Direct Probe Results

方法：Node 脚本 5 个最小请求（prompt `"Reply with OK."`，`max_tokens 64`），授权 key 暂存仓库外临时文件（事后删除），输出全程脱敏。

| Probe | Endpoint | Key | Model | HTTP | 结果 |
|---|---|---|---|---|---|
| **A1**（Prompter 失败 route 形态） | `POST /api/paas/v4/chat/completions` | `d2a0...H3YZ` | `glm-5.3-flash` | **429** | `{"error":{"code":"1113","message":"余额不足或无可用资源包,请充值。"}}` |
| **A2** | `POST /api/coding/paas/v4/chat/completions` | `d2a0...H3YZ` | `glm-5.3-flash` | **200** | `choices[0]` 正常返回（thinking 内容被 64 token 截断，属预期） |
| **A3** | `POST /api/anthropic/v1/messages` | `d2a0...H3YZ` | `glm-5.3-flash` | **200** | anthropic 形态正常响应 |
| **A4** | `POST /api/anthropic/v1/messages` | `d2a0...H3YZ` | `GLM-5.3` | **200** | anthropic 形态正常响应 |
| **B1**（对照组：ZCode known-good route+key） | `POST /api/anthropic/v1/messages` | `882f...IJMG` | `GLM-5.3-Flash` | **200** | `"text":"OK"`，`stop_reason:end_turn` |

**解释（Critical Interpretation）**：A1=1113 而 A2/A3=200，正中「endpoint / billing-channel mismatch」判据——同一把 key、同一个模型，仅 endpoint 不同，结果一败一成。套餐本身有效（B1 对照 + A2-A4），非 subscription exhausted。

## 6. GLM-5.3 vs GLM-5.3-Flash（同 key、同 Coding Plan Anthropic endpoint）

| Model | 结果 |
|---|---|
| `GLM-5.3`（A4） | 200 ✅ |
| `GLM-5.3-Flash`（A3，小写） | 200 ✅ |
| `GLM-5.3-Flash`（B1，大写，另一把 plan key） | 200 ✅ |

这把 Coding Plan key **两个模型都能调**，大小写均可。→ 排除 model entitlement 问题（决策树 D）。

## 7. Upstream Error Evidence（provider_error 追踪）

完整链路（逐段代码核实）：

1. BigModel PAYG 网关返回 `HTTP 429`，body：`{"error":{"code":"1113","message":"余额不足或无可用资源包,请充值。"}}`（A1 实测原文）。
2. `@ai-sdk/openai-compatible` 错误提取即 `errorToMessage: (data) => data.error.message`（`node_modules/@ai-sdk/openai-compatible/dist/index.js:227`）→ `APICallError.message` = BigModel 的 message 字段原文。
3. `src/app/api/llm/route.ts:89`：未分类异常一律 `errorResponse(502, "provider_error", message, true)` —— **message 原样透传，`provider_error` 是 Prompter 本地生成的兜底分类码**（上游 1113 不会出现在 UI 的 code 里，只进了 server console log）。
4. `src/lib/llm/client.ts:32-38` 包成 `LlmError` → `src/components/ErrorView.tsx:24-26` 渲染 "Something went wrong" + message + `Code: provider_error`。

**结论**：UI 中「余额不足或无可用资源包, 请充值。」是 **BigModel 上游原始返回**（逐字透传）；`provider_error` 是 **Prompter 自己的分类**。保留字段：status `429`（客户端收到 502）、upstream code `1113`、error class `provider_error`、model `glm-5.3-flash`、resolved endpoint `…/api/paas/v4/chat/completions`。无任何凭据落盘。

## 8. Root Cause

**决策树判定：A — Wrong endpoint / billing channel**（表现为 UI 手填配置把 Coding Plan key 指向了 PAYG endpoint）。

逐一排除其余选项：

| 选项 | 证据 | 判定 |
|---|---|---|
| B. Wrong protocol adapter | 两种协议在 Coding Plan 通道上均 200（A2 OpenAI / A3 Anthropic），协议本身不挑 | 排除 |
| C. Wrong key type | 该 key 在两个 Coding Plan 通道 200 → 它**就是**有效的 Coding Plan key | 排除 |
| D. flash entitlement | 同 key flash 200（A3/A2），5.3 也 200（A4） | 排除 |
| E. Plan exhausted | B1（另一把同 plan key）+ A2-A4 今日全 200，`coding-plan-cache` 状态 available | 排除 |
| F. Prompter resolution bug | 解析代码对 baseURL 确定性透传、零改写；同一套代码 AUQ-3.2 9/9、AUQ-3.4 全通过；代码自 Sep 9 未变，不能昨日通今日错 | 排除 |

确定性说明：Prompter UI 当时手填的确切 baseURL 无法从磁盘恢复（见 §2 局限），但「UI 文案 = A1 上游 body 逐字一致」+「OpenAI 形态 adapter 的出站 URL 由 baseURL 唯一决定」+「其余所有候选 route 均 200」三条共同把失败 route 唯一锁定在 `…/api/paas/v4/chat/completions`。

## 9. Fix / Correct Configuration（无代码变更）

属配置问题，按约定**不改 production code**。正确配置二选一（key 换回 Coding Plan key `882f...` 或继续用 `d2a0...` 均可，两把都是有效 plan key）：

**方案 1（与 AUQ-3.2/3.4 已验证路径一致，推荐）**

```
provider: Anthropic
baseURL:  https://open.bigmodel.cn/api/anthropic    ← Prompter 自动补 /v1，填根路径即可
model:    GLM-5.3-Flash
apiKey:   （Coding Plan key）
```

**方案 2（OpenAI 协议走 Coding Plan 专用通道）**

```
provider: OpenAI-compatible
baseURL:  https://open.bigmodel.cn/api/coding/paas/v4    ← 注意是 coding/paas/v4，不是 paas/v4
model:    glm-5.3-flash
apiKey:   （Coding Plan key）
```

唯一红线：Coding Plan key 永远不要发往 `https://open.bigmodel.cn/api/paas/v4`（普通 PAYG 通道），必然 1113。

记录为后续可选项（本轮不做，避免顺手改功能）：Settings 里加 BigModel/GLM 预设、或对 1113 做定向错误提示（"Coding Plan key 请使用 coding 专用 endpoint"）。

## 10. Validation

无 production code 变更，故四项验证门（`tsc --noEmit` / `vitest run` / `npm run build` / `build:electron`）不适用。工作区仅新增本报告文件，未触碰 `src/`、`tests/`、AUQ policy/reducer/compiler、Anthropic baseURL normalization。

---

## CTO Brief

1. **Coding Plan 本身还有没有可用额度？** 有。`d2a0...H3YZ` 与 ZCode 的 `882f...IJMG` 两把 plan key 今日 probe 均 200，plan cache 状态 available。
2. **同一 key + glm-5.3-flash 在正确 Coding Plan endpoint 能否成功？** 能。`/api/coding/paas/v4` 与 `/api/anthropic/v1` 双通道均 200。
3. **Prompter 当前实际请求去了哪个 endpoint？** `https://open.bigmodel.cn/api/paas/v4/chat/completions`（普通 PAYG 通道）——由 UI 手填的 baseURL 经代码原样透传决定。
4. **1113 是 BigModel 原始错误还是 Prompter 生成的？** 错误文案是 BigModel 上游原始返回（`{"error":{"code":"1113",...}}` 逐字透传）；`provider_error` 这个分类码是 Prompter 本地生成的兜底值。
5. **Root Cause 是 endpoint、key、model entitlement，还是别的？** Endpoint / 计费通道错误（决策树 A）。key 有效且是 plan key，flash 无 entitlement 问题，Prompter 解析代码无 bug。
6. **是否需要修改 Prompter production code？** 不需要。按 §9 改 UI 配置即可；可选的预设/1113 定向提示已记录、未实施。
