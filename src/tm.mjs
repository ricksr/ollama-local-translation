/** File-backed translation memory: one JSON map per target language, written atomically. */
import fs from "node:fs";
import path from "node:path";

export function loadTM(file) {
  const tm = Object.create(null);
  if (!file || !fs.existsSync(file)) return tm;
  return Object.assign(tm, JSON.parse(fs.readFileSync(file, "utf8")));
}

export function saveTM(file, tm) {
  if (!file) return;
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(tm));
  fs.renameSync(tmp, file);
}