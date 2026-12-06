#!/usr/bin/env node
/**
 * Minimal library example.
 * Usage: . ./scripts/pick-ollama-host.sh && node examples/translate-json-batch.mjs
 */
import { ollamaAvailable, ollamaHost, translateStrings } from "../src/index.mjs";

if (!(await ollamaAvailable())) {
  console.error(`Start Ollama first. Tried ${ollamaHost()}`);
  process.exit(1);
}

const t0 = Date.now();
const out = await translateStrings(
  ["Fix: upload file too large", "Quick fix steps", "Portals reject JPEGs above the maximum KB in the bulletin."],
  {
    target: process.env.TRANSLATE_TARGET || "Hindi (hi-IN)",
    keep: ["KB", "JPEG"],
    onProgress: ({ done, total }) => process.stderr.write(`\r${done}/${total} strings`),
  },
);
process.stderr.write(`\n${Date.now() - t0} ms\n`);
console.log(JSON.stringify(out, null, 2));