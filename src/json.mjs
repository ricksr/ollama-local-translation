/** Robust extraction of a JSON string array from imperfect model output. */

export function parseJsonPayload(raw) {
  const text = String(raw).trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1].trim() : text;
  try {
    return JSON.parse(body);
  } catch {
    // fall through to bracket slicing
  }
  const a0 = body.indexOf("[");
  const a1 = body.lastIndexOf("]");
  if (a0 >= 0 && a1 > a0) {
    try {
      return JSON.parse(body.slice(a0, a1 + 1));
    } catch {
      // try object form next
    }
  }
  const o0 = body.indexOf("{");
  const o1 = body.lastIndexOf("}");
  if (o0 >= 0 && o1 > o0) return JSON.parse(body.slice(o0, o1 + 1));
  throw new Error("No JSON found in model output");
}

const isScalar = (x) => typeof x === "string" || typeof x === "number";

/**
 * Accepts `["a","b"]`, `{"translations":["a","b"]}`, `[{"0":"a","1":"b"}]` or `{"x":"a","y":"b"}`.
 * @param {unknown} parsed
 * @param {number} expectedLen
 * @returns {string[]}
 */
export function coerceStringArray(parsed, expectedLen) {
  if (Array.isArray(parsed)) {
    if (parsed.length === expectedLen && parsed.every(isScalar)) return parsed.map((x) => String(x).trim());
    if (parsed.length === 1 && parsed[0] && typeof parsed[0] === "object") {
      return coerceStringArray(parsed[0], expectedLen);
    }
  } else if (parsed && typeof parsed === "object") {
    const vals = Object.values(parsed);
    if (vals.length === 1 && Array.isArray(vals[0])) return coerceStringArray(vals[0], expectedLen);
    if (vals.length === expectedLen && vals.every(isScalar)) return vals.map((x) => String(x).trim());
  }
  throw new Error(`Expected ${expectedLen} strings, got ${JSON.stringify(parsed).slice(0, 160)}`);
}

const PLACEHOLDER_RE = /\{\{[^}]+\}\}|\{[A-Za-z0-9_.]+\}|%\d+\$[sd]|%[sd]/g;

/** Placeholders in `source` (e.g. `{name}`, `{{count}}`, `%s`) that the translation dropped. */
export function missingPlaceholders(source, translated) {
  const want = String(source).match(PLACEHOLDER_RE) ?? [];
  return want.filter((p) => !String(translated).includes(p));
}