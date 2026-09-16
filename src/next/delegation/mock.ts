import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type {
  ContractDraft,
  DelegationStage,
  ExecutionContract,
  WorkerRunRecord,
} from "./types";

/**
 * Deterministic stand-in executive loop for offline smoke and development.
 * It runs ONLY when the resolved in-app connection is explicitly the mock
 * provider (never from ordinary configuration) and makes zero network
 * calls. Every surface it touches is labeled 开发演示 so a demo can never be
 * mistaken for a real delegated run.
 */

export const MOCK_MODEL = "mock-worker（开发演示，无真实模型）";

export function mockContractDraft(
  goal: string,
  workspace: string,
): ContractDraft {
  return {
    currentTaskTitle: "对工作区做一次只读调查（开发演示）",
    currentTask: `只读调查 ${path.basename(workspace)}：列出根目录内容，读其中两三个文本文件的开头，说明这个项目是什么、由什么组成。不修改任何文件。（开发演示任务）`,
    successCriteria: [
      "说明了这个工作区是什么",
      "至少引用两个真实存在的文件名",
      "没有修改任何文件",
    ],
    inspectionAreas: ["目录结构", "说明文档", "源码组成"],
    constraints: ["开发演示：不模拟任何危险动作"],
    verification: ["引用的文件确实存在"],
    ownerVisibleExplanation:
      "我先派手头的执行者把项目只读读一遍，弄清它现在是什么样子，再谈怎么更好。（开发演示智能，非真实执行）",
  };
}

export function mockWorkerRun(
  workspace: string,
  message: string,
  sessionSeed: string,
): WorkerRunRecord {
  const entries = safeList(workspace).slice(0, 8);
  const run: WorkerRunRecord = {
    index: 0,
    requestedModel: MOCK_MODEL,
    sessionID: `mock-${sessionSeed}`,
    finalText: [
      "## 现状概述",
      `（开发演示）这个目录里有 ${entries.length} 个可见条目：${entries.join("、") || "（空）"}。`,
      "## 高证据改进机会",
      `- 根目录可见条目较少（${entries.length} 个），无法从只读演示中得出真实改进建议。证据：目录列表。`,
      "## 弱证据或推测",
      "- 以下全部是演示文本，不是真实审计结论。",
      "## 不确定与未覆盖",
      "- 开发演示不做真实检查。",
      "## 建议的下一步候选",
      "- 用真实连接再运行一次这个目标。",
    ].join("\n"),
    tools: entries.slice(0, 3).map((name) => ({
      tool: "read",
      status: "completed",
      input: { filePath: name },
    })),
    deniedTools: [],
    providerSteps: 1,
    tokens: { input: 0, output: 0 },
    timedOut: false,
    stoppedByUser: false,
    exitCode: 0,
    durationMs: 600,
    stderrTail: "",
    identity: { providerID: "mock", modelID: "mock-worker" },
    identityVerified: true,
    title: "mock-worker",
  };
  return run;
}

export function mockReview(workerReport: string): string {
  return JSON.stringify({
    findings: [
      {
        title: "（开发演示）只读调查按约定完成",
        detail: "这是开发演示复核文本：执行者返回了约定结构的报告，但内容不是真实审计结论。",
        evidenceStrength: "weak",
        kind: "process",
        refs: [],
      },
    ],
    workerMisunderstood: false,
    misunderstandingNote: "",
    coveredAreas: ["目录结构"],
    missedAreas: [],
    needsRedelegation: false,
    redelegationBrief: "",
    ownerDecision: null,
    summaryForOwner:
      "（开发演示）整个只读流程走通了：目标被转成了有边界的任务，执行者交回了报告，我核对过它的样子。要看真实的发现，需要用真实连接运行。",
    uncertaintyForOwner: "演示模式下的结论不反映真实项目状态。",
  });
}

function safeList(workspace: string): string[] {
  try {
    return readdirSync(workspace)
      .filter((name) => !name.startsWith("."))
      .map((name) => {
        try {
          const full = path.join(workspace, name);
          return statSync(full).isDirectory() ? `${name}/` : name;
        } catch {
          return name;
        }
      });
  } catch {
    return [];
  }
}

export function mockReadFileHead(workspace: string, name: string): string {
  try {
    const full = path.join(workspace, name);
    if (statSync(full).isDirectory()) return "";
    return readFileSync(full, "utf8").slice(0, 400);
  } catch {
    return "";
  }
}

export const MOCK_STAGES: DelegationStage[] = [
  "contracting",
  "working",
  "reviewing",
  "verifying",
];
