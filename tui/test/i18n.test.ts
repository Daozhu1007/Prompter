import test from "node:test";
import assert from "node:assert/strict";

import { detectLanguage } from "../src/config.ts";
import { t } from "../src/i18n.ts";

test("t interpolates and falls back across languages", () => {
  assert.equal(t("zh", "toast.copied", { what: "id" }), "已复制：id");
  assert.equal(t("en", "toast.copied", { what: "id" }), "Copied: id");
  assert.ok(t("en", "welcome.headline").length > 0);
});

test("detectLanguage honours explicit preferences", () => {
  assert.equal(detectLanguage("zh"), "zh");
  assert.equal(detectLanguage("en"), "en");
  assert.ok(["zh", "en"].includes(detectLanguage("auto")));
});
