# CLI reference

```bash
npx github:ricksr/ollama-local-translation <command> [options]
# or, after `npm i -g github:ricksr/ollama-local-translation`
ollama-translate <command> [options]
```

## Commands

### `doctor [--bench]`

Checks that Ollama is reachable, the model is pulled, whether it runs on GPU/Metal or CPU, and whether the recommended environment variables are set. `--bench` runs a short real generation and prints tokens/sec.

```text
ollama-translate doctor  model qwen3:8b · host http://127.0.0.1:11434

  ✓ Ollama reachable   http://127.0.0.1:11434
  ✓ Model pulled       qwen3:8b (5.2 GB)
  ✓ Acceleration       GPU/Metal offload (5.6 GB VRAM)
  ✓ Context cap        OLLAMA_NUM_CTX=8192
  ✓ JSON mode          OLLAMA_JSON_FORMAT=1
```

Exits `1` if any check fails, so you can gate CI or scripts on it.

### `warmup`

Sends one tiny request so the model is loaded before a long job. Avoids the first chunk timing out on cold CPU sandboxes.

### `text <string…> --to <lang>`

```bash
ollama-translate text "Get started" "Welcome back, {name}!" --to "French"
```

Prints a JSON array in the same order.

### `json <file> --to <lang> [--out file] [--tm file]`

Translates every string leaf in a locale file and keeps keys, numbers, booleans, and nesting.

```bash
ollama-translate json locales/en.json --to "Hindi (hi-IN)" \
  --out locales/hi.json --tm .cache/tm-hi.json
```

### `html <file> --to <lang> [--out file] [--tm file] [--lang code]`

Translates visible text plus `alt`, `title`, `aria-label`, and `placeholder` attributes.

By default it only touches `<main>`. Your header and footer usually come from templates, and translating them on every page wastes time. It never touches `<code>`, `<pre>`, `<script>`, `<style>`, or HTML comments. Table bodies are left alone unless you pass `--translate-tables`.

```bash
ollama-translate html public/guide.html --to "Japanese" --lang ja \
  --out public/ja/guide.html --tm .cache/tm-ja.json
```

### `tm <file> [--prefix p] [--from a --to b] [--count] [--limit n]`

Queries a translation memory file without loading a model. Handy for auditing what has been translated and for finding strings to re-translate.

```bash
ollama-translate tm .cache/tm-hi.json --prefix "Fix"          # entries starting with "Fix"
ollama-translate tm .cache/tm-hi.json --from "A" --to "M"     # "A" <= source < "M"
ollama-translate tm .cache/tm-hi.json --prefix "Fix" --count  # just the number
```

Results are printed as a JSON object, sorted by source string.

### `sandbox`

Starts the CPU-only Docker container on port `11435` (see `scripts/start-ollama-sandbox.sh`). Use it on machines where you cannot install Ollama natively.

## Options

| Option | Applies to | Description |
| --- | --- | --- |
| `--to <lang>` | text, json, html | Target language, free-form. Be specific: `"Portuguese (pt-BR)"`. |
| `--out <file>` | text, json, html | Output path. Defaults to stdout. |
| `--tm <file>` | text, json, html | Translation memory. Saved after every chunk; rerun the same command to resume. |
| `--model <tag>` | all | Overrides `OLLAMA_MODEL`. |
| `--host <url>` | all | Overrides `OLLAMA_HOST`. |
| `--keep <a,b>` | text, json, html | Terms to never translate. Defaults to common units such as KB, MB, px, JPEG, PDF. |
| `--domain <text>` | text, json, html | Short tone hint, e.g. `"banking app"`. |
| `--chunk <n>` | text, json, html | Strings per request. Defaults to 4, 6, or 10 depending on string length. |
| `--glossary <file>` | text, json, html | JSON object of required translations, e.g. `{"photo": "फ़ोटो"}`. Only the entries a chunk contains are sent. |
| `--concurrency <n>` | text, json, html | Requests in flight at once. Use on GPU hosts started with `OLLAMA_NUM_PARALLEL`. Default 1. |
| `--sort-by-length` | text, json, html | Batch short strings together and long ones separately. Faster, but less shared context. |
| `--no-prune` | text, json, html | Send the whole glossary and keep-list with every request. |
| `--prefix <text>` | tm | Entries whose source starts with the text. |
| `--from <a>`, `--to <b>` | tm | Entries with `a <= source < b`. Either bound may be omitted. |
| `--count` | tm | Print only the number of matches. |
| `--limit <n>` | tm | Maximum entries to print. |
| `--lang <code>` | html | Sets `<html lang>`. |
| `--full-page` | html | Translate the whole document, not just `<main>`. |
| `--translate-tables` | html | Also translate `<tbody>` content. |

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Ollama URL. The sandbox uses `:11435`. |
| `OLLAMA_MODEL` | `qwen3:8b` | Model tag. |
| `OLLAMA_NUM_CTX` | unset | Caps context per request. Use `4096` in an 8 GB container. |
| `OLLAMA_NUM_THREAD` | unset | CPU threads for llama.cpp. |
| `OLLAMA_JSON_FORMAT` | unset | `1` forces `format: "json"` on every request. |
| `OLLAMA_TRANSLATE_CHUNK` | adaptive | Fixed chunk size. |
| `OLLAMA_TRANSLATE_CONCURRENCY` | `1` | Default for `--concurrency`. |
