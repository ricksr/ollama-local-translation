import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chunkSizeFor, planChunks, translateStrings } from "../src/batch.mjs";
import { Dictionary } from "../src/dictionary.mjs";
import { upperChat } from "./helpers.mjs";

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "ollama-translate.mjs");

test("glossary and keep-terms are pruned to what each chunk contains", async () => {
  const { chat, systems } = upperChat();
  await translateStrings(["Upload your photo", "Max 100 KB", "Hello"], {
    target: "Hindi",
    chat,
    chunkSize: 1,
    glossary: { photo: "फ़ोटो", signature: "हस्ताक्षर" },
  });
  assert.match(systems[0], /photo => फ़ोटो/);
  assert.doesNotMatch(systems[0], /signature =>/);
  assert.doesNotMatch(systems[0], /Keep these terms unchanged/);
  assert.match(systems[1], /Keep these terms unchanged: KB\./);
  assert.doesNotMatch(systems[1], /Always use this glossary/);
  assert.doesNotMatch(systems[2], /glossary|Keep these terms/);
});

test("pruneGlossary: false sends everything with every request", async () => {
  const { chat, systems } = upperChat();
  await translateStrings(["Hello"], { target: "Hindi", chat, pruneGlossary: false, glossary: { photo: "x" } });
  assert.match(systems[0], /photo => x/);
  assert.match(systems[0], /Keep these terms unchanged: KB, MB/);
});

test("accepts a Dictionary or Map as the glossary", async () => {
  for (const glossary of [new Dictionary({ photo: "x" }), new Map([["photo", "x"]])]) {
    const { chat, systems } = upperChat();
    await translateStrings(["a photo"], { target: "Hindi", chat, glossary });
    assert.match(systems[0], /photo => x/);
  }
});

test("concurrency runs chunks in parallel and preserves output order", async () => {
  let inFlight = 0;
  let peak = 0;
  const chat = async ({ user }) => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 15));
    inFlight -= 1;
    return JSON.stringify(JSON.parse(user).map((s) => s.toUpperCase()));
  };
  const input = ["a", "b", "c", "d", "e", "f"];
  const out = await translateStrings(input, { target: "Upper", chat, chunkSize: 1, concurrency: 3 });
  assert.deepEqual(out, ["A", "B", "C", "D", "E", "F"]);
  assert.equal(peak, 3);
});

test("concurrency of 1 never overlaps requests", async () => {
  let inFlight = 0;
  let peak = 0;
  const chat = async ({ user }) => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 5));
    inFlight -= 1;
    return JSON.stringify(JSON.parse(user));
  };
  await translateStrings(["a", "b", "c"], { target: "x", chat, chunkSize: 1 });
  assert.equal(peak, 1);
});

test("a failure under concurrency rejects and stops scheduling new chunks", async () => {
  let calls = 0;
  const chat = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return "not json";
  };
  const input = Array.from({ length: 20 }, (_, i) => `s${i}`);
  await assert.rejects(translateStrings(input, { target: "x", chat, chunkSize: 1, concurrency: 2 }), /No JSON/);
  assert.ok(calls < 20, `expected early stop, made ${calls} calls`);
});

test("sortByLength gives short strings big batches and long strings small ones", () => {
  const short = Array.from({ length: 12 }, (_, i) => `s${String(i).padStart(2, "0")}`);
  const long = Array.from({ length: 5 }, (_, i) => `${i}`.repeat(300));
  const mixed = [long[0], short[0], long[1], ...short.slice(1), ...long.slice(2)];
  const chunks = planChunks(mixed, { sortByLength: true });
  assert.equal(chunks[0].length, 10);
  assert.ok(chunks.every((c) => c.length <= chunkSizeFor(c)));
  assert.deepEqual(chunks.flat().sort(), [...mixed].sort());
  const unsorted = planChunks(mixed);
  assert.ok(unsorted.every((c) => c.length <= 4), "without sorting, one long string shrinks every batch");
});

test("a fixed chunk size beats sortByLength planning", () => {
  const chunks = planChunks(["a", "bb", "ccc", "dddd", "eeeee"], { chunkSize: 2, sortByLength: true });
  assert.deepEqual(chunks.map((c) => c.length), [2, 2, 1]);
});

test("sortByLength still returns translations in input order", async () => {
  const { chat } = upperChat();
  const input = ["a much longer sentence here", "hi", "mid length", "x"];
  const out = await translateStrings(input, { target: "Upper", chat, sortByLength: true });
  assert.deepEqual(out, input.map((s) => s.toUpperCase()));
});

test("CLI tm command answers prefix, range, and count queries", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "olt-tm-"));
  const file = path.join(dir, "tm.json");
  fs.writeFileSync(file, JSON.stringify({ "Fix size": "b", "Fix the photo": "a", Upload: "c", apple: "d" }));
  const run = (...args) => spawnSync(process.execPath, [cli, "tm", file, ...args], { encoding: "utf8" });

  assert.equal(run("--prefix", "Fix", "--count").stdout.trim(), "2");
  assert.deepEqual(Object.keys(JSON.parse(run("--prefix", "Fix").stdout)), ["Fix size", "Fix the photo"]);
  assert.deepEqual(Object.keys(JSON.parse(run("--from", "Fix", "--to", "Upload").stdout)), ["Fix size", "Fix the photo"]);
  assert.equal(run("--count").stdout.trim(), "4");
  assert.equal(Object.keys(JSON.parse(run("--limit", "1").stdout)).length, 1);
});
