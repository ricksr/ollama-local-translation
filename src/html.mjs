/** Translate the human-readable text of an HTML document while leaving markup untouched. */
import { translateStrings } from "./batch.mjs";

export const DEFAULT_ATTRIBUTES = ["alt", "title", "aria-label", "placeholder"];

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };

export function decodeEntities(s) {
  return String(s).replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITIES[m]);
}

export function escapeText(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeAttr(s) {
  return escapeText(s).replace(/"/g, "&quot;");
}

function shouldTranslate(text) {
  const s = text.trim();
  if (!s) return false;
  if (/^[\d\s×·.,:;|%+\-–—/()°›»«→←]+$/.test(s)) return false;
  return /\p{L}/u.test(s);
}

const KEEP_RE = /<!--olt:keep:(\d+)-->/g;

function reserve(html, patterns) {
  const saved = [];
  let out = html;
  for (const re of patterns) {
    out = out.replace(re, (m) => `<!--olt:keep:${saved.push(m) - 1}-->`);
  }
  return { html: out, saved };
}

function restore(html, saved) {
  let out = html;
  for (let pass = 0; pass < 4 && KEEP_RE.test(out); pass += 1) {
    KEEP_RE.lastIndex = 0;
    out = out.replace(KEEP_RE, (_, i) => saved[Number(i)]);
  }
  KEEP_RE.lastIndex = 0;
  return out;
}

/**
 * @param {string} html
 * @param {Parameters<typeof translateStrings>[1] & {
 *   mainOnly?: boolean,
 *   preserveTables?: boolean,
 *   attributes?: string[],
 *   lang?: string,
 * }} opts
 * @returns {Promise<{ html: string, strings: number }>}
 */
export async function translateHtml(html, opts) {
  const { mainOnly = true, preserveTables = true, attributes = DEFAULT_ATTRIBUTES, lang } = opts ?? {};
  const blocks = [
    /<!--[\s\S]*?-->/g,
    /<script\b[\s\S]*?<\/script>/gi,
    /<style\b[\s\S]*?<\/style>/gi,
    /<pre\b[\s\S]*?<\/pre>/gi,
    /<code\b[\s\S]*?<\/code>/gi,
  ];
  if (preserveTables) blocks.push(/<tbody\b[\s\S]*?<\/tbody>/gi);
  const { html: reserved, saved } = reserve(html, blocks);

  let start = 0;
  let end = reserved.length;
  if (mainOnly) {
    const open = reserved.match(/<main\b[^>]*>/i);
    const close = reserved.search(/<\/main>/i);
    if (open && close > open.index) {
      // Keep the `>` closing <main …> inside the slice so the first text node still matches.
      start = open.index + open[0].length - 1;
      end = close;
    }
  }
  const prefix = reserved.slice(0, start);
  const suffix = reserved.slice(end);

  const sources = [];
  let body = reserved.slice(start, end).replace(/>([^<]+)</g, (full, chunk) => {
    if (!shouldTranslate(chunk)) return full;
    const lead = chunk.match(/^\s*/)[0];
    const trail = chunk.match(/\s*$/)[0];
    sources.push(decodeEntities(chunk.trim()));
    return `>${lead}\u0000T${sources.length - 1}\u0000${trail}<`;
  });
  if (attributes.length) {
    const names = attributes.map((a) => a.replace(/[^\w-]/g, "")).join("|");
    body = body.replace(new RegExp(`(\\s(?:${names})=")([^"]*)(")`, "gi"), (full, pre, value, post) => {
      if (!shouldTranslate(value)) return full;
      sources.push(decodeEntities(value.trim()));
      return `${pre}\u0000A${sources.length - 1}\u0000${post}`;
    });
  }

  const translated = await translateStrings(sources, opts);
  body = body
    .replace(/\u0000T(\d+)\u0000/g, (_, i) => escapeText(translated[Number(i)]))
    .replace(/\u0000A(\d+)\u0000/g, (_, i) => escapeAttr(translated[Number(i)]));
  let out = restore(`${prefix}${body}${suffix}`, saved);
  if (lang) out = out.replace(/<html\b([^>]*?)\blang="[^"]*"/i, `<html$1lang="${lang}"`);
  return { html: out, strings: sources.length };
}