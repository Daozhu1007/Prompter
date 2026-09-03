"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSessionMachine } from "@/hooks/useSessionMachine";
import {
  loadConfig,
  loadThemePreference,
  saveConfig,
  saveThemePreference,
  type ThemePreference,
} from "@/lib/config";
import type { LlmConfig } from "@/lib/types";
import { DetailsDrawer } from "./DetailsDrawer";
import { IdeaInput } from "./IdeaInput";
import { SettingsDialog } from "./SettingsDialog";
import { Sidebar } from "./Sidebar";
import { StatusPill } from "./StatusPill";
import { ThreadView } from "./ThreadView";
import { GearIcon, InfoIcon, MenuIcon, MoonIcon, SunIcon } from "./icons";

export default function App() {
  const [config, setConfig] = useState<LlmConfig | null>(null);
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");
  const { state, sessions, activeId, thinking, actions } = useSessionMachine(config);

  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const stored = loadConfig();
    setConfig(stored);
    setThemePref(loadThemePreference());
    setReady(true);
    if (!stored) setSettingsOpen(true);
  }, []);

  // Dual theme (V2): the preference resolves to light/dark on <html> —
  // "system" follows the OS live via the media query.
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = themePref === "system" ? (media.matches ? "dark" : "light") : themePref;
      document.documentElement.dataset.theme = resolved;
      setResolvedTheme(resolved);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [themePref]);

  const toggleTheme = () => {
    const next: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    setThemePref(next);
    saveThemePreference(next);
  };

  // Auto-scroll (V3): on new entries / phase changes, not per streaming token.
  // Instant (not smooth): rapid mock-phase transitions would cancel an ongoing
  // smooth animation mid-flight, leaving the thread stranded mid-scroll.
  const tailKey = `${state.history.length}|${state.phase}|${state.currentQuestion?.id ?? ""}|${state.artifact ? "a" : ""}`;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight });
  }, [tailKey]);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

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
    <div className={`app-shell${sidebarOpen ? " sidebar-open" : ""}`}>
      <Sidebar
        sessions={sessions}
        activeId={activeId}
        onNew={() => {
          setSidebarOpen(false);
          actions.goHome();
        }}
        onOpen={(id) => {
          setSidebarOpen(false);
          actions.openSession(id);
        }}
        onDelete={actions.deleteSession}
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

        <main className="thread-scroll" ref={scrollRef}>
          {state.notice && (
            <div className="thread-notice">
              <p className="session-notice" role="status">
                {state.notice}
              </p>
            </div>
          )}

          {!sessionActive ? (
            <IdeaInput
              disabled={needsConfig}
              onStart={(idea, attachments) =>
                config ? actions.start(idea, attachments) : setSettingsOpen(true)
              }
            />
          ) : (
            <ThreadView
              phase={state.phase}
              originalIdea={state.originalIdea}
              sources={state.sources}
              history={state.history}
              pendingAnswer={state.pendingAnswer}
              thinking={thinking}
              reshuffleCount={state.reshuffleCount}
              artifact={state.artifact}
              artifactMarkdown={state.artifactMarkdown}
              currentQuestion={state.currentQuestion}
              error={state.error}
              onSelectOption={actions.selectOption}
              onSubmitCustom={actions.submitCustom}
              onReshuffle={actions.reshuffle}
              onFinish={actions.finish}
              onStartOver={actions.reset}
              onEditArtifact={actions.editArtifact}
              onRecompile={actions.recompile}
              onNewSession={actions.reset}
              onRetry={actions.retry}
            />
          )}
        </main>
      </div>

      {detailsOpen && <DetailsDrawer intent={state.intent} onClose={() => setDetailsOpen(false)} />}

      {settingsOpen && <SettingsDialog config={config} onClose={() => setSettingsOpen(false)} onSave={saveSettings} />}
    </div>
  );
}
