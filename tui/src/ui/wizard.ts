import type { Protocol } from "../config.ts";
import { presetBaseUrl } from "../providers.ts";

export { protocolOverlay } from "./settings.ts";

export interface WizardDraft {
  protocol?: Protocol;
  baseUrl?: string;
  apiKey?: string;
  modelId?: string;
  modelName?: string;
}

export function defaultBaseUrl(protocol: Protocol): string {
  return presetBaseUrl(protocol);
}
