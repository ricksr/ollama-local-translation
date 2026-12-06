#!/usr/bin/env node
import { ollamaAvailable, ollamaChat, ollamaHost, ollamaModel } from "./ollama-client.mjs";

if (!(await ollamaAvailable())) {
  console.error(`Ollama not reachable at ${ollamaHost()}`);
  process.exit(1);
}
const t0 = Date.now();
const out = await ollamaChat({ system: "Reply with OK only.", user: "warmup", temperature: 0, numPredict: 8 });
console.log(`warmup_ok model=${ollamaModel()} host=${ollamaHost()} ms=${Date.now() - t0} reply=${out.slice(0, 40)}`);