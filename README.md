# Ollama local translation toolkit

Run **private, local LLM translation** (Qwen3 and friends) for static sites and locale expansion — optimized for **CPU Docker sandboxes** and **native Ollama with GPU/Metal**.

Built from production use on [ExamPhoto](https://examphoto.net) (multi-locale HTML via Ollama). Works with any Node 20+ project that batches JSON string translation.

## Quick start

### Fast path (recommended): native Ollama

```bash
# Install https://ollama.com — then:
ollama pull qwen3:8b

export OLLAMA_HOST=http://127.0.0.1:11434
export OLLAMA_MODEL=qwen3:8b
export OLLAMA_NUM_CTX=8192
export OLLAMA_NUM_THREAD=12
export OLLAMA_JSON_FORMAT=1

./scripts/warmup.mjs
node examples/translate-json-batch.mjs
```

### Isolated path: Docker CPU sandbox

Use when you want a memory cap or to avoid touching the desktop Ollama daemon.

```bash
./scripts/start-ollama-sandbox.sh

export OLLAMA_HOST=http://127.0.0.1:11435
export OLLAMA_NUM_CTX=4096
export OLLAMA_NUM_THREAD=12

./scripts/warmup.mjs
```

`start-ollama-sandbox.sh` mounts `~/.ollama` so models are shared with native Ollama.

## Environment variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | API base URL |
| `OLLAMA_MODEL` | `qwen3:8b` | Model tag |
| `OLLAMA_NUM_CTX` | (none) | Cap KV cache / context (e.g. `4096` in 8 GB Docker) |
| `OLLAMA_NUM_THREAD` | (none) | `llama.cpp` threads (e.g. host CPU count) |
| `OLLAMA_JSON_FORMAT` | `0` | Set `1` to request JSON schema output |
| `OLLAMA_SANDBOX_MEM` | `8g` | Docker memory limit |
| `OLLAMA_SANDBOX_CPUS` | `12` | Docker CPU limit |
| `OLLAMA_SANDBOX_PORT` | `11435` | Host port for sandbox |

## Cursor Agent Skill

Copy or symlink the skill into your [personal Agent Store](https://cursor.com/docs/agent/skills):

```bash
cp -R cursor-skill ~/.cursor/skills/ollama-local-translation
# or your synced user store: .../files/skills/ollama-local-translation/
```

Then mention **Ollama locale setup** or **local translation** in chat so the agent loads `SKILL.md`.

## Why it was slow (and what we fixed)

| Issue | Mitigation |
|-------|------------|
| Docker = CPU only, no Metal | Prefer native `:11434` on Apple Silicon |
| Translating entire HTML (nav, footer) | Translate `<main>` only; chrome via templates |
| Unbounded `num_predict` | Cap from input size in `ollamaChat()` |
| Invalid JSON from Qwen3 | `format: "json"`, `/no_think`, `think: false` |
| Model load canceled | Warmup before batch jobs; avoid restarting Docker mid-request |
| Tiny batches | Adaptive chunk size (up to 10 short strings) |

See [docs/optimization.md](docs/optimization.md).

## Files

- `scripts/ollama-client.mjs` — streaming chat, retries, Qwen3 thinking off
- `scripts/start-ollama-sandbox.sh` — Docker sandbox
- `scripts/pick-ollama-host.sh` — source in shell to prefer native vs sandbox
- `scripts/warmup.mjs` — load model before long jobs
- `examples/translate-json-batch.mjs` — minimal translation smoke test

## License

MIT — see [LICENSE](LICENSE).