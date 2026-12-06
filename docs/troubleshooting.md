# Troubleshooting

Start with `ollama-translate doctor --bench`. Most problems show up there.

## It is very slow (under 5 tok/s)

The model is running on CPU. On macOS, Docker cannot use the Apple GPU, so the sandbox is always CPU-only.

- Install Ollama natively (`brew install ollama` or the app) and use `OLLAMA_HOST=http://127.0.0.1:11434`. `doctor` should then report "GPU/Metal offload".
- If you must stay on CPU, translate less text: keep `mainOnly` on, reuse a translation memory, and set `OLLAMA_NUM_THREAD` to your performance core count.
- As a reference point, we measured about 2.5 tok/s for `qwen3:8b` in Docker with 12 vCPUs and 8 GB RAM on an Apple Silicon Mac. Measure your own setup with `doctor --bench`.

## HTTP 499 or "client connection closed before llama-server finished loading"

The model was still loading when the request was dropped, usually because the container restarted mid-request. Run `ollama-translate warmup` first and avoid restarting Docker while a job runs.

## HTTP 500 or the container exits

Usually out of memory. Set `OLLAMA_NUM_CTX=4096` and give Docker at least 8 GB.

## "No JSON array or object in model output"

The model answered in prose. The toolkit already halves the batch and retries. If it keeps happening:

- Set `OLLAMA_JSON_FORMAT=1`.
- Use a smaller `--chunk`, such as 4.
- Avoid very small models (under about 3B parameters); they often break the array shape.

## Placeholder warnings

`warning: dropped {name}` means the model removed or translated a variable. Fix the output by hand, or add the token to `--keep` and rerun. Remove the entry from your translation memory file first so it is translated again.

## The job stopped halfway

Rerun the exact same command with the same `--tm` file. Completed chunks come from memory and only the rest is sent to the model.
