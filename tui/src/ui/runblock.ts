import { truncateToWidth, type Component } from "@earendil-works/pi-tui";
import type { Language } from "../config.ts";
import { t } from "../i18n.ts";
import { theme } from "../theme.ts";
import { apart } from "./format.ts";

type StepStatus = "running" | "done" | "error";

interface Step {
  label: string;
  status: StepStatus;
}

const SPINNER = ["▘", "▝", "▗", "▖"];

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export class RunBlock implements Component {
  private phase: "running" | "done" | "error" = "running";
  private startedAt = Date.now();
  private endedAt = 0;
  private request = "";
  private steps: Step[] = [];
  private outputChars = 0;
  private frame = 0;
  private language: Language;
  private readonly labelKey: "evidence" | "compile";

  constructor(language: Language, labelKey: "evidence" | "compile" = "compile") {
    this.language = language;
    this.labelKey = labelKey;
  }

  private label(): string {
    return t(this.language, this.labelKey === "evidence" ? "run.evidence" : "run.compile");
  }

  start(request: string): void {
    this.phase = "running";
    this.startedAt = Date.now();
    this.endedAt = 0;
    this.request = request;
    this.steps = [];
    this.outputChars = 0;
    this.frame = 0;
  }

  tick(): void {
    this.frame = (this.frame + 1) % SPINNER.length;
  }

  note(label: string): void {
    this.steps.push({ label, status: "done" });
  }

  stepStart(label: string): void {
    const running = this.steps.find((step) => step.status === "running");
    if (running) running.status = "done";
    this.steps.push({ label, status: "running" });
  }

  stepDone(): void {
    const running = this.steps.find((step) => step.status === "running");
    if (running) running.status = "done";
  }

  stepError(label: string): void {
    const running = this.steps.find((step) => step.status === "running");
    if (running) running.status = "done";
    this.steps.push({ label, status: "error" });
  }

  addOutput(chars: number): void {
    this.outputChars += chars;
  }

  finish(ok: boolean): void {
    this.phase = ok ? "done" : "error";
    this.endedAt = Date.now();
    const running = this.steps.find((step) => step.status === "running");
    if (running) running.status = ok ? "done" : "error";
  }

  elapsedMs(): number {
    return (this.endedAt || Date.now()) - this.startedAt;
  }

  invalidate(): void {}

  setLanguage(language: Language): void {
    this.language = language;
  }

  render(width: number): string[] {
    const vars = { label: this.label() };
    const header = this.phase === "running"
      ? theme.accentBold(`${SPINNER[this.frame]} ${t(this.language, "run.running", vars)}`)
      : this.phase === "done"
        ? theme.success(`✓ ${t(this.language, "run.done", vars)}`)
        : theme.error(`✗ ${t(this.language, "run.failed", vars)}`);
    const lines = [
      apart(header, theme.muted(formatElapsed(this.elapsedMs())), Math.max(1, width - 4)),
      theme.accent("> ") + theme.muted(this.request),
      "",
    ];
    for (const step of this.steps) {
      const glyph = step.status === "done" ? theme.success("✓")
        : step.status === "error" ? theme.error("✗") : theme.accent("●");
      lines.push(glyph + " " + (step.status === "running" ? theme.bold(step.label) : theme.muted(step.label)));
    }
    if (this.phase === "running" || this.outputChars > 0) {
      lines.push(theme.muted(t(this.language, "run.output", {
        count: this.outputChars.toLocaleString(this.language === "zh" ? "zh-CN" : "en-US"),
      })));
    }
    return lines.map((line) => truncateToWidth("  " + line, width));
  }
}
