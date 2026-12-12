import { Markdown, truncateToWidth, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import type { RunRecord } from "../plan.ts";
import { theme } from "../theme.ts";
import type { WorkOrder, WorkOrderValidation } from "../workorders.ts";
import { formatElapsed } from "./card.ts";

export interface PlanView {
  runId: string;
  wo: WorkOrder;
  title: string;
  anchors: number;
  manual: number;
  briefChars: number;
  evidenceChars: number;
  warnings: string[];
  elapsedSeconds: number;
}

export function buildPlanView(
  run: RunRecord,
  validation: WorkOrderValidation,
  elapsedSeconds: number,
): PlanView {
  const wo = run.wo;
  return {
    runId: run.id,
    wo: wo ?? {
      path: "",
      name: "",
      id: run.request.id,
      sha: run.request.sha,
      run: "",
      language: "zh",
      title: "",
      anchors: [],
      deliverables: [],
      authorization: "",
      body: run.woRaw ?? "",
      brief: null,
      manual: null,
      done: null,
      sizeKB: 0,
      modified: new Date(),
      legacy: false,
    },
    title: wo?.title || run.request.raw.split(/\r?\n/)[0] || run.id,
    anchors: wo?.anchors.length ?? 0,
    manual: wo?.manual ? wo.manual.split(/\r?\n/).filter((line) => line.trim()).length : 0,
    briefChars: wo?.brief?.length ?? 0,
    evidenceChars: run.evidenceChars,
    warnings: validation.warnings,
    elapsedSeconds,
  };
}

export class PlanCard implements Component {
  private readonly view: PlanView;
  private readonly body: Markdown;
  private readonly language: Language;

  constructor(view: PlanView, language: Language = "zh") {
    this.view = view;
    this.language = language;
    this.body = new Markdown(view.wo.body, 0, 0, theme.markdown);
  }

  get plan(): PlanView {
    return this.view;
  }

  invalidate(): void {
    this.body.invalidate();
  }

  render(width: number): string[] {
    const v = this.view;
    const id = v.wo.id || v.runId.slice(-8);
    const lang = this.language;
    const lines: string[] = [
      theme.success(t(lang, "plan.compiled")) + theme.dim(`  ${formatElapsed(v.elapsedSeconds)}  ·  ${v.runId}`),
      theme.bold(truncateToWidth(v.title, width)),
      theme.muted(
        `anchors ${v.anchors}` +
          (v.manual > 0 ? ` · manual ${v.manual}` : "") +
          ` · ${t(lang, "plan.brief", { count: v.briefChars })}` +
          (v.evidenceChars > 0 ? ` · ${t(lang, "plan.evidence", { count: v.evidenceChars })}` : ""),
      ),
      theme.dim(truncateToWidth(v.wo.path, width)),
      "",
      ...this.body.render(width),
      "",
    ];

    for (const warning of v.warnings.slice(0, 4)) {
      lines.push(theme.warning("! " + truncateToWidth(warning, Math.max(10, width - 2))));
    }
    if (v.warnings.length > 0) lines.push("");

    lines.push(
      theme.accent("y") +
        theme.dim(" " + t(lang, "plan.copyRef", { id }) +
          "   b " + t(lang, "plan.copyBrief") +
          "   p " + t(lang, "plan.copyPath") +
          "   o " + t(lang, "plan.open") +
          "   r " + t(lang, "plan.recompile") +
          "   h " + t(lang, "plan.history") +
          "   n " + t(lang, "plan.new")),
    );
    lines.push(theme.dim(t(lang, "plan.keys")));
    return lines.map((line) => truncateToWidth(line, width));
  }
}
