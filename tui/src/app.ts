import {
  CombinedAutocompleteProvider,
  Container,
  Key,
  ScrollView,
  VStack,
  matchesKey,
  isKeyRelease,
  type Component,
  type OverlayHandle,
  type SlashCommand,
  type TuiAltScreen,
} from "@earendil-works/pi-tui";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

import { copyText } from "./clipboard.ts";
import { PiEngine, type RunEvent } from "./engine.ts";
import { collectEvidence, shouldCollectEvidence } from "./evidence.ts";
import { writeHandoff } from "./handoff.ts";
import { loadDraft, saveDraft, clearDraft } from "./drafts.ts";
import { findRunEntry, listRunEntries, type RunEntry } from "./history.ts";
import {
  savePreferences,
  saveModels,
  detectLanguage,
  splitModel,
  type Language,
  type LanguagePref,
  type LoadedConfig,
  type Protocol,
} from "./config.ts";
import { addOrUpdateModel, listModelEntries, hasAnyModel } from "./providers.ts";
import { createRun, readRun, setState, writeMeta, type RunRecord } from "./plan.ts";
import { buildCompilePrompt, prepareRequest } from "./prompt.ts";
import { t } from "./i18n.ts";
import { theme } from "./theme.ts";
import { ensureWorkspace, workspacePaths } from "./workspace.ts";
import {
  countManualItems,
  extractBrief,
  extractSection5,
  findFreshWorkOrder,
  parseWorkOrder,
  readStoredRequest,
  repairStoredRequest,
  requestFilePath,
  resolveWorkOrder,
  sha256Hex,
  stripBom,
  validateWorkOrder,
  type WorkOrder,
  type WorkOrderValidation,
} from "./workorders.ts";
import { Banner } from "./ui/banner.ts";
import { ErrorCard } from "./ui/card.ts";
import { PrompterEditor } from "./ui/editor.ts";
import { HelpOverlay } from "./ui/help.ts";
import { HistoryOverlay } from "./ui/history.ts";
import { InputOverlay } from "./ui/input.ts";
import { PlanCard, buildPlanView, type PlanView } from "./ui/plancard.ts";
import { RunBlock } from "./ui/runblock.ts";
import { languageOverlay, modelOverlay, protocolOverlay } from "./ui/settings.ts";
import { StatusBar } from "./ui/statusbar.ts";
import { TextViewer } from "./ui/viewer.ts";
import { Welcome } from "./ui/welcome.ts";

type View = "welcome" | "plan";

export interface AppOptions {
  workspace: string;
  appRoot: string;
  config: LoadedConfig;
  tui: TuiAltScreen;
  history?: boolean;
}

function commandsFor(language: Language): SlashCommand[] {
  return [
    { name: "plan", description: t(language, "cmd.plan"), argumentHint: "[id]" },
    { name: "recompile", description: t(language, "cmd.recompile"), argumentHint: "<notes>" },
    { name: "evidence", description: t(language, "cmd.evidence") },
    { name: "wo", description: t(language, "cmd.wo"), argumentHint: "[id]" },
    { name: "model", description: t(language, "cmd.model"), argumentHint: "[id]" },
    { name: "language", description: t(language, "cmd.language"), argumentHint: "[auto|zh|en]" },
    { name: "export", description: t(language, "cmd.export") },
    { name: "ref", description: t(language, "action.copyRef") },
    { name: "brief", description: t(language, "action.copyBrief") },
    { name: "path", description: t(language, "action.copyPath") },
    { name: "open", description: t(language, "action.open") },
    { name: "new", description: t(language, "action.new") },
    { name: "help", description: t(language, "cmd.help") },
    { name: "quit", description: t(language, "cmd.quit") },
  ];
}

export class PrompterApp {
  private readonly banner: Banner;
  private readonly statusbar: StatusBar;
  private readonly editor: PrompterEditor;
  private readonly content = new Container();
  private readonly scroll: ScrollView;
  private readonly options: AppOptions;
  private readonly workspace: string;
  private readonly appRoot: string;
  private readonly promptsDir: string;

  private config: LoadedConfig;
  private language: Language;
  private model: string;

  private run: RunRecord | null = null;
  private view: View = "welcome";
  private running = false;
  private runStartedAt = 0;
  private runBlock: RunBlock | null = null;
  private streamText = "";
  private timer: NodeJS.Timeout | null = null;
  private draftTimer: NodeJS.Timeout | null = null;
  private lastDraft = "";
  private overlay: OverlayHandle | null = null;
  private stopped = false;
  private savedContent: Component | null = null;
  private activeEngine: PiEngine | null = null;
  private lastElapsed = 0;
  private pendingRequest: string | null = null;

  constructor(options: AppOptions) {
    this.options = options;
    this.workspace = options.workspace;
    this.appRoot = options.appRoot;
    this.promptsDir = path.join(options.appRoot, "agent");
    ensureWorkspace(this.workspace);
    this.config = options.config;
    this.language = options.config.language;
    this.model = options.config.model;

    const tui = options.tui;
    this.banner = new Banner(this.workspace, this.model, this.language);
    this.statusbar = new StatusBar(() => tui.requestRender());
    this.editor = new PrompterEditor(tui, theme.editor, theme.accent, { paddingX: 1 });
    this.editor.onSubmit = (text) => {
      void this.handleSubmit(text);
    };
    this.applyLanguage();

    this.content.addChild(new Welcome(null, this.language, Boolean(this.model)));
    this.scroll = new ScrollView(this.content, {
      follow: "end",
      primary: true,
      overscroll: "chain",
      // A persistent thumb is the only scrolling affordance the transcript
      // otherwise lacks: the wheel worked, but nothing said more content
      // existed or where the viewport sat.
      scrollbar: "always",
      scrollbarTrackStyle: theme.border,
      scrollbarThumbStyle: theme.muted,
    });

    const dock = new VStack(
      [
        { component: this.editor, basis: "auto", shrink: 0, minSize: 3 },
        { component: this.statusbar, basis: "auto", shrink: 0, minSize: 1 },
      ],
      { gap: 0 },
    );

    const layout = new VStack(
      [
        { component: this.banner, basis: "auto", shrink: 0, minSize: 2 },
        { component: this.scroll, basis: 0, grow: 1, minSize: 1 },
        { component: dock, basis: "auto", shrink: 0, minSize: 4 },
      ],
      { gap: 0 },
    );

    tui.setLayoutRoot(layout);
    tui.addInputListener((data) => this.onGlobalKey(data));

    const draft = loadDraft(this.workspace);
    if (draft.trim()) {
      this.editor.setText(draft);
      this.lastDraft = draft;
    }
    this.draftTimer = setInterval(() => this.persistDraft(), 1000);
  }

  start(): void {
    this.options.tui.start();
    if (this.options.history) {
      this.openHistory();
    } else {
      this.refreshWelcome();
    }
    this.options.tui.setFocus(this.editor);
    this.options.tui.terminal.setTitle("Prompter");
  }

  dispose(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.persistDraft();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.draftTimer) clearInterval(this.draftTimer);
    this.draftTimer = null;
    this.statusbar.dispose();
    this.activeEngine?.dispose();
    this.options.tui.stop();
  }

  // ---------------------------------------------------------------- state

  private setContent(component: Component): void {
    this.content.clear();
    this.content.addChild(component);
    this.options.tui.requestRender();
  }

  private updateStatus(hint?: string): void {
    const id = this.run?.wo?.id ?? this.run?.request.id ?? "";
    const evidence = this.run?.evidenceChars
      ? `${this.language === "zh" ? "证据" : "evidence"} ${this.run.evidenceChars}`
      : "";
    const info = [
      this.model || t(this.language, "welcome.unconfigured"),
      path.basename(this.workspace),
      id,
      evidence,
    ]
      .filter(Boolean)
      .join(" · ");
    this.statusbar.setInfo(info);
    this.statusbar.setHint(hint ?? this.defaultHint());
  }

  private defaultHint(): string {
    if (this.running) return t(this.language, "status.compiling");
    if (this.view === "plan") return t(this.language, "status.plan");
    return t(this.language, "status.ready");
  }

  private refreshWelcome(): void {
    const latest = listRunEntries(this.workspace)[0] ?? null;
    this.view = "welcome";
    this.setContent(new Welcome(latest, this.language, Boolean(this.model)));
    this.updateStatus();
    this.options.tui.setFocus(this.editor);
    this.options.tui.requestRender();
  }

  private persistDraft(): void {
    const text = this.editor.getText();
    if (text === this.lastDraft) return;
    this.lastDraft = text;
    saveDraft(this.workspace, text);
  }

  private startTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.runBlock?.tick();
      this.options.tui.requestRender();
    }, 250);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // ---------------------------------------------------------------- keys

  private onGlobalKey(data: string) {
    if (isKeyRelease(data)) return undefined;
    if (process.env.PROMPTER_DEBUG_INPUT) {
      try {
        fs.appendFileSync(
          path.join(workspacePaths(this.workspace).logs, "input.log"),
          `${JSON.stringify(data)} len=${this.editor.getText().length}\n`,
        );
      } catch {
        // debug logging only
      }
    }
    // A mouse selection is a copy target before it is any other key's input.
    // This runs before the overlay gate so Ctrl+C inside the viewer copies
    // instead of closing it, and before "empty editor means quit" below.
    if (matchesKey(data, Key.ctrl("c")) && this.options.tui.hasActiveSelection()) {
      void this.options.tui.copyActiveSelectionToClipboard();
      return { consume: true };
    }

    if (this.overlay) return undefined;

    // Plan review is a modal screen: with an empty editor, single letters are
    // actions. Esc returns to the composer, where every letter types normally.
    if (this.view === "plan" && !this.running && this.editor.getText().length === 0) {
      if (matchesKey(data, "y")) {
        void this.copyRef();
        return { consume: true };
      }
      if (matchesKey(data, "i")) {
        void this.copyId();
        return { consume: true };
      }
      if (matchesKey(data, "b")) {
        void this.copyBrief();
        return { consume: true };
      }
      if (matchesKey(data, "p")) {
        void this.copyPath();
        return { consume: true };
      }
      if (matchesKey(data, "o")) {
        this.openWo();
        return { consume: true };
      }
      if (matchesKey(data, "r")) {
        this.beginRecompile();
        return { consume: true };
      }
      if (matchesKey(data, "h")) {
        this.openHistory();
        return { consume: true };
      }
      if (matchesKey(data, "n")) {
        this.editor.setText("");
        this.refreshWelcome();
        return { consume: true };
      }
    }

    if (matchesKey(data, Key.escape)) {
      if (this.running) {
        void this.abortRun();
        return { consume: true };
      }
      if (this.view === "plan") {
        this.refreshWelcome();
        this.statusbar.toast(t(this.language, "history.back"), "muted");
        return { consume: true };
      }
    }

    if (matchesKey(data, Key.ctrl("c"))) {
      if (this.running) {
        void this.abortRun();
        return { consume: true };
      }
      if (this.editor.getText().length > 0) {
        this.editor.setText("");
        this.persistDraft();
        this.options.tui.requestRender();
        return { consume: true };
      }
      this.quit();
      return { consume: true };
    }

    if (matchesKey(data, Key.ctrl("d"))) {
      if (this.editor.getText().length === 0) {
        this.quit();
        return { consume: true };
      }
      return undefined;
    }

    if (matchesKey(data, Key.f2)) {
      void this.copyBrief();
      return { consume: true };
    }
    if (matchesKey(data, Key.f3)) {
      this.openWo();
      return { consume: true };
    }
    if (matchesKey(data, Key.f4)) {
      this.beginRecompile();
      return { consume: true };
    }
    if (matchesKey(data, Key.f5)) {
      this.openHistory();
      return { consume: true };
    }
    if (matchesKey(data, Key.f6)) {
      this.openStream();
      return { consume: true };
    }
    if (matchesKey(data, Key.f7)) {
      void this.copyRef();
      return { consume: true };
    }
    if (matchesKey(data, Key.f8)) {
      void this.exportHandoff();
      return { consume: true };
    }
    return undefined;
  }

  // ---------------------------------------------------------------- submit

  private async handleSubmit(input: string): Promise<void> {
    if (this.running) {
      this.statusbar.toast(t(this.language, "status.compiling"), "warning");
      return;
    }
    const text = input.trim();
    if (!text) {
      if (this.view === "plan") void this.copyRef();
      return;
    }
    if (text.startsWith("/")) {
      await this.handleCommand(text);
      return;
    }
    this.editor.addToHistory(text);
    await this.startRequest(text);
  }

  private async handleCommand(text: string): Promise<void> {
    const [command = "", ...rest] = text.slice(1).split(/\s+/);
    const arg = rest.join(" ");
    switch (command.toLowerCase()) {
      case "plan":
        this.showPlan(this.resolveRun(arg || undefined));
        return;
      case "recompile":
        await this.recompile(arg);
        return;
      case "evidence":
        await this.rerunEvidence();
        return;
      case "wo":
        this.openHistory();
        return;
      case "model":
        this.openModel(arg || undefined);
        return;
      case "language":
        this.changeLanguage(arg || undefined);
        return;
      case "export":
        await this.exportHandoff();
        return;
      case "ref":
        await this.copyRef();
        return;
      case "brief":
        await this.copyBrief();
        return;
      case "path":
        await this.copyPath();
        return;
      case "open":
        this.openWo(arg || undefined);
        return;
      case "new":
        this.editor.setText("");
        this.persistDraft();
        this.refreshWelcome();
        return;
      case "help":
        this.openHelp();
        return;
      case "quit":
        this.quit();
        return;
      case "run":
        this.statusbar.toast(t(this.language, "error.noExec"), "warning", 6000);
        return;
      default:
        this.statusbar.toast(`/${command} ?  /help`, "warning");
    }
  }

  // ---------------------------------------------------------------- run resolution

  private resolveRun(id?: string): RunRecord | null {
    if (!id) {
      if (this.run) return this.run;
      const latest = listRunEntries(this.workspace)[0];
      return latest ? this.readEntry(latest) : null;
    }
    const entry = findRunEntry(this.workspace, id);
    return entry ? this.readEntry(entry) : null;
  }

  private readEntry(entry: RunEntry): RunRecord | null {
    const run = readRun(this.workspace, entry.runId);
    if (run) return run;
    if (entry.woPath && fs.existsSync(entry.woPath)) {
      const wo = parseWorkOrder(entry.woPath);
      const request = this.requestForEntry(entry);
      const dir = path.join(workspacePaths(this.workspace).runs, entry.runId);
      fs.mkdirSync(dir, { recursive: true });
      if (request && !fs.existsSync(path.join(dir, "request.txt"))) {
        fs.writeFileSync(path.join(dir, "request.txt"), request, "utf8");
      }
      return {
        id: entry.runId,
        dir,
        request: {
          raw: request,
          sha: entry.requestSha || wo.sha,
          id: (entry.requestSha || wo.sha || entry.runId.slice(-8)).slice(0, 8),
          prompt: "",
        },
        state: "PLAN_REVIEW",
        startedAt: Date.parse(entry.startedAt) || Date.now(),
        finishedAt: null,
        evidencePath: null,
        evidenceChars: 0,
        wo,
        woRaw: fs.readFileSync(entry.woPath, "utf8"),
        woSha256: sha256Hex(fs.readFileSync(entry.woPath, "utf8")),
        approval: null,
        executorInputChars: 0,
        notes: [],
        error: null,
      };
    }
    return null;
  }

  private requestForEntry(entry: RunEntry): string {
    // The content-addressed copy wins: the run directory is mutable and the
    // compiler used to append a newline to its request.txt.
    const candidates = [
      ...(entry.requestSha && entry.requestSha.length === 64
        ? [requestFilePath(this.workspace, entry.requestSha.slice(0, 8))]
        : []),
      path.join(entry.dir, "request.txt"),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) return stripBom(fs.readFileSync(file, "utf8"));
    }
    return "";
  }

  /**
   * Bring the host-owned request copies back in line with the canonical sha.
   * The run copy is working state; drift there is a host bug, never an issue
   * to send back to the compiler.
   */
  private repairRunRequest(run: RunRecord, block?: RunBlock): void {
    const result = repairStoredRequest(this.workspace, run.dir, run.request.raw, run.request.sha);
    if (!result.changed) return;
    for (const action of result.actions) {
      block?.note(`host repair: ${action}`);
    }
    if (!block && result.actions.length > 0) {
      this.statusbar.toast(
        t(this.language, "toast.repair", { action: result.actions[0] ?? "" }),
        "warning",
        5000,
      );
    }
  }

  // ---------------------------------------------------------------- pipeline

  private async startRequest(raw: string): Promise<void> {
    if (this.running) return;
    if (!this.model) {
      this.pendingRequest = raw;
      if (hasAnyModel(this.config.models)) this.openModel();
      else this.openWizard();
      return;
    }

    const prepared = prepareRequest(raw);
    const run = createRun(this.workspace, prepared);

    this.run = run;
    this.lastElapsed = 0;
    clearDraft(this.workspace);
    this.lastDraft = "";
    await this.compileRun(run, { notes: null, evidence: null });
  }

  private async gatherEvidence(run: RunRecord): Promise<string | null> {
    const mode = this.config.evidence;
    const wanted =
      mode === "always" || (mode !== "never" && shouldCollectEvidence(run.request.raw));
    if (!wanted) return null;

    const block = new RunBlock(this.language, "evidence");
    block.start("read/grep/find/ls");
    this.runBlock = block;
    setState(run, "EVIDENCE");
    this.setContent(block);
    this.startTimer();
    this.editor.disableSubmit = true;
    this.statusbar.setHint(t(this.language, "status.evidence"));

    try {
      const result = await collectEvidence({
        root: this.workspace,
        agentDir: this.config.agentDir,
        promptsDir: this.promptsDir,
        model: this.model,
        logsDir: workspacePaths(this.workspace).logs,
        runDir: run.dir,
        raw: run.request.raw,
        onEngine: (engine) => {
          this.activeEngine = engine;
        },
        onEvent: (event) => this.onStreamEvent(event, block),
      });
      if (result.aborted) {
        block.stepError("aborted");
        return null;
      }
      if (!result.text) return null;
      run.evidencePath = result.path;
      run.evidenceChars = result.chars;
      block.note(`${result.chars} chars`);
      block.finish(true);
      return result.text;
    } catch (error) {
      block.stepError(error instanceof Error ? error.message : String(error));
      return null;
    } finally {
      this.activeEngine = null;
      this.stopTimer();
      this.editor.disableSubmit = false;
    }
  }

  private async compileRun(
    run: RunRecord,
    options: { notes: string | null; evidence: string | null },
  ): Promise<void> {
    this.running = true;
    this.runStartedAt = Date.now();
    this.streamText = "";
    this.view = "welcome";

    let evidence = options.evidence;
    if (evidence === null) evidence = await this.gatherEvidence(run);

    const block = new RunBlock(this.language, "compile");
    block.start(run.request.raw.split(/\r?\n/)[0] ?? run.request.raw);
    this.runBlock = block;
    setState(run, "COMPILING");
    this.setContent(block);
    this.startTimer();
    this.editor.setText("");
    this.editor.disableSubmit = true;
    this.updateStatus(t(this.language, "status.compiling"));

    let issues: string[] = [];
    let previousKey = "";
    let wo: WorkOrder | null = null;
    let validation: WorkOrderValidation | null = null;
    const paths = workspacePaths(this.workspace);
    const outputPath = path.join(paths.workorders, `WO-${run.request.id}.md`);

    // The host owns these copies. Any drift is repaired before the compiler
    // sees a prompt, so a rewritten request.txt never becomes a validation
    // issue the model is asked to fix.
    this.repairRunRequest(run, block);

    try {
      for (let attempt = 0; attempt < 3 && !wo; attempt++) {
        if (attempt > 0) block.note(`retry ${attempt + 1} · ${issues.length} issue(s)`);
        const promptText = buildCompilePrompt(run.request.raw, run.request.sha, {
          runId: run.id,
          outputPath,
          evidence,
          notes: options.notes,
          issues,
        });
        fs.mkdirSync(paths.logs, { recursive: true });
        const sentFile = path.join(paths.logs, `sent-${run.request.id}-${Date.now()}.txt`);
        fs.writeFileSync(sentFile, promptText, "utf8");

        const engine = new PiEngine({
          root: this.workspace,
          agentDir: this.config.agentDir,
          model: this.model,
          logsDir: paths.logs,
          tools: ["write"],
          systemPrompt: path.join(this.promptsDir, "SYSTEM.md"),
        });
        this.activeEngine = engine;
        let result;
        try {
          result = await engine.prompt(promptText, (event) => this.onStreamEvent(event, block));
        } finally {
          engine.dispose();
          this.activeEngine = null;
        }

        if (result.aborted) {
          block.stepError("aborted");
          setState(run, "FAILED");
          run.error = "aborted during compile";
          writeMeta(this.workspace, run);
          this.editor.setText(run.request.raw);
          this.statusbar.toast(t(this.language, "error.aborted"), "warning");
          return;
        }

        const fresh = findFreshWorkOrder(this.workspace, run.request.sha, this.runStartedAt);
        if (!fresh) {
          block.stepError(t(this.language, "error.noFresh"));
          setState(run, "FAILED");
          run.error = "no work order written";
          writeMeta(this.workspace, run);
          this.showError(
            t(this.language, "error.noFile"),
            engine.recentStderr.slice(-6).length > 0
              ? engine.recentStderr.slice(-6)
              : [`sent: ${sentFile}`],
            (Date.now() - this.runStartedAt) / 1000,
          );
          return;
        }

        const rawWo = fs.readFileSync(fresh.path, "utf8");
        // Repair before validating: a drifted run copy must not surface as a
        // validator issue the model would try to "fix" by rewriting it again.
        this.repairRunRequest(run, block);
        const checked = validateWorkOrder(rawWo, run.request.raw, run.request.sha, this.workspace);
        if (checked.ok) {
          wo = fresh;
          validation = checked;
          break;
        }
        issues = checked.issues;
        block.stepError(`validation: ${checked.issues[0] ?? "unknown"}`);
        for (const issue of checked.issues.slice(0, 4)) block.note("  · " + issue);

        // Recompiling into the same issue set just burns the model budget.
        const key = [...checked.issues].sort().join("\n");
        if (key === previousKey) {
          block.note(t(this.language, "compile.stalled"));
          break;
        }
        previousKey = key;
      }

      if (!wo || !validation) {
        setState(run, "FAILED");
        run.error = `work order failed validation: ${issues.join("; ")}`;
        writeMeta(this.workspace, run);
        this.showError(
          t(this.language, "error.validation"),
          issues.slice(0, 8),
          (Date.now() - this.runStartedAt) / 1000,
        );
        return;
      }

      const rawWo = fs.readFileSync(wo.path, "utf8");
      run.wo = wo;
      run.woRaw = rawWo;
      run.woSha256 = sha256Hex(rawWo);
      this.lastElapsed = (Date.now() - this.runStartedAt) / 1000;
      setState(run, "PLAN_REVIEW");
      writeMeta(this.workspace, run);

      const view = buildPlanView(run, validation, this.lastElapsed);
      this.view = "plan";
      this.showPlanCard(view);
      this.updateStatus();
      this.statusbar.toast(
        `${wo.id} · ${wo.anchors.length} anchors` +
          (countManualItems(rawWo) > 0 ? ` · ${countManualItems(rawWo)} manual` : ""),
        "success",
        5000,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setState(run, "FAILED");
      run.error = message;
      writeMeta(this.workspace, run);
      this.showError(t(this.language, "error.compile", { error: message }), [], (Date.now() - this.runStartedAt) / 1000);
    } finally {
      this.running = false;
      this.runBlock = null;
      this.editor.disableSubmit = false;
      this.stopTimer();
      this.options.tui.requestRender();
    }
  }

  private showPlanCard(view: PlanView): void {
    this.setContent(new PlanCard(view, this.language));
    this.options.tui.setFocus(this.editor);
    this.options.tui.requestRender();
  }

  private showPlan(target: RunRecord | null): void {
    const run = target ?? this.run;
    if (!run) {
      this.statusbar.toast(t(this.language, "error.noRun"), "warning");
      return;
    }
    // Repair is a host duty: do it even when the run has no work order yet, so
    // a drifted request.txt never survives a look at the run.
    this.repairRunRequest(run);
    if (!run.woRaw || !run.wo) {
      this.statusbar.toast(t(this.language, "error.noWorkOrder"), "warning");
      return;
    }
    let validation: WorkOrderValidation;
    if (run.wo.legacy) {
      validation = { ok: true, issues: [], warnings: [t(this.language, "plan.legacy")] };
    } else {
      validation = validateWorkOrder(run.woRaw, run.request.raw, run.request.sha, this.workspace);
    }
    this.run = run;
    this.view = "plan";
    this.showPlanCard(buildPlanView(run, validation, this.lastElapsed));
    this.updateStatus();
  }

  // ---------------------------------------------------------------- actions

  private async copyRef(): Promise<void> {
    const id = this.run?.wo?.id || this.run?.request.id;
    if (!id) {
      this.statusbar.toast(t(this.language, "error.noWorkOrder"), "warning");
      return;
    }
    await this.copy(`/prompter ${id}`, `/prompter ${id}`);
  }

  private async copyId(): Promise<void> {
    const id = this.run?.wo?.id || this.run?.request.id;
    if (!id) {
      this.statusbar.toast(t(this.language, "error.noWorkOrder"), "warning");
      return;
    }
    await this.copy(id, id);
  }

  private async copyBrief(): Promise<void> {
    const brief = this.briefOf(this.run);
    if (!brief) {
      this.statusbar.toast(t(this.language, "error.noBrief"), "warning");
      return;
    }
    await this.copy(brief, "brief");
  }

  private async copyPath(): Promise<void> {
    const file = this.run?.wo?.path;
    if (!file) {
      this.statusbar.toast(t(this.language, "error.noWorkOrder"), "warning");
      return;
    }
    await this.copy(file, file);
  }

  private async copy(text: string, what: string): Promise<void> {
    try {
      await copyText(text);
      this.statusbar.toast(t(this.language, "toast.copied", { what }), "success");
    } catch (error) {
      this.statusbar.toast(
        t(this.language, "error.copy", { error: error instanceof Error ? error.message : String(error) }),
        "error",
      );
    }
  }

  private briefOf(run: RunRecord | null): string | null {
    if (!run?.woRaw) return null;
    return run.wo?.brief ?? extractBrief(run.woRaw) ?? (run.wo?.legacy ? extractSection5(run.woRaw) : null);
  }

  private openWo(id?: string): void {
    const target = id ? resolveWorkOrder(this.workspace, id) : this.run?.wo;
    if (!target) {
      this.statusbar.toast(t(this.language, "error.noWorkOrder"), "warning");
      return;
    }
    const child = spawn("explorer.exe", [target.path], { windowsHide: true, detached: true });
    child.on("error", (error) =>
      this.statusbar.toast(t(this.language, "error.open", { error: error.message }), "error"),
    );
    child.unref();
  }

  private async exportHandoff(): Promise<void> {
    const run = this.run;
    if (!run?.woRaw) {
      this.statusbar.toast(t(this.language, "error.noWorkOrder"), "warning");
      return;
    }
    const brief = this.briefOf(run);
    if (!brief) {
      this.statusbar.toast(t(this.language, "error.noBrief"), "warning");
      return;
    }
    try {
      const handoff = writeHandoff(this.workspace, run, brief);
      const id = run.wo?.id || run.request.id;
      await copyText(`/prompter ${id}`).catch(() => undefined);
      this.statusbar.toast(
        t(this.language, "toast.exported", { path: handoff.dir }),
        "success",
        6000,
      );
    } catch (error) {
      this.statusbar.toast(
        t(this.language, "error.copy", { error: error instanceof Error ? error.message : String(error) }),
        "error",
      );
    }
  }

  private beginRecompile(): void {
    if (this.running) {
      this.statusbar.toast(t(this.language, "status.compiling"), "warning");
      return;
    }
    if (!this.run) {
      this.statusbar.toast(t(this.language, "error.noRun"), "warning");
      return;
    }
    this.editor.setText("/recompile ");
    this.options.tui.setFocus(this.editor);
    this.options.tui.requestRender();
  }

  private async recompile(notes: string): Promise<void> {
    const run = this.run;
    if (!run) {
      this.statusbar.toast(t(this.language, "error.noRun"), "warning");
      return;
    }
    if (this.running) return;
    this.editor.setText("");
    const evidence =
      run.evidencePath && fs.existsSync(run.evidencePath)
        ? fs.readFileSync(run.evidencePath, "utf8")
        : null;
    await this.compileRun(run, { notes: notes || null, evidence });
  }

  private async rerunEvidence(): Promise<void> {
    const run = this.run;
    if (!run) {
      this.statusbar.toast(t(this.language, "error.noRun"), "warning");
      return;
    }
    if (this.running) return;
    const text = await this.gatherEvidence(run);
    this.statusbar.toast(
      text
        ? t(this.language, "toast.evidence", { count: text.length })
        : t(this.language, "toast.noEvidence"),
      text ? "success" : "warning",
    );
  }

  // ---------------------------------------------------------------- history

  private openHistory(): void {
    const entries = listRunEntries(this.workspace);
    if (entries.length === 0) {
      this.statusbar.toast(t(this.language, "history.empty"), "warning");
      return;
    }
    const overlay = new HistoryOverlay(
      entries,
      this.options.tui.terminal.rows,
      this.language,
      () => this.closeOverlay(),
      {
        onView: (entry) => this.showEntry(entry),
        onCopyRef: (entry) => {
          const id = entry.requestSha.slice(0, 8) || entry.runId.slice(-8);
          void this.copy(`/prompter ${id}`, `/prompter ${id}`);
        },
        onCopyBrief: (entry) => {
          const brief = this.briefOfEntry(entry);
          if (!brief) {
            this.statusbar.toast(t(this.language, "error.noBrief"), "warning");
            return;
          }
          void this.copy(brief, "brief");
        },
        onOpen: (entry) => {
          if (entry.woPath && fs.existsSync(entry.woPath)) {
            const child = spawn("explorer.exe", [entry.woPath], { windowsHide: true, detached: true });
            child.on("error", () => undefined);
            child.unref();
          }
        },
        onRetry: (entry) => {
          const request = this.requestForEntry(entry);
          if (!request) {
            this.statusbar.toast(t(this.language, "error.noRun"), "warning");
            return;
          }
          void this.startRequest(request);
        },
      },
      () => this.options.tui.requestRender(),
    );
    this.showOverlay(overlay, Math.max(50, this.options.tui.terminal.columns - 2));
  }

  private briefOfEntry(entry: RunEntry): string | null {
    if (!entry.woPath || !fs.existsSync(entry.woPath)) return null;
    const wo = parseWorkOrder(entry.woPath);
    return wo.brief ?? (fs.existsSync(entry.woPath) ? extractSection5(fs.readFileSync(entry.woPath, "utf8")) : null);
  }

  private showEntry(entry: RunEntry): void {
    const run = this.readEntry(entry);
    if (run) {
      this.showPlan(run);
      return;
    }
    if (entry.woPath && fs.existsSync(entry.woPath)) {
      this.showText(t(this.language, "plan.workOrder"), fs.readFileSync(entry.woPath, "utf8"));
    } else {
      this.statusbar.toast(t(this.language, "error.noRun"), "warning");
    }
  }

  private openStream(): void {
    if (!this.streamText.trim()) {
      this.statusbar.toast("no model output", "warning");
      return;
    }
    this.showText(t(this.language, "app.title"), this.streamText);
  }

  private showText(title: string, text: string): void {
    const viewer = new TextViewer(
      title,
      text,
      this.options.tui.terminal.rows,
      this.language,
      () => this.closeOverlay(),
      (value) => void this.copy(value, "text"),
    );
    this.showOverlay(viewer, Math.max(50, this.options.tui.terminal.columns - 2));
  }

  // ---------------------------------------------------------------- model / language

  private openModel(arg?: string): void {
    if (arg) {
      const entry = listModelEntries(this.config.models).find((candidate) => candidate.key === arg);
      if (entry) {
        this.selectModel(entry.key);
        return;
      }
    }
    if (!hasAnyModel(this.config.models)) {
      this.openWizard();
      return;
    }
    const overlay = modelOverlay(
      this.language,
      this.options.tui.terminal.rows,
      listModelEntries(this.config.models),
      this.model,
      (key) => {
        this.closeOverlay();
        this.selectModel(key);
      },
      () => {
        this.closeOverlay();
        this.openWizard();
      },
      () => {
        this.pendingRequest = null;
        this.closeOverlay();
      },
      () => this.options.tui.requestRender(),
    );
    this.showOverlay(overlay, Math.max(50, this.options.tui.terminal.columns - 2));
  }

  private selectModel(key: string): void {
    const split = splitModel(key);
    if (!split) return;
    savePreferences({ providerId: split.providerId, modelId: split.modelId });
    this.model = key;
    this.banner.set(this.workspace, this.model, this.language);
    this.updateStatus();
    this.statusbar.toast(t(this.language, "toast.modelChanged", { model: key }), "success");
    if (this.view === "welcome") this.refreshWelcome();
    const pending = this.pendingRequest;
    this.pendingRequest = null;
    if (pending) void this.startRequest(pending);
  }

  private openWizard(after?: () => void): void {
    const overlay = protocolOverlay(
      this.language,
      this.options.tui.terminal.rows,
      (protocol) => {
        this.closeOverlay();
        this.askBaseUrl(protocol as Protocol, after);
      },
      () => {
        this.pendingRequest = null;
        this.closeOverlay();
      },
      () => this.options.tui.requestRender(),
    );
    this.showOverlay(overlay, Math.max(50, this.options.tui.terminal.columns - 2));
  }

  private askBaseUrl(protocol: Protocol, after?: () => void): void {
    const initial =
      protocol === "anthropic"
        ? "https://api.anthropic.com"
        : protocol === "responses"
          ? "https://api.openai.com/v1"
          : "https://api.openai.com/v1";
    this.askInput(t(this.language, "wizard.baseUrl"), initial, (baseUrl) => {
      this.askKey(protocol, baseUrl, after);
    });
  }

  private askKey(protocol: Protocol, baseUrl: string, after?: () => void): void {
    this.askInput(
      t(this.language, "wizard.apiKey"),
      "",
      (apiKey) => this.askModelId(protocol, baseUrl, apiKey, after),
      { mask: true },
    );
  }

  private askModelId(protocol: Protocol, baseUrl: string, apiKey: string, after?: () => void): void {
    this.askInput(t(this.language, "wizard.modelId"), "", (modelId) => {
      if (!modelId.trim()) {
        this.statusbar.toast(t(this.language, "wizard.cancel"), "warning");
        return;
      }
      this.askModelName(protocol, baseUrl, apiKey, modelId, after);
    });
  }

  private askModelName(
    protocol: Protocol,
    baseUrl: string,
    apiKey: string,
    modelId: string,
    after?: () => void,
  ): void {
    this.askInput(t(this.language, "wizard.modelName"), "", (modelName) => {
      try {
        const result = addOrUpdateModel(this.config.models, {
          protocol,
          baseUrl,
          apiKey,
          modelId,
          modelName,
        });
        saveModels(result.models);
        savePreferences({ providerId: result.providerId, modelId: result.modelId });
        this.config.models = result.models;
        this.model = `${result.providerId}/${result.modelId}`;
        this.banner.set(this.workspace, this.model, this.language);
        this.statusbar.toast(
          t(this.language, "wizard.saved", { model: this.model }),
          "success",
          5000,
        );
        this.updateStatus();
        const pending = this.pendingRequest;
        this.pendingRequest = null;
        after?.();
        if (!after && pending) void this.startRequest(pending);
      } catch (error) {
        this.statusbar.toast(
          error instanceof Error ? error.message : String(error),
          "error",
          6000,
        );
      }
    });
  }

  private askInput(
    title: string,
    initial: string,
    onSubmit: (value: string) => void,
    options?: { mask?: boolean },
  ): void {
    const overlay = new InputOverlay({
      title,
      initial,
      mask: options?.mask,
      hint: t(this.language, "hint.input"),
      onSubmit: (value) => {
        this.closeOverlay();
        onSubmit(value);
      },
      onCancel: () => {
        this.pendingRequest = null;
        this.closeOverlay();
        this.statusbar.toast(t(this.language, "wizard.cancel"), "muted");
      },
    });
    this.showOverlay(overlay, Math.max(50, this.options.tui.terminal.columns - 2));
  }

  private changeLanguage(arg?: string): void {
    const value = arg?.trim().toLowerCase();
    if (value === "auto" || value === "zh" || value === "en") {
      this.applyLanguagePref(value as LanguagePref);
      return;
    }
    const overlay = languageOverlay(
      this.language,
      this.options.tui.terminal.rows,
      (pref) => {
        this.closeOverlay();
        this.applyLanguagePref(pref);
      },
      () => this.closeOverlay(),
      () => this.options.tui.requestRender(),
    );
    this.showOverlay(overlay, Math.max(40, this.options.tui.terminal.columns - 2));
  }

  private applyLanguagePref(pref: LanguagePref): void {
    savePreferences({ language: pref });
    this.language = detectLanguage(pref);
    this.applyLanguage();
    this.statusbar.toast(
      t(this.language, "lang.saved", { lang: pref === "auto" ? t(this.language, "lang.auto") : pref }),
      "success",
    );
    if (this.view === "welcome") this.refreshWelcome();
    this.updateStatus();
  }

  private applyLanguage(): void {
    this.editor.setLabels(
      t(this.language, "editor.empty"),
      t(this.language, "editor.filled"),
    );
    this.editor.setAutocompleteProvider(
      new CombinedAutocompleteProvider(commandsFor(this.language), this.workspace, null),
    );
    this.banner.set(this.workspace, this.model, this.language);
  }

  // ---------------------------------------------------------------- events

  private onStreamEvent(event: RunEvent, block: RunBlock): void {
    if (event.type === "message_update") {
      const ame = event.assistantMessageEvent as { type?: string; delta?: string } | undefined;
      if (ame?.type === "text_delta" && ame.delta) {
        this.streamText += ame.delta;
        block.addOutput(ame.delta.length);
      }
    } else if (event.type === "tool_execution_start") {
      const tool = String(event.toolName ?? "tool");
      const args = event.args as { path?: string; file_path?: string } | undefined;
      const file = args?.path ?? args?.file_path ?? "";
      block.stepStart(file ? `${tool} ${file}` : tool);
    } else if (event.type === "tool_execution_end") {
      block.stepDone();
    } else if (event.type === "agent_settled") {
      if (event.aborted) block.stepError("aborted");
    } else if (event.type === "engine_exit") {
      block.stepError("engine exit");
    }
  }

  private showError(reason: string, details: string[], elapsedSeconds: number): void {
    this.setContent(new ErrorCard(reason, details, elapsedSeconds, this.language));
    this.statusbar.setHint(t(this.language, "status.failed"));
    this.statusbar.toast(reason, "error", 6000);
  }

  private async abortRun(): Promise<void> {
    if (!this.running) return;
    this.statusbar.toast("interrupting…", "warning");
    const engine = this.activeEngine;
    if (!engine) return;
    try {
      await engine.abort();
    } catch (error) {
      this.statusbar.toast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  }

  // ---------------------------------------------------------------- overlays

  private showOverlay(component: Component, width?: number): void {
    const tui = this.options.tui;
    this.closeOverlay();
    this.savedContent = this.content.children[0] ?? null;
    this.content.clear();
    this.content.addChild({ render: () => [], invalidate: () => {} });
    this.overlay = tui.showOverlay(component, {
      width: width ?? Math.max(40, tui.terminal.columns - 2),
      maxHeight: Math.max(10, tui.terminal.rows - 2),
      anchor: "center",
      margin: 0,
    });
    tui.requestRender();
  }

  private closeOverlay(): void {
    if (!this.overlay) return;
    this.overlay.hide();
    this.overlay = null;
    if (this.savedContent) {
      this.content.clear();
      this.content.addChild(this.savedContent);
      this.savedContent = null;
    }
    this.options.tui.setFocus(this.editor);
    this.options.tui.requestRender();
  }

  private openHelp(): void {
    const overlay = new HelpOverlay(
      this.options.tui.terminal.rows,
      this.language,
      () => this.closeOverlay(),
    );
    this.showOverlay(overlay, Math.max(60, this.options.tui.terminal.columns - 2));
  }

  // ---------------------------------------------------------------- quit

  private quit(): void {
    this.persistDraft();
    this.dispose();
    process.exit(0);
  }
}
