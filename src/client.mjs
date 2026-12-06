/** Thin, dependency-free Ollama client tuned for long batch jobs on CPU or GPU. */

const DEFAULT_HOST = "http://127.0.0.1:11434";

export function ollamaModel() {
  return (process.env.OLLAMA_MODEL || "qwen3:8b").trim();
}

export function ollamaHost() {
  return (process.env.OLLAMA_HOST || DEFAULT_HOST).replace(/\/$/, "");
}

async function getJson(pathname, timeoutMs = 4000) {
  const res = await fetch(`${ollamaHost()}${pathname}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`GET ${pathname} → HTTP ${res.status}`);
  return res.json();
}

export async function ollamaAvailable() {
  try {
    await getJson("/api/tags");
    return true;
  } catch {
    return false;
  }
}

/** Models pulled on this Ollama instance. */
export async function ollamaTags() {
  return (await getJson("/api/tags")).models ?? [];
}

/** Models currently loaded in memory (size_vram > 0 means GPU/Metal offload). */
export async function ollamaPs() {
  return (await getJson("/api/ps")).models ?? [];
}

export function stripThinking(text) {
  return String(text)
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
}

async function readNdjsonContent(res) {
  const decoder = new TextDecoder();
  let buf = "";
  let out = "";
  const takeLine = (line) => {
    if (!line.trim()) return;
    out += JSON.parse(line).message?.content ?? "";
  };
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      takeLine(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
    }
  }
  buf += decoder.decode();
  takeLine(buf);
  return out;
}

function envPositiveInt(name) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
}

/**
 * @param {{ system: string, user: string, temperature?: number, numCtx?: number, numPredict?: number, json?: boolean }} opts
 */
export async function ollamaChat({ system, user, temperature = 0.25, numCtx = 16384, numPredict, json = false }) {
  // OLLAMA_NUM_CTX caps the KV cache per request; keeps memory-limited Docker sandboxes alive.
  const cap = envPositiveInt("OLLAMA_NUM_CTX");
  if (cap) numCtx = Math.min(numCtx, cap);
  const options = { temperature, num_ctx: numCtx };
  const numThread = envPositiveInt("OLLAMA_NUM_THREAD");
  if (numThread) options.num_thread = numThread;
  if (Number.isFinite(numPredict) && numPredict > 0) options.num_predict = Math.floor(numPredict);
  const useJson = json || process.env.OLLAMA_JSON_FORMAT === "1" || process.env.OLLAMA_JSON_FORMAT === "true";
  // Streamed so CPU-only runs never hit undici's 300 s headers timeout before the first token.
  const body = {
    model: ollamaModel(),
    stream: true,
    // Qwen3 hidden reasoning burns minutes of CPU per request; translation does not need it.
    think: false,
    messages: [
      { role: "system", content: system },
      { role: "user", content: `${user}\n\n/no_think` },
    ],
    options,
  };
  if (useJson) body.format = "json";
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(`${ollamaHost()}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(1_800_000),
    });
    if (res.ok) {
      const text = stripThinking((await readNdjsonContent(res)).trim());
      if (!text) throw new Error("Ollama returned empty content");
      return text;
    }
    lastErr = `${res.status} ${(await res.text()).slice(0, 300)}`;
    if (res.status >= 500 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    break;
  }
  throw new Error(`Ollama chat failed: ${lastErr}`);
}

/**
 * Measure real generation speed on this machine.
 * @returns {Promise<{ tokens: number, tokPerSec: number, loadMs: number, totalMs: number }>}
 */
export async function ollamaBench({ numPredict = 64 } = {}) {
  const res = await fetch(`${ollamaHost()}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ollamaModel(),
      prompt: "Write one short paragraph about photographs.",
      stream: false,
      think: false,
      options: { temperature: 0, num_predict: numPredict },
    }),
    signal: AbortSignal.timeout(1_800_000),
  });
  if (!res.ok) throw new Error(`bench failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const r = await res.json();
  const evalSec = (r.eval_duration ?? 0) / 1e9;
  return {
    tokens: r.eval_count ?? 0,
    tokPerSec: evalSec > 0 ? (r.eval_count ?? 0) / evalSec : 0,
    loadMs: Math.round((r.load_duration ?? 0) / 1e6),
    totalMs: Math.round((r.total_duration ?? 0) / 1e6),
  };
}