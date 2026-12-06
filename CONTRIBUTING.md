# Contributing

Thanks for helping. This project stays small on purpose: zero runtime dependencies, plain ES modules, Node 20+.

## Setup

```bash
git clone https://github.com/ricksr/ollama-local-translation.git
cd ollama-local-translation
npm test            # runs offline with a fake model, no Ollama needed
```

To try changes against a real model:

```bash
ollama pull qwen3:8b
node bin/ollama-translate.mjs doctor --bench
node bin/ollama-translate.mjs html examples/page.html --to "Hindi (hi-IN)"
```

## Guidelines

- Add a test in `test/` for every behavior change. Tests use `test/helpers.mjs`, a fake chat that uppercases input, so they run in milliseconds and never need a GPU.
- Do not add runtime dependencies. Dev tooling is fine if it is optional.
- Performance claims in docs must come from a real `doctor --bench` run, with the hardware listed.
- Keep the CLI output readable without color (it must work when piped).

## Releasing

1. Update `CHANGELOG.md` and bump `version` in `package.json`.
2. Tag `vX.Y.Z` and create a GitHub release.
