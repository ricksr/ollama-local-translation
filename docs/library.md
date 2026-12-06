# Library API

```bash
npm i github:ricksr/ollama-local-translation
```

```js
import { translateStrings, translateJsonObject, translateHtml, loadTM, saveTM } from "ollama-local-translation";
```

Everything is plain ES modules with no dependencies. Node 20 or newer.

## `translateStrings(strings, options)`

Translates an array of strings and returns an array of the same length and order.

```js
const tm = loadTM(".cache/tm-hi.json");
const out = await translateStrings(["Get started", "Welcome back, {name}!"], {
  target: "Hindi (hi-IN)",
  tm,
  onChunk: (t) => saveTM(".cache/tm-hi.json", t),
});
```

| Option | Type | Description |
| --- | --- | --- |
| `target` | `string` | Required. Target language description. |
| `tm` | `Record<string, string>` | Translation memory. Mutated in place; hits skip the model. |
| `keep` | `string[]` | Terms the model must leave unchanged. |
| `glossary` | `Record<string, string> \| Map \| Dictionary` | Forced term translations. |
| `domain` | `string` | Tone or subject hint. |
| `chunkSize` | `number` | Strings per request. Adaptive by default. |
| `concurrency` | `number` | Requests in flight at once. Default `1`. See [Optional optimizations](#optional-optimizations). |
| `sortByLength` | `boolean` | Batch by length so short strings travel in big chunks. Default `false`. |
| `pruneGlossary` | `boolean` | Send each request only the glossary and keep-terms it contains. Default `true`. |
| `chat` | `function` | Replaces the Ollama call, useful for tests or other backends. Receives `{ system, user, json, numPredict, … }` and returns the raw model text. |
| `onProgress` | `({ done, total }) => void` | Called before the first chunk and after each chunk. |
| `onChunk` | `(tm) => void \| Promise<void>` | Called after each chunk. Persist the TM here. |
| `onRetry` | `({ size, error }) => void` | Called when a batch is split after a bad response. |
| `onWarning` | `({ source, translated, missing }) => void` | Called when a placeholder like `{name}` is missing from the output. |

Behavior:

- Duplicate and already-memorized strings are sent once or not at all.
- Empty and whitespace-only strings are returned unchanged.
- If the model returns invalid JSON, the batch is halved and retried down to one string. If a single string still fails, the error is thrown.

## `translateJsonObject(obj, options)`

Returns a deep copy of `obj` with every string leaf translated. Accepts the same options as `translateStrings`.

## `translateHtml(html, options)`

Returns `{ html, strings }`, where `strings` is the number of text nodes and attributes sent for translation.

| Option | Default | Description |
| --- | --- | --- |
| `mainOnly` | `true` | Only translate inside `<main>`. Falls back to the whole document if there is no `<main>`. |
| `preserveTables` | `true` | Leave `<tbody>` untouched. |
| `attributes` | `["alt", "title", "aria-label", "placeholder"]` | Attributes to translate. |
| `lang` | unset | Rewrites `<html lang>`. |

Plus all `translateStrings` options.

## Ollama client

| Function | Description |
| --- | --- |
| `ollamaChat({ system, user, temperature, numCtx, numPredict, json })` | Streams `/api/chat` with Qwen3 thinking disabled and returns the text. |
| `ollamaAvailable()` | `true` if `/api/tags` answers within 4 seconds. |
| `ollamaTags()`, `ollamaPs()` | Pulled and loaded models. |
| `ollamaBench({ numPredict })` | Returns `{ tokens, tokPerSec, loadMs, totalMs }` from a real generation. |
| `runDoctor({ bench })` | The checks behind `ollama-translate doctor`. |

## Utilities

`parseJsonPayload`, `coerceStringArray`, `missingPlaceholders`, `buildSystemPrompt`, `chunkSizeFor`, `predictTokens`, `decodeEntities`, `escapeText`, and `escapeAttr` are exported for advanced pipelines.

## Optional optimizations

All three are safe to combine, and each is independent of the others.

**Glossary pruning (on by default).** A large glossary makes every prompt longer, and on a CPU the prompt is processed token by token before generation starts. Each chunk is scanned once with an Aho-Corasick matcher and the model only receives the glossary entries and keep-terms that appear in that chunk. Matching is a case-insensitive substring test, so pruning errs toward including a term, never toward dropping one. Pass `pruneGlossary: false` to send everything.

**Concurrency (off by default).**

```js
await translateStrings(strings, { target: "German", concurrency: 4 });
```

Runs several chunks at once. Output order and translation memory are unaffected. This only helps if the server can actually process requests in parallel: set `OLLAMA_NUM_PARALLEL` on the Ollama server and use a GPU or a machine with spare memory. On a single CPU sandbox it usually makes things slower. If one chunk fails, no new chunks start and the error is thrown. The environment variable `OLLAMA_TRANSLATE_CONCURRENCY` sets the default.

**Length-sorted batching (off by default).**

```js
await translateStrings(strings, { target: "German", sortByLength: true });
```

By default one very long paragraph shrinks the batch size for every string. With `sortByLength`, strings are ordered shortest first and each chunk gets its own size (up to 10 short strings, down to 4 long ones). The trade-off is that neighbouring strings no longer travel together, so the model sees less surrounding context. Leave it off for text where adjacent strings depend on each other, such as list items or sentences of one paragraph. An explicit `chunkSize` always wins.

## `Dictionary`

A sorted dictionary with range queries, built for translation memories and glossaries. Lookups are O(1); range, prefix, count, floor and ceiling use binary search.

```js
import { Dictionary, loadTM } from "ollama-local-translation";

const tm = Dictionary.from(loadTM(".cache/tm-hi.json"));

tm.prefix("Fix");                 // [["Fix size", "..."], ["Fix the photo", "..."]]
tm.range("Fix", "Upload");        // keys with "Fix" <= key < "Upload"
tm.range("Fix", "Upload", { inclusive: true, limit: 20 });
tm.count("A", "M");               // how many, without listing them
tm.countPrefix("Fix");
tm.ceiling("Fi");                 // smallest key >= "Fi"
tm.floor("Fi");                   // largest key <= "Fi"
```

| Method | Cost | Description |
| --- | --- | --- |
| `get`, `set`, `has`, `delete`, `size` | O(1) | Map behaviour. |
| `range(from, to, { limit, inclusive })` | O(log n + k) | Entries with `from <= key < to`. `null` leaves a bound open. |
| `count(from, to, { inclusive })` | O(log n) | Size of that range. |
| `prefix(p, { limit })` | O(log n + k) | Entries whose key starts with `p`. |
| `countPrefix(p)` | O(log n) | Number of such keys. |
| `ceiling(key)`, `floor(key)` | O(log n) | Nearest key at or above, or at or below. |
| `keys()`, `entries()` | O(n) | Everything, in sorted order. |
| `toObject()` | O(n) | Plain object, ready for `saveTM`. |

The sorted index is built lazily. Adding or removing a key discards it, and the next range query rebuilds it in O(n log n). Load your data first and query afterwards rather than alternating writes and queries. Keys are ordered by UTF-16 code unit, not by locale, so results are the same on every machine.

## `GlossaryMatcher`

Finds which of many terms occur in a text, in a single pass that does not slow down as the term list grows (Aho-Corasick).

```js
import { GlossaryMatcher } from "ollama-local-translation";

const matcher = new GlossaryMatcher(["photo", "signature", "KB"], { wholeWord: true });
matcher.find("Upload your photo under 100KB");   // Set { "photo", "KB" }
matcher.findAll(["a photo", "a signature"]);     // union across strings
```

| Option | Default | Description |
| --- | --- | --- |
| `caseInsensitive` | `true` | Match regardless of case. Results keep the casing you passed in. |
| `wholeWord` | `false` | Reject hits inside a longer word ("photo" in "photograph"). Digits and punctuation count as boundaries, so `KB` matches in `100KB`. Chinese, Japanese, Thai, Lao, Khmer and Myanmar text is never rejected, since those scripts have no spaces. |

Also exported: `planChunks(strings, { chunkSize, sortByLength })`, the chunk planner behind the options above.
