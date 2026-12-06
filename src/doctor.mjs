/** Environment checks with real measurements — no guessed numbers. */
import { ollamaAvailable, ollamaBench, ollamaHost, ollamaModel, ollamaPs, ollamaTags } from "./client.mjs";

const sameModel = (a, b) => a === b || a === `${b}:latest` || `${a}:latest` === b;

/**
 * @param {{ bench?: boolean }} [opts]
 * @returns {Promise<{ ok: boolean, checks: { name: string, status: "pass" | "warn" | "fail", detail: string }[], bench?: Awaited<ReturnType<typeof ollamaBench>> }>}
 */
export async function runDoctor({ bench = false } = {}) {
  const checks = [];
  const add = (name, status, detail) => checks.push({ name, status, detail });
  const host = ollamaHost();
  const model = ollamaModel();

  if (!(await ollamaAvailable())) {
    add("Ollama reachable", "fail", `${host} is not responding — start Ollama.app or ./scripts/start-ollama-sandbox.sh`);
    return { ok: false, checks };
  }
  add("Ollama reachable", "pass", host);

  const tags = await ollamaTags();
  const pulled = tags.find((m) => sameModel(m.name, model));
  if (pulled) add("Model pulled", "pass", `${model} (${(pulled.size / 1e9).toFixed(1)} GB)`);
  else add("Model pulled", "fail", `${model} missing — run: ollama pull ${model}`);

  const loaded = (await ollamaPs()).find((m) => sameModel(m.name, model));
  if (!loaded) add("Acceleration", "warn", "model not loaded yet — run `ollama-translate warmup`, then doctor again");
  else if (loaded.size_vram > 0) add("Acceleration", "pass", `GPU/Metal offload (${(loaded.size_vram / 1e9).toFixed(1)} GB VRAM)`);
  else add("Acceleration", "warn", "CPU only — expect a few tokens/sec; native Ollama on Apple Silicon is much faster");

  const ctx = process.env.OLLAMA_NUM_CTX;
  add("Context cap", ctx ? "pass" : "warn", ctx ? `OLLAMA_NUM_CTX=${ctx}` : "OLLAMA_NUM_CTX unset — set 4096 in 8 GB Docker, 8192 natively");
  const json = process.env.OLLAMA_JSON_FORMAT;
  add("JSON mode", json === "1" || json === "true" ? "pass" : "warn", json ? `OLLAMA_JSON_FORMAT=${json}` : "set OLLAMA_JSON_FORMAT=1 for fewer retries");

  let benchResult;
  if (bench && pulled) {
    benchResult = await ollamaBench();
    const tps = benchResult.tokPerSec;
    add("Generation speed", tps >= 15 ? "pass" : "warn", `${tps.toFixed(1)} tok/s over ${benchResult.tokens} tokens (load ${benchResult.loadMs} ms)`);
  }
  return { ok: !checks.some((c) => c.status === "fail"), checks, bench: benchResult };
}