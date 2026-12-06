/** Batched, deduplicated, resumable string translation on top of Ollama. */
import { ollamaChat } from "./client.mjs";
import { coerceStringArray, missingPlaceholders, parseJsonPayload } from "./json.mjs";

export const DEFAULT_KEEP = ["KB", "MB", "px", "DPI", "JPEG", "PNG", "PDF", "URL", "API"];

export function buildSystemPrompt({ target, keep = DEFAULT_KEEP, glossary = {}, domain } = {}) {
  const lines = [
    `You are a professional translator${domain ? ` for ${domain}` : ""}.`,
    `Translate every input string into ${target}.`,
    "Return ONLY a JSON array of strings with the same length and order as the input.",
    'Example: ["first translation","second translation"]',
    "Preserve numbers, units, placeholders such as {name}, {{count}} or %s, and leading/trailing punctuation.",
  ];
  if (keep.length) lines.push(`Keep these terms unchanged: ${keep.join(", ")}.`);
  const entries = Object.entries(glossary);
  if (entries.length) lines.push("Always use this glossary:", ...entries.map(([from, to]) => `- ${from} => ${to}`));
  lines.push("Output valid JSON only — no markdown fences, no commentary.");
  return lines.join("\n");
}

/** Upper bound for generated tokens so a confused model cannot ramble for minutes. */
export function predictTokens(slice) {
  const chars = slice.reduce((n, s) => n + s.length, 0);
  return Math.min(4096, Math.max(128, Math.ceil(chars * 2.2) + slice.length * 24));
}

/** Short strings batch well; long paragraphs need small batches to keep JSON valid. */
export function chunkSizeFor(strings, override) {
  if (Number.isFinite(override) && override > 0) return Math.floor(override);
  const env = Number(process.env.OLLAMA_TRANSLATE_CHUNK);
  if (Number.isFinite(env) && env > 0) return Math.floor(env);
  const maxLen = strings.reduce((m, s) => Math.max(m, s.length), 0);
  if (maxLen > 220) return 4;
  if (maxLen > 140) return 6;
  return 10;
}

async function translateSlice(slice, ctx) {
  let size = slice.length;
  let lastErr;
  while (size >= 1) {
    const chunk = slice.slice(0, size);
    try {
      const raw = await ctx.chat({
        system: ctx.system,
        user: JSON.stringify(chunk),
        temperature: 0.15,
        numCtx: 8192,
        numPredict: predictTokens(chunk),
        json: true,
      });
      const head = coerceStringArray(parseJsonPayload(raw), chunk.length);
      if (size === slice.length) return head;
      return head.concat(await translateSlice(slice.slice(size), ctx));
    } catch (err) {
      lastErr = err;
      if (size === 1) break;
      size = Math.max(1, Math.floor(size / 2));
      ctx.onRetry?.({ size, error: err });
    }
  }
  throw lastErr ?? new Error("translation failed");
}

/**
 * Translate strings with dedupe + translation memory. Empty strings pass through unchanged.
 * @param {string[]} strings
 * @param {{
 *   target: string,
 *   tm?: Record<string, string>,
 *   chat?: typeof ollamaChat,
 *   keep?: string[],
 *   glossary?: Record<string, string>,
 *   domain?: string,
 *   chunkSize?: number,
 *   onProgress?: (p: { done: number, total: number }) => void,
 *   onRetry?: (r: { size: number, error: Error }) => void,
 *   onChunk?: (tm: Record<string, string>) => void | Promise<void>,
 *   onWarning?: (w: { source: string, translated: string, missing: string[] }) => void,
 * }} opts
 * @returns {Promise<string[]>}
 */
export async function translateStrings(strings, opts) {
  const { target, chat = ollamaChat, tm = Object.create(null), chunkSize, onProgress, onRetry, onChunk, onWarning } = opts ?? {};
  if (!target) throw new Error("translateStrings: `target` is required (e.g. \"Hindi (hi-IN)\")");
  const system = buildSystemPrompt(opts);
  const has = (s) => Object.prototype.hasOwnProperty.call(tm, s);
  const pending = [...new Set(strings.filter((s) => typeof s === "string" && s.trim() && !has(s)))];
  const size = chunkSizeFor(pending, chunkSize);
  let done = 0;
  onProgress?.({ done, total: pending.length });
  for (let i = 0; i < pending.length; i += size) {
    const slice = pending.slice(i, i + size);
    const out = await translateSlice(slice, { chat, system, onRetry });
    slice.forEach((source, j) => {
      tm[source] = out[j];
      const missing = missingPlaceholders(source, out[j]);
      if (missing.length) onWarning?.({ source, translated: out[j], missing });
    });
    done += slice.length;
    onProgress?.({ done, total: pending.length });
    await onChunk?.(tm);
  }
  return strings.map((s) => (typeof s === "string" && s.trim() && has(s) ? tm[s] : s));
}