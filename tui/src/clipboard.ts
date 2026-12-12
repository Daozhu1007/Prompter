import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getNativeClipboard } from "@earendil-works/pi-tui";

let nativeChecked = false;
let native: ReturnType<typeof getNativeClipboard> | undefined;

/** Copy text to the Windows clipboard; never route CJK through clip.exe stdin. */
export async function copyText(text: string): Promise<void> {
  if (!nativeChecked) {
    native = getNativeClipboard();
    nativeChecked = true;
  }
  if (native?.setText) {
    await native.setText(text);
    return;
  }

  const file = path.join(os.tmpdir(), `prompter-clip-${Date.now()}.txt`);
  fs.writeFileSync(file, text, "utf8");
  try {
    await new Promise<void>((resolve, reject) => {
      const escaped = file.replace(/'/g, "''");
      const child = spawn(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `Set-Clipboard -Value (Get-Content -LiteralPath '${escaped}' -Raw -Encoding UTF8)`,
        ],
        { windowsHide: true },
      );
      child.on("error", reject);
      child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`clipboard exit ${code}`))));
    });
  } finally {
    fs.rmSync(file, { force: true });
  }
}
