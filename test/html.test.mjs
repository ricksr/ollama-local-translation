import assert from "node:assert/strict";
import test from "node:test";
import { translateHtml } from "../src/html.mjs";
import { upperChat } from "./helpers.mjs";

const page = `<!DOCTYPE html>
<html lang="en">
<head><title>Site title</title><style>.a{content:"style text"}</style></head>
<body>
<header><nav><a href="/">Home</a></nav></header>
<main class="wrap">Intro text
  <h1>Fix the photo</h1>
  <p>Tom &amp; Jerry use <code>npm run build</code> daily.</p>
  <img src="x.png" alt="A sample photo">
  <table><thead><tr><th>Exam</th></tr></thead><tbody><tr><td>NEET photo</td></tr></tbody></table>
  <script>const msg = "script text";</script>
  <!-- a comment -->
  <p>123 · 456</p>
</main>
<footer>Footer text</footer>
</body>
</html>`;

test("translates only <main> text and attributes by default", async () => {
  const { chat, calls } = upperChat();
  const { html, strings } = await translateHtml(page, { target: "Upper", chat });
  assert.match(html, /INTRO TEXT/);
  assert.match(html, /<h1>FIX THE PHOTO<\/h1>/);
  assert.match(html, /alt="A SAMPLE PHOTO"/);
  assert.match(html, /<th>EXAM<\/th>/);
  assert.match(html, /<a href="\/">Home<\/a>/);
  assert.match(html, /<footer>Footer text<\/footer>/);
  assert.match(html, /<title>Site title<\/title>/);
  assert.ok(strings > 0);
  assert.ok(calls.flat().every((s) => !s.includes("Footer")));
});

test("leaves code, scripts, styles, comments, numbers and table bodies untouched", async () => {
  const { chat, calls } = upperChat();
  const { html } = await translateHtml(page, { target: "Upper", chat });
  assert.match(html, /<code>npm run build<\/code>/);
  assert.match(html, /const msg = "script text";/);
  assert.match(html, /content:"style text"/);
  assert.match(html, /<!-- a comment -->/);
  assert.match(html, /<td>NEET photo<\/td>/);
  assert.match(html, /<p>123 · 456<\/p>/);
  assert.ok(!calls.flat().some((s) => s.includes("script text")));
});

test("decodes entities for the model and re-escapes output", async () => {
  const { chat, calls } = upperChat();
  const { html } = await translateHtml(page, { target: "Upper", chat });
  assert.ok(calls.flat().includes("Tom & Jerry use"));
  assert.match(html, /TOM &amp; JERRY USE/);
});

test("--full-page mode, table translation, and lang attribute", async () => {
  const { chat } = upperChat();
  const { html } = await translateHtml(page, {
    target: "Upper",
    chat,
    mainOnly: false,
    preserveTables: false,
    lang: "hi",
  });
  assert.match(html, /<html lang="hi">/);
  assert.match(html, /FOOTER TEXT/);
  assert.match(html, /<td>NEET PHOTO<\/td>/);
});