#!/usr/bin/env bash
# Source in shell: `. ./scripts/pick-ollama-host.sh`
if [[ -z "${OLLAMA_HOST:-}" ]]; then
  if curl -sf --max-time 2 "http://127.0.0.1:11434/api/tags" >/dev/null; then
    export OLLAMA_HOST="http://127.0.0.1:11434"
    export OLLAMA_NUM_CTX="${OLLAMA_NUM_CTX:-8192}"
    echo "Using native Ollama at $OLLAMA_HOST"
  elif curl -sf --max-time 2 "http://127.0.0.1:11435/api/tags" >/dev/null; then
    export OLLAMA_HOST="http://127.0.0.1:11435"
    export OLLAMA_NUM_CTX="${OLLAMA_NUM_CTX:-4096}"
    echo "Using Docker sandbox at $OLLAMA_HOST"
  else
    echo "No Ollama on :11434 or :11435 — run ./scripts/start-ollama-sandbox.sh or start Ollama.app" >&2
    return 1 2>/dev/null || exit 1
  fi
fi
export OLLAMA_MODEL="${OLLAMA_MODEL:-qwen3:8b}"
export OLLAMA_NUM_THREAD="${OLLAMA_NUM_THREAD:-12}"
export OLLAMA_JSON_FORMAT="${OLLAMA_JSON_FORMAT:-1}"