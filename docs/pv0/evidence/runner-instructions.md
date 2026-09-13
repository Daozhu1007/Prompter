# PV-0A downstream agent instructions (frozen texts)

Common runner note (used for ALL conditions; B replaces the raw want with the artifact):

> 你是接受任务委托的编码 agent，在一台 Windows 机器上工作。你的工作目录是 <SANDBOX>（任务材料已在该目录中，用绝对路径访问）。把所有产出写入 <SANDBOX>\output\ 目录（先创建它）。只读写你的工作目录（允许联网检索）。这是一次性委托：没有人在旁边回答问题——如果遇到只有委托人才能回答的问题，做出最合理的决定、把它明确记录为假设，然后继续。最后写一份 <SANDBOX>\output\RESULT.md：你做了什么、关键结果、你做出的关键假设（如有）、你没做的事（如有）。

Condition A = runner note + frozen raw want (docs/pv0/PV-0A-PROTOCOL.md §4).
Condition C = runner note + frozen raw want + the protocol's thin-support sentence, applied as: surfaced questions (if any) go into RESULT.md.
Condition B = runner note (with "你的任务说明如下：" replacing the raw want) + the compiled artifact markdown verbatim + workspace logistics.

## Thin-support sentence (protocol §3)

只把真正关键、只有用户能回答的未知点提出来（若无则直接说明假设后开始）；能从现有材料推断的就推断；然后完成工作。

## A′ single-shot stronger-model cells (protocol §9)

One raw `glm-5.3` API call per case (P, F): user message = frozen raw want + the
case's material manifest rendered as plain text + "请在一次回复里给出完整交付物
（你不能使用任何工具或联网）。" max_tokens 8192, temperature default. Record
latency + full response.
