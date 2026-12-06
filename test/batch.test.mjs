import assert from "node:assert/strict";
import test from "node:test";
import { buildSystemPrompt, chunkSizeFor, translateStrings } from "../src/batch.mjs";
import { upperChat } from "./helpers.mjs";

test("dedupes, keeps order, and passes empty strings through", async () => {
  const { chat, calls } = upperChat();
  const out = await translateStrings(["a", "b", "a", "", "  "], { target: "Upper", chat });
  assert.deepEqual(out, ["A", "B", "A", "", "  "]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["a", "b"]);
});

test("reuses translation memory and only sends new strings", async () => {
  const { chat, calls } = upperChat();
  const tm = { a: "cached-a" };
  const out = await translateStrings(["a", "b"], { target: "Upper", chat, tm });
  assert.deepEqual(out, ["cached-a", "B"]);
  assert.deepEqual(calls, [["b"]]);
  assert.equal(tm.b, "B");
});

test("halves the batch when the model returns invalid JSON", async () => {
  const { chat } = upperChat({ failAbove: 2 });
  const retries = [];
  const out = await translateStrings(["a", "b", "c", "d"], {
    target: "Upper",
    chat,
    chunkSize: 4,
    onRetry: ({ size }) => retries.push(size),
  });
  assert.deepEqual(out, ["A", "B", "C", "D"]);
  assert.deepEqual(retries, [2]);
});

test("gives up (instead of looping forever) when even one string fails", async () => {
  const chat = async () => "not json at all";
  await assert.rejects(translateStrings(["a", "b"], { target: "Upper", chat, chunkSize: 2 }), /No JSON/);
});

test("accepts object-wrapped arrays from format=json", async () => {
  const { chat } = upperChat({ wrap: true });
  assert.deepEqual(await translateStrings(["x", "y"], { target: "Upper", chat }), ["X", "Y"]);
});

test("reports progress and persists memory after every chunk", async () => {
  const { chat } = upperChat();
  const progress = [];
  let saves = 0;
  await translateStrings(["a", "b", "c"], {
    target: "Upper",
    chat,
    chunkSize: 2,
    onProgress: (p) => progress.push(p.done),
    onChunk: () => {
      saves += 1;
    },
  });
  assert.deepEqual(progress, [0, 2, 3]);
  assert.equal(saves, 2);
});

test("requires a target language", async () => {
  await assert.rejects(translateStrings(["a"], {}), /target/);
});

test("adaptive chunk size shrinks for long strings", () => {
  assert.equal(chunkSizeFor(["short"]), 10);
  assert.equal(chunkSizeFor(["x".repeat(150)]), 6);
  assert.equal(chunkSizeFor(["x".repeat(300)]), 4);
  assert.equal(chunkSizeFor(["x"], 3), 3);
});

test("system prompt includes glossary and keep-terms", () => {
  const p = buildSystemPrompt({ target: "Hindi", keep: ["NEET"], glossary: { photo: "फ़ोटो" } });
  assert.match(p, /Hindi/);
  assert.match(p, /NEET/);
  assert.match(p, /photo => फ़ोटो/);
});