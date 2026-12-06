#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Dictionary,
  loadTM,
  ollamaAvailable,
  ollamaChat,
  ollamaHost,
  ollamaModel,
  runDoctor,
  saveTM,
  translateHtml,
  translateJsonObject,
  translateStrings,
} from "../src/index.mjs";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, "package.json"), "utf8"));

const HELP = `ollama-translate ${pkg.version} — private, local, resumable translation with Ollama

Usage
  ollama-translate doctor [--bench]            Check host, model, GPU/CPU, and measure tok/s
  ollama-translate warmup                      Load the model before a long job
  ollama-translate text <string…> --to <lang>  Translate strings and print JSON
  ollama-translate json <file> --to <lang>     Translate every string in a JSON locale file
  ollama-translate html <file> --to <lang>     Translate visible text in an HTML page
  ollama-translate tm <file>                   Query a translation memory (--prefix, --from/--to, --count)
  ollama-translate sandbox                     Start the Docker CPU sandbox on :11435

Options
  --to <lang>        Target language, e.g. "Hindi (hi-IN)" or "Japanese"   (required)
  --out <file>       Write output here (default: stdout)
  --tm <file>        Translation memory JSON; resumes and skips known strings
  --model <tag>      Ollama model (default: $OLLAMA_MODEL or qwen3:8b)
  --host <url>       Ollama URL (default: $OLLAMA_HOST or http://127.0.0.1:11434)
  --keep <a,b,c>     Terms to never translate (brand names, units)
  --domain <text>    Domain hint for tone, e.g. "exam photo instructions"
  --chunk <n>        Strings per request (default: adaptive 4–10)
  --glossary <file>  JSON object of required term translations, e.g. {"photo": "फ़ोटो"}
  --concurrency <n>  Requests in flight at once; raise only on GPU hosts (default: 1)
  --sort-by-length   Batch short strings together and long ones separately (faster, less context)
  --no-prune         Send the whole glossary and keep-list with every request
  --lang <code>      html: set <html lang="…">
  --full-page        html: translate the whole page, not just <main>
  --keep-tables      html: leave <tbody> content in the source language (default)
  --translate-tables html: translate <tbody> content too
  --bench            doctor: run a real generation benchmark
  --prefix <text>    tm: entries whose source starts with <text>
  --from <a> --to <b> tm: entries with a <= source < b (either bound optional)
  --count            tm: print only the number of matches
  --limit <n>        tm: maximum entries to print
  -h, --help         Show help
  -v, --version      Show version
`;

function parseArgs(argv) {
  const flags = { _: [] };
  const bool = new Set(["full-page", "keep-tables", "translate-tables", "bench", "help", "version", "sort-by-length", "no-prune", "count"]);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "-h") flags.help = true;
    else if (a === "-v") flags.version = true;
    else if (a.startsWith("--")) {
      const key = a.slice(2);
      if (bool.has(key)) flags[key] = true;
      else flags[key] = argv[++i];
    } else flags._.push(a);
  }
  return flags;
}

const isTTY = process.stderr.isTTY;
const c = (code, s) => (isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = (s) => c("32", s);
const yellow = (s) => c("33", s);
const red = (s) => c("31", s);
const dim = (s) => c("2", s);

function progressBar({ done, total }) {
  if (!total) return;
  const width = 24;
  const filled = Math.round((done / total) * width);
  const line = `${"█".repeat(filled)}${"░".repeat(width - filled)} ${done}/${total} strings`;
  if (isTTY) process.stderr.write(`\r  ${line}`);
  else if (done === total || done % 50 === 0) process.stderr.write(`  ${line}\n`);
  if (isTTY && done === total) process.stderr.write("\n");
}

function batchOptions(flags) {
  if (!flags.to) {
    console.error(red("error: --to <lang> is required"));
    process.exit(2);
  }
  const tm = loadTM(flags.tm);
  let warnings = 0;
  return {
    opts: {
      target: flags.to,
      tm,
      chat: ollamaChat,
      keep: flags.keep ? flags.keep.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
      domain: flags.domain,
      chunkSize: flags.chunk ? Number(flags.chunk) : undefined,
      glossary: flags.glossary ? JSON.parse(fs.readFileSync(flags.glossary, "utf8")) : undefined,
      concurrency: flags.concurrency ? Number(flags.concurrency) : undefined,
      sortByLength: Boolean(flags["sort-by-length"]),
      pruneGlossary: !flags["no-prune"],
      onProgress: progressBar,
      onRetry: ({ size }) => isTTY || process.stderr.write(dim(`  retry with ${size} strings\n`)),
      onChunk: (t) => saveTM(flags.tm, t),
      onWarning: ({ source, missing }) => {
        warnings += 1;
        process.stderr.write(yellow(`\n  warning: dropped ${missing.join(", ")} in "${source.slice(0, 60)}"\n`));
      },
    },
    warnings: () => warnings,
  };
}

function emit(flags, content) {
  if (flags.out) {
    fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
    fs.writeFileSync(flags.out, content);
    console.error(green(`✓ wrote ${flags.out}`));
  } else process.stdout.write(content.endsWith("\n") ? content : `${content}\n`);
}

async function requireOllama() {
  if (!(await ollamaAvailable())) {
    console.error(red(`error: Ollama is not reachable at ${ollamaHost()}`));
    console.error(dim("  start Ollama.app, or run: ollama-translate sandbox"));
    process.exit(1);
  }
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.version) return console.log(pkg.version);
  const [cmd, ...rest] = flags._;
  if (flags.help || !cmd) return console.log(HELP);
  if (flags.host) process.env.OLLAMA_HOST = flags.host;
  if (flags.model) process.env.OLLAMA_MODEL = flags.model;

  switch (cmd) {
    case "doctor": {
      const report = await runDoctor({ bench: Boolean(flags.bench) });
      const icon = { pass: green("✓"), warn: yellow("!"), fail: red("✗") };
      console.log(`ollama-translate doctor  ${dim(`model ${ollamaModel()} · host ${ollamaHost()}`)}\n`);
      for (const check of report.checks) console.log(`  ${icon[check.status]} ${check.name.padEnd(18)} ${check.detail}`);
      console.log(report.ok ? green("\nReady.") : red("\nFix the failing checks above."));
      process.exitCode = report.ok ? 0 : 1;
      return;
    }
    case "warmup": {
      await requireOllama();
      const t0 = Date.now();
      await ollamaChat({ system: "Reply with OK only.", user: "warmup", temperature: 0, numPredict: 8 });
      console.log(green(`✓ ${ollamaModel()} loaded in ${((Date.now() - t0) / 1000).toFixed(1)}s`));
      return;
    }
    case "text": {
      if (!rest.length) throw new Error("text: pass one or more strings");
      await requireOllama();
      const { opts } = batchOptions(flags);
      emit(flags, JSON.stringify(await translateStrings(rest, opts), null, 2));
      return;
    }
    case "json": {
      const [file] = rest;
      if (!file) throw new Error("json: pass a .json file");
      await requireOllama();
      const { opts, warnings } = batchOptions(flags);
      const out = await translateJsonObject(JSON.parse(fs.readFileSync(file, "utf8")), opts);
      emit(flags, `${JSON.stringify(out, null, 2)}\n`);
      if (warnings()) console.error(yellow(`${warnings()} placeholder warning(s) — review the output`));
      return;
    }
    case "html": {
      const [file] = rest;
      if (!file) throw new Error("html: pass an .html file");
      await requireOllama();
      const { opts, warnings } = batchOptions(flags);
      const { html, strings } = await translateHtml(fs.readFileSync(file, "utf8"), {
        ...opts,
        mainOnly: !flags["full-page"],
        preserveTables: !flags["translate-tables"],
        lang: flags.lang,
      });
      emit(flags, html);
      console.error(dim(`  ${strings} text nodes and attributes translated`));
      if (warnings()) console.error(yellow(`${warnings()} placeholder warning(s) — review the output`));
      return;
    }
    case "tm": {
      const [file] = rest;
      if (!file) throw new Error("tm: pass a translation memory .json file");
      const dict = Dictionary.from(loadTM(file));
      const limit = flags.limit ? Number(flags.limit) : Infinity;
      const ranged = flags.from !== undefined || flags.to !== undefined;
      if (flags.count) {
        const n = flags.prefix !== undefined ? dict.countPrefix(flags.prefix) : ranged ? dict.count(flags.from, flags.to) : dict.size;
        return console.log(n);
      }
      const rows =
        flags.prefix !== undefined
          ? dict.prefix(flags.prefix, { limit })
          : ranged
            ? dict.range(flags.from, flags.to, { limit })
            : dict.entries().slice(0, limit);
      return console.log(JSON.stringify(Object.fromEntries(rows), null, 2));
    }
    case "sandbox": {
      const r = spawnSync(path.join(pkgRoot, "scripts", "start-ollama-sandbox.sh"), { stdio: "inherit" });
      process.exitCode = r.status ?? 1;
      return;
    }
    default:
      console.error(red(`unknown command: ${cmd}\n`));
      console.log(HELP);
      process.exitCode = 2;
  }
}

main().catch((err) => {
  console.error(red(`error: ${err.message}`));
  process.exit(1);
});