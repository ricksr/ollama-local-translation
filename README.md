<p align="center">
  <img src="assets/banner.svg" alt="ollama-local-translation: translate JSON locales and HTML pages on your own machine" width="100%">
</p>

<p align="center">
  <a href="https://github.com/ricksr/ollama-local-translation/actions/workflows/ci.yml"><img src="https://github.com/ricksr/ollama-local-translation/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/ricksr/ollama-local-translation?color=7c9cff" alt="MIT license"></a>
  <a href="https://github.com/ricksr/ollama-local-translation/releases"><img src="https://img.shields.io/github/v/release/ricksr/ollama-local-translation?color=5eead4" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-339933" alt="Node 20 or newer">
  <img src="https://img.shields.io/badge/dependencies-0-success" alt="Zero dependencies">
</p>

<p align="center">
  <b>Private, resumable LLM translation for i18n files and static sites.</b><br>
  Your text never leaves your machine. No API keys, no per-token bill.
</p>

---

## Why

Cloud translation APIs are fast, but they cost money per character, need your content to leave your network, and can't be told "never translate our product name." Running a model locally solves that, but a naive script quickly hits the hard parts: models that answer in prose instead of JSON, jobs that die after three hours, `{name}` placeholders that come back translated, and nav bars translated again on every page.

This toolkit handles those parts so you can point it at a folder and walk away.

| | |
| --- | --- |
| **Private by default** | Talks only to your Ollama host. No telemetry, no other network calls. |
| **Resumable** | Translation memory is saved atomically after every chunk. Kill it, rerun the same command, and it picks up where it stopped. |
| **Structure-safe** | JSON keys, numbers, and nesting survive. In HTML, `<code>`, `<pre>`, `<script>`, `<style>`, comments, and table bodies are never touched. |
| **Fast dictionary queries** | A sorted `Dictionary` with prefix, range, count, floor and ceiling lookups, and an Aho-Corasick matcher that sends the model only the glossary terms each batch contains. |
| **Placeholder checks** | Warns when `{name}`, `{{count}}`, `%s`, or `%1$s` go missing. |
| **Self-healing batches** | Invalid JSON from the model? The batch is halved and retried, down to a single string. |
| **Honest diagnostics** | `doctor --bench` measures your real tokens/sec and tells you if you're on GPU or CPU. |
| **Zero dependencies** | Plain ES modules on Node 20+. Read the whole source in one sitting. |

## Quickstart

```bash
# 1. Install Ollama (https://ollama.com) and pull a model
ollama pull qwen3:8b

# 2. Check your setup
npx github:ricksr/ollama-local-translation doctor --bench

# 3. Translate
npx github:ricksr/ollama-local-translation json locales/en.json \
  --to "Hindi (hi-IN)" --out locales/hi.json --tm .cache/tm-hi.json
```

Or install the CLI globally:

```bash
npm i -g github:ricksr/ollama-local-translation
ollama-translate --help
```

## CLI

| Command | What it does |
| --- | --- |
| `ollama-translate doctor [--bench]` | Checks host, model, GPU or CPU offload, config, and measures tokens/sec |
| `ollama-translate warmup` | Loads the model before a long job |
| `ollama-translate text "Hello" --to French` | Translates strings and prints JSON |
| `ollama-translate json en.json --to Japanese --out ja.json` | Translates every string in a locale file |
| `ollama-translate html page.html --to German --lang de --out de/page.html` | Translates visible text and accessibility attributes |
| `ollama-translate tm .cache/tm-hi.json --prefix Fix` | Queries a translation memory by prefix or range, no model needed |
| `ollama-translate sandbox` | Starts a memory-capped CPU sandbox in Docker on port 11435 |

Common options: `--tm <file>` for resumable memory, `--glossary terms.json` for required translations, `--keep "Acme,Pro"` for terms that must stay as-is, `--domain "banking app"` for tone, `--model`, and `--host`. Optional speed-ups: `--concurrency`, `--sort-by-length`. See the full [CLI reference](docs/cli.md).

```text
$ ollama-translate html examples/page.html --to "Hindi (hi-IN)" --lang hi --out hi/page.html
  ████████████████████████ 6/6 strings
✓ wrote hi/page.html
  6 text nodes and attributes translated
```

## Library

```js
import { translateStrings, translateHtml, loadTM, saveTM } from "ollama-local-translation";

const tm = loadTM(".cache/tm-fr.json");
const [title, cta] = await translateStrings(["Pricing", "Start your free trial"], {
  target: "French (fr-FR)",
  keep: ["Acme"],
  glossary: { trial: "essai" },
  tm,
  onChunk: (t) => saveTM(".cache/tm-fr.json", t),
});

const { html } = await translateHtml(source, { target: "French (fr-FR)", lang: "fr", tm });
```

Bring your own backend by passing `chat: async ({ system, user }) => rawText`. That is also how the test suite runs offline. See the [library reference](docs/library.md).

### Dictionary queries

```js
import { Dictionary, GlossaryMatcher, loadTM } from "ollama-local-translation";

const tm = Dictionary.from(loadTM(".cache/tm-hi.json"));
tm.prefix("Fix");                   // every source string starting with "Fix"
tm.range("A", "M", { limit: 20 });  // "A" <= key < "M"
tm.countPrefix("Fix");              // O(log n), no listing

new GlossaryMatcher(["photo", "KB"]).find("Upload a photo under 100KB"); // Set { "photo", "KB" }
```

## How it works

```mermaid
flowchart LR
  A[JSON or HTML] --> B[Extract strings<br/>skip code, scripts, tables]
  B --> C{In translation<br/>memory?}
  C -- yes --> F
  C -- no --> D[Dedupe and chunk<br/>4 to 10 strings]
  D --> P[Prune glossary<br/>to terms in the chunk]
  P --> E[Ollama<br/>format json, thinking off]
  E -- invalid JSON --> G[Halve batch<br/>and retry]
  G --> E
  E -- ok --> H[Placeholder check]
  H --> I[Save memory<br/>atomically]
  I --> F[Reassemble output]
```

## Choosing a runtime

| Runtime | Acceleration | When to use |
| --- | --- | --- |
| Native Ollama (`:11434`) | GPU, or Metal on Apple Silicon | Default. Fastest by a wide margin. |
| Docker sandbox (`:11435`) | CPU only | You need a memory cap or can't install Ollama natively. |

Speed depends heavily on your hardware, so measure it with `ollama-translate doctor --bench`. As one data point, we measured about 2.5 tokens/sec for `qwen3:8b` in the Docker sandbox with 12 vCPUs and 8 GB RAM on an Apple Silicon Mac. That is fine overnight, but slow for interactive use. Native Ollama on the same machine uses Metal and runs far faster.

`qwen3:8b` is the recommended default for reliable JSON output across Indian and European languages. Models under about 3B parameters are faster but often break the array format.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Ollama URL |
| `OLLAMA_MODEL` | `qwen3:8b` | Model tag |
| `OLLAMA_NUM_CTX` | unset | Context cap. Use `4096` in an 8 GB container, `8192` natively. |
| `OLLAMA_NUM_THREAD` | unset | CPU threads for llama.cpp |
| `OLLAMA_JSON_FORMAT` | unset | `1` forces JSON output mode |
| `OLLAMA_TRANSLATE_CHUNK` | adaptive | Fixed strings-per-request |
| `OLLAMA_SANDBOX_MEM` / `_CPUS` / `_PORT` | `8g` / `12` / `11435` | Docker sandbox limits |

Shortcut: `. ./scripts/pick-ollama-host.sh` picks native or sandbox and exports sensible defaults.

## Cursor Agent Skill

`cursor-skill/SKILL.md` teaches Cursor's agent how to set up and tune local translation jobs, including runtime choice, long-running job hygiene, and the anti-patterns listed in the troubleshooting guide.

```bash
cp -R cursor-skill ~/.cursor/skills/ollama-local-translation
```

Then ask the agent about "Ollama locale setup" or "local translation".

## Docs

- [CLI reference](docs/cli.md)
- [Library reference](docs/library.md)
- [Optimization guide](docs/optimization.md)
- [Troubleshooting](docs/troubleshooting.md)

## Used in production

Built for and running on [ExamPhoto](https://examphoto.net), which translates its fix-by-symptom guides into many locales with this pipeline.

## Contributing

Issues and pull requests are welcome. `npm test` runs offline in under a second. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
