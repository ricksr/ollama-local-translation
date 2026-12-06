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
| `glossary` | `Record<string, string>` | Forced term translations. |
| `domain` | `string` | Tone or subject hint. |
| `chunkSize` | `number` | Strings per request. Adaptive by default. |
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
