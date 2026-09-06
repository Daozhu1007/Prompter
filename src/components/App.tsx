"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSessionMachine } from "@/hooks/useSessionMachine";
import {
  loadConfig,
  loadPinnedWorkspaces,
  loadThemePreference,
  resolveWebSearch,
  saveConfig,
  savePinnedWorkspaces,
  saveThemePreference,
  type ThemePreference,
} from "@/lib/config";
import { getDesktopBridge, type TheaterEventPayload, type TheaterExitPayload } from "@/lib/desktop/bridge";
import type { HarnessId } from "@/lib/schemas";
import type { WorkspaceNode } from "@/lib/grouping";
import type { TheaterEvent } from "@/lib/harness/theater";
import { workspaceSlug } from "@/lib/harness/workspace";
import type { LlmConfig } from "@/lib/types";
import { IgniteCard } from "./IgniteCard";
import { DetailsDrawer } from "./DetailsDrawer";
import { IdeaInput } from "./IdeaInput";
import { SettingsDialog } from "./SettingsDialog";
import { Sidebar } from "./Sidebar";
import { StatusPill } from "./StatusPill";
import { Theater, emptyTheater, MAX_THEATER_EVENTS, type TheaterState } from "./Theater";
import { ThreadView } from "./ThreadView";
import { GearIcon, GlobeIcon, InfoIcon, MenuIcon, MoonIcon, SunIcon } from "./icons";

export default function App() {
  const [config, setConfig] = useState<LlmConfig | null>(null);
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // v0.6.1 sidebar v3: workspace anchor armed by a project group's [+] and
  // consumed by the next start (session pre-anchored for grouping).
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");
  const [desktop] = useState(() => getDesktopBridge());
  const [theaters, setTheaters] = useState<Record<string, TheaterState>>({});
  const [pinned, setPinned] = useState<string[]>([]);
  const { state, sessions, activeId, thinking, actions } = useSessionMachine(config);

  const scrollRef = useRef<HTMLElement>(null);
  const reconciledRef = useRef(false);

  useEffect(() => {
    const stored = loadConfig();
    setConfig(stored);
    setThemePref(loadThemePreference());
    setPinned(loadPinnedWorkspaces());
    setReady(true);
    if (!stored) setSettingsOpen(true);
  }, []);

  // v0.6 Theater (S4): the desktop bridge pushes harness + file events here.
  // The web build never subscribes (bridge is null) and stays unchanged.
  const applyTheaterEvent = useCallback((sessionId: string, event: TheaterEvent) => {
    setTheaters((current) => {
      const existing = current[sessionId] ?? emptyTheater();
      const events = [...existing.events, event];
      const next: TheaterState = {
        ...existing,
        events:
          events.length > MAX_THEATER_EVENTS
            ? events.slice(-MAX_THEATER_EVENTS)
            : events,
        files:
          event.kind === "file"
            ? { ...existing.files, [event.path]: event.change }
            : existing.files,
        lastUrl: event.kind === "url" ? event.url : existing.lastUrl,
      };
      return { ...current, [sessionId]: next };
    });
  }, []);

  useEffect(() => {
    if (!desktop) return;
    const offEvent = desktop.onTheaterEvent((payload: TheaterEventPayload) =>
      applyTheaterEvent(payload.sessionId, payload.event),
    );
    const offExit = desktop.onTheaterExit((payload: TheaterExitPayload) => {
      const { sessionId, code } = payload;
      setTheaters((current) => {
        const existing = current[sessionId];
        if (!existing) return current;
        return {
          ...current,
          [sessionId]: { ...existing, running: false, exitCode: code },
        };
      });
      // S6: the run is over — record it, keeping an explicit user Stop.
      actions.endSessionRun(sessionId);
    });
    return () => {
      offEvent();
      offExit();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop, applyTheaterEvent]);

  // S6: after an app restart nothing is live — flip persisted "running" to
  // "interrupted" so the session shows the explicit [Re-ignite] (no
  // auto-spawn on boot, ever).
  useEffect(() => {
    if (!desktop || reconciledRef.current || sessions.length === 0) return;
    reconciledRef.current = true;
    void desktop.runningHarnesses().then((live) => {
      for (const session of sessions) {
        if (session.run?.status === "running" && !live.includes(session.id)) {
          actions.interruptSessionRun(session.id);
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop, sessions]);

  // Dual theme (V2): the preference resolves to light/dark on <html> —
  // "system" follows the OS live via the media query. The desktop shell is
  // told the resolved theme so its window background matches (no gray flash
  // before first paint).
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = themePref === "system" ? (media.matches ? "dark" : "light") : themePref;
      document.documentElement.dataset.theme = resolved;
      setResolvedTheme(resolved);
      desktop?.setTheme(resolved);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [themePref, desktop]);

  const toggleTheme = () => {
    const next: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    setThemePref(next);
    saveThemePreference(next);
  };

  // Auto-scroll (V3, v0.9 refinement): follow the newest content only while
  // the user is actually at the bottom — a scroll-up freezes the view (the
  // benchmarked long-session behavior). Instant, not smooth: rapid mock-phase
  // transitions would cancel an ongoing smooth animation mid-flight.
  const tailKey = `${state.history.length}|${state.phase}|${state.currentQuestion?.id ?? ""}|${state.artifact ? "a" : ""}`;
  const atBottomRef = useRef(true);
  const handleThreadScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }, []);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !atBottomRef.current) return;
    el.scrollTo({ top: el.scrollHeight });
  }, [tailKey]);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const togglePin = (key: string) => {
    setPinned((current) => {
      const next = current.includes(key)
        ? current.filter((entry) => entry !== key)
        : [...current, key];
      savePinnedWorkspaces(next);
      return next;
    });
  };

  const previewUrlFor = (node: WorkspaceNode): string | null => {
    for (const session of node.sessions) {
      const url = theaters[session.id]?.lastUrl;
      if (url) return url;
    }
    return null;
  };

  const activeTheater = activeId ? theaters[activeId] : undefined;
  const activeSession = activeId ? sessions.find((entry) => entry.id === activeId) : undefined;
  const busyAnywhere = Object.values(theaters).some((theater) => theater.running);
  // Header context chips (v0.9): ambient model + web-research state, one
  // click from Settings. Lenient resolution keeps unknown configs quiet.
  const webSearch = resolveWebSearch(config);

  const igniteNode: ReactNode =
    desktop && state.phase === "done" && state.artifact && activeId ? (
      <IgniteCard
        desktop={desktop}
        sessionId={activeId}
        artifactText={state.artifactMarkdown ?? ""}
        slug={workspaceSlug(state.originalIdea ?? "")}
        sessionRun={activeSession?.run ?? null}
        liveRun={Boolean(activeTheater?.running)}
        busyAnywhere={busyAnywhere}
        config={config}
        sessionWorkspacePath={activeSession?.workspacePath ?? null}
        onIgnited={(workspacePath, harnessId) => {
          setTheaters((current) => ({ ...current, [activeId]: emptyTheater() }));
          actions.setSessionMeta(activeId, {
            workspacePath,
            run: { harnessId, status: "running", startedAt: new Date().toISOString() },
          });
        }}
      />
    ) : null;

  const stopRun = () => {
    if (!desktop || !activeId) return;
    const run = activeSession?.run;
    void desktop.killHarness(activeId);
    if (run) {
      actions.setSessionMeta(activeId, { run: { ...run, status: "stopped" } });
    }
  };

  const saveSettings = (next: LlmConfig) => {
    // saveConfig merges over the raw stored document, so ui.theme (and any
    // other unknown top-level keys) survive untouched.
    saveConfig(next);
    setConfig(next);
    setSettingsOpen(false);
  };

  if (!ready) return <div className="app-loading" aria-busy="true" />;

  const needsConfig = !config;
  const sessionActive = state.phase !== "idle";
  const headerTitle = sessionActive
    ? (state.originalIdea?.split("\n")[0].trim() || "Session")
    : "New idea";

  return (
    <div className={`app-shell${sidebarOpen ? " sidebar-open" : ""}${activeTheater ? " theater-open" : ""}`}>
      <Sidebar
        sessions={sessions}
        activeId={activeId}
        pinned={pinned}
        onNew={(workspacePath) => {
          setSidebarOpen(false);
          setPendingAnchor(workspacePath ?? null);
          actions.goHome();
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpen={(id) => {
          setSidebarOpen(false);
          actions.openSession(id);
        }}
        onDelete={actions.deleteSession}
        onTogglePin={togglePin}
        onOpenFolder={(path) => desktop?.openPath(path)}
        onOpenPreview={(sessionId, url) => desktop?.openPreview(sessionId, url)}
        previewUrlFor={previewUrlFor}
      />
      <button
        type="button"
        className="sidebar-scrim"
        aria-label="Close session history"
        onClick={closeSidebar}
        tabIndex={sidebarOpen ? 0 : -1}
      />

      <div className="main-col">
        <header className="main-header">
          <button
            type="button"
            className="btn btn-ghost btn-icon menu-btn"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? "Close session history" : "Open session history"}
            aria-expanded={sidebarOpen}
          >
            <MenuIcon />
          </button>
          <span className="header-title" title={headerTitle}>
            {headerTitle}
          </span>
          <div className="header-chips">
            {config && (
              <button
                type="button"
                className="header-chip"
                onClick={() => setSettingsOpen(true)}
                title="Model provider settings"
              >
                {config.model}
              </button>
            )}
            {config && (
              <button
                type="button"
                className={`header-chip${webSearch.enabled ? " on" : ""}`}
                onClick={() => setSettingsOpen(true)}
                title={
                  webSearch.enabled
                    ? "Web research is on — Prompter may check current sources (Settings → Web Search)"
                    : "Web research is off — enable it in Settings → Web Search"
                }
              >
                <GlobeIcon />
                {webSearch.enabled ? "Web search on" : "Web search off"}
              </button>
            )}
          </div>
          <div className="header-actions">
            <StatusPill phase={state.phase} />
            {sessionActive && (
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setDetailsOpen(true)}
                aria-label="Session details"
                title="What the system knows so far"
              >
                <InfoIcon />
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={toggleTheme}
              aria-label={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            >
              {resolvedTheme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setSettingsOpen(true)}
              aria-label="Model provider settings"
              title="Model provider settings"
            >
              <GearIcon />
            </button>
          </div>
        </header>

        <main className="thread-scroll" ref={scrollRef} onScroll={handleThreadScroll}>
          {!sessionActive ? (
            <IdeaInput
              disabled={needsConfig}
              onStart={(idea, attachments) => {
                if (!config) {
                  setSettingsOpen(true);
                  return;
                }
                actions.start(idea, attachments, pendingAnchor ?? undefined);
                setPendingAnchor(null);
              }}
            />
          ) : (
            <ThreadView
              phase={state.phase}
              originalIdea={state.originalIdea}
              sources={state.sources}
              understanding={state.understanding}
              history={state.history}
              pendingAnswer={state.pendingAnswer}
              thinking={thinking}
              reshuffleCount={state.reshuffleCount}
              artifact={state.artifact}
              artifactMarkdown={state.artifactMarkdown}
              currentQuestion={state.currentQuestion}
              revisingAnswer={state.revisingAnswer}
              canBack={state.checkpoints.length > 0}
              error={state.error}
              researchStatus={state.researchStatus}
              researchEvidence={state.researchEvidence}
              researchNeed={state.researchNeed}
              notice={state.notice}
              onSelectOption={actions.selectOption}
              onSubmitCustom={actions.submitCustom}
              onReshuffle={actions.reshuffle}
              onBack={actions.back}
              onFinish={actions.finish}
              onStartOver={actions.reset}
              onEditArtifact={actions.editArtifact}
              onRecompile={actions.recompile}
              onNewSession={actions.reset}
              onRetry={actions.retry}
              onOpenDetails={() => setDetailsOpen(true)}
              ignite={igniteNode}
            />
          )}
        </main>
      </div>

      {activeTheater && (
        <Theater
          state={activeTheater}
          workspacePath={activeSession?.workspacePath ?? null}
          desktopAvailable={Boolean(desktop)}
          onStop={stopRun}
          onOpenPreview={(url) => activeId && desktop?.openPreview(activeId, url)}
          onOpenFolder={() =>
            activeSession?.workspacePath && desktop?.openPath(activeSession.workspacePath)
          }
        />
      )}

      {detailsOpen && (
        <DetailsDrawer
          intent={state.intent}
          understanding={state.understanding}
          onClose={() => setDetailsOpen(false)}
        />
      )}

      {settingsOpen && <SettingsDialog config={config} onClose={() => setSettingsOpen(false)} onSave={saveSettings} />}
    </div>
  );
}
