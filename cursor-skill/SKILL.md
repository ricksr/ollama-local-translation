---
name: ollama-local-translation
description: >-
  Set up and optimize local Ollama for batch JSON translation (Qwen3, Docker
  sandbox, Metal/native). Use when the user asks about Ollama setup, locale
  translation, expand-locale-ollama, qwen3, translation memory, or slow CPU
  Docker translation.
---

# Ollama local translation setup

Public toolkit: https://github.com/ricksr/ollama-local-translation

## CLI first

Prefer the bundled CLI over hand-written scripts:

```bash
npx github:ricksr/ollama-local-translation doctor --bench   # host, model, GPU vs CPU, real tok/s
npx github:ricksr/ollama-local-translation json locales/en.json --to "Hindi (hi-IN)" \
  --out locales/hi.json --tm .cache/tm-hi.json              # rerun the same command to resume
npx github:ricksr/ollama-local-translation html page.html --to Japanese --lang ja --out ja/page.html
```

Useful options: `--glossary terms.json` (required translations, pruned per batch automatically), `--sort-by-length` (faster batching, less context), and `--concurrency N` (only on GPU hosts with `OLLAMA_NUM_PARALLEL` set; usually slower on a CPU sandbox). `ollama-translate tm <file> --prefix X` queries a translation memory without a model.

For custom pipelines, import `translateStrings`, `translateJsonObject`, `translateHtml`, `loadTM`, `saveTM`, `Dictionary` (range and prefix queries), and `GlossaryMatcher` from the package. Always run `doctor` before diagnosing slowness, and quote its numbers rather than guessing.

## Choose runtime (in order)

1. **Native Ollama** (`http://127.0.0.1:11434`) — use on macOS/Linux when Metal/GPU is available. Fastest.
2. **Docker sandbox** (`http://127.0.0.1:11435`) — CPU-only; cap RAM; isolated. Run `scripts/start-ollama-sandbox.sh` from the repo.

```bash
# From repo root (clone or vendor into project):
. ./scripts/pick-ollama-host.sh   # sets OLLAMA_HOST, OLLAMA_NUM_CTX, OLLAMA_JSON_FORMAT
npm run warmup
```

## Required env for batch jobs

| Variable | Typical value |
|----------|----------------|
| `OLLAMA_MODEL` | `qwen3:8b` |
| `OLLAMA_NUM_THREAD` | host CPU count (e.g. `12`) |
| `OLLAMA_JSON_FORMAT` | `1` |
| `OLLAMA_NUM_CTX` | `8192` native, `4096` in 8G Docker |

## Client rules (`scripts/ollama-client.mjs`)

- **Stream** chat (`stream: true`) — avoids long header timeouts on CPU.
- Qwen3: **`think: false`** and append **`/no_think`** to the user message.
- Set **`format: "json"`** when expecting a JSON array of translated strings.
- Set **`num_predict`** from batch size — do not leave unbounded.
- Retry **500** up to 3 times; halve batch on JSON parse failure.

## HTML locale expansion (static sites)

1. **English fast path** — `htmlLang` `en` / `en-*`: locale chrome only, no LLM.
2. **Reserve `<tbody>`** preset tables — keep English exam names in tables.
3. **Translate `<main>` only** — nav/footer via template + `siteStrings`.
4. **Translation memory** — `tm.json` per locale; save after every chunk.
5. **Skip existing** output paths; restore HTML from cache JSON when present.
6. **Build must preserve** `/{locale}/fix-by-symptom/` (do not delete as sync orphans).

## Long-running jobs

- Use a **shell loop** or `nohup ./run-expand.sh` — not tied to an IDE terminal.
- **Do not** restart Docker after every exit; restart only on errors.
- **Warmup** before the first real batch.
- Expect **many hours** on CPU Docker for 100+ pages; **hours** on Metal for the same.

## Anti-patterns

- Two parallel `expand-*-ollama.mjs` processes on one Ollama instance.
- `docker restart` while `ollamaChat` is in flight.
- Translating full HTML including `<title>` and nav (duplicates work).
- Committing `scripts/.cache/` translation caches (gitignore them).

## Verify

```bash
node examples/translate-json-batch.mjs
curl -s http://127.0.0.1:11434/api/ps   # or :11435
```

## Reference

In the repo: `docs/cli.md`, `docs/library.md`, `docs/optimization.md`, and `docs/troubleshooting.md`.