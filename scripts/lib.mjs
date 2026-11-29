// Shared helpers for fetch.mjs and build.mjs (no dependencies; Node 18+).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// SEC refuses requests without a contact email and returns 403 to the DataHub house
// User-Agent, so EDGAR requests send this one (approved for SEC by Rufus Pollock, 20 Nov 2026).
export const UA = "DataHub Research hello@datahub.io";

export const COMPANIES = {
  netflix: { cik: "1065280", name: "Netflix, Inc." },
  disney: { cik: "1744489", name: "The Walt Disney Company" },
  spotify: { cik: "1639920", name: "Spotify Technology S.A." },
};

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", bull: "•", middot: "·", reg: "®", trade: "™", copy: "©" };

export function unescape(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const clean = (s) => unescape(s).replace(/ /g, " ").replace(/\s+/g, " ").trim();

// Whole document as one line of text: tags become spaces, whitespace collapsed.
export function flatText(html) {
  const t = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
  return unescape(t).replace(/ /g, " ").replace(/\s+/g, " ");
}

// HTML tables as arrays of rows of non-empty cell texts.
export function tables(html) {
  const out = [];
  for (const [, body] of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [];
    for (const [, tr] of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)]
        .map(([, c]) => clean(c.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")))
        .filter(Boolean);
      if (cells.length) rows.push(cells);
    }
    out.push(rows);
  }
  return out;
}

export const accNoDash = (acc) => acc.replace(/-/g, "");
export const docUrl = (cik, acc, doc) => `https://www.sec.gov/Archives/edgar/data/${cik}/${accNoDash(acc)}/${doc ?? ""}`;

// GET with a local cache and at most 4 requests a second (SEC asks for at most 10).
let last = 0;
export async function get(url, cachePath) {
  if (cachePath && existsSync(cachePath)) return readFileSync(cachePath);
  for (let attempt = 1; ; attempt++) {
    const wait = last + 260 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Encoding": "gzip, deflate" } });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (cachePath) writeFileSync(cachePath, buf);
      return buf;
    }
    if (attempt >= 3 || res.status === 404) throw new Error(`${url}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}

// Minimal CSV reader/writer (RFC 4180 quoting).
export function parseCsv(text) {
  const rows = [];
  let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f.replace(/\r$/, "")); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ""])));
}

export function toCsv(rows, cols = Object.keys(rows[0])) {
  const cell = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}
