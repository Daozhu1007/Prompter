"use client";

import { useEffect, useState } from "react";
import type { HarnessId, SessionRun } from "@/lib/schemas";
import type { DesktopBridge, HarnessDetection } from "@/lib/desktop/bridge";
import { HARNESS_IDS } from "@/lib/harness/adapters";
import type { LlmConfig } from "@/lib/types";
import { PlayIcon } from "./icons";

/*
 * v0.6 Ignite (S2/S3/S5/S6): dispatch the compiled artifact into a local
 * harness inside a workspace. Desktop-only affordance — in web mode the
 * button renders disabled with a "requires desktop" tooltip (S1).
 *
 * S5 gate: the default workspace spawns permissively; a user-picked folder
 * requires the explicit "Agent 将在此目录内修改文件" checkbox first.
 * S6: concurrency = 1 (the main process enforces it authoritatively; the
 * tooltip mirrors it), and a run interrupted by an app restart shows an
 * explicit [Re-ignite] — never an auto-spawn on boot.
 */

export function IgniteCard({
  desktop,
  sessionId,
  artifactText,
  slug,
  sessionRun,
  liveRun,
  busyAnywhere,
  config,
  sessionWorkspacePath,
  onIgnited,
}: {
  desktop: DesktopBridge | null;
  sessionId: string;
  artifactText: string;
  slug: string;
  sessionRun: SessionRun | null;
  liveRun: boolean;
  busyAnywhere: boolean;
  config: LlmConfig | null;
  sessionWorkspacePath: string | null;
  onIgnited: (workspacePath: string, harnessId: HarnessId) => void;
}) {
  const [detections, setDetections] = useState<HarnessDetection[] | null>(null);
  const [selected, setSelected] = useState<HarnessId | null>(sessionRun?.harnessId ?? null);
  const [mode, setMode] = useState<"default" | "custom">(
    sessionWorkspacePath && !/[/\\]Prompter[/\\]Workspaces[/\\]/.test(sessionWorkspacePath)
      ? "custom"
      : "default",
  );
  const [customPath, setCustomPath] = useState<string | null>(sessionWorkspacePath);
  const [defaultPath, setDefaultPath] = useState<string | null>(null);
  const [gate, setGate] = useState(false);
  const [spawning, setSpawning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const desktopAvailable = Boolean(desktop);
  const mockProvider = config?.provider === "mock";
  const restartInterrupted = sessionRun?.status === "interrupted";

  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    void desktop.detectHarnesses().then((found) => {
      if (cancelled) return;
      setDetections(found);
      setSelected((current) => {
        if (current && found.some((detection) => detection.id === current && detection.found)) {
          return current;
        }
        return found.find((detection) => detection.found)?.id ?? null;
      });
    });
    void desktop.defaultWorkspacePath(slug).then((path) => {
      if (!cancelled) setDefaultPath(path);
    });
    return () => {
      cancelled = true;
    };
  }, [desktop, slug]);

  const foundList = (detections ?? []).filter((detection) => detection.found);
  const selectedDetection = detections?.find((detection) => detection.id === selected);

  const disableReason = !desktopAvailable
    ? "Requires the Prompter desktop app"
    : mockProvider
      ? "The mock provider cannot drive a real harness — configure a model in Settings."
      : busyAnywhere && !liveRun
        ? "Another run is active — one agent at a time."
        : detections !== null && foundList.length === 0
          ? "No harness found on PATH (install zcode, opencode, or claude)."
          : mode === "custom" && !customPath
            ? "Pick a folder first."
            : mode === "custom" && !gate
              ? "Confirm the workspace modification notice first."
              : null;

  const ignite = async () => {
    if (!desktop || !selected || disableReason) return;
    setSpawning(true);
    setError(null);
    try {
      const result = await desktop.spawnHarness({
        sessionId,
        harnessId: selected,
        artifactText,
        slug,
        workspacePath: mode === "custom" ? customPath : null,
        llmConfig: config,
      });
      if (result.ok) {
        onIgnited(result.workspacePath, selected);
      } else {
        setError(result.message ?? `Could not start the run (${result.code}).`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSpawning(false);
    }
  };

  return (
    <section className="ignite-card" aria-label="Ignite agent run">
      <div className="ignite-head">
        <span className="pill pill-accent">Ignite</span>
        <p className="ignite-sub">
          {restartInterrupted
            ? "The previous run was interrupted by an app restart — ignite again to continue in the workspace."
            : "Dispatch this artifact to a local coding agent inside a workspace."}
        </p>
      </div>

      <div className="ignite-row" role="radiogroup" aria-label="Harness">
        {HARNESS_IDS.map((id) => {
          const detection = detections?.find((entry) => entry.id === id);
          const found = desktopAvailable ? Boolean(detection?.found) : false;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected === id}
              className={`ignite-harness${selected === id ? " selected" : ""}${found ? "" : " unavailable"}`}
              onClick={() => found && setSelected(id)}
              disabled={!found}
              title={
                detection
                  ? found
                    ? `${detection.label} — ${detection.version || "detected"}`
                    : `${detection.label} not found on PATH`
                  : "Detecting…"
              }
            >
              {detection?.label ?? id}
              <span className="ignite-harness-version">
                {detections === null ? "…" : found ? detection?.version || "detected" : "not found"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="ignite-row" role="radiogroup" aria-label="Workspace">
        <button
          type="button"
          role="radio"
          aria-checked={mode === "default"}
          className={`ignite-workspace${mode === "default" ? " selected" : ""}`}
          onClick={() => setMode("default")}
        >
          默认工作区
          <span className="ignite-workspace-path">{defaultPath ?? "~/Prompter/Workspaces/…"}</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === "custom"}
          className={`ignite-workspace${mode === "custom" ? " selected" : ""}`}
          onClick={() => {
            setMode("custom");
            if (desktop && !customPath) void desktop.pickFolder().then((path) => path && setCustomPath(path));
          }}
        >
          选择文件夹…
          <span className="ignite-workspace-path">{customPath ?? "No folder chosen"}</span>
        </button>
        {mode === "custom" && desktop && (
          <button
            type="button"
            className="btn btn-secondary ignite-browse"
            onClick={() => void desktop.pickFolder().then((path) => path && setCustomPath(path))}
          >
            Browse…
          </button>
        )}
      </div>

      {mode === "custom" && (
        <label className="ignite-gate">
          <input type="checkbox" checked={gate} onChange={(event) => setGate(event.target.checked)} />
          Agent 将在此目录内修改文件
        </label>
      )}

      {error && (
        <p className="ignite-error" role="alert">
          {error}
        </p>
      )}

      <div className="ignite-actions">
        <button
          type="button"
          className="btn btn-primary ignite-go"
          disabled={disableReason !== null || spawning}
          title={disableReason ?? `Spawn ${selectedDetection?.label ?? "harness"} in the workspace`}
          onClick={() => void ignite()}
        >
          <PlayIcon width={14} height={14} />
          {spawning ? "Igniting…" : restartInterrupted ? "Re-ignite" : "Ignite"}
        </button>
        {liveRun && <span className="pill sidebar-status-busy">⟳ Running in this workspace</span>}
      </div>
    </section>
  );
}
