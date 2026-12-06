/**
 * Multi-pattern term matcher (Aho-Corasick).
 *
 * Finds every glossary or keep-term that occurs in a text in a single O(text + matches) pass,
 * no matter how many terms there are. Used to send the model only the terms a batch actually
 * contains, which keeps prompts short on slow CPU runs.
 */

// Scripts written without spaces between words have no word boundaries to enforce.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const isLetter = (ch) => ch !== undefined && /[\p{L}\p{M}]/u.test(ch) && !UNSPACED.test(ch);

function charBefore(text, index) {
  if (index <= 0) return undefined;
  const unit = text.charCodeAt(index - 1);
  const isLowSurrogate = unit >= 0xdc00 && unit <= 0xdfff;
  return isLowSurrogate && index >= 2 ? text.slice(index - 2, index) : text[index - 1];
}

function charAt(text, index) {
  const cp = text.codePointAt(index);
  return cp === undefined ? undefined : String.fromCodePoint(cp);
}

export class GlossaryMatcher {
  #next = [new Map()];
  #fail = [0];
  #out = [[]];
  #terms = [];
  #folded = [];
  #fold;
  #wholeWord;

  /**
   * @param {Iterable<string>} terms Empty strings are ignored; duplicates are collapsed.
   * @param {{ caseInsensitive?: boolean, wholeWord?: boolean }} [opts]
   *   `wholeWord` rejects hits that sit inside a longer word, e.g. "photo" in "photograph".
   *   Digits and punctuation count as boundaries, so "KB" still matches in "100KB". Scripts
   *   written without spaces (Chinese, Japanese, Thai, Lao, Khmer, Myanmar) are never rejected.
   */
  constructor(terms, { caseInsensitive = true, wholeWord = false } = {}) {
    this.#fold = caseInsensitive ? (s) => s.toLowerCase() : (s) => s;
    this.#wholeWord = wholeWord;
    for (const term of new Set(terms)) {
      if (typeof term !== "string" || !term) continue;
      const folded = this.#fold(term);
      let state = 0;
      for (let i = 0; i < folded.length; i += 1) {
        const ch = folded[i];
        let child = this.#next[state].get(ch);
        if (child === undefined) {
          child = this.#next.length;
          this.#next.push(new Map());
          this.#fail.push(0);
          this.#out.push([]);
          this.#next[state].set(ch, child);
        }
        state = child;
      }
      this.#out[state].push(this.#terms.length);
      this.#terms.push(term);
      this.#folded.push(folded);
    }
    this.#link();
  }

  /** Breadth-first failure links, merging outputs so suffix matches are reported too. */
  #link() {
    const queue = [...this.#next[0].values()];
    for (let head = 0; head < queue.length; head += 1) {
      const node = queue[head];
      for (const [ch, child] of this.#next[node]) {
        queue.push(child);
        let f = this.#fail[node];
        while (f && !this.#next[f].has(ch)) f = this.#fail[f];
        this.#fail[child] = this.#next[f].get(ch) ?? 0;
        this.#out[child] = this.#out[child].concat(this.#out[this.#fail[child]]);
      }
    }
  }

  /** Number of distinct terms. */
  get size() {
    return this.#terms.length;
  }

  /** Terms (with their original casing) that occur in `text`. */
  find(text) {
    const found = new Set();
    this.#scan(text, found);
    return found;
  }

  /** Union of the terms found across several strings. */
  findAll(strings) {
    const found = new Set();
    for (const text of strings) this.#scan(text, found);
    return found;
  }

  #scan(text, found) {
    if (!this.#terms.length || typeof text !== "string") return;
    const t = this.#fold(text);
    let state = 0;
    for (let i = 0; i < t.length; i += 1) {
      const ch = t[i];
      while (state && !this.#next[state].has(ch)) state = this.#fail[state];
      state = this.#next[state].get(ch) ?? 0;
      for (const idx of this.#out[state]) {
        const term = this.#folded[idx];
        if (found.has(this.#terms[idx])) continue;
        if (!this.#wholeWord || this.#atBoundary(t, i + 1 - term.length, i + 1, term)) found.add(this.#terms[idx]);
      }
    }
  }

  #atBoundary(text, start, end, term) {
    if (isLetter(charAt(term, 0)) && isLetter(charBefore(text, start))) return false;
    if (isLetter(charBefore(term, term.length)) && isLetter(charAt(text, end))) return false;
    return true;
  }
}
