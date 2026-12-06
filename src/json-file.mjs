/** Translate every string leaf of a nested JSON object (i18n locale files). */
import { translateStrings } from "./batch.mjs";

/** @returns {{ path: (string|number)[], value: string }[]} */
export function flattenStrings(value, path = [], out = []) {
  if (typeof value === "string") out.push({ path, value });
  else if (Array.isArray(value)) value.forEach((v, i) => flattenStrings(v, [...path, i], out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) flattenStrings(v, [...path, k], out);
  }
  return out;
}

function setPath(target, path, value) {
  let node = target;
  for (let i = 0; i < path.length - 1; i += 1) node = node[path[i]];
  node[path[path.length - 1]] = value;
}

/**
 * @param {unknown} obj
 * @param {Parameters<typeof translateStrings>[1]} opts
 */
export async function translateJsonObject(obj, opts) {
  if (typeof obj === "string") return (await translateStrings([obj], opts))[0];
  const clone = structuredClone(obj);
  const leaves = flattenStrings(clone);
  const out = await translateStrings(leaves.map((l) => l.value), opts);
  leaves.forEach((leaf, i) => setPath(clone, leaf.path, out[i]));
  return clone;
}