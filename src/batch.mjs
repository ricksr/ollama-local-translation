/** Batched, deduplicated, resumable string translation on top of Ollama. */
import { ollamaChat } from "./client.mjs";
import { Dictionary } from "./dictionary.mjs";
import { GlossaryMatcher } from "./glossary.mjs";
import { coerceStringArray, missingPlaceholders, parseJsonPayload } from "./json.mjs";

export const DEFAULT_KEEP = ["KB", "MB", "px", "DPI", "JPEG", "PNG", "PDF", "URL", "API"];

/** Glossary may be a plain object, a Map, or a Dictionary. */
function glossaryEntries(glossary) {
  if (!glossary) return [];
  if (glossary instanceof Dictionary) return glossary.entries();
  if (glossary instanceof Map) return [...glossary];
  return Object.entries(glossary);
}

export function buildSystemPrompt({ target, keep = DEFAULT_KEEP, glossary = {}, domain } = {}) {
  const lines = [
    `You are a professional translator${domain ? ` for ${domain}` : ""}.`,
    `Translate every input string into ${target}.`,
    "Return ONLY a JSON array of strings with the same length and order as the input.",
    'Example: ["first translation","second translation"]',
    "Preserve numbers, units, placeholders such as {name}, {{count}} or %s, and leading/trailing punctuation.",
  ];
  if (keep.length) lines.push(`Keep these terms unchanged: ${keep.join(", ")}.`);
  const entries = glossaryEntries(glossary);
  if (entries.length) lines.push("Always use this glossary:", ...entries.map(([from, to]) => `- ${from} => ${to}`));
  lines.push("Output valid JSON only — no markdown fences, no commentary.");
  return lines.join("\n");
}

/** Upper bound for generated tokens so a confused model cannot ramble for minutes. */
export function predictTokens(slice) {
  const chars = slice.reduce((n, s) => n + s.length, 0);
  return Math.min(4096, Math.max(128, Math.ceil(chars * 2.2) + slice.length * 24));
}

function envPositiveInt(name) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
}

/** Explicit chunk size from the option or OLLAMA_TRANSLATE_CHUNK, if any. */
function fixedChunkSize(override) {
  if (Number.isFinite(override) && override > 0) return Math.floor(override);
  return envPositiveInt("OLLAMA_TRANSLATE_CHUNK");
}

/** Short strings batch well; long paragraphs need small batches to keep JSON valid. */
const sizeForLength = (len) => (len > 220 ? 4 : len > 140 ? 6 : 10);

export function chunkSizeFor(strings, override) {
  const fixed = fixedChunkSize(override);
  if (fixed) return fixed;
  return sizeForLength(strings.reduce((m, s) => Math.max(m, s.length), 0));
}

/**
 * Split strings into request-sized chunks.
 *
 * By default chunks keep input order and share one size chosen from the longest string. With
 * `sortByLength` the strings are ordered shortest-first and each chunk gets its own size, so
 * short strings travel in big batches and long paragraphs in small ones instead of the longest
 * string shrinking every batch. A fixed size (option or OLLAMA_TRANSLATE_CHUNK) always wins.
 * @param {string[]} strings
 * @param {{ chunkSize?: number, sortByLength?: boolean }} [opts]
 * @returns {string[][]}
 */
export function planChunks(strings, { chunkSize, sortByLength = false } = {}) {
  const fixed = fixedChunkSize(chunkSize);
  const items = sortByLength ? [...strings].sort((a, b) => a.length - b.length) : strings;
  const chunks = [];
  if (fixed || !sortByLength) {
    const size = fixed ?? chunkSizeFor(items);
    for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
    return chunks;
  }
  let current = [];
  for (const s of items) {
    if (current.length && current.length >= sizeForLength(s.length)) {
      chunks.push(current);
      current = [];
    }
    current.push(s);
  }
  if (current.length) chunks.push(current);
  return chunks;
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
 *   glossary?: Record<string, string> | Map<string, string> | Dictionary,
 *   domain?: string,
 *   chunkSize?: number,
 *   concurrency?: number,
 *   sortByLength?: boolean,
 *   pruneGlossary?: boolean,
 *   onProgress?: (p: { done: number, total: number }) => void,
 *   onRetry?: (r: { size: number, error: Error }) => void,
 *   onChunk?: (tm: Record<string, string>) => void | Promise<void>,
 *   onWarning?: (w: { source: string, translated: string, missing: string[] }) => void,
 * }} opts
 * @returns {Promise<string[]>}
 */
export async function translateStrings(strings, opts) {
  const {
    target,
    chat = ollamaChat,
    tm = Object.create(null),
    chunkSize,
    sortByLength = false,
    pruneGlossary = true,
    onProgress,
    onRetry,
    onChunk,
    onWarning,
  } = opts ?? {};
  if (!target) throw new Error("translateStrings: `target` is required (e.g. \"Hindi (hi-IN)\")");
  const has = (s) => Object.prototype.hasOwnProperty.call(tm, s);
  const pending = [...new Set(strings.filter((s) => typeof s === "string" && s.trim() && !has(s)))];
  const chunks = planChunks(pending, { chunkSize, sortByLength });

  // Only tell the model about glossary and keep-terms that appear in the chunk it is translating.
  const keepAll = opts.keep ?? DEFAULT_KEEP;
  const glossary = glossaryEntries(opts.glossary);
  const matcher = pruneGlossary && glossary.length + keepAll.length > 0 ? new GlossaryMatcher([...glossary.map(([k]) => k), ...keepAll]) : null;
  const systemFor = (slice) => {
    if (!matcher) return buildSystemPrompt(opts);
    const hits = matcher.findAll(slice);
    return buildSystemPrompt({
      ...opts,
      keep: keepAll.filter((k) => hits.has(k)),
      glossary: Object.fromEntries(glossary.filter(([k]) => hits.has(k))),
    });
  };

  const concurrency = Math.max(1, Math.floor(opts.concurrency ?? envPositiveInt("OLLAMA_TRANSLATE_CONCURRENCY") ?? 1));
  let done = 0;
  let nextChunk = 0;
  let failed = false;
  onProgress?.({ done, total: pending.length });

  const worker = async () => {
    while (!failed) {
      const index = nextChunk++;
      if (index >= chunks.length) return;
      const slice = chunks[index];
      try {
        const out = await translateSlice(slice, { chat, system: systemFor(slice), onRetry });
        slice.forEach((source, j) => {
          tm[source] = out[j];
          const missing = missingPlaceholders(source, out[j]);
          if (missing.length) onWarning?.({ source, translated: out[j], missing });
        });
        done += slice.length;
        onProgress?.({ done, total: pending.length });
        await onChunk?.(tm);
      } catch (err) {
        failed = true; // let sibling workers finish their current request, then stop
        throw err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, chunks.length) }, worker));

  return strings.map((s) => (typeof s === "string" && s.trim() && has(s) ? tm[s] : s));
}
