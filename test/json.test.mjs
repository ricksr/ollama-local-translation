import assert from "node:assert/strict";
import test from "node:test";
import { coerceStringArray, missingPlaceholders, parseJsonPayload } from "../src/json.mjs";

test("parses a plain JSON array", () => {
  assert.deepEqual(parseJsonPayload('["a","b"]'), ["a", "b"]);
});

test("parses a fenced JSON block with surrounding prose", () => {
  assert.deepEqual(parseJsonPayload('Here you go:\n```json\n["x","y"]\n```\nDone.'), ["x", "y"]);
});

test("slices an array out of trailing chatter", () => {
  assert.deepEqual(parseJsonPayload('Sure! ["one","two"] hope that helps'), ["one", "two"]);
});

test("coerces common object wrappers produced by format=json", () => {
  assert.deepEqual(coerceStringArray({ translations: ["a", "b"] }, 2), ["a", "b"]);
  assert.deepEqual(coerceStringArray([{ 0: "a", 1: "b" }], 2), ["a", "b"]);
  assert.deepEqual(coerceStringArray({ first: " a ", second: "b" }, 2), ["a", "b"]);
});

test("rejects arrays of the wrong length", () => {
  assert.throws(() => coerceStringArray(["a"], 2), /Expected 2 strings/);
});

test("detects dropped placeholders", () => {
  assert.deepEqual(missingPlaceholders("Hi {name}, you have %s new", "नमस्ते, आपके पास %s नए"), ["{name}"]);
  assert.deepEqual(missingPlaceholders("{{count}} items", "{{count}} वस्तुएँ"), []);
});