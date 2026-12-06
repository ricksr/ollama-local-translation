#!/usr/bin/env node
/**
 * Minimal batch translation smoke test.
 * Usage: . ./scripts/pick-ollama-host.sh && node examples/translate-json-batch.mjs
 */
import { ollamaAvailable, ollamaChat, ollamaHost } from "../scripts/ollama-client.mjs";

const strings = [
  "Fix: upload file too large",
  "Quick fix steps",
  "Portals reject JPEGs above the maximum KB in the bulletin.",
];
const target = process.env.TRANSLATE_LOCALE_LABEL || "Hindi (hi-IN)";

if (!(await ollamaAvailable())) {
  console.error(`Start Ollama first. Tried ${ollamaHost()}`);
  process.exit(1);
}

const system = `Professional translator. Translate into ${target}.
Return ONLY a JSON array of strings, same length and order as the input.
Keep unchanged: KB, JPEG, ExamPhoto, NEET, JEE.`;

const t0 = Date.now();
const raw = await ollamaChat({
  system,
  user: JSON.stringify(strings),
  temperature: 0.15,
  numPredict: 400,
  json: true,
});
const parsed = JSON.parse(raw);
console.log("ms", Date.now() - t0);
console.log(JSON.stringify(parsed, null, 2));
if (!Array.isArray(parsed) || parsed.length !== strings.length) {
  process.exit(1);
}