export type Provenance = "observed" | "inferred" | "unknown";
export type Evidence = {
  state: Provenance;
  kind?: "title" | "requirement" | "error" | "duplicate" | "reference";
  text: string;
  sources: { name: string; line?: number; quote?: string }[];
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
  | "ask_human"
  | "prepare_handoff"
  | "explain_boundary";
export type FirstMove = {
  understoodGoal: string;
  response: string;
  move: FirstMoveKind;
  materialRequest?: {
    kind: "files" | "folder" | "either";
    reason: string;
    suggestedLabel?: string;
  };
  humanQuestion?: string;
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
  | { status: "ready"; source: "user" | "env" | "dev-file" }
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
};
declare global {
  interface Window {
    prompterNext?: NextBridge;
  }
}
