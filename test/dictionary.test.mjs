import assert from "node:assert/strict";
import test from "node:test";
import { Dictionary } from "../src/dictionary.mjs";

const sample = () =>
  new Dictionary({ banana: 2, apple: 1, cherry: 3, apricot: 4, blueberry: 5, avocado: 6 });

test("stores and retrieves like a map", () => {
  const d = sample();
  assert.equal(d.size, 6);
  assert.equal(d.get("apple"), 1);
  assert.equal(d.has("kiwi"), false);
  d.set("kiwi", 7);
  assert.equal(d.get("kiwi"), 7);
  assert.equal(d.delete("kiwi"), true);
  assert.equal(d.delete("kiwi"), false);
});

test("keys come back sorted regardless of insertion order", () => {
  assert.deepEqual(sample().keys(), ["apple", "apricot", "avocado", "banana", "blueberry", "cherry"]);
});

test("range is half-open and supports open-ended bounds", () => {
  const d = sample();
  assert.deepEqual(d.range("apricot", "banana").map(([k]) => k), ["apricot", "avocado"]);
  assert.deepEqual(d.range(null, "apricot").map(([k]) => k), ["apple"]);
  assert.deepEqual(d.range("blueberry").map(([k]) => k), ["blueberry", "cherry"]);
  assert.deepEqual(d.range("b", "c").map(([k]) => k), ["banana", "blueberry"]);
});

test("inclusive range includes the upper bound", () => {
  assert.deepEqual(sample().range("apple", "apricot", { inclusive: true }).map(([k]) => k), ["apple", "apricot"]);
});

test("empty and inverted ranges return nothing", () => {
  const d = sample();
  assert.deepEqual(d.range("x", "z"), []);
  assert.deepEqual(d.range("cherry", "apple"), []);
  assert.equal(d.count("cherry", "apple"), 0);
});

test("range honors limit", () => {
  assert.equal(sample().range(null, null, { limit: 2 }).length, 2);
});

test("count matches range length without materializing", () => {
  const d = sample();
  assert.equal(d.count("a", "b"), 3);
  assert.equal(d.count("a", "b"), d.range("a", "b").length);
  assert.equal(d.count(), 6);
});

test("prefix lists only keys that start with the prefix", () => {
  const d = sample();
  assert.deepEqual(d.prefix("ap").map(([k, v]) => [k, v]), [["apple", 1], ["apricot", 4]]);
  assert.deepEqual(d.prefix("zzz"), []);
  assert.equal(d.prefix("").length, 6);
  assert.equal(d.countPrefix("b"), 2);
  assert.equal(d.countPrefix("a"), 3);
  assert.equal(d.prefix("a", { limit: 1 }).length, 1);
});

test("ceiling and floor find the nearest keys", () => {
  const d = sample();
  assert.equal(d.ceiling("b"), "banana");
  assert.equal(d.ceiling("banana"), "banana");
  assert.equal(d.ceiling("zzz"), undefined);
  assert.equal(d.floor("b"), "avocado");
  assert.equal(d.floor("banana"), "banana");
  assert.equal(d.floor("0"), undefined);
});

test("queries stay correct after writes invalidate the index", () => {
  const d = sample();
  assert.equal(d.countPrefix("a"), 3);
  d.set("almond", 8);
  assert.equal(d.countPrefix("a"), 4);
  d.delete("apple");
  assert.deepEqual(d.prefix("a").map(([k]) => k), ["almond", "apricot", "avocado"]);
});

test("handles non-Latin keys and surrogate pairs", () => {
  const d = new Dictionary({ "फ़ोटो": "photo", "फ़ाइल": "file", "写真": "photo-ja", "😀 smile": "emoji" });
  assert.equal(d.countPrefix("फ़"), 2);
  assert.deepEqual(d.prefix("😀").map(([, v]) => v), ["emoji"]);
});

test("builds from Map, entry arrays, and null-prototype objects, and round-trips", () => {
  const nullProto = Object.assign(Object.create(null), { b: 1, a: 2 });
  assert.deepEqual(new Dictionary(new Map([["x", 1]])).keys(), ["x"]);
  assert.deepEqual(new Dictionary([["y", 2]]).keys(), ["y"]);
  assert.deepEqual(new Dictionary(nullProto).keys(), ["a", "b"]);
  assert.deepEqual(new Dictionary(nullProto).toObject(), { b: 1, a: 2 });
  const d = sample();
  assert.equal(Dictionary.from(d), d);
});

test("agrees with a brute-force scan on random data", () => {
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const word = () => Array.from({ length: 1 + Math.floor(rand() * 5) }, () => "abc"[Math.floor(rand() * 3)]).join("");
  const keys = Array.from({ length: 300 }, word);
  const d = new Dictionary(keys.map((k) => [k, k]));
  const unique = [...new Set(keys)].sort();
  for (let i = 0; i < 200; i += 1) {
    const [a, b] = [word(), word()];
    assert.deepEqual(d.range(a, b).map(([k]) => k), unique.filter((k) => k >= a && k < b));
    assert.equal(d.countPrefix(a), unique.filter((k) => k.startsWith(a)).length);
  }
});
