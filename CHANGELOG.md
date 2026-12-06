# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-06

### Added

- `Dictionary`: sorted dictionary with `range`, `prefix`, `count`, `countPrefix`, `floor`, and `ceiling` queries using binary search.
- `GlossaryMatcher`: Aho-Corasick multi-term matcher with case-insensitive and whole-word modes, including correct handling of scripts written without spaces.
- Glossary pruning: each request now carries only the glossary entries and keep-terms found in its strings (on by default, `pruneGlossary: false` to disable).
- Optional `concurrency` and `sortByLength` options, plus `planChunks`.
- `glossary` accepts a plain object, `Map`, or `Dictionary`.
- CLI: `--glossary`, `--concurrency`, `--sort-by-length`, `--no-prune`, and a `tm` command for prefix and range queries on translation memory files.

## [1.0.0] - 2026-12-06

### Added

- `ollama-translate` CLI with `doctor`, `warmup`, `text`, `json`, `html`, and `sandbox` commands, plus a progress bar.
- `doctor --bench` reports real tokens/sec, GPU or CPU offload, and configuration warnings.
- Library API: `translateStrings`, `translateJsonObject`, `translateHtml`, `loadTM`, `saveTM`, `runDoctor`, and the Ollama client.
- HTML translation that only touches `<main>` by default, keeps `<code>`, `<pre>`, `<script>`, `<style>`, comments, and table bodies intact, and translates `alt`, `title`, `aria-label`, and `placeholder`.
- Placeholder checks for `{name}`, `{{count}}`, `%s`, and `%1$s`.
- Glossary, keep-terms, and domain hints in the system prompt.
- Translation memory is written atomically after every chunk, so interrupted runs resume where they stopped.
- Offline test suite, CI on Linux and macOS with Node 20 and 22.

### Fixed

- Batch retry no longer loops forever when a single string keeps failing.

## [0.1.0] - 2026-12-06

- Initial scripts: Ollama client, Docker sandbox, host picker, warmup, and the Cursor skill.

[1.1.0]: https://github.com/ricksr/ollama-local-translation/releases/tag/v1.1.0
[1.0.0]: https://github.com/ricksr/ollama-local-translation/releases/tag/v1.0.0
[0.1.0]: https://github.com/ricksr/ollama-local-translation/commit/99e3f0f
