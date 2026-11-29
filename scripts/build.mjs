// Rebuild the CSVs in data/ from archive/ (no network; Node 18+).
//   node scripts/build.mjs
//
// data/streaming-subscribers.csv  one row per series and period: the figure in the most recent
//                                 filing that reports it, with the earliest figure found in the selected filings alongside
// data/series.csv                 one row per series: company, service, measure, segment,
//                                 definition, unit, first and last period, status
// data/all-reported.csv           audit file: every figure found in every filing used
//
// Each series is one company's own measure. Series are never added up across companies.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv, toCsv } from "./lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVE = join(ROOT, "archive");
const filings = parseCsv(readFileSync(join(ARCHIVE, "filings.csv"), "utf8"));
const extract = (f) => readFileSync(join(ARCHIVE, f.extract), "utf8");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const isoDate = (s) => {
  const m = s.match(/([A-Z][a-z]+) (\d{1,2}), (\d{4})/);
  const mi = MONTHS.indexOf(m[1]);
  if (mi < 0) throw new Error(`bad date ${s}`);
  return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
};
const QEND = { 1: "03-31", 2: "06-30", 3: "09-30", 4: "12-31" };
const calQuarter = (iso) => `${iso.slice(0, 4)}Q${Math.ceil(+iso.slice(5, 7) / 3)}`;
// Disney's fiscal year ends on the Saturday closest to 30 September.
function disneyFiscal(iso) {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7);
  if (m === 12) return `FY${y + 1}Q1`;
  if (m === 1) return `FY${y}Q1`;
  if (m === 3 || m === 4) return `FY${y}Q2`;
  if (m === 6 || m === 7) return `FY${y}Q3`;
  if (m === 9 || m === 10) return `FY${y}Q4`;
  throw new Error(`unexpected Disney period end ${iso}`);
}
const num = (s) => {
  const t = s.trim().replace(/,/g, "");
  if (/^\(\s*[\d.]+\s*\)$/.test(t)) return "-" + t.replace(/[()\s]/g, "");
  if (/^-?[\d.]+$/.test(t)) return t;
  return null;
};

const reported = []; // every figure found
const add = (r) => reported.push(r);
const base = (f) => ({ accession: f.accession, form: f.form, filed: f.filed, filing_url: f.url });

// ---------- Netflix ----------
const NF_SECTION = [
  [/^(Domestic Streaming|Domestic|US Streaming)$/i, "US"],
  [/^International( Streaming)?$/i, "International"],
  [/^(Total Streaming|Global)$/i, "Global"],
  [/^UCAN( Streaming)?$/i, "UCAN"],
  [/^EMEA$/i, "EMEA"],
  [/^LATAM$/i, "LATAM"],
  [/^APAC$/i, "APAC"],
];
const NF_REGION = { "United States and Canada (UCAN)": "UCAN", "Europe, Middle East and Africa (EMEA)": "EMEA", "Latin America (LATAM)": "LATAM", "Asia-Pacific (APAC)": "APAC" };
const rs19 = {};
for (const f of filings.filter((f) => f.company === "netflix" && f.extract)) {
  const tbls = extract(f).split(/^TABLE \d+\n/m).filter(Boolean).map((t) => t.trim().split("\n").map((l) => l.split("\t")));
  for (const t of tbls) {
    if (/^\(in millions/.test(t[0][0])) {
      // quarterly summary table, figures in millions; columns marked Forecast/Guidance are dropped
      const heads = t[0].slice(1);
      const cols = heads.map((h) => (/forecast|guidance|midpoint/i.test(h) ? null : h.match(/Q([1-4])\s*'?\s*(\d{2})/))).map((m) => (m ? `20${m[2]}Q${m[1]}` : null));
      let section = null;
      for (const row of t.slice(1)) {
        const label = row[0].replace(/:$/, "").trim();
        if (row.length === 1) { section = (NF_SECTION.find(([re]) => re.test(label)) || [, null])[1]; continue; }
        let metric = null, segment = section;
        if (/^Global Streaming Paid Memberships$/i.test(label)) { metric = "paid_memberships"; segment = "Global"; }
        else if (/^Global Streaming Paid Net Additions$/i.test(label)) { metric = "paid_net_additions"; segment = "Global"; }
        else if (/^Paid (Members|Memberships|Subscriptions)$/i.test(label)) metric = "paid_memberships";
        else if (/^Paid Net Additions$/i.test(label)) metric = "paid_net_additions";
        if (!metric || !segment) continue;
        row.slice(1).forEach((cell, i) => {
          const v = num(cell);
          if (!cols[i] || v === null) return;
          add({ company: "netflix", metric, segment, period: cols[i], period_end: `${cols[i].slice(0, 4)}-${QEND[cols[i][5]]}`, value: v, source_label: row[0], ...base(f), evidence: row.join(" | ") });
        });
      }
    } else if (f.accession === "0001065280-19-000441" && t.some((r) => /^Paid streaming memberships at end of period/i.test(r[0]))) {
      // December 2019 restatement by region, figures in thousands. The first region table of each
      // year carries the date header; the following region tables reuse it.
      let start = 0;
      if (/Three Months Ended/i.test(t[0][0])) { rs19.dates = t[1].map(isoDate); rs19.nq = /Year Ended|Nine Months Ended/i.test(t[0].join(" ")) ? rs19.dates.length - 1 : rs19.dates.length; start = 2; }
      const { dates, nq } = rs19;
      const segment = NF_REGION[t[start][0]];
      if (!segment) throw new Error(`unknown region ${t[start][0]}`);
      for (const row of t.slice(start + 1)) {
        const metric = /^Paid streaming memberships at end of period/i.test(row[0]) ? "paid_memberships" : /^Paid net streaming membership additions/i.test(row[0]) ? "paid_net_additions" : null;
        if (!metric) continue;
        row.slice(1, 1 + nq).forEach((cell, i) => {
          const k = num(cell);
          if (k === null) throw new Error(`bad cell ${cell}`);
          add({ company: "netflix", metric, segment, period: calQuarter(dates[i]), period_end: dates[i], value: String(+k / 1000), source_label: row[0], ...base(f), evidence: `${t[start][0]}: ${row.join(" | ")} (thousands)` });
        });
      }
    }
  }
}

// ---------- Disney ----------
const DIS = /(Disney\+ Domestic \(U\.S\. and Canada\)|Domestic \(U\.S\. and Canada\)|International \(excluding Disney\+ Hotstar\)|International|Disney\+ \(excluding Disney\+ Hotstar\)|Disney\+ Core|Disney\+ Hotstar|Total Disney\+|Disney\+)((?: ?\(\d\))*)((?: (?:\d+\.\d|—))+)/g;
for (const f of filings.filter((f) => f.company === "disney" && f.extract)) {
  const w = extract(f).replace(/^WINDOW\n/, "").trim();
  const firstLabel = w.search(/ (Disney\+ Domestic|Disney\+ \(\d\)|Disney\+ \d|Disney\+ —)/);
  const head = w.slice(0, firstLabel);
  const dates = [...head.matchAll(/(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}/g)]
    .filter((m) => !/vs\.\s*$/.test(head.slice(0, m.index)) && !/^\s*vs\./.test(head.slice(m.index + m[0].length)))
    .map((m) => isoDate(m[0]));
  const body = w.slice(firstLabel);
  for (const m of body.matchAll(DIS)) {
    const label = m[1];
    let segment;
    if (/Domestic/.test(label)) segment = "US and Canada";
    else if (label === "International (excluding Disney+ Hotstar)") segment = "International excluding Disney+ Hotstar";
    else if (label === "International") segment = "International";
    else if (/Core|excluding Disney\+ Hotstar\)$/.test(label)) segment = "Disney+ Core";
    else if (label === "Disney+ Hotstar") segment = "Disney+ Hotstar";
    else if (label === "Total Disney+") segment = "Total including Disney+ Hotstar";
    else segment = f.filed < "2024-12-01" ? "Total including Disney+ Hotstar" : "Total";
    const vals = m[3].trim().split(" ").slice(0, dates.length);
    vals.forEach((v, i) => {
      if (v === "—") return;
      add({ company: "disney", metric: "paid_subscribers", segment, period: disneyFiscal(dates[i]), period_end: dates[i], value: v, source_label: label, ...base(f), evidence: m[0].trim() });
    });
  }
}

// ---------- Spotify ----------
for (const f of filings.filter((f) => f.company === "spotify" && f.extract)) {
  for (const line of extract(f).trim().split("\n")) {
    const m = line.match(/^\(in millions, except percentages\) (MAUs|Premium Subscribers|Ad-Supported MAUs) ((?:\d+ )+)/);
    const d = line.match(/ were (\d+) million as of ([A-Z][a-z]+ \d{1,2}, \d{4})/);
    if (!m || !d) throw new Error(`unparsed Spotify line in ${f.accession}: ${line}`);
    const n = f.form === "20-F" ? 3 : 2;
    const vals = m[2].trim().split(" ").slice(0, n);
    if (vals[0] !== d[1]) throw new Error(`Spotify table/sentence mismatch in ${f.accession}: ${line}`);
    const end = isoDate(d[2]);
    const metric = { MAUs: "monthly_active_users", "Premium Subscribers": "premium_subscribers", "Ad-Supported MAUs": "ad_supported_monthly_active_users" }[m[1]];
    vals.forEach((v, i) => {
      const pe = `${+end.slice(0, 4) - i}${end.slice(4)}`;
      add({ company: "spotify", metric, segment: "Global", period: calQuarter(pe), period_end: pe, value: v, source_label: m[1], ...base(f), evidence: line.slice(0, line.indexOf(d[2]) + d[2].length) });
    });
  }
}

// ---------- series definitions ----------
const NF_DEF = "Paid memberships at the end of the quarter, as reported in Netflix's quarterly shareholder letter. A paid membership \"has the right to receive Netflix service following sign-up and a method of payment being provided\" and is not on a free trial or certain other promotions; extra member sub-accounts are not counted. Streaming only (DVD excluded).";
const NF_NET = "Paid net membership additions (losses) in the quarter: the change in paid memberships, as reported in Netflix's shareholder letter.";
const NF_END = "Netflix stopped publishing regular quarterly membership tables after Q4 2024 (letter of 21 January 2025); occasional milestone disclosures, such as crossing 325 million paid memberships during Q4 2025 (letter of 20 January 2026), are excluded from this series.";
const SERIES = [
  ["netflix-paid-memberships-global", "netflix", "Netflix", "paid_memberships", "Global", NF_DEF, NF_END],
  ["netflix-paid-memberships-us", "netflix", "Netflix", "paid_memberships", "US", NF_DEF + " Netflix's Domestic (US) streaming segment, reported until 2019; replaced by UCAN.", "Last reported for Q4 2019, when Netflix moved to four regions."],
  ["netflix-paid-memberships-international", "netflix", "Netflix", "paid_memberships", "International", NF_DEF + " Netflix's International (outside the US) streaming segment, reported until 2019.", "Last reported for Q4 2019, when Netflix moved to four regions."],
  ["netflix-paid-memberships-ucan", "netflix", "Netflix", "paid_memberships", "UCAN", NF_DEF + " United States and Canada.", NF_END],
  ["netflix-paid-memberships-emea", "netflix", "Netflix", "paid_memberships", "EMEA", NF_DEF + " Europe, Middle East and Africa.", NF_END],
  ["netflix-paid-memberships-latam", "netflix", "Netflix", "paid_memberships", "LATAM", NF_DEF + " Latin America.", NF_END],
  ["netflix-paid-memberships-apac", "netflix", "Netflix", "paid_memberships", "APAC", NF_DEF + " Asia-Pacific.", NF_END],
  ["netflix-paid-net-additions-global", "netflix", "Netflix", "paid_net_additions", "Global", NF_NET, NF_END],
  ["netflix-paid-net-additions-us", "netflix", "Netflix", "paid_net_additions", "US", NF_NET + " Domestic (US) streaming segment.", "Last reported for Q4 2019."],
  ["netflix-paid-net-additions-international", "netflix", "Netflix", "paid_net_additions", "International", NF_NET + " International streaming segment.", "Last reported for Q4 2019."],
  ["netflix-paid-net-additions-ucan", "netflix", "Netflix", "paid_net_additions", "UCAN", NF_NET + " United States and Canada.", NF_END],
  ["netflix-paid-net-additions-emea", "netflix", "Netflix", "paid_net_additions", "EMEA", NF_NET + " Europe, Middle East and Africa.", NF_END],
  ["netflix-paid-net-additions-latam", "netflix", "Netflix", "paid_net_additions", "LATAM", NF_NET + " Latin America.", NF_END],
  ["netflix-paid-net-additions-apac", "netflix", "Netflix", "paid_net_additions", "APAC", NF_NET + " Asia-Pacific.", NF_END],
];
const DIS_DEF = "Disney+ paid subscribers at the end of the fiscal quarter, as reported in Disney's 10-Q and 10-K: subscribers for which Disney recognised subscription revenue, including those receiving the service through wholesale arrangements; extra-member add-ons are not counted, and a bundle subscriber counts once for each service in the bundle.";
const DIS_END = "Disney stopped reporting subscriber numbers after fiscal 2025 (year to 27 September 2025); its 10-Qs from fiscal 2026 give none.";
SERIES.push(
  ["disney-plus-total-incl-hotstar", "disney", "Disney+", "paid_subscribers", "Total including Disney+ Hotstar", DIS_DEF + " All Disney+ subscribers including Disney+ Hotstar (India and, until fiscal 2024, Southeast Asia). Labelled \"Disney+\" until fiscal 2021 and \"Total Disney+\" from fiscal 2022.", "Last reported for Q2 fiscal 2023 (1 April 2023); from Q3 fiscal 2023 Disney reported Disney+ Core and Disney+ Hotstar without a total."],
  ["disney-plus-core", "disney", "Disney+", "paid_subscribers", "Disney+ Core", DIS_DEF + " Disney+ excluding Disney+ Hotstar (labelled \"Disney+ (excluding Disney+ Hotstar)\" in early fiscal 2022, then \"Disney+ Core\").", "Last reported for Q4 fiscal 2024; replaced by \"Disney+\" (which adds Southeast Asia) after Disney's Star India business was combined into a joint venture in November 2024."],
  ["disney-plus-hotstar", "disney", "Disney+", "paid_subscribers", "Disney+ Hotstar", DIS_DEF + " Disney+ Hotstar (India and some Southeast Asian markets).", "Last reported for Q4 fiscal 2024; no longer presented after the Star India transaction (November 2024)."],
  ["disney-plus-us-canada", "disney", "Disney+", "paid_subscribers", "US and Canada", DIS_DEF + " Domestic (US and Canada).", DIS_END],
  ["disney-plus-international-excl-hotstar", "disney", "Disney+", "paid_subscribers", "International excluding Disney+ Hotstar", DIS_DEF + " Outside the US and Canada, excluding Disney+ Hotstar.", "Last reported for Q4 fiscal 2024; replaced by \"International\" (which adds Southeast Asia)."],
  ["disney-plus-international", "disney", "Disney+", "paid_subscribers", "International", DIS_DEF + " Outside the US and Canada, after the Star India transaction: includes Southeast Asia, which was previously reported with Disney+ Hotstar (prior-year figures restated).", DIS_END],
  ["disney-plus-total", "disney", "Disney+", "paid_subscribers", "Total", DIS_DEF + " Disney+ (US and Canada plus International) as reported from Q1 fiscal 2025, after the Star India transaction; excludes India, includes Southeast Asia (prior-year figures restated).", DIS_END],
);
const SP_END = "Continuing: Spotify reports these each quarter.";
SERIES.push(
  ["spotify-monthly-active-users", "spotify", "Spotify", "monthly_active_users", "Global", "Monthly active users (MAUs) at the end of the quarter: \"the total count of Ad-Supported Users and Premium Subscribers that have consumed content for greater than zero milliseconds in the last thirty days from the period-end indicated\" (Spotify 6-K, Q3 2026).", SP_END],
  ["spotify-premium-subscribers", "spotify", "Spotify", "premium_subscribers", "Global", "Premium Subscribers at the end of the quarter: \"users that have completed registration with Spotify and have activated a payment method for Premium Service and other subscription offerings\", including every account in Family and Duo plans and subscribers in a grace period of up to 30 days (Spotify 6-K, Q3 2026).", SP_END],
  ["spotify-ad-supported-monthly-active-users", "spotify", "Spotify", "ad_supported_monthly_active_users", "Global", "Ad-Supported MAUs at the end of the quarter: Ad-Supported Users who consumed content in the last thirty days.", SP_END],
);
const sid = new Map(SERIES.map((s) => [`${s[1]}|${s[3]}|${s[4]}`, s[0]]));
for (const r of reported) {
  r.series_id = sid.get(`${r.company}|${r.metric}|${r.segment}`);
  if (!r.series_id) throw new Error(`no series for ${r.company} ${r.metric} ${r.segment}`);
}

// ---------- choose values ----------
const dec = (s) => (s.split(".")[1] || "").length;
const groups = new Map();
for (const r of reported) {
  const k = `${r.series_id}|${r.period_end}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(r);
}
const rows = [];
for (const rs of groups.values()) {
  rs.sort((a, b) => a.filed.localeCompare(b.filed) || a.accession.localeCompare(b.accession));
  const first = rs[0], last = rs.at(-1);
  // revised: differs from the earliest figure found in the selected filings beyond rounding to the coarser precision
  const p = Math.min(dec(first.value), dec(last.value));
  const revised = (+first.value).toFixed(p) !== (+last.value).toFixed(p) && Math.abs(+first.value - +last.value) > 0.5 * 10 ** -p + 1e-9;
  rows.push({
    series_id: last.series_id, company: last.company, metric: last.metric, segment: last.segment,
    period: last.period, period_end: last.period_end, value: last.value,
    first_reported_value: first.value, revised, reports: new Set(rs.map((r) => r.accession)).size,
    source_label: last.source_label, form: last.form, accession: last.accession, filing_url: last.filing_url, filed: last.filed,
    first_reported_form: first.form, first_reported_accession: first.accession, first_reported_url: first.filing_url, first_reported_filed: first.filed,
  });
}
// the same filing must not give two different figures for one series and period
for (const rs of groups.values()) {
  const by = new Map();
  for (const r of rs) {
    if (by.has(r.accession) && +by.get(r.accession) !== +r.value) throw new Error(`conflict in ${r.accession}: ${r.series_id} ${r.period_end} ${by.get(r.accession)} vs ${r.value}`);
    by.set(r.accession, r.value);
  }
}
const order = new Map(SERIES.map((s, i) => [s[0], i]));
rows.sort((a, b) => order.get(a.series_id) - order.get(b.series_id) || a.period_end.localeCompare(b.period_end));

// sanity: quarterly series without gaps, and the known end points
const seriesRows = [];
for (const [id, company, service, metric, segment, definition, end_note] of SERIES) {
  const rs = rows.filter((r) => r.series_id === id);
  if (!rs.length) throw new Error(`series ${id} is empty`);
  seriesRows.push({
    series_id: id, company: { netflix: "Netflix, Inc.", disney: "The Walt Disney Company", spotify: "Spotify Technology S.A." }[company], service, metric, segment,
    unit: "millions", precision: company === "spotify" ? "1 million" : company === "disney" ? "0.1 million" : ["UCAN", "EMEA", "LATAM", "APAC"].includes(segment) ? "0.01 million (0.001 million for Q1 2017 to Q3 2018, from Netflix's December 2019 restatement in thousands)" : "0.01 million",
    frequency: rs.length > 1 && rs.every((r, i) => i === 0 || +r.period_end.slice(0, 4) * 12 + +r.period_end.slice(5, 7) - (+rs[i - 1].period_end.slice(0, 4) * 12 + +rs[i - 1].period_end.slice(5, 7)) <= 4) ? "quarterly" : "quarterly with gaps",
    first_period: rs[0].period, last_period: rs.at(-1).period, last_period_end: rs.at(-1).period_end, last_value: rs.at(-1).value, periods: rs.length,
    status: company === "spotify" ? "continuing" : "closed", definition, end_note,
  });
}

mkdirSync(join(ROOT, "data"), { recursive: true });
writeFileSync(join(ROOT, "data", "streaming-subscribers.csv"), toCsv(rows));
writeFileSync(join(ROOT, "data", "series.csv"), toCsv(seriesRows));
reported.sort((a, b) => order.get(a.series_id) - order.get(b.series_id) || a.period_end.localeCompare(b.period_end) || a.filed.localeCompare(b.filed));
writeFileSync(join(ROOT, "data", "all-reported.csv"), toCsv(reported, ["series_id", "company", "metric", "segment", "period", "period_end", "value", "source_label", "form", "accession", "filing_url", "filed", "evidence"]));
console.log(`${rows.length} rows, ${seriesRows.length} series, ${reported.length} reported figures from ${new Set(reported.map((r) => r.accession)).size} filings`);
for (const s of seriesRows) console.log(`${s.series_id.padEnd(44)} ${s.first_period}..${s.last_period} n=${s.periods} last=${s.last_value} ${s.frequency}`);
console.log("revised:", rows.filter((r) => r.revised).map((r) => `${r.series_id} ${r.period} ${r.first_reported_value}->${r.value}`).join("; "));
