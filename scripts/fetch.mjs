// Download the SEC filings in which Netflix, Disney and Spotify report subscriber counts,
// and save what the build needs from each one into archive/.
//   node scripts/fetch.mjs        (no dependencies; Node 18+)
//
// Sources (SEC EDGAR):
//   Netflix (CIK 1065280): the quarterly shareholder letter, exhibit 99.1 to each 8-K with
//     item 2.02, from July 2011; plus the 8-K of 16 December 2019 that restated paid
//     memberships by region for 2017-2019. Netflix stopped publishing regular quarterly membership tables
//     after Q4 2024, so later letters are fetched (to show they carry no tables) but yield nothing;
//     occasional milestone disclosures (e.g. "crossed 325M" in the Q4 2025 letter) are not extracted.
//   Disney (CIK 1744489): every 10-Q and 10-K from February 2020 (Disney+ launched in
//     November 2019). Disney stopped reporting subscriber counts after fiscal 2025.
//   Spotify (CIK 1639920, a foreign private issuer): the quarterly interim report filed on
//     form 6-K (Q1-Q3) and the annual report on form 20-F (Q4), from 2018.
//
// Raw filings are cached in cache/ (git-ignored; reused on later runs). For each filing,
// archive/filings.csv records the URL, byte size and sha256, and archive/extracts/<accession>.txt
// keeps the text the build reads. scripts/build.mjs rebuilds the CSVs from archive/ alone.
//
// User-Agent: see lib.mjs (SEC requires a contact email). At most 4 requests a second.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COMPANIES, docUrl, flatText, get, tables, toCsv } from "./lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, "cache");
const ARCHIVE = join(ROOT, "archive");
const EXTRACTS = join(ARCHIVE, "extracts");
for (const d of [CACHE, ARCHIVE, EXTRACTS]) mkdirSync(d, { recursive: true });

const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const manifest = [];

async function filingList(key) {
  const { cik } = COMPANIES[key];
  // the filing list is always fetched fresh
  const subs = JSON.parse(await get(`https://data.sec.gov/submissions/CIK${cik.padStart(10, "0")}.json`));
  const pages = [subs.filings.recent];
  for (const f of subs.filings.files) pages.push(JSON.parse(await get(`https://data.sec.gov/submissions/${f.name}`)));
  const out = [];
  for (const r of pages) r.form.forEach((_, i) => out.push(Object.fromEntries(Object.keys(r).map((k) => [k, r[k][i]]))));
  return out.sort((a, b) => a.filingDate.localeCompare(b.filingDate) || a.accessionNumber.localeCompare(b.accessionNumber));
}

function record(key, f, doc, url, buf, extract, note) {
  const name = extract ? `extracts/${f.accessionNumber}.txt` : "";
  if (extract) writeFileSync(join(ARCHIVE, name), extract);
  manifest.push({ company: key, accession: f.accessionNumber, form: f.form, filed: f.filingDate, report_date: f.reportDate, document: doc, url, bytes: buf.length, sha256: sha(buf), extract: name, note });
  console.log(key, f.filingDate, f.form, f.accessionNumber, doc, extract ? "extract" : "-");
}

// ---------- Netflix: shareholder letters ----------
{
  const key = "netflix", { cik } = COMPANIES[key];
  const fl = (await filingList(key)).filter((f) => f.form === "8-K" && f.items.split(",").includes("2.02") && f.filingDate >= "2011-07-01");
  const PAID = /^(Global Streaming )?Paid (Members|Memberships|Subscriptions|Net Additions)$|^Paid (net )?streaming membership/i;
  for (const f of fl) {
    const acc = f.accessionNumber;
    const idx = JSON.parse(await get(docUrl(cik, acc, "index.json"), join(CACHE, `${acc}.index.json`)));
    const names = idx.directory.item.map((i) => i.name).filter((n) => /\.htm/i.test(n) && n !== f.primaryDocument && !/index|^R\d+\.htm$/i.test(n));
    const doc = names.find((n) => /99/.test(n)) ?? (names.length === 1 ? names[0] : undefined);
    if (!doc) { manifest.push({ company: key, accession: acc, form: f.form, filed: f.filingDate, report_date: f.reportDate, document: "", url: "", bytes: "", sha256: "", extract: "", note: "no exhibit found" }); continue; }
    const url = docUrl(cik, acc, doc);
    const buf = await get(url, join(CACHE, `${acc}.htm`));
    // keep each table that has a paid-membership row, one row per line, cells tab-separated
    const keep = tables(buf.toString("utf8")).filter((t) => t.some((r) => PAID.test(r[0])));
    const extract = keep.map((t, i) => `TABLE ${i + 1}\n` + t.map((r) => r.join("\t")).join("\n") + "\n").join("");
    record(key, f, doc, url, buf, extract, extract ? "" : "no paid-membership table");
  }
}

// ---------- Disney: 10-Q and 10-K ----------
{
  const key = "disney", { cik } = COMPANIES[key];
  const fl = (await filingList(key)).filter((f) => (f.form === "10-Q" || f.form === "10-K") && f.filingDate >= "2020-01-01");
  for (const f of fl) {
    const acc = f.accessionNumber, doc = f.primaryDocument, url = docUrl(cik, acc, doc);
    const buf = await get(url, join(CACHE, `${acc}.htm`));
    const text = flatText(buf.toString("utf8"));
    // the paid-subscriber table, from its heading to the first non-Disney+ service (ESPN+ or Hulu)
    const m = text.match(/(?:number of paid subscribers|Paid subscribers)(?: \(\d\))? (?:\(in millions\) for Disney\+, ESPN\+ and Hulu|as of|at)[^]*?(?= ESPN\+ \d| Hulu SVOD Only \d)/);
    const extract = m && /Disney\+[^,]/.test(m[0]) ? `WINDOW\n${m[0].trim()}\n` : "";
    record(key, f, doc, url, buf, extract, extract ? "" : "no Disney+ paid-subscriber table");
  }
}

// ---------- Spotify: interim reports (6-K) and annual reports (20-F) ----------
{
  const key = "spotify", { cik } = COMPANIES[key];
  const fl = (await filingList(key)).filter((f) => f.filingDate >= "2018-01-01" && (f.form === "20-F" || (f.form === "6-K" && /ck0001639920-6k|x6xk/i.test(f.primaryDocument))));
  for (const f of fl) {
    const acc = f.accessionNumber, doc = f.primaryDocument, url = docUrl(cik, acc, doc);
    const buf = await get(url, join(CACHE, `${acc}.htm`));
    const text = flatText(buf.toString("utf8"));
    // each key-metric table ("(in millions, except percentages) MAUs 788 713 75 11 %") and the
    // sentence after it, which names the dates ("MAUs were 788 million as of September 30, 2026 ...")
    const lines = [];
    for (const label of ["MAUs", "Premium Subscribers", "Ad-Supported MAUs"]) {
      const re = new RegExp(`\\(in millions, except percentages\\) ${label.replace("+", "\\+")} [\\d ,%()-]+?(?=[A-Z])${label.replace("+", "\\+")} were[^.]*?\\d{4}(?:[^.]*?\\d{4})?`);
      const m = text.match(re);
      if (m) lines.push(m[0].replace(/\s+/g, " ").trim());
    }
    const extract = lines.length ? lines.join("\n") + "\n" : "";
    record(key, f, doc, url, buf, extract, extract ? "" : "no key-metric table");
  }
}

writeFileSync(join(ARCHIVE, "filings.csv"), toCsv(manifest));

// The SEC's website policy (licence statement). Optional: a failure keeps the archived copy.
const POLICY = "https://www.sec.gov/about/privacy-information";
try {
  const buf = await get(POLICY);
  if (!buf.toString("utf8").includes("is considered public information")) throw new Error("statement not found");
  mkdirSync(join(ARCHIVE, "pages"), { recursive: true });
  writeFileSync(join(ARCHIVE, "pages", "sec-privacy-information.html"), buf);
  console.log(`pages/sec-privacy-information.html  ${buf.length} bytes  sha256 ${sha(buf)}`);
} catch (e) {
  console.warn(`SEC website policy page not refreshed (${e.message}); keeping the archived copy`);
}

writeFileSync(join(ARCHIVE, "sources.json"), JSON.stringify({
  retrieved: new Date().toISOString().slice(0, 10),
  user_agent: (await import("./lib.mjs")).UA,
  submissions: Object.fromEntries(Object.entries(COMPANIES).map(([k, c]) => [k, `https://data.sec.gov/submissions/CIK${c.cik.padStart(10, "0")}.json`])),
  filings: manifest.length,
  extracts: manifest.filter((m) => m.extract).length,
}, null, 2) + "\n");
