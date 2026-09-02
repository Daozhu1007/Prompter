"use client";

import { useEffect, useState } from "react";
import { useSessionMachine } from "@/hooks/useSessionMachine";
import { loadConfig, saveConfig } from "@/lib/config";
import type { LlmConfig } from "@/lib/types";
import { ArtifactView } from "./ArtifactView";
import { ClarificationView } from "./ClarificationView";
import { ErrorView } from "./ErrorView";
import { IdeaInput } from "./IdeaInput";
import { ProgressCard } from "./ProgressCard";
import { SettingsDialog } from "./SettingsDialog";
import { Sidebar } from "./Sidebar";
import { StatusPill } from "./StatusPill";
import { ThinkingPanel } from "./ThinkingPanel";
import { GearIcon, TargetIcon } from "./icons";

export default function App() {
  const [config, setConfig] = useState<LlmConfig | null>(null);
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { state, sessions, activeId, thinking, actions } = useSessionMachine(config);

  useEffect(() => {
    const stored = loadConfig();
    setConfig(stored);
    setReady(true);
    if (!stored) setSettingsOpen(true);
  }, []);

  if (!ready) return <div className="app-loading" aria-busy="true" />;

  const needsConfig = !config;
  const busyPhase =
    state.phase === "analyzing" ||
    state.phase === "questionGenerating" ||
    state.phase === "updatingIntent" ||
    state.phase === "compiling";

  return (
    <div className="app app-with-sidebar">
      <Sidebar
        sessions={sessions}
        activeId={activeId}
        onNew={actions.goHome}
        onOpen={actions.openSession}
        onDelete={actions.deleteSession}
      />

      <div className="app-content">
        <header className="app-header">
          <div className="brand">
            <TargetIcon className="brand-icon" />
            <span className="brand-name">Prompter</span>
          </div>
          <div className="header-actions">
            <StatusPill phase={state.phase} />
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

        <main className="app-main">
          {state.notice && (
            <p className="session-notice" role="status">
              {state.notice}
            </p>
          )}

          {state.phase === "idle" && (
            <IdeaInput
              disabled={needsConfig}
              onStart={(idea) => (config ? actions.start(idea) : setSettingsOpen(true))}
            />
          )}

          {busyPhase && (
            <>
              <ProgressCard
                phase={state.phase}
                idea={state.originalIdea}
                reshuffling={state.phase === "questionGenerating" && state.currentQuestion !== null}
                onStartOver={actions.reset}
              />
              <ThinkingPanel thinking={thinking} />
            </>
          )}

          {state.phase === "waitingForUser" && state.currentQuestion && (
            <ClarificationView
              question={state.currentQuestion}
              intent={state.intent}
              history={state.history}
              questionNumber={state.history.length + 1}
              reshuffleCount={state.reshuffleCount}
              onSelectOption={actions.selectOption}
              onSubmitCustom={actions.submitCustom}
              onReshuffle={actions.reshuffle}
              onFinish={actions.finish}
              onStartOver={actions.reset}
            />
          )}

          {state.phase === "done" && state.artifact && (
            <ArtifactView
              artifact={state.artifact}
              markdown={state.artifactMarkdown ?? ""}
              intent={state.intent}
              onEdit={actions.editArtifact}
              onNewSession={actions.reset}
            />
          )}

          {state.phase === "error" && state.error && (
            <ErrorView error={state.error} onRetry={actions.retry} onReset={actions.reset} />
          )}
        </main>
      </div>

      {settingsOpen && (
        <SettingsDialog
          config={config}
          onClose={() => setSettingsOpen(false)}
          onSave={(next) => {
            saveConfig(next);
            setConfig(next);
            setSettingsOpen(false);
          }}
        />
      )}
    </div>
  );
}
