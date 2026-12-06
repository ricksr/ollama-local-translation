#!/usr/bin/env bash
# CPU-only Ollama in Docker (use native Ollama on :11434 when possible — much faster on Apple Silicon).
set -euo pipefail
NAME=ollama-sandbox
PORT="${OLLAMA_SANDBOX_PORT:-11435}"
MEM="${OLLAMA_SANDBOX_MEM:-8g}"
CPUS="${OLLAMA_SANDBOX_CPUS:-12}"
docker rm -f "$NAME" 2>/dev/null || true
docker run -d --name "$NAME" \
  --memory="$MEM" --memory-swap="$MEM" \
  --cpus="$CPUS" \
  -p "127.0.0.1:${PORT}:11434" \
  -v "${HOME}/.ollama:/root/.ollama" \
  -e OLLAMA_CONTEXT_LENGTH=4096 \
  -e OLLAMA_MAX_LOADED_MODELS=1 \
  -e OLLAMA_NUM_PARALLEL=1 \
  -e OLLAMA_KEEP_ALIVE=30m \
  ollama/ollama:latest
echo "Ollama sandbox: http://127.0.0.1:${PORT} (${MEM}, ${CPUS} CPUs)"