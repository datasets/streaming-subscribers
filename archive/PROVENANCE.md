# Provenance

Retrieved 2026-11-29 by `scripts/fetch.mjs` from SEC EDGAR, with about 260 ms between requests (at most 4 a second; SEC's limit is 10). Publishers of the filings: Netflix, Inc. (CIK 0001065280), The Walt Disney Company (CIK 0001744489) and Spotify Technology S.A. (CIK 0001639920), filed with the US Securities and Exchange Commission.

## User-Agent

SEC requires a User-Agent that names a contact email and returns HTTP 403 to the DataHub house User-Agent (`datahub-commons-refresh/1.0 (+https://github.com/datasets; hello@datahub.io)`). EDGAR requests therefore send `DataHub Research hello@datahub.io`, the User-Agent approved for SEC by Rufus Pollock on 20 November 2026 (Factory `docs/dataset-flow.md`, "Fetching"). No personal name or email is sent. The same User-Agent works from GitHub Actions (the `tesla-deliveries` refresh job, run on 29 November 2026).

## What was fetched

1. The filing lists: `https://data.sec.gov/submissions/CIK<cik>.json` for each company and the older pages they link.
2. **Netflix**: every 8-K with item 2.02 filed since 1 July 2011 (65 filings): the filing index (`index.json`) and its exhibit 99.1, which is the quarterly shareholder letter except in the 8-K of 16 December 2019 (accession 0001065280-19-000441, document `a2019regionalreporting.htm`), which restated revenue and paid memberships by region for Q1 2017 to Q3 2019. 53 of these give figures. The letters of July to October 2011 have no paid-membership table (the Q3 2011 figures appear in later letters), the January 2012 letter gives only guidance, the 3 January 2019 8-K is a reclassification of financial statements, and the letters from April 2025 on no longer report memberships.
3. **Disney**: every 10-Q and 10-K filed since 1 January 2020 (28 filings): the primary document. 24 have a Disney+ paid-subscriber table; the four filed from February 2026 (fiscal 2026) have none.
4. **Spotify**: every 20-F, and every 6-K whose primary document is the quarterly interim report (named `ck0001639920-6k_<date>.htm` until mid-2020, then `spot-<date>x6xk.htm`), filed since 1 January 2018 (35 filings). Spotify's other 6-Ks (earnings update decks, meeting notices, share buyback reports) are not used: the decks repeat the same whole-million figures, partly as images.

`filings.csv` lists all 128 filings: company, accession, form, filing date, report date, document name, URL, byte size and sha256 of the document as downloaded, the extract file (if any), and a note where nothing was extracted. The raw documents (several hundred MB) are not kept; they are cached in `cache/` (git-ignored) and can be fetched again from the URLs, and the sha256 shows whether a document has changed.

## Extracts (`extracts/<accession>.txt`)

What the build reads from each document:

- **Netflix letters**: after `TABLE n`, each HTML table that has a paid-membership row, one row per line, cells separated by tabs (tags removed, entities decoded). The build reads the summary tables (first cell "(in millions ...)") and, for the December 2019 restatement only, the regional tables in thousands. Other tables in the letters (financial statements, segment tables in thousands) are kept in the extract but not used.
- **Disney 10-Q/10-K**: after `WINDOW`, the paid-subscriber table as one line of text, from its heading ("Paid subscribers at:", or "The following table presents the number of paid subscribers ...") to the first row that is not Disney+ (ESPN+ or Hulu).
- **Spotify 6-K/20-F**: one line per key metric (MAUs, Premium Subscribers, Ad-Supported MAUs): the table row and the sentence after it that names the dates. One extract (Q1 2018) includes a page number ("-24-") between the two; the build reads only the first two or three figures.

`sources.json` records the retrieval date, User-Agent and counts.

## Licence

`pages/sec-privacy-information.html` is the SEC's "Privacy and Information Handling" page, https://www.sec.gov/about/privacy-information (sha256 `db549fd9d5146d1ae57e993a9af90199a0f41414754611117e8deea722485ca7`). Its section "Website Dissemination" says (quoted verbatim):

> Information presented on sec.gov is considered public information and may be copied or further distributed by users of the web site without the SEC’s permission. Please consider appropriate citation to the SEC as the source.

The filings are the companies' documents, made public through EDGAR. The dataset takes from them only counts of subscribers, members and users, which are facts and not protected by US copyright, short definitions quoted in `data/series.csv`, and the table rows in the `evidence` column of `data/all-reported.csv` that show where each figure comes from. On that basis the data are labelled public domain (`other-pd`), with the SEC and the companies' filings cited as the source. The CSVs are DataHub's compilation, not an official product of any of the companies or the SEC.
