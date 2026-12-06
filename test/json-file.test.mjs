import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { flattenStrings, translateJsonObject } from "../src/json-file.mjs";
import { loadTM, saveTM } from "../src/tm.mjs";
import { upperChat } from "./helpers.mjs";

test("translates nested string leaves and preserves structure", async () => {
  const { chat } = upperChat();
  const source = { nav: { home: "Home", items: ["One", "Two"] }, count: 3, enabled: true, empty: "" };
  const out = await translateJsonObject(source, { target: "Upper", chat });
  assert.deepEqual(out, { nav: { home: "HOME", items: ["ONE", "TWO"] }, count: 3, enabled: true, empty: "" });
  assert.equal(source.nav.home, "Home", "input must not be mutated");
});

test("flattenStrings returns every string with its path", () => {
  assert.deepEqual(flattenStrings({ a: { b: "x" }, c: ["y"] }), [
    { path: ["a", "b"], value: "x" },
    { path: ["c", 0], value: "y" },
  ]);
});

test("translation memory round-trips through disk", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "olt-")), "nested", "hi.json");
  saveTM(file, { Home: "होम" });
  assert.equal(loadTM(file).Home, "होम");
  assert.deepEqual({ ...loadTM(path.join(os.tmpdir(), "does-not-exist.json")) }, {});
});