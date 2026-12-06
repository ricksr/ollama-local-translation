/** Chat against local Ollama (Qwen3: disable thinking via /no_think). */

const DEFAULT_HOST = "http://127.0.0.1:11434";

export function ollamaModel() {
  return (process.env.OLLAMA_MODEL || "qwen3:8b").trim();
}

export function ollamaHost() {
  return (process.env.OLLAMA_HOST || DEFAULT_HOST).replace(/\/$/, "");
}

export async function ollamaAvailable() {
  try {
    const res = await fetch(`${ollamaHost()}/api/tags`, { signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch {
    return false;
  }
}

export function stripThinking(text) {
  return String(text)
    .replace(/[\s\S]*?<\/think>/gi, "")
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

function ollamaNumThread() {
  const n = Number(process.env.OLLAMA_NUM_THREAD);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  return undefined;
}

/**
 * @param {{ system: string, user: string, temperature?: number, numCtx?: number, numPredict?: number, json?: boolean }} opts
 */
export async function ollamaChat({ system, user, temperature = 0.25, numCtx = 16384, numPredict, json = false }) {
  const cap = Number(process.env.OLLAMA_NUM_CTX);
  if (Number.isFinite(cap) && cap > 0) numCtx = Math.min(numCtx, cap);
  const url = `${ollamaHost()}/api/chat`;
  const options = { temperature, num_ctx: numCtx };
  const numThread = ollamaNumThread();
  if (numThread) options.num_thread = numThread;
  if (Number.isFinite(numPredict) && numPredict > 0) options.num_predict = Math.floor(numPredict);
  const useJson =
    json || process.env.OLLAMA_JSON_FORMAT === "1" || process.env.OLLAMA_JSON_FORMAT === "true";
  const body = {
    model: ollamaModel(),
    stream: true,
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
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(1_800_000),
    });
    if (res.ok) {
      const raw = (await readNdjsonContent(res)).trim();
      const text = stripThinking(raw);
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