# RF-2 Product Movies

Prompter Re-Founding · Round RF-2 · 2026-09-14
Nine cuts: three scenarios × three interaction cuts. Each cut is a chronological simulation of a real person's first session — actual words, actual screens, actual waiting. Behavior descriptions only: no architecture, no UI design system, no feature roadmap (RF-2 §19–21). All UI copy is written in Chinese (the founding user's language) with an English gloss in italics. Cuts are labeled neutrally; none is endorsed.

---

## 1. Purpose

RF-1 concluded **B — PROMISING BUT CONCENTRATED** and sharpened the product reading to *a fair witness with hands*. That is still philosophy. RF-2 exists to convert it into **interaction truth**: what literally happens in the first five minutes — what the person says, what Prompter inspects, what appears on screen, what Prompter refuses to ask, what the human must decide, what gets verified, and why the person wants to continue.

The Owner and CTO should be able to judge two things from this document alone:

> **“Would a normal person actually enjoy using this product?”**
> **“Does the same product identity survive across meaningfully different real-world tasks?”**

---

## 2. Constraints inherited from RF-1

Every cut below was written under these constraints. They are commitments, not aspirations.

1. **Inspect before ask** — the session starts with Prompter looking at the user's material, never interrogating the user. Clarification defaults to zero (anti-scenario #8; AUQ-3.3 evidence that extra asks ratify defaults).
2. **Preview before act** — every write/send/delete arrives as a concrete diff with the user's hand on the trigger.
3. **Honesty as output** — unreadable files, unverified claims, and “I don't know yet” are reported, never laundered into confidence.
4. **Route, never dead-end** — when Prompter cannot finish, it produces the shortest responsible continuation (a package for a human, a precise task, a preserved stopping point).
5. **The user keeps the decisions that are theirs** — money, memories, authorship, acceptance, escalation.
6. **Anti-scenario #1 is the standing bar** — every moment must beat the raw chatbot on the same input, or it should not exist (Astra probe: 17.6 s direct vs 342.8 s through the old product).
7. **No ambient assistance** — Prompter exists on screen because the person pulled it into a task (anti-scenario #7).
8. **Legacy comparison is owed fairness** — the old artifact-handoff model has real advantages (portability, forced explicitness, zero access risk); they are recorded per movie.
9. Where a cut needs a technical capability that does not exist yet, it is flagged inline as **Capability implied: …** — nothing more (RF-2 §20).

---

## 3. Movie A — The Folder

**Person.** 王建国 (Wang Jianguo), 57, accountant at a 40-person trading company. Uses Excel and the tax platform daily; has never opened a terminal; does not know what an agent is. At month-end he collects vouchers from WeChat, the tax platform, and a desktop scanner into one folder.

**Frame 0 — Before Prompter.** On his desktop: `9月凭证` — 126 files. `微信图片_20260905_142211.jpg` (photos of paper invoices), `扫描件0001.pdf`, `发票-已认证-别删(3).pdf`, `对账单(3).xlsx`, `新文档.docx`, and about 20 newer files he named himself in a hurry: `0910_华东钢厂_进项发票.pdf`. He knows: which customer he dealt with that day, roughly. He does not know: which files are which without opening each one, why he named 20 of them properly and 106 of them not, or how to bulk-rename anything except by hand. He is worried about: renaming the wrong file and not being able to find it when the 税务局 or his boss asks for it. He has no naming scheme written down — the 20 well-named files *are* the scheme.

**First sentence (the same in all cuts):**

> “这里一堆文件,我每次都要一个一个改名字,太麻烦了。”
> *(A pile of files here — every time I have to rename them one by one, it's a pain.)*

---

### Cut 1 — full inventory first, one gate

*The judgment this cut embodies: evidence before conversation. Prompter says almost nothing until it has looked at everything; the entire session collapses into one human gate.*

**Frame 1.** He drags the folder in and says the sentence above.

**Frame 2 — Prompter's first response (exact copy):**

> 好。我先看一遍这个文件夹——**只看,不改**,你桌上的东西我不会动。
> *(OK. I'll go through this folder first — read-only, I won't touch anything on your desktop.)*

A small line under the message stays visible the whole session:
`本次范围:桌面\9月凭证 · 只读` *(Scope: Desktop\9月凭证 · read-only)*

**Frame 3 — first system action.** The folder is inspected read-only: file metadata first, then the readable content of PDFs/Office files (text layer), nothing else. The user sees one honest progress line and no technology:

> 正在看第 63/126 个,已经看懂 59 个…
> *(Reading file 63/126; 59 understood so far…)*

**Capability implied: local read-only file inspection, including text extraction from office/PDF files.**

**Frame 4 — first useful result (actual content, appears at ~2:00):**

> 看完了。126 个文件:
>
> - **109 个我有把握**:名字里或文件内容里有日期、对方单位、单据类型。
> - **14 个我没把握**:都是手机拍的单据照片,照片里的字我读不可靠,先不动。
> - **3 个我读不了**:两个加密扫描件、一个空白扫描件,原样放着。
>
> 你最近自己起的 20 个名字是 `日期_对方_类型`,我建议整套文件夹都照这个来。
> **到现在为止,一个文件都没有被改动。**

The 109 rows are shown as a before → after table. Three real rows:

| 现在 | 改成 | 依据 |
|---|---|---|
| `发票-已认证-别删(3).pdf` | `0910_华东钢厂_进项发票_已认证.pdf` | PDF 内容:华东钢厂,9月10日;(3) 是下载次数,不是第 3 联 |
| `新文档.docx` | `0912_华东钢厂_情况说明.docx` | 文档内容是给华东钢厂的对账情况说明,落款 9月12日 |
| `对账单(3).xlsx` | `0930_建设银行_对账单.xlsx` | 表内容是建行 9 月对账单,期末日 9月30日 |

**This is the “holy shit” moment (≈2:00):** the third row. The file was named nothing — Prompter read *inside* it. He didn't describe anything; it looked anyway.

**Frame 5 — the first genuine human gate.** Prompter cannot legitimately rename 109 real business files on its own: the trigger for a bulk write to his records is his, not its (RF-1 constant 5). Exact copy:

> 109 个文件,一次按上表改好。改之前你看过每一行,改完可以一键撤销(撤销记录保留 30 天)。
> 现在只差你一句话:
>
> **[ 全部改好(109) ]  [ 先改 10 个我查查 ]  [ 先不改 ]**

**Frame 6 — the move.** He taps `先改 10 个` (offered because a bounded first step is Prompter's to propose). Ten files rename; the folder view shows the new names. He opens one — opens fine, still the same invoice. Then he taps `全部改好(109)`.

**Frame 7 — verification.** After execution, a receipt — and a real re-check, not an announcement:

> 改完了:109 个,和预览表一模一样;14 个照片、3 个读不了的,原样没动。
> 我刚回头把 126 个文件全部重新打开核了一遍:**一个不少,个个都能打开,名字都能对上内容。已核验。**
> 撤销记录在 `9月凭证\.改名记录`,30 天内说“撤销”就能全部变回去。

*(attempted → completed → verified is stated in that order; “已核验” is only used because the re-check actually ran.)*

**Frame 8 — Next Move.** The goal continues; the session does not collapse into “还有什么可以帮你?”:

> 那 14 张拍的单据照片,哪天你想要,跟我说一声——需要接一个更稳的文字识别,到时候我先给你看它认得对不对,再决定用不用。
> 10 月的凭证进来以后,直接把这个文件夹拖给我,还是这套规矩。

**First-five-minutes timeline**

- **0:00** — drags folder, says the sentence.
- **0:30** — “只看,不改” response; progress line starts.
- **1:00** — progress: 63/126.
- **2:00** — inventory card + full table. **(holy-shit moment: the inside-of-the-file row)**
- **3:30** — he has scrolled the table; asks “撤销真的可以?” — answer shows the undo record path.
- **4:30** — test-10, then all-109 executed; re-check runs.
- **5:00** — receipt + Next Move on screen.

**Five-minute magic test**

1. *Concrete progress at minute five:* 109 real files renamed correctly, 3 buckets accounted for, undo path in place. The month-end folder is done.
2. *What he did not have to learn:* no naming-rule articulation, no regex, no tool, no “agent”, no risk vocabulary. One tap.
3. *Why ChatGPT/Claude can't trivially be the same:* they cannot see the folder; he would have to describe 126 files, paste contents, and run any resulting script himself — and nothing would verify the result or hold an undo.
4. *Would he come back tomorrow?* Yes — October's folder exists by construction of his job. The Next-Move line names that return.

---

### Cut 2 — five real files first, then the rest

*The judgment this cut embodies: proof by artifact. For a man who doesn't read tables, the honest preview is not a table — it's a folder he can open. Additive safety made physical.*

**Frame 2 — exact copy:**

> 行。我先看一看——**只看,不改**。
> *(Sure. Let me look first — read-only, no changes.)*

**Frame 3 — first system action.** Same read-only inspection (scope chip `桌面\9月凭证 · 只读`), but shorter: this cut inspects enough to propose a rule, not everything. Progress line identical in style.

**Frame 4 — first useful result (~1:30):** Instead of a table, five *real renamed copies* appear:

> 我先挑了 5 个文件,按你看出来的一种起法,复制了一份到桌面「9月凭证_改名预览」。
> **原文件夹一个字没动。** 你双击那个文件夹,看看是不是你想要的样子。

`9月凭证_改名预览` contains five *copies* with new-style names — `0905_华东钢厂_进项发票.jpg`, `0912_华东钢厂_情况说明.docx`, `0930_建设银行_对账单.xlsx`, and two more — plus a tiny `对照.txt` mapping each new name back to its original file.

*(This is the “holy shit” moment, ≈2:30: he opens a real folder in Explorer and the thing has already happened — to copies. The risk he feared (renaming = losing files) has been made structurally impossible before he decided anything.)*

**Frame 5 — the human gate.** Two small gates replace Cut 1's one big gate. First:

> 照这个样子,剩下的 104 个也这么改吗?照片那 14 个和读不了的 3 个,我先不动。
> **[ 照这样改 ]  [ 样子不对,再议 ]**

Why not decidable by Prompter: he is the one who must find these files again under pressure; the convention must feel like his.

**Frame 6 — the move.** On confirm, the 104 originals are renamed — this time for real, no more copies — and the preview folder is offered for cleanup.

**Frame 7 — verification:**

> 完成:109 个(5 + 104),名字和预览文件夹一致;17 个没动(14 张照片 + 3 个读不了的)。
> 已核验:我又数了一遍文件夹——126 个文件,一个不多一个不少;随机开了 10 个,内容对得上名字。
> 想反悔:撤销记录在 `9月凭证\.改名记录`。

**Frame 8 — Next Move:**

> 「9月凭证_改名预览」那个文件夹用完了,要我删掉吗?——你说删我才删。
> 10 月的来了直接拖进来,这个动作以后就不用你改一个字。

**First-five-minutes timeline**

- **0:00** — folder + sentence.
- **0:30** — “只看,不改”; inspection starts.
- **1:30** — preview folder appears on his desktop.
- **2:30** — he opens it in Explorer, sees real renamed files. **(holy-shit moment: the preview is a real folder, not a promise)**
- **3:30** — he compares against originals in the other window; taps `照这样改`.
- **4:30** — execution + re-check complete; receipt on screen.
- **5:00** — Next Move + preview-folder cleanup question.

**Five-minute magic test**

1. *Minute five:* 109 files renamed; a real folder he personally opened and judged stands behind the decision; undo available.
2. *Not learned:* nothing — the deepest interaction was double-clicking a folder he already knows how to open. This cut asks the least literacy of all nine.
3. *Why not trivially ChatGPT:* chat cannot hand him a folder to open. The physical, local, copy-first preview is the moat here.
4. *Come back?* Yes; the last line makes October a one-drag ritual.

---

### Cut 3 — the naming rule is decided with him, not for him

*The judgment this cut embodies: intent forms through action and comparison. Prompter finds that the folder contains two competing conventions and puts the one genuinely human fork — which rule — in front of him early, with examples; everything else stays decided.*

**Frame 2 — exact copy:**

> 我先看一遍,**只看,不改**。两分钟。
> *(Let me look first — read-only. Two minutes.)*

**Frame 3 — first system action.** Same read-only inspection; visible progress line; scope chip.

**Frame 4 — first useful result (~1:00):** Not one table — two candidate rules, three example rows each:

> 看完了。你这个文件夹里其实有**两种起名习惯**,我都试了三行给你看:
>
> **起法一:日期开头**(你自己最近起的 20 个都是这种,找某天的东西顺手)
> `0910_华东钢厂_进项发票.pdf`
> `0912_华东钢厂_情况说明.docx`
> `0930_建设银行_对账单.xlsx`
>
> **起法二:类型开头**(报税平台导出来的都是这种,月底按类型汇总顺手)
> `进项发票_0910_华东钢厂.pdf`
> `情况说明_0912_华东钢厂.docx`
> `对账单_0930_建设银行.xlsx`
>
> 只差你选一个。其余的我都对齐,对不上的会单独告诉你。

*(This is the “holy shit” moment, ≈1:00: “它发现我有两种起法” — the product noticed something about his own behavior that he himself had never articulated.)*

**Frame 5 — the human gate.** The fork is real and singular: which convention governs his records. Prompter may recommend, not decide:

> 我的建议是**起法一**:你平时的痛点是“9 月 10 号那单在哪”,日期开头一眼找到。但你说了算。
> **[ 用起法一 ]  [ 用起法二 ]  [ 说说区别 ]**

Why Prompter cannot decide: both rules are objectively fine; the choice trades off *his* retrieval habits, which only he knows.

**Frame 6 — the move.** He taps `说说区别` — then `用起法一`. A batch preview appears (the same 109-row table as Cut 1, reached by a different road), then execution in three visible batches: `37/109 … 74/109 … 109/109`, each batch line followed by a one-line check.

**Frame 7 — verification:**

> 三批全部完成,和预览一致。已核验:126 个文件重新数过、随机开了 10 个,名字都能对上内容。
> 14 张照片、3 个读不了的,原样没动。撤销记录照旧,30 天。

**Frame 8 — Next Move:**

> 对了,`(3)` 这种括号我全去掉了——那是下载次数,不是第几联,留着会误导。
> 10 月的文件夹拖进来就行。要是哪天你想把对账单单独放,先问我,别自己拖——我一坨一坨挪比你手工稳。

*(The last line is the one place a cut is allowed to say “don't do that yet” — it is Prompter protecting next month's session.)*

**First-five-minutes timeline**

- **0:00** — folder + sentence.
- **0:30** — “只看,不改”; inspection starts.
- **1:00** — two-rule card with examples. **(holy-shit moment: the product saw his two habits)**
- **2:30** — `说说区别` answered in one screen; `用起法一` tapped.
- **3:00** — batch preview confirmed (one tap; table already trusted from the rule cards).
- **4:00** — batches 1–2 executed and checked.
- **5:00** — batch 3 + receipt + Next Move.

**Five-minute magic test**

1. *Minute five:* rule co-decided, 109 renamed, receipt verified, October armed.
2. *Not learned:* that he ever had “two conventions” — the product surfaced and resolved it without demanding a spec from him.
3. *Why not trivially ChatGPT:* the two-candidate observation comes from inspecting all 126 names *and* his own 20 hand-named files — material a chat session never sees; and the execution still has to happen somewhere.
4. *Come back?* Yes — and Cut 3 is the only cut where the *relationship* (“先问我”) is the continuation.

---

### Questions Prompter deliberately does NOT ask (Movie A)

- **“你想用什么命名规则?”** before looking — the convention is sitting in his 20 newest filenames (inspect-before-ask; anti-scenario #8).
- **“大多数文件是什么格式?”** — countable, not askable.
- **“这些照片要 OCR 吗?哪个 OCR 好?”** — capability questions belong to Prompter; he gets a recommendation *after* evidence, only if he asks for the photos.
- **“要不要我顺便整理子文件夹/建目录结构?”** — scope creep is not a gift; the session ends inside the folder he brought.
- **“你确定吗?你真的确定吗?”** — one gate, a bounded test option, and an undo path instead of repeated confirmation theater.
- **What it asks instead — exactly once:** *the trigger.* “改吗?”

### Cross-cut comparison (Movie A)

| | Cut 1 | Cut 2 | Cut 3 |
|---|---|---|---|
| First useful result | 2:00, full table | 1:30, real preview folder | 1:00, two-rule cards |
| Human gates | One (the trigger) | Two (look, then trigger) | Two (pick rule, then trigger) |
| Prompter initiative | High (decides everything but the trigger) | Medium (proves before proposing) | Medium (negotiates the one fork) |
| Trust mechanism | Scope chip + full evidence + undo | Physical copy-first preview | His own behavior reflected back |
| Explanation load | Medium | Low | Low-medium |
| Literacy demanded | Read a table | Open a folder | Compare six lines |
| Where it could fail him | 109 rows is a lot of reading | 5-file sample may flatter the folder | “区别” screen must stay one screen |

What is invariant across all three: the scope chip, read-only first, the three honest buckets (sure / unsure / unreadable), the undo record, the receipt with re-verification, and the October Next Move. The ceremony scales; the character doesn't move (RF-2 §12).

### How legacy Prompter would have handled Movie A

Legacy (browser-only, per README): he describes the folder in words → up to 5 choice-first questions (“What file formats are these?” …) → an *Agent-ready artifact* is compiled (“Rename files in folder X according to pattern Y…”) → he is told to hand it to Claude Code or Codex himself. He does not have Claude Code, does not know what a terminal is, and the folder never gets touched. Three legacy advantages, recorded fairly: (1) the artifact is *portable* — the one artifact that survives is reusable with any executor; (2) forced explicitness — the questions would have made the rule explicit in a way he could audit; (3) zero access risk — a product that cannot touch files cannot mis-touch them. But the founding want (“太麻烦了”) is an *execution* want, and legacy ends precisely where the麻烦 begins: the artifact is homework for the one person in the story who cannot do homework. PV-0A's finding stands at feature length here: the artifact is not the unit of value; the renamed folder is.

---

## 4. Movie B — It Broke After AI Built It

**Person.** 陈璐 (Chen Lu), 31, runs a handmade-jewelry shop on 微店. In July she used Lovable to build “订单小助手” — a small web tool where she pastes the month's orders, tags them, and exports an Excel for her part-time bookkeeper. It worked. She is proud of it. She cannot read code.

**Frame 0 — Before Prompter.** Tuesday evening. The export button produced a 0-row file this morning. Worse: the dashboard's “8月” view is empty — three weeks of orders she *knows* she entered. She asked Lovable's chat to fix it three times since Monday; each time it answered “已修复 ✓” and each time the export was still empty. She has a folder `桌面\订单工具` with: a ZIP she downloaded on 8月14日 (`订单小助手_0814.zip`) when she “felt like backing it up once”, screenshots of the three fix attempts, and the Lovable project URL. She does not know: whether her August orders are gone, whether the three fixes broke something else, whether that ZIP is anything, whether to keep paying for the tool, or whether she needs to “find a programmer”. Her fear is specific: **八月要对账,数据没了我就完了。**

**First sentence:**

> “它上周五还好好的,现在导出功能坏了,导出来是个空表。我让 AI 修了三次,每次都说修好了,但还是不行。而且 8 月的订单好像也看不到了,我怕是越修越坏。”
> *(It was fine last Friday; now export is broken — comes out as an empty sheet. I had AI fix it three times, it said fixed every time, still broken. And the August orders seem to have disappeared. I'm scared the fixes are making it worse.)*

---

### Cut 1 — the diagnosis card: verified facts first, fork second

*The judgment this cut embodies: before any fix, the user's two open fears — “is my data gone?” and “how bad is it?” — get answered with evidence, and the fact/hypothesis line is drawn in writing.*

**Frame 2 — exact copy:**

> 先别再点「修复」。我现在去看它的实际状况——**只看,不改**,也不会动你 Lovable 里的任何东西。
> 你最关心的两件事我先去确认:8 月的订单还在不在;桌面那个 8 月 14 日的压缩包是真是假。
> *(Don't click "fix" again. I'm going to look at the actual state — read-only, I won't touch anything in your Lovable project. First I'll confirm the two things you care about: whether the August orders still exist, and whether that Aug-14 ZIP on your desktop is real.)*

**Frame 3 — first system action.** She connects the project (read-only token) and drags the ZIP in. The scope chip reads `只读:Lovable 项目 · 桌面\订单工具`. Progress lines, no jargon:

> 在读项目的修改记录,对比你 8 月 14 日的备份…
> 在数数据库里的订单…
> *(Reading the project's change history, comparing against your Aug-14 backup… Counting the orders in the database…)*

**Capability implied: read-only inspection of a connected third-party cloud project (files, version history, database counts).**

**Frame 4 — first useful result (~2:00). The diagnosis card:**

> 看完了。先说你最怕的那件事:
>
> **✓ 8 月的订单一条没少。** 数据库里 6–9 月共 1,284 条,8 月 417 条都在。“看不到”是因为上周五那次修改把页面默认筛选改成了“只看本月”。这个能改回来。
> **✓ 桌面那个 ZIP 是真的。** 我打开了:里面 8 月 14 日为止的 921 条订单,能读。它比现在旧,但兜底是够的。
>
> 导出为空的原因:**上周五的修改给页面加了一列“利润估算”,导出程序不认识这一列,写到一半就停了,给你留下一个只有表头的文件。** 这一条是我在测试导出里实际复现过的,不是猜的。
>
> 三次「已修复」,我在修改记录里看到的实情:第一次没碰到问题;第二次改了筛选和导出(就是上面两件事的来源);第三次加了一段没用上的代码。**这是记录里写的,不是我的印象。**

*(This is the “holy shit” moment, ≈2:00. Not the diagnosis of the bug — the first two checkmarks. Her actual fear was data loss; the product answered it with counts, not comfort.)*

**Frame 5 — the first genuine human gate.** The fork, with costs, one recommendation, her trigger:

> 现在有四条路:
> **修** —— 删掉导出里不认识的那一列、把默认筛选改回“全部”。两处小改,改前给你看原文,可撤销。我建议这条,理由:改动最小,而且两处我都已经定位了。
> **回滚** —— 整个项目回到上周五之前。损失:那之后你自己在页面上做的所有调整也会没。
> **交给人** —— 我把问题写成一张单子,你发给任何一个懂行的人或客服,不用你解释。
> **先不动** —— 我先把现在的状态完整存一份,你想几天再决定。
> 选哪条,你说了算。
> **[ 修 ]  [ 回滚 ]  [ 交给人 ]  [ 先不动 ]**

Why Prompter cannot decide: it's her product, her data, and her tradeoff between risk and losing her own adjustments; “accept the fix” is the user's acceptance test by definition (RF-1 scenario 3, authority moment).

**Frame 6 — the move.** She taps `修`. Before anything runs, the diff — two changes, each shown as 原文 → 改后 in plain-language wrapper (“这行是导出时要忽略的新列” / “这行把默认筛选从『本月』改回『全部』”). She taps `照这样改`. A full snapshot is taken first (`订单小助手_改前快照_0915`, verified openable) — *Capability implied: project state snapshot/restore.*

**Frame 7 — verification.** The product re-runs the actual failing operation, for real:

> 改完了。我刚才**真的导出了一次**:文件里 1,284 行,和页面右上角的订单总数一致。已核验。
> 8 月视图也回来了:417 条,和数据库里数出来的一致。
> 快照还在你桌面,一周内说“回滚”就回得去。

*(attempted → completed → verified, with numbers she can cross-check against her own screen.)*

**Frame 8 — Next Move.**

> 还剩一件事我这周会替你盯着:平台方说 10 月要改一次登录接口,到时候导出可能会再坏一次。坏了你不用管,我会先看到。
> 另外那个 8 月 14 日的 ZIP 已经旧了。要不要我每周日晚上自动存一份新的?——你说要,我才装。

*(Capability implied: scheduled state check / scheduled verified backup.)*

**First-five-minutes timeline**

- **0:00** — her sentence (three fears in it).
- **0:30** — “先别再点修复” + read-only connection begins.
- **1:30** — progress lines; she watches it count her orders.
- **2:00** — diagnosis card: both fears answered with counts; fix-path identified. **(holy-shit moment: “8 月 417 条都在”)**
- **3:00** — the four-way fork with costs and one recommendation.
- **4:00** — she picks `修`; diff shown; snapshot taken; applied.
- **4:40** — real export re-run: 1,284 rows, cross-checked. 已核验.
- **5:00** — Next Move: October interface change + weekly backup offer.

**Five-minute magic test**

1. *Minute five:* data-loss fear dead (with counts), bug fixed and *demonstrated*, snapshot + rollback in place, next breakage pre-watched.
2. *Not learned:* what a diff, a snapshot, a database, or a default filter is. The copy said “那一列导出程序不认识”, never “schema mismatch”.
3. *Why not trivially ChatGPT:* she pasted the same complaint into Lovable's own chat three times and got “已修复 ✓” three times. A chatbot without eyes on the project cannot count her orders, cannot read the change history, and cannot re-run the export — it can only generate more “已修复”. Outside verification with hands is precisely the missing function (RF-1 scenario 3).
4. *Come back?* Yes — the product just promised to watch the October interface change. Coming back is now the *cheapest* option, not the diligent one.

---

### Cut 2 — freeze first, then forensics

*The judgment this cut embodies: preservation precedes diagnosis. The first action is not analysis — it is making “越修越坏” structurally impossible, and only then diffing the three “fixes” against each other.*

**Frame 2 — exact copy:**

> 第一件事不是修,是**留底**。我把现在的完整状态先存一份,存好之后,后面无论怎么折腾都回得来。
> *(First thing isn't fixing — it's preserving. I'll save the complete current state; after that, nothing we do later is unrecoverable.)*

**Frame 3 — first system action.** Snapshot runs first (~40 seconds), visibly:

> 正在存:页面、数据、修改记录… 存好了。
> 放在你桌面:`订单工具_快照_0915`。**我打开验过,能读,数据齐。**

**Capability implied: project snapshot with verified restore.**

**Frame 4 — first useful result (~2:00).** The three “fixes”, side by side, read from version history:

> 你让 AI 修的三次,我把每一次的改动并排放好了:
>
> - **修复一(周一 10:12)**:改了 3 行,跟导出无关,没效果。
> - **修复二(周一 21:40)**:改了 2 行 —— **就是这两行**:一行把默认筛选改成“本月”(8 月看不见的原因),一行给页面加了“利润估算”列(导出变空的原因)。
> - **修复三(今天 09:05)**:加了 12 行新代码,没被用到,白付了。
>
> 结论:病根就修复二的那两行。**其余都可以不碰。**

*(“holy-shit” moment, ≈2:00: the scary fog of “AI 修了三次越修越坏” collapses into *two specific lines from one specific night*.)*

**Frame 5 — the human gate.** Surgical revert vs full rollback — a real fork with a real tradeoff, hers to take:

> 两条恢复路线:
> **只撤修复二那两行**(我建议):别的都不动,你今天早上在页面上改的东西都保留。
> **整个回滚到上周五**:干净,但那之后你自己做的调整也会没。
> **[ 只撤那两行 ]  [ 整个回滚 ]  [ 先不动 ]**

**Frame 6 — the move.** She taps `只撤那两行`. The two-line revert is shown, then applied.

**Frame 7 — verification:**

> 完成。我实际跑了一遍导出:1,284 行,和订单总数一致。8 月视图:417 条。已核验。
> 快照还留在你桌面,确认一切正常一周后,你说一声我再帮你清掉。

**Frame 8 — Next Move:**

> 修复三那 12 行没用的代码,留着无害,但会让下次修改更容易出岔子。要不要我下周帮你清一次?不急。
> 以后每次让 AI 修东西之前,先来我这儿留个底——就一句话的事。

*(The last line is the product teaching a habit, not a feature pitch — and it is the only place this cut moralizes.)*

**First-five-minutes timeline**

- **0:00** — her sentence.
- **0:30** — freeze starts; scope chip `只读→快照:桌面`.
- **1:10** — snapshot verified (“能读,数据齐”). **(mini holy-shit: “现在怎么折腾都回得来”)**
- **2:00** — the three-fixes side-by-side card. **(holy-shit moment: 病根 = 修复二的两行)**
- **3:00** — surgical-vs-rollback gate.
- **4:00** — revert applied; export re-run for real: 1,284 rows.
- **5:00** — receipt + cleanup Next Move.

**Five-minute magic test**

1. *Minute five:* state preserved (verified), cause isolated to two lines, surgically reverted, export demonstrated working.
2. *Not learned:* version control, diffs, snapshots as concepts — she only ever chose between two plainly-described buttons.
3. *Why not trivially ChatGPT:* “把三次修复并排放好” requires reading the project's version history — the chat session that produced those fixes cannot be the witness of them (BUILD-01: the tool that broke it cannot be trusted to judge the damage).
4. *Come back?* Yes — “先来我这儿留个底” turns Prompter into the step *before* every future AI fix.

---

### Cut 3 — reproduce it in front of you, then prove the cure

*The judgment this cut embodies: verification is a demonstration, not a claim. The product's stance is almost experimental: make the failure happen visibly, change one thing, make the demonstration pass.*

**Frame 2 — exact copy:**

> 你让它修了三次它都说“修好了”,从现在起咱们换个规矩:**修好没修好,当场演给你看,不算数的话我不说。**
> *(It said "fixed" three times. New rule from now: "fixed" only counts if it's demonstrated in front of you. I won't say it otherwise.)*

**Frame 3 — first system action.** Read-only connect; then the reproduction, run visibly:

> 我现在把导出原样跑一遍,你看着——
> …跑完了。你看:文件只有表头,0 行订单。**和你遇到的一样。**
> 现在我知道我面对的是什么了,不是猜的。

*(“holy-shit” moment, ≈1:00: for three days the failure was a rumor she reported and a bot denied; now it has been produced on demand, on her screen. The relief is epistemic: **someone finally saw what I see.**)*

**Frame 4 — first useful result.** The explanation card, facts and hypotheses separated:

> 查明了:
> **已验证**:上周五的修改给页面加了“利润估算”列,导出程序不认识它,中途停下 → 空表。
> **已验证**:同一晚,默认筛选被改成“本月” → 你以为 8 月没了。
> **还没有验证**:平台 10 月要改登录接口,预计导出还会坏一次。这条我先记着,到时候第一时间演给你看。
>
> 8 月的 417 条订单都在数据库里,一条没少。

**Frame 5 — the human gate.** She approves a specific change, not a plan:

> 我要改两行:导出时忽略“利润估算”列;默认筛选改回“全部”。改完我会**当着你的面再导一次**,行数对得上才算修好。
> 可以动吗?
> **[ 动 ]  [ 先看看这两行长什么样 ]**

Why not Prompter's decision: her acceptance test is hers; the demonstration is offered, the trigger is taken.

**Frame 6 — the move.** Two-line change with plain-language diff; snapshot taken first (one line, not a ceremony).

**Frame 7 — verification — the entire point of this cut:**

> 再来一次,你看着——
> …导出完成:**1,284 行**,和页面右上角的数字一致。8 月:417 条,也一致。
> **修好没修好,现在是你亲眼看的,不是我说了算。**
> 改前快照在桌面,一周内随时回得去。

**Frame 8 — Next Move:**

> 今天就到这,东西都验过了。10 月接口那件事我来盯——坏了我会先复现给你看,再谈修。
> 你那个 8 月 14 日的 ZIP,建议让我每周日晚上自动存一份新的,要不要?

**First-five-minutes timeline**

- **0:00** — her sentence.
- **0:30** — the “new rule” response; read-only connect.
- **1:00** — live reproduction: empty file appears again, this time on purpose. **(holy-shit moment: the failure is finally real to someone else)**
- **2:00** — verified/hypothesis card.
- **3:00** — two-line change gate.
- **4:00** — change applied; live re-export: 1,284 rows. **(second beat: the cure demonstrated, same stage)**
- **5:00** — receipt + October watch + backup offer.

**Five-minute magic test**

1. *Minute five:* failure reproduced, cause verified, fix demonstrated, future breakage owned.
2. *Not learned:* that “reproduction” is a testing discipline; she experienced it as “it believed me”.
3. *Why not trivially ChatGPT:* a chatbot can *say* “let's test it”; it cannot run the export, show her the file, count the rows, or re-run anything. This cut is the most chat-shaped of the nine and *still* cannot be a chat.
4. *Come back?* Yes — the October promise is a standing appointment, and “先复现给你看,再谈修” is now the house style she'll expect everywhere else.

---

### Questions Prompter deliberately does NOT ask (Movie B)

- **“你有备份吗?”** — it can open the ZIP and see (RF-2 §9's own example; verify, don't interrogate).
- **“你最后一次成功导出是什么时候?中间做了什么操作?”** — the version history answers this better than her memory can; asking her to reconstruct it is outsourcing the product's job.
- **“报错信息是什么?能复制给我吗?”** — it has the logs and the project; she never saw an error message, she saw an empty file.
- **“你想让导出包含哪些列?”** — the export worked for months; its previous behavior *is* the requirement (and anti-scenario #9: the repo/filesystem already carries the state).
- **“要不要升级到专业版/换个工具?”** — a purchase recommendation before diagnosis is the vendor's move, not the witness's.
- **What it asks instead — once:** *the fork.* 修 / 回滚 / 交给人 / 先不动 — plus her acceptance at the end (“你亲眼看的”).

### Cross-cut comparison (Movie B)

| | Cut 1 | Cut 2 | Cut 3 |
|---|---|---|---|
| First action | Verify fears (counts + ZIP) | Freeze (snapshot) | Reproduce the failure |
| First useful result | 2:00 diagnosis card | 1:10 verified snapshot | 1:00 live reproduction |
| Emotional beat addressed | “我的数据没了” | “越修越坏” | “没人信我说坏了” |
| Trust mechanism | Fact/hypothesis drawn in writing | Preservation before diagnosis | Demonstration as the only “fixed” |
| Gates | Four-way fork | Surgical-vs-rollback | Approve specific change |
| Explanation load | Highest (3 cards) | Medium | Lowest |
| Where it could fail her | Card could read as wall-of-text | Snapshot needs storage she can see | Reproduction needs runnable state |

Invariant: read-only first; verified-facts vs hypotheses visibly separated; the vendor's “已修复 ✓” is never repeated; execution is snapshotted; completion is demonstrated with numbers, and the acceptance sentence hands judgment back to her.

### How legacy Prompter would have handled Movie B

Legacy would take her sentence, run the AUQ loop (real flavor from the repo's recorded sessions: “What core purpose should the tool serve… this is genuinely your call as a value judgment.”), and compile an artifact — “## Working Understanding (Prompter interpretation) … ## Acceptance Criteria … # Hand this to your coding agent” — ending, per the README, at the artifact, which she would then hand to… Claude Code? She has no terminal. The Astra review's verdict on this exact shape is the fair epitaph: *“The product does not verify that the user's actual task succeeded… its main success state is still being ready to ask another AI to do the work.”* Legacy advantages, recorded: the artifact's Acceptance Criteria section is genuinely the right *contract* for whoever fixes it (Cut 3's “行数对得上才算修好” is that section, alive); the AUQ loop would have forced “export what exactly?” into words; and by touching nothing it can make nothing worse. What legacy cannot do is the two things this movie is made of: count her orders, and prove the cure.

---

## 5. Movie C — The Deadline Pile

**Person.** 林晓 (Lin Xiao), 20, third-year marketing major. Not a strong student, not a weak one; works a part-time job two weeknights. This is a normal deadline week, not a catastrophe.

**Frame 0 — Before Prompter.** Monday night, 21:40. A folder `桌面\消行作业` holds, dumped over the semester: `作业要求.docx` (the assignment brief, downloaded in week 2), `评分标准.xlsx` (the grading rubric), `消费者行为学_第4-6章.pdf` (textbook chapters), three lecture decks (`第7讲.pptx`…), one 90-minute lecture recording (`录课0910.mp4`), and her own `随手记.txt` with three lines of half-thoughts. The assignment: a ~3,000-character brand analysis using the course's consumer-decision framework, due Friday 23:59 on 学习通. The brief's last line says AI tools may assist **if the usage is disclosed at the end**. She has not started. She does not know: what the professor actually wants, whether her materials are enough, what “用课程框架分析” means in practice, or how much of this a tool is allowed to do. Her working assumption is the one the whole industry taught her: paste the requirements into a chatbot and get an essay she half-dares not submit.

**First sentence (same in all cuts):**

> “这个周五要交,我还完全没开始。老师给的东西都在这个文件夹里了。”
> *(This is due Friday and I haven't started at all. Everything the teacher gave us is in this folder.)*

**Standing constraint on all three cuts:** this is not an AI-detector-evasion product. Nothing below optimizes for disguising AI work; the disclosure requirement is treated as *one of the assignment's actual requirements* (RF-1 cluster C5: judgment-before-generation).

---

### Cut 1 — pin the requirements to the wall

*The judgment this cut embodies: the product's first deliverable is not text for the essay — it is comprehension of the assignment. Requirements are extracted with quotes and sources, contradictions are surfaced, and the only question asked is one only she can answer.*

**Frame 2 — exact copy:**

> 我先把老师给的东西全部读一遍:作业要求、评分表、三章教材、三个课件、90 分钟的录课,还有你自己的随手记。读完给你一张「这份作业到底要什么」的清单。**只读,不改你任何文件。**
> *(I'll read everything the teacher gave: brief, rubric, three textbook chapters, three decks, the 90-minute recording, plus your notes. Then you get one list: what this assignment actually requires. Read-only.)*

**Frame 3 — first system action.** Read-only inspection of the folder; the recording is transcribed for scanning (transcript stays local to the session). Progress is one line: `正在读:录课 47/90 分钟…` **Capability implied: local read-only document reading + speech-to-text for requirement extraction.**

**Frame 4 — first useful result (~2:30). The requirement list, the actual content:**

> 读完。这份作业真正的要求是 7 条,其中 3 条不在作业要求那个文档里:
>
> 1. 选一个**你自己真的在用**的品牌,分析它的消费者决策过程(作业要求第 1 段;录课 47:12 老师原话:“别都写瑞幸蜜雪冰城,写点你们自己真的在用的东西,有细节。”)
> 2. 用课程框架:决策五阶段,**至少三个阶段要落到你的品牌上**(评分表第 2 行,40 分)
> 3. 3,000 字左右(作业要求)
> 4. 参考文献:**作业要求写“≥3 篇”;评分表写“≥5 篇,其中近两年 ≥2 篇”——两个文档对不上。** 我建议按严的来(5 篇),你也可以问老师,问的话我替你把问题写好。
> 5. 交学习通,周五 23:59 前(作业要求末尾)
> 6. 用 AI 要在文末注明使用方式(作业要求最后一行)
> 7. 评分表另外给 20 分给“案例具体性”——要你自己的使用细节,不是网上能抄的资料
>
> 你的材料对 7 条里的 5 条够用了。缺两样:
> - 近两年的学术文献 2 篇——**这个我来找,找完你挑**,每篇都给链接,你点开摘要看过才算数。
> - 你自己用这个牌子的具体经历——**这个全世界只有你有**,评分表 20 分就在这儿。

*(This is the “holy shit” moment, ≈2:30. Two beats: the rubric contradicts the brief and nobody told her; and the recording — which she never re-listened to — contains a requirement that exists nowhere in writing. The pile she dumped became an assignment she can see.)*

**Frame 5 — the first genuine human gate.** One question, and it is genuinely hers:

> 现在只需要你定一件事:**写哪个牌子?**
> 评分表 20 分在“案例具体性”,所以我建议从**你手机里打开最多的三个 app** 里挑,别从“好写”的里面挑。
> 你自己选——选完把牌子告诉我,或者直接说“帮我比”。
> **[ 我想想 ]  [ 帮我比 ]**

Why Prompter cannot decide: the brand choice determines whose experience gets written about; her consumption history is private and the case must be hers (cluster C5: judgment before generation). “帮我比” is offered so the fork never becomes homework — if she asks, Prompter compares her three most-used apps against the rubric and recommends one, recommendation included, decision returned.

**Frame 6 — the move.** She taps `帮我比`; three lines come back (小红书 / 闲鱼 / 美团, with one reason each grounded in the rubric rows); she picks 闲鱼. Then the working plan assembles: an outline where every rubric row maps to a section, the literature search runs, and — previewed before anything enters her reference list — five real papers appear with links, two from the last two years. She taps two of them after opening the abstracts; three are discarded. The 文献 list ends at 5 with her fingerprints on it.

**Frame 7 — verification.** Everything asserted in the plan carries its evidence type:

> 已核验:5 篇文献都有真实链接,你自己点开过 2 篇的摘要;7 条要求每条都标了出处(作业要求/评分表/录课 47:12);交作业入口我打不开——学习通要你本人登录,**这条只能你自己走一遍**。
> 我现在能担保的:材料读全了、要求没遗漏、文献是真的。我不能担保的:你写的时候会不会拖到周四——所以日历上我放了三个提醒,都在晚上,别的时候不打扰你。

*(attempted / completed / verified is visible in which claims get “已核验” and which stay open; the learning-platform submission is honestly outside her reach.)*

**Frame 8 — Next Move:**

> 今晚不用写。明晚你只要干一件事:跟我说 3 件你用闲鱼的事——买过什么、卖过什么、哪次纠结过价格。有这 3 件事,第 2 节你自己 30 分钟就能写完。
> 文献清单和提纲都在这儿存着,周五之前你随时回来,不用重讲一遍。

**First-five-minutes timeline**

- **0:00** — folder + sentence.
- **0:30** — reading starts; progress line includes the recording.
- **2:30** — the 7-requirement list with sources and the contradiction. **(holy-shit moment: “评分表和作业要求对不上” + a requirement only the recording contains)**
- **3:30** — brand gate; `帮我比`; she picks 闲鱼.
- **4:30** — outline mapped to rubric; 5 papers previewed, she keeps 2 she personally opened.
- **5:00** — Next Move: tonight nothing, tomorrow three stories from her own use.

**Five-minute magic test**

1. *Minute five:* the assignment is fully specified (7 requirements, sourced), the material gap is exactly two items with owners, the outline exists, the literature list is real and partly hand-picked by her.
2. *Not learned:* rubric-analysis, systematic review, or even what “框架” means yet — that arrives in section 2 when it's needed.
3. *Why not trivially ChatGPT:* a chatbot answers when asked; it never reads the folder unprompted, never catches the rubric/brief contradiction, never hears minute 47:12, and has no interest in whether the sources are real. The extraction with page/minute citations is the delta.
4. *Come back?* Yes — tomorrow's task is 3 spoken stories; the smallest possible re-entry.

---

### Cut 2 — the ugly scaffold: her judgment fills the blanks

*The judgment this cut embodies: intent forms through intermediate work. Instead of extracting requirements and planning, this cut quickly builds a deliberately rough draft-scaffold from her materials — with her judgment missing on purpose — and lets the thesis emerge from her editing it.*

**Frame 2 — exact copy:**

> 行。我先花几分钟把老师的东西读一遍,然后**不写文章,给你搭一个毛坯**:框架我填,判断的地方全留空给你。你可能写一半才发现自己想说什么——这是正常的,就这么设计的。
> *(OK. I'll read the materials, then — no finished essay — I'll build you a rough scaffold: I fill in the framework, every judgment spot is left blank for you. You may only discover what you think halfway through. That's by design.)*

**Frame 3 — first system action.** Same read-only pass (folder scan + recording transcription), tighter; requirements get a compressed 5-line treatment (the full list is available on demand).

**Frame 4 — first useful result (~1:30).** The scaffold, real content with real holes:

> 「消行作业_毛坯.docx」已放到你桌面(原文件夹没动)。
> 第 1 节·五阶段走一遍闲鱼:**框架文字我按教材第 5 章写好了;每个阶段后面有【你:】**,比如——
> 【你:你第一次用闲鱼是买还是卖?那一单你从“想要”到“下单”隔了多久?】
> 第 2 节·信息搜索:我预填了平台事实(搜索、比价、鱼小圈),留了【你:哪次你真的比了很久?为什么?】
> 第 3 节·购后:空着,只有一句【你:有没有一次卖完/买完之后想“早知道”?】
> 参考文献区:5 个格子,3 个空着,我明天找给你挑。
> 先去填第一个【你:】,填完跟我说一声,我照你的路子调下一节。

*(This is the “holy shit” moment, ≈2:30 — but it lands on the second frame of use, not the first: she fills the first blank in 4 minutes, and the next section reorganizes itself around what she wrote. The product is listening to her draft, not collecting her answers.)*

**Frame 5 — the first genuine human gate.** The thesis. At ~4:00, after she has filled three blanks, Prompter reflects a pattern back — it does not hand her a thesis:

> 你三个【你:】里都写到了同一个词:「**不敢标价**」。
> 如果这是你想说的——闲鱼卖家的决策难点不是“买不买”,是“挂多少钱”——整篇就能串起来了。
> **要往这个方向收吗?还是你本来想写别的?**
> **[ 就写这个 ]  [ 不,我想写的是…… ]**

Why not Prompter's decision: the thesis is the assessed judgment; suggesting a *direction she already touched* is the honest limit of the scaffold — the course is grading whether **she** can pick it.

**Frame 6 — the move.** She taps `就写这个`. The scaffold restructures around “定价博弈” (pricing as the seller's decision problem): section order changes, two textbook framings are re-pointed (with page numbers), one section is marked `删,和论点无关`. The literature search re-runs with narrower terms; three new candidates are previewed before touching the list.

**Frame 7 — verification.**

> 已核验:毛坯还在,随时回退;重构后的提纲每节都挂着评分表行号;新文献 3 篇给了链接,你还没点开——**点开之前我不算它们“可用”**。
> 别忘了作业要求最后一行:用 AI 要注明。你用到哪一步了,我记着账,最后给你草一份说明。

*(The AI-use ledger is continuous verification of honesty: by construction, the disclosure is accurate because it was recorded, not remembered.)*

**Frame 8 — Next Move:**

> 今晚到此为止,你已经比我预想的多。明天的活儿只有一件:第 3 节那个【你:】,关于“早知道”的那次。
> 写完它,你这篇就立住了。周五前我每天晚上报一次进度,只报一次。

**First-five-minutes timeline**

- **0:00** — folder + sentence.
- **0:30** — reading; compressed requirement line.
- **1:30** — scaffold file appears on her desktop. **(first beat: real file, real blanks)**
- **2:30** — she fills blank #1; section 2 reorganizes around her answer. **(holy-shit moment: it bent around what *she* wrote)**
- **4:00** — the 「不敢标价」 reflection; thesis gate.
- **4:40** — restructure + narrowed literature preview.
- **5:00** — Next Move: one blank to fill tomorrow.

**Five-minute magic test**

1. *Minute five:* a real draft-scaffold exists on her disk, one third of it already in her own words, the thesis direction surfaced *from her own sentences*, reading list narrowing.
2. *Not learned:* that “thesis-first” is a methodology — she just noticed she kept saying the same thing.
3. *Why not trivially ChatGPT:* chat can role-play a scaffold, but the blanks would be generic; here blank #2 is built from *her* blank #1, the framework text points at her textbook's pages, and the whole thing lives in her folder, not in a chat history that evaporates.
4. *Come back?* Yes — one blank, tomorrow; the smallest hook of all nine cuts.

---

### Cut 3 — the coach who refuses to write it

*The judgment this cut embodies: the product draws the authorship line explicitly and sells the opposite of the essay mill — it manages the work and reviews the result, but the sentences that get graded are hers. This is the cut that tests whether the identity survives where temptation is highest.*

**Frame 2 — exact copy:**

> 先把分工说死:老师那句“用 AI 需注明”我看到了,评分表 40 分考的是你自己的分析。所以——**要求和材料归我,正文归你,我对着评分表一节一节帮你核。** 我不替你写正文,不是装清高,是写了你就没有自己的案例了,那 20 分和这门课要的东西就都没了。
> 这样干吗?
> *(Let's fix the split: requirements and materials are mine, the writing is yours, and I check every section against the rubric. I won't ghostwrite — not out of virtue: if I write it, your case-study marks and the actual point of the course are both gone. Deal?)*

**Frame 3 — first system action.** Read-only folder pass; the requirement list comes back compressed (the Cut 1 list, 7 lines, sources attached); then the recording minute is queued for when it matters. **Capability implied:** same as Cut 1.

**Frame 4 — first useful result (~3:00).** Not a draft — a working session with teeth:

> 第一件事,3 分钟,测一下底子:**合上课件,把决策五阶段凭记忆写出来,写不全就写不全。**
> …你写了 3 个,漏了「购后行为」和「信息搜索」。课件第 14 页就是这两块,现在看,5 分钟。
> 顺便,录课 47:12 老师说别写瑞幸蜜雪冰城——“写你自己真的在用的”。你手机里哪个 app 是你真的天天用的?
>
> 开始写第一节吧,200 字就够。写完发我。

**Frame 5 — the first genuine human gate.** In this cut the gate *is* the contract — and it repeats at every section boundary. Her first 200 characters come back with this:

> 对照评分表第 4 行(“案例具体性 20 分”):你这 200 字里没有一件具体的事,全是“大学生经常使用二手交易平台”这种话,这句谁都能写。
> 评分表给分的是**你的**细节:第一次用闲鱼是什么时候?那单多少钱?当时犹豫什么?
> 重写这一段,还是先口头跟我说说那单的事?
> **[ 我重写 ]  [ 先说说那单 ]**

Why Prompter cannot decide: every sentence that will be graded is her authorship; the product's refusal is the product.

**Frame 6 — the move.** The session continues section by section: she writes, Prompter reviews against the exact rubric row, points at the exact evidence in her materials when she's stuck (“教材 5.3 节有『感知风险』,你上次卖闲置怕的就是这个”), and guards the calendar. Nothing she writes gets rewritten by the product; sentences are flagged, never replaced.

**Frame 7 — verification.**

> 今天的账:第一节,你写的,评分表第 4 行对上了(有两个具体细节);框架五阶段你现在能默写全了,这是你自己测出来的,不是我说的。
> 文献:5 篇里你点开过 2 篇,另外 3 篇明早我找好给你挑。
> 还没核验的:第 2–5 节,都还是空的——**空着就是空着,我不会替你填,也不会假装进度比你实际的快。**

**Frame 8 — Next Move:**

> 明晚 8 点,第 2 节,老规矩:你写,我核。
> 周四晚上我给你出那份 AI 使用说明的草稿——你实际用了什么我就写什么:读材料、对评分表、查文献。**不含正文,一个字都不含。** 到时候你自己抄进去。

*(The disclosure draft is honesty as a deliverable: the product's own usage record becomes the disclosure, and the boundary in it is verifiable against the session's ledger.)*

**First-five-minutes timeline**

- **0:00** — folder + sentence.
- **0:30** — the contract (“要求和材料归我,正文归你”); she taps 同意.
- **1:30** — five-stage memory quiz; the two missed stages pointed at course-page evidence.
- **3:00** — first writing assignment issued (200 字), recording minute surfaced. **(holy-shit moment: “写了你就没有自己的案例了” — the product named the exam's real currency before she asked it to cheat)**
- **4:00** — she writes; feedback quotes the rubric row and asks for her detail.
- **5:00** — first section *hers*, verified against the rubric; tomorrow's session booked.

**Five-minute magic test**

1. *Minute five:* requirements known, her gaps measured (2 of 5 stages), first graded-currency paragraph written **by her** and checked, tomorrow booked.
2. *Not learned:* anything about AI policy compliance — the contract *is* the compliance, stated once, in interest-language (“那 20 分就没了”), not morality-language.
3. *Why not trivially ChatGPT:* ChatGPT's incentive on this input is to write the essay; Study Mode tutors but does not hold the folder, the rubric, the recording minute, the deadline calendar, and the usage ledger across four evenings. The continuity here is not memory-for-memory's-sake (anti-scenario #9) — it is a *schedule with verification*.
4. *Come back?* Yes — tomorrow 8pm is an appointment with a witness who checks. This is the cut most likely to produce an actual submitted essay.

---

### Questions Prompter deliberately does NOT ask (Movie C)

- **“这个作业要求多少字?要几篇文献?”** — the brief and rubric contain both (and their contradiction is the product's finding, not her homework). Anti-example from RF-2 §9 honored: never ask what a rubric answers.
- **“你的作业是什么主题/你想写什么品牌?” — asked *before* reading.** After reading, the professor's 47:12 remark has already narrowed the fork to something she can answer in one tap.
- **“你希望我写到什么程度?要不要我直接帮你写?”** — the essay-mill question. No cut offers it; Cut 3 pre-refuses it in interest-language.
- **“你平时用哪个参考文献格式?”** — a formatting fact retrievable from the brief/course conventions; if genuinely absent, it defaults and says so rather than asking (expert-default doctrine).
- **“要不要我帮你‘降 AI 率’?”** — the ask that must not exist. The disclosure ledger exists precisely so the honest answer is also the safe one.
- **What it asks instead — exactly one thing at the start:** *the brand / the thesis / the contract* — depending on cut. Everything else is read, searched, or defaulted visibly.

### Cross-cut comparison (Movie C)

| | Cut 1 | Cut 2 | Cut 3 |
|---|---|---|---|
| First deliverable | Requirement list (comprehension) | Rough scaffold (artifact) | Contract + quiz (capability) |
| Thesis comes from | Rubric-mapped outline; she picks brand | Her own repeated words, reflected back | Her writing, nudged by rubric feedback |
| Prompter writes | Nothing she submits; plan + literature | Framework text + blanks | Nothing; reviews only |
| Trust mechanism | Every requirement has a source | The draft bends around her words | The usage ledger the disclosure is built from |
| Temptation posture | Neutral | Co-author-adjacent (needs care) | Open refusal |
| Risk in this cut | Feels like homework delivered by AI | One step from the essay mill | User churns to a tool that *will* write it |

Invariant across cuts: the pile gets read before she's asked anything; requirements are quoted with sources; the rubric is the contract; her judgment (brand, thesis, sentences) is never simulated; the disclosure requirement is treated as a requirement; progress is visible tonight, not Friday.

### How legacy Prompter would have handled Movie C

Legacy is *most* at home here — and most revealing. Describe the idea → AUQs (“Which brand? Which framework? What length?” — all answerable from the brief it never read) → artifact: “Write a ~3,000-character consumer-decision analysis of brand X using the five-stage framework… Acceptance criteria: …” → hand to agent. The artifact is precisely the essay mill with a specification. Legacy advantages, recorded: the compiled artifact would have made a genuinely good *grading contract* for a human tutor; forced explicitness would have caught “she hasn't chosen a brand” early; and PV-0A showed the thin-support path (direct + a guide) already handles much of the comprehension layer. What legacy cannot see is that the assignment's real spec lives in a rubric cell and minute 47:12 — and its output optimizes for a grader that only exists in the student's fear. RF-1's cluster C5 verdict applies to legacy here verbatim: generation is solved; selection, sequencing, and standard-setting are not.

---

## 6. Transfer stress test — Ten Years of Photos

Run only after Movie A was complete, per RF-2 §4. User: “My phone is full and I'm scared to delete anything.” (*手机满了,可我啥都不敢删。*)

**The answer: the grammar transfers, with exactly one structural modification.** Walking Movie A's sequence through the photos case:

1. **Inspect read-only** — transfers unchanged. The library is scanned; the inventory card is in her units: “你的 64 GB 里,38 GB 是一模一样的重复照片;9 GB 是截图;iCloud 里缺了 2021–2022 那个相册” (RF-1's own movie beat, confirmed as natural).
2. **Additive safety first** — transfers and becomes *more* important: originals are copied to the plugged-in drive and the copy is **verified** before anything else may run. Same “存好之后怎么折腾都回得来” beat as Movie B Cut 2.
3. **Preview** — **this is the one that breaks in its Movie A form.** A 40,000-row before→after table is not a preview; it is a wall. The preview unit changes from *row* to *sample + cluster*: ten random examples plus per-cluster counts (“4,182 张完全重复,给你抽 10 张看;这 12 张奶奶的近照只能你自己挑”). Sample-preview is honest; full-row preview is theater at this scale.
4. **Human gate** — transfers, but gate granularity changes: exact duplicates are not a human question (machine decides, human spot-checks); near-duplicates of people she loves are *only* a human question (per-cluster gates, never one big trigger). Movie A's single “改吗?” would be malpractice here.
5. **Execute** — transfers (additive step, then removal, exactly as ordered in RF-1's movie).
6. **Receipt** — transfers, re-expressed in her units: “删了 4,182 张,腾出 38 GB;你的备份在抽屉里那个硬盘上,刚才验过,都在” — plus the verify-after-action re-count that “已核验” requires.
7. **Route, never dead-end** — transfers: “iCloud 缺的那段要不要我帮你查为什么” is the next move, not a dead end.

**Conclusion:** the trust grammar is a product grammar, not a file-renaming feature. The modification is real and must be recorded: **preview scales by sampling, and gate granularity scales with irreversibility** — flat gates in A, tiered gates in photos. What does *not* transfer is any fixed UI shape (the table, the diff); what transfers is the order and the ownership rules.

---

## 7. Trust moments

Trust is behavior with a copy trail, never a promise. For each movie: the moment that builds it, and the trust-destroying version of the same beat.

### Movie A
- **Builds:** the scope chip (`桌面\9月凭证 · 只读`) that stays visible the whole session; “**到现在为止,一个文件都没有被改动**” placed *above* the table; the undo record promised before the confirmation and honored in the receipt; the 14 photos + 3 unreadable files named as untouched rather than rounded down to a clean “126 个文件整理完毕”.
- **Destroys:** the same session with “为保护您的隐私,我们不会存储您的任何数据” in the footer and no scope chip; or a first response of “好的!请问我该按什么命名规则整理呢?”; or a receipt that says “整理完成 ✓” with no re-check and no mention of the 17 files it couldn't handle.

### Movie B
- **Builds:** the first message is “先别再点「修复」”; data-loss fear answered with a *count* (“417 条都在”), not reassurance; verified facts and hypotheses visibly separated; the vendor's “已修复 ✓” explicitly never repeated — replaced by a demonstrated export with row counts she can cross-check on her own screen; snapshot-before-touch.
- **Destroys:** “别担心,我来帮你看看” followed by a fix and “已经修复了,你再试试” — which is, beat for beat, what Lovable told her three times, and why she stopped believing products.

### Movie C
- **Builds:** every requirement carries its source (作业要求 / 评分表 / 录课 47:12); the literature list contains only papers she personally opened; the usage ledger that becomes the disclosure statement; Cut 3's refusal to write the graded sentences, stated in interest-language (“那 20 分就没了”) instead of morality-language.
- **Destroys:** a warm introduction (“我会尽力帮你写出优秀的论文!”); invented page numbers for “sources”; a disclosure statement promising “仅用于思路参考” when the session ledger says otherwise — the exact dishonesty that makes AI-use disclosure unenforceable everywhere.

---

## 8. Human-authority moments

Four tiers per movie: what Prompter may infer, may decide, may recommend but not decide, and what only the user may decide.

### Movie A — The Folder
- **May infer:** the naming convention (from his own 20 newest files); dates/counterparties/document types from filenames and readable content; which entries are duplicates of the same document; that `(3)` is a download counter, not a copy number.
- **May decide:** bucket assignments (sure/unsure/unreadable); collision suffixes; the 10-file test batch size; where the undo record lives.
- **May recommend but not decide:** date-first vs type-first (Cut 3's one fork); whether to connect a stronger OCR for the 14 photos; whether uncertain files stay untouched.
- **Only the user:** the trigger to rename; acceptance that the new names are findable *to him*; anything beyond the folder he brought (no subfolder reorganization without being asked); connecting new capabilities.

### Movie B — It Broke
- **May infer:** what broke (from version history and reproduced behavior); whether the ZIP backup is real (by opening it); that August data exists (by counting); which of the three fixes is the culprit.
- **May decide:** snapshot creation; reproduction runs; the weekly check schedule *if she accepts it*; retry timing.
- **May recommend but not decide:** fix vs rollback vs handoff vs wait (the four-way fork); surgical revert vs full rollback; whether useless fix-three code should be cleaned up; the backup cadence.
- **Only the user:** acceptance of “fixed” (Cut 3 makes this literal: “现在是你亲眼看的,不是我说了算”); spend/stop; whether to share the project with a human; keeping or dropping the tool.

### Movie C — The Deadline Pile
- **May infer:** the requirement set and its contradictions (rubric vs brief vs recording); which materials are sufficient; which literature is real and on-topic; her usage pattern for the brand fork (most-used apps).
- **May decide:** study schedule and reminders; search queries; quiz timing; formatting defaults; what goes into the AI-use ledger (factually).
- **May recommend but not decide:** brand comparison (“帮我比” gives a recommendation, she picks); satisfy-the-stricter on 3-vs-5 sources; which papers to keep (recommended shortlist, she opens and chooses); whether to email the professor.
- **Only the user:** the brand; the thesis; every graded sentence; the final wording of the disclosure; the submission itself (Prompter cannot reach 学习通 and says so).

---

## 9. No-dead-end behavior

Every movie covers at least one “Prompter cannot finish” situation; the pattern is preserve-then-route, never an error state.

| Movie | Dead end hit | What Prompter does instead |
|---|---|---|
| A | 3 encrypted/blank scans cannot be read; 14 photos unreliable to OCR | Left untouched and named honestly; offer: connect a stronger OCR with preview-before-trust, or leave them; the other 109 proceed |
| A | 2 files locked open in WPS during execution | Reported, skipped, retried at the end, listed in the receipt — never silently dropped |
| B | Root cause partly outside safe scope (platform-side interface change coming) | Protective manual route shown (“导出这事今天已经修好;10 月那次我来盯”); if a fix exceeds safe scope, a handoff package for a developer/客服 is generated — problem, verified facts, tried-and-failed list, what she wants — plus a precise task for Lovable's own agent if she prefers |
| B | She refuses project access (anti-scenario #13 territory) | The manual path: “把导出的空表和页面截图给我也行,我能看出的会少一半,但够起步” — access is negotiated, never begged |
| C | 2 needed papers are paywalled | Open-access equivalents first; then the library route with exact steps; then an optional drafted question to the professor/助教 — she sends it, not Prompter |
| C | 学习通 submission cannot be automated (personal login) | Declared out of reach; a submission checklist takes its place (“已核验” never claimed for what wasn't done) |
| C | Student stalls mid-week | The deadline clock is owned: three evening reminders, one progress report each — the goal survives her absence |

The Movie B handoff note deserves emphasis because it is the RF-1 “route, never dead-end” constant at its most load-bearing: a non-technical person's alternatives today are (a) more “已修复 ✓” from the conflicted vendor, or (b) a $50–$500 Fiverr gig where the first hour is spent explaining the problem. The handoff package collapses (b)'s first hour into an attachment.

---

## 10. Where the three movies genuinely diverge

These are real differences, not noise — and they pass through the product without breaking it:

1. **Where the material lives.** A is local disk; B is a third-party cloud project plus one local ZIP; C is local files plus a platform (学习通) Prompter explicitly cannot enter. The access surfaces differ per movie; the scope chip and the read-only-first rule are the invariants that make the differences legible.
2. **The dominant emotion.** A is *boredom* (a recurring chore); B is *fear* (data loss, sunk trust); C is *anxiety + temptation* (deadline, and a product that could cheat for her). The cuts modulate explanation load and warmth accordingly — B gets counts before comfort, C gets interest-language instead of moralizing — but none of them changes the character.
3. **What execution means.** A executes file operations; B executes diagnosis, snapshots, and one two-line fix inside someone else's cloud project; C executes almost nothing — its “hands” are transcription, search, and scheduling, and its refusal to write graded prose is a *feature*. Capability proportionality (RF-2 §12) is visible: A = inspect → preview → confirm → execute; B = inspect → verify → freeze → diagnose → fork → demonstrate; C = inspect → extract → fork → coordinate → review.
4. **Where the value lands.** A's value is the completed folder; B's is a *verified state* (“已核验” with cross-checkable numbers); C's is the human's own competence and an honest ledger. In C, “the unit of value is the Next Move” is under its most strain — the moves are small, and the value is the *sequence plus the boundary*.
5. **The verification object.** A verifies names match contents; B verifies behavior (export runs, counts match); C verifies *provenance* (requirements sourced, papers opened, ledger accurate). Three different objects, one discipline: nothing is called verified because it was attempted.

---

## 11. What felt forced

Recorded honestly, per RF-2 §24.11 — these are the places where the movies are staging reality:

1. **The readable-folder premise (Movie A).** All three cuts assume a text layer in most PDFs and well-formed content. Real WeChat-era folders skew photographic; in the field, the “14 uncertain” bucket could easily be the majority, and then Cut 1's beautiful table shrinks to a minority report. The honest fallback (photos bucket + OCR offer) exists but is *the* make-or-break capability for this scenario.
2. **The five-minute clock in Movie C.** Reading a 90-minute recording and producing a sourced requirement list by 2:30 is staged optimism; honest pacing puts the full list at 5–8 minutes. Cuts 1 and 3 survive this (the list is the session); Cut 2's scaffold-at-1:30 is the most staged beat in the document.
3. **Cut 2 of Movie C walks a knife's edge.** A scaffold with framework text pre-filled is structurally close to the essay mill with a conscience. The defense is that judgment slots are the *content* and the ledger records it — but a lazier implementation of this same cut is a disguised ghostwriter. The cut only works if the blanks are the product.
4. **Cut 3 of Movie C asks the user to accept less.** “I won't write it” is a harder sell the night before the deadline than any feature in this document. The movies assert the interest-language framing works; only owner/user exposure can confirm someone under deadline pressure doesn't just open a different tool.
5. **The receipts presuppose an execution substrate legacy Prompter deliberately never had.** Undo records, snapshots, verified restores, scheduled checks — “Capability implied” tags appear 6 times across the nine cuts, all clustered around *safe local execution with proof*. This is the single biggest conceptual leap from v0.17.0, and RF-2 records it without designing it (RF-2 §20).
6. **Everyone in these movies lets Prompter connect to things.** Lovable read-only tokens, folder access, calendar writes. Real users scatter along RF-1's trust chasm (anti-scenario #13); the movies uniformly cast trusting users, and only Movie B's cross-cut shows the refusal branch.


