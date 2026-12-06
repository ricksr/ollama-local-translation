/**
 * Sorted dictionary with range queries.
 *
 * Backed by a Map for O(1) get/set plus a lazily built sorted key array. Range, prefix, count,
 * floor and ceiling queries use binary search: O(log n) to locate the bounds, O(k) to list k hits.
 * Writes that add or remove a key invalidate the sorted index; the next query rebuilds it in
 * O(n log n), so bulk-load first and query afterwards. Ordering is by UTF-16 code unit, which is
 * deterministic and independent of the machine's locale.
 */

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function toEntries(source) {
  if (!source) return [];
  if (source instanceof Dictionary) return source.entries();
  if (source instanceof Map) return source;
  if (Array.isArray(source)) return source;
  return Object.entries(source);
}

export class Dictionary {
  #map = new Map();
  #keys = null;

  /** @param {Record<string, any> | Map<string, any> | [string, any][] | Dictionary} [source] */
  constructor(source) {
    for (const [key, value] of toEntries(source)) this.#map.set(String(key), value);
  }

  /** Returns `source` unchanged if it is already a Dictionary. */
  static from(source) {
    return source instanceof Dictionary ? source : new Dictionary(source);
  }

  get size() {
    return this.#map.size;
  }

  has(key) {
    return this.#map.has(key);
  }

  get(key) {
    return this.#map.get(key);
  }

  set(key, value) {
    if (!this.#map.has(key)) this.#keys = null;
    this.#map.set(key, value);
    return this;
  }

  delete(key) {
    const removed = this.#map.delete(key);
    if (removed) this.#keys = null;
    return removed;
  }

  #sorted() {
    return (this.#keys ??= [...this.#map.keys()].sort(compare));
  }

  /** Index of the first key >= `key`. */
  #lower(key) {
    const keys = this.#sorted();
    let lo = 0;
    let hi = keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (keys[mid] < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Index of the first key > `key`. */
  #upper(key) {
    const keys = this.#sorted();
    let lo = 0;
    let hi = keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (keys[mid] <= key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Half-open index span [start, end) covering `from <= key < to` (or `<= to` when inclusive). */
  #span(from, to, inclusive) {
    const keys = this.#sorted();
    const start = from == null ? 0 : this.#lower(from);
    const end = to == null ? keys.length : inclusive ? this.#upper(to) : this.#lower(to);
    return [start, Math.max(start, end)];
  }

  /** Index span of every key that starts with `prefix` (they are contiguous in sorted order). */
  #prefixSpan(prefix) {
    const keys = this.#sorted();
    const start = this.#lower(prefix);
    let lo = start;
    let hi = keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (keys[mid].startsWith(prefix)) lo = mid + 1;
      else hi = mid;
    }
    return [start, lo];
  }

  #slice(start, end, limit) {
    const keys = this.#sorted();
    const stop = Math.min(end, start + limit);
    const out = [];
    for (let i = start; i < stop; i += 1) out.push([keys[i], this.#map.get(keys[i])]);
    return out;
  }

  /** All keys in sorted order. */
  keys() {
    return [...this.#sorted()];
  }

  /** All `[key, value]` pairs in sorted key order. */
  entries() {
    return this.#slice(0, this.#map.size, Infinity);
  }

  /**
   * Entries with `from <= key < to`. Pass `null` or omit a bound to leave that side open.
   * @param {string | null} [from]
   * @param {string | null} [to]
   * @param {{ limit?: number, inclusive?: boolean }} [opts] `inclusive` makes `to` inclusive.
   * @returns {[string, any][]}
   */
  range(from, to, { limit = Infinity, inclusive = false } = {}) {
    const [start, end] = this.#span(from, to, inclusive);
    return this.#slice(start, end, limit);
  }

  /** Number of keys in the range, in O(log n) without materializing them. */
  count(from, to, { inclusive = false } = {}) {
    const [start, end] = this.#span(from, to, inclusive);
    return end - start;
  }

  /** Entries whose key starts with `prefix`, in sorted order. */
  prefix(prefix, { limit = Infinity } = {}) {
    const [start, end] = this.#prefixSpan(prefix);
    return this.#slice(start, end, limit);
  }

  /** Number of keys that start with `prefix`, in O(log n). */
  countPrefix(prefix) {
    const [start, end] = this.#prefixSpan(prefix);
    return end - start;
  }

  /** Smallest key >= `key`, or `undefined`. */
  ceiling(key) {
    const keys = this.#sorted();
    const i = this.#lower(key);
    return i < keys.length ? keys[i] : undefined;
  }

  /** Largest key <= `key`, or `undefined`. */
  floor(key) {
    const i = this.#upper(key) - 1;
    return i >= 0 ? this.#sorted()[i] : undefined;
  }

  /** Plain object (insertion order), suitable for `saveTM`. */
  toObject() {
    return Object.fromEntries(this.#map);
  }
}
