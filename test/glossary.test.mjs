import assert from "node:assert/strict";
import test from "node:test";
import { GlossaryMatcher } from "../src/glossary.mjs";

test("finds overlapping and nested terms in one pass", () => {
  const m = new GlossaryMatcher(["he", "she", "his", "hers"]);
  assert.deepEqual([...m.find("ushers")].sort(), ["he", "hers", "she"]);
});

test("is case-insensitive by default and reports the original casing", () => {
  const m = new GlossaryMatcher(["KB", "Photo"]);
  assert.deepEqual([...m.find("max 100 kb PHOTO")].sort(), ["KB", "Photo"]);
});

test("can be case-sensitive", () => {
  const m = new GlossaryMatcher(["KB"], { caseInsensitive: false });
  assert.equal(m.find("100 kb").size, 0);
  assert.equal(m.find("100 KB").size, 1);
});

test("wholeWord rejects hits inside longer words but allows digits and punctuation", () => {
  const m = new GlossaryMatcher(["photo", "KB"], { wholeWord: true });
  assert.deepEqual([...m.find("a photograph")], []);
  assert.deepEqual([...m.find("your photo, please")], ["photo"]);
  assert.deepEqual([...m.find("under 100KB")], ["KB"]);
  assert.deepEqual([...m.find("photo-id")], ["photo"]);
});

test("substring matching is the default and over-includes on purpose", () => {
  assert.deepEqual([...new GlossaryMatcher(["photo"]).find("photograph")], ["photo"]);
});

test("ignores empty terms, collapses duplicates, and survives empty input", () => {
  const m = new GlossaryMatcher(["", "a", "a"]);
  assert.equal(m.size, 1);
  assert.equal(m.find("").size, 0);
  assert.equal(new GlossaryMatcher([]).find("anything").size, 0);
});

test("matches non-Latin terms", () => {
  const m = new GlossaryMatcher(["फ़ोटो", "写真"], { wholeWord: true });
  assert.deepEqual([...m.find("अपनी फ़ोटो अपलोड करें")], ["फ़ोटो"]);
  assert.deepEqual([...m.find("写真をアップロード")], ["写真"]);
});

test("findAll unions hits across strings", () => {
  const m = new GlossaryMatcher(["alpha", "beta", "gamma"]);
  assert.deepEqual([...m.findAll(["an alpha", "no match", "a beta"])].sort(), ["alpha", "beta"]);
});

test("agrees with a brute-force includes() scan on random data", () => {
  let seed = 11;
  const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const word = (max) => Array.from({ length: 1 + Math.floor(rand() * max) }, () => "abc"[Math.floor(rand() * 3)]).join("");
  for (let round = 0; round < 100; round += 1) {
    const terms = Array.from({ length: 8 }, () => word(4));
    const text = word(40);
    const expected = [...new Set(terms)].filter((t) => text.includes(t)).sort();
    assert.deepEqual([...new GlossaryMatcher(terms).find(text)].sort(), expected);
  }
});
