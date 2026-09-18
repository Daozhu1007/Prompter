import type {
  GoalBeginMove,
  GoalMoveOutcome,
  GoalPublicState,
  StewardOutcomeResult,
} from "./steward/types";
export type {
  GoalBeginMove,
  GoalMoveOutcome,
  GoalPublicState,
  StewardOutcomeResult,
} from "./steward/types";
import type { DelegationAuthority, DelegationPublicState } from "./delegation/types";
export type { DelegationAuthority } from "./delegation/types";

export type Provenance = "observed" | "inferred" | "unknown";
export type Evidence = {
  state: Provenance;
  kind?: "title" | "requirement" | "error" | "duplicate" | "reference";
  text: string;
  sources: { name: string; line?: number; quote?: string; at?: string }[];
};
export type Material = {
  id: string;
  name: string;
  state: "read" | "sealed" | "unsupported" | "deferred";
  reason?: string;
  bytes: number;
  title?: string;
  excerpt?: string;
};
export type Scope = { id: string; label: string; roots: string[] };
export type Proposal = {
  id: string;
  materialId: string;
  from: string;
  to: string;
  reason: Evidence;
  kind: "shadow-copy";
};
export type Inspection = {
  scope: Scope;
  at: string;
  materials: Material[];
  counts: Record<Material["state"], number> & { total: number };
  findings: Evidence[];
  proposals: Proposal[];
  keep: string[];
  limitations: string[];
  next: string;
};
export type Preview = {
  id: string;
  scopeId: string;
  proposal: Proposal;
  output: string;
  digest: string;
};
export type Receipt = {
  id: string;
  scopeLabel: string;
  at: string;
  status: "prepared" | "verified" | "incomplete";
  proposed: number;
  executed: number;
  verified: number;
  from: string;
  to: string;
  source: string;
  output: string;
  digest: string;
  sourceUnchanged: boolean;
  path: string;
  note: string;
  residue: number;
};
export type Answer = {
  text: string;
  link?: { label: string; url: string };
  needsMaterial?: boolean;
};
export type FirstMoveKind =
  | "answer"
  | "request_material"
  | "inspect_material"
  | "inspect_system"
  | "ask_human"
  | "prepare_handoff"
  | "explain_boundary"
  | "delegate_agent";
export type FirstMove = {
  understoodGoal: string;
  response: string;
  move: FirstMoveKind;
  /** GS-0: set by the brain on `answer` — did this reply settle the goal
   * itself? True/absent: no stewardship follows (simple Q&A stays
   * lightweight, §33). False: the goal stays open and the steward decides
   * what is next after the answer is delivered. */
  settlesGoal?: boolean;
  /** AR-0: delegation intent when move is delegate_agent. "build" asks for
   * the write-capable run (recorded reversible baseline + mechanical
   * reality checks); absent/other = the proven read-only delegation. The
   * product, not the model, decides what the authority actually is. */
  delegateAuthority?: "read-only" | "build";
  materialRequest?: {
    kind: "files" | "folder" | "either";
    reason: string;
    suggestedLabel?: string;
  };
  humanQuestion?: string;
  /** Required when move is inspect_system; tools are mechanically mapped to
   * product-owned probes — never executed as model-chosen commands. */
  systemProbe?: { tools: ProbeTool[] };
};

/** The closed set of tools Prompter may look for on this machine (P0.6 §14).
 * The model can name only these identifiers; everything else is rejected. */
export const PROBE_TOOLS = [
  "ffmpeg",
  "ffprobe",
  "git",
  "node",
  "npm",
  "python",
  "python3",
  "java",
  "javac",
] as const;
export type ProbeTool = (typeof PROBE_TOOLS)[number];

export type ProbeResult =
  | {
      tool: ProbeTool;
      status: "found";
      path: string;
      ms: number;
      version?: string;
      versionStatus: "ok" | "failed" | "skipped";
      versionDetail?: string;
    }
  | { tool: ProbeTool; status: "not-found"; ms: number }
  | { tool: ProbeTool; status: "probe-failed"; reason: string; ms: number };

/** Dev-facing resolved intelligence (P0.6 §26/§27). Never carries credentials;
 * the endpoint is origin+path only. P0.6.1: the only possible source is the
 * explicit in-app connection. */
export type IntelligenceStatus =
  | { available: false }
  | {
      available: true;
      provider: string;
      model: string;
      endpoint?: string;
      source: "user";
      thinking: string;
      timeouts: { firstMoveMs: number; adviceMs: number; probeMs: number };
      outputTokens: { firstMove: number; advice: number };
      docExtraction: string;
      systemProbe: string;
    };
/** What the decision layer sees. Kept deliberately small; no paths, no excerpts. */
export type MoveContext = {
  input: string;
  goal: string;
  hasMaterial: boolean;
  hasInspection: boolean;
  materialCounts?: {
    total: number;
    read: number;
    sealed: number;
    unsupported: number;
    deferred: number;
  };
  pendingMaterialReason?: string;
  recent?: { role: "user" | "prompter"; text: string }[];
};
export type DecisionResult =
  | { status: "ok"; move: FirstMove }
  | { status: "no-provider" }
  | { status: "provider-failed"; message: string };
export type ProviderState =
  | { status: "ready"; source: "user" }
  | { status: "none" };
export type ProviderSettings = {
  enabled: boolean;
  provider: "openai" | "anthropic" | "openai-compatible";
  model: string;
  apiKey: string;
  baseURL?: string;
};
export type NextBridge = {
  select: (kind: "folder" | "files") => Promise<Scope | null>;
  revoke: (id: string) => Promise<void>;
  inspect: (scopeId: string, goal: string) => Promise<Inspection>;
  preview: (scopeId: string, proposalId: string) => Promise<Preview>;
  execute: (previewId: string, confirmed: boolean) => Promise<Receipt>;
  receipts: () => Promise<Receipt[]>;
  openReceipt: (id: string) => Promise<void>;
  answer: (
    goal: string,
    settings: ProviderSettings,
    scopeId?: string,
    shareMaterial?: boolean,
  ) => Promise<Answer>;
  firstMove: (context: MoveContext, settings: ProviderSettings) => Promise<DecisionResult>;
  providerState: (settings: ProviderSettings) => Promise<ProviderState>;
  probe: (tools: string[]) => Promise<ProbeResult[]>;
  intelligenceStatus: (settings: ProviderSettings) => Promise<IntelligenceStatus>;
  /** ED-1 executive loop: start (asks the folder permission boundary),
   * poll, stop, answer the human gate, dismiss a finished card. AR-0:
   * authority picks the permission level ("workspace-write" = the recorded,
   * revertible write run with mechanical reality checks). */
  delegateStart: (
    goal: string,
    settings: ProviderSettings,
    /** The Owner's verbatim words, kept for provenance (§17). */
    ownerWording?: string,
    authority?: DelegationAuthority,
  ) => Promise<DelegationPublicState>;
  delegateState: () => Promise<DelegationPublicState>;
  delegateStop: () => Promise<DelegationPublicState>;
  delegateAnswer: (choice: "A" | "B") => Promise<DelegationPublicState>;
  delegateDismiss: () => Promise<DelegationPublicState>;
  /** AR-0: restore the authorized folder to the recorded baseline. */
  delegateRevert: () => Promise<DelegationPublicState>;
  /** AR-1b: open the authorized folder (or the produced artifact) in the
   * system shell; the main process owns the path and validates the request. */
  delegateOpen: (target: "folder" | "artifact") => Promise<void>;
  /** AR-1b: record the Owner's acceptance of the produced result — the only
   * "accepted" the product ever keeps (§14). */
  delegateAccept: () => Promise<DelegationPublicState>;
  /** GS-0 goal stewardship: the persistent goal record (original wording
   * immutable), and the steward decision taken after every move outcome. */
  goalState: () => Promise<GoalPublicState | null>;
  goalBegin: (text: string, firstMove?: GoalBeginMove) => Promise<GoalPublicState>;
  goalClear: () => Promise<void>;
  stewardOutcome: (
    settings: ProviderSettings,
    outcome: GoalMoveOutcome,
    opts: { newEpisode: boolean; materialAttached: boolean },
  ) => Promise<StewardOutcomeResult>;
};
declare global {
  interface Window {
    prompterNext?: NextBridge;
  }
}
