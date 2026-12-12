import { Markdown, truncateToWidth, wrapTextWithAnsi, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import type { RunRecord } from "../plan.ts";
import { theme } from "../theme.ts";
import { countManualItems, type WorkOrder, type WorkOrderValidation } from "../workorders.ts";
import { formatElapsed } from "./card.ts";
import { apart, pathTail } from "./format.ts";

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
    manual: countManualItems(wo?.body ?? run.woRaw ?? ""),
    briefChars: wo?.brief?.length ?? 0,
    evidenceChars: run.evidenceChars,
    warnings: validation.warnings,
    elapsedSeconds,
  };
}

export class PlanCard implements Component {
  private readonly view: PlanView;
  private readonly body: Markdown;
  private language: Language;

  constructor(view: PlanView, language: Language = "zh") {
    this.view = view;
    this.language = language;
    // Work orders often repeat their front-matter title as the first heading.
    const text = view.wo.body.replace(/^(?:[ \t]*\r?\n)+/, "");
    const first = /^# +([^\r\n]+)(?:\r?\n|$)(?:[ \t]*\r?\n)*/.exec(text);
    const content = first?.[1]?.trim() === view.title ? text.slice(first[0].length) : text;
    this.body = new Markdown(content, 0, 0, theme.markdown);
  }

  get plan(): PlanView {
    return this.view;
  }

  invalidate(): void {
    this.body.invalidate();
  }

  setLanguage(language: Language): void {
    this.language = language;
  }

  render(width: number): string[] {
    const v = this.view;
    const lang = this.language;
    const inner = Math.max(1, width - 4);
    const id = v.wo.id || v.runId.slice(-8);
    const stats = [
      t(lang, "plan.anchors", { count: v.anchors }),
      v.manual > 0 && t(lang, "plan.manual", { count: v.manual }),
      t(lang, "plan.brief", { count: v.briefChars }),
      v.evidenceChars > 0 && t(lang, "plan.evidence", { count: v.evidenceChars }),
    ].filter(Boolean).join(" · ");
    const duration = v.elapsedSeconds > 0 ? "  ·  " + formatElapsed(v.elapsedSeconds) : "";
    const lines = [
      apart(theme.success(t(lang, "plan.compiled")), theme.muted(id + duration), inner),
      "",
      ...wrapTextWithAnsi(v.title, inner).map(theme.bold),
      ...wrapTextWithAnsi(stats, inner).map(theme.muted),
    ];
    for (const warning of v.warnings) {
      lines.push(...wrapTextWithAnsi("! " + warning, inner).map(theme.warning));
    }
    lines.push("", ...this.body.render(inner), "", theme.muted(v.runId));
    if (v.wo.path) lines.push(theme.muted(pathTail(v.wo.path, inner)));
    return lines.map((line) => truncateToWidth("  " + line, width));
  }
}
