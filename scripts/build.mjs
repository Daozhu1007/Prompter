import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

// Builds tui/dist when TypeScript is available. Installs that omit
// devDependencies skip the build and run the TypeScript sources directly, which
// works everywhere except inside node_modules.
const require = createRequire(import.meta.url);
let tsc;
try {
  tsc = require.resolve("typescript/bin/tsc");
} catch {
  console.log("[prompter] typescript is not installed; skipping build");
  process.exit(0);
}

const result = spawnSync(process.execPath, [tsc, "-p", "tui/tsconfig.build.json"], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);
