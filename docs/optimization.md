# Optimization guide

Measure before and after each change with `ollama-translate doctor --bench`. See also the [troubleshooting guide](troubleshooting.md) and the [CLI reference](cli.md).

## Prefer native Ollama (Metal / GPU)

Docker on macOS runs the model on **CPU only**. Native `ollama serve` on Apple Silicon typically gives **much higher** tokens/sec.

```bash
curl -s http://127.0.0.1:11434/api/ps   # size_vram > 0 when GPU/Metal is used
```

## Cap context in memory-limited Docker

```bash
export OLLAMA_NUM_CTX=4096   # 7–8 GB container
export OLLAMA_NUM_CTX=8192   # 16+ GB RAM / native
```

## Batch translation patterns

1. **Translation memory** — map `english → translated`; never send the same string twice per locale.
2. **Deduplicate** within a page before calling the model.
3. **Translate `<main>` only** — header/footer from template + `siteStrings`, not the LLM.
4. **Reserve heavy tables** — keep English preset tables; translate chrome and prose only.
5. **Chunk size** — 6–10 short strings; smaller chunks for strings over ~200 characters.
6. **`num_predict`** — cap at roughly `2.2 × input_chars + 24 × batch_size`.
7. **`format: json`** + Qwen3 **`think: false`** + **`/no_think`** in the user message.

## Reliability

- **Warmup** one chat before a multi-hour job (`ollama-translate warmup`).
- Do **not** `docker restart` while a Node client is mid-request (causes HTTP 499 / load canceled).
- On HTTP **500**, retry with exponential backoff; split batch in half on JSON parse errors.
- Persist TM to disk after **each** chunk so jobs can resume.

## Models

- **qwen3:8b** — good JSON + quality for Indian/European locales; slow on CPU.
- Smaller models (e.g. 0.5B) are faster but often break array-shaped JSON — not recommended for production HTML.