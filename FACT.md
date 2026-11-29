# Fact check: streaming-subscribers

Claim (README "What stands out"): Spotify reported 306 million Premium Subscribers on 30 September 2026. Netflix's regular quarterly membership series ends at 301.63 million paid memberships on 31 December 2024. Netflix subsequently disclosed crossing 325 million paid memberships during Q4 2025; that milestone is not an exact quarter-end observation and is excluded from this series. These measures have different definitions and reporting dates and do not establish which service had more paying customers. Disney's reported total including Disney+ Hotstar peaked at 164.2 million on 1 October 2022 within the FY2020Q1–FY2023Q2 series. The separate, later Disney+ definition excludes India and includes Southeast Asia; it ends at 131.6 million on 27 September 2025. These endpoints are not directly comparable.

No cross-company comparison or ranking is claimed, and no figures are added across companies. Definitions are in `data/series.csv`, quoted from the filings: Spotify counts every Family and Duo plan account as a Premium Subscriber; Netflix counts paid memberships (accounts) and excludes extra member sub-accounts.

Other numbers in README and PACK that the command reproduces: 646 rows, 24 series, 2,073 audit figures from 112 filings; Netflix Q4 2024 global paid net additions 18.91 million; Spotify MAUs 788 million (30 September 2026); Disney+ Core 122.7 million and the restated Disney+ total 125.3 million on 28 September 2024; the two revised rows; the last quarter of each Disney series. The 325 million milestone is not in the CSVs: the command reads it from the cached Q4 2025 letter (run `node scripts/fetch.mjs` first to fill `cache/`) after checking the file's sha256 against `archive/filings.csv`.

Recompute (run in the dataset root):

```sh
python3 -c '
import csv,hashlib,re
R=list(csv.DictReader(open("data/streaming-subscribers.csv")));S=list(csv.DictReader(open("data/series.csv")));A=list(csv.DictReader(open("data/all-reported.csv")))
ser=lambda i:[r for r in R if r["series_id"]==i]
last=lambda i:(ser(i)[-1]["period"],ser(i)[-1]["period_end"],ser(i)[-1]["value"],ser(i)[-1]["accession"])
dt=ser("disney-plus-total-incl-hotstar");pk=max(dt,key=lambda r:float(r["value"]))
acc="0001065280-26-000033";F={f["accession"]:f for f in csv.DictReader(open("archive/filings.csv"))}[acc]
b=open("cache/"+acc+".htm","rb").read();assert hashlib.sha256(b).hexdigest()==F["sha256"]
ms=re.search(r"crossed the (\d+)M paid memberships milestone during the quarter",b.decode("utf-8","ignore"))
print({"rows":len(R),"series":len(S),"auditFigures":len(A),"auditFilings":len({a["accession"] for a in A}),
"netflixLast":last("netflix-paid-memberships-global"),"netflixNetAddsQ4_2024":last("netflix-paid-net-additions-global"),
"netflixMilestone":(acc,F["filed"],F["document"],ms.group(0)),
"spotifyPremiumLast":last("spotify-premium-subscribers"),"spotifyMAUsLast":last("spotify-monthly-active-users"),
"disneyInclHotstarRange":(dt[0]["period"],dt[-1]["period"]),"disneyPlusPeakInclHotstar":(pk["period"],pk["period_end"],pk["value"],pk["accession"]),
"disneyPlusLast":last("disney-plus-total"),
"disneyCoreFY2024Q4":last("disney-plus-core"),"disneyTotalFY2024Q4restated":[r["value"] for r in ser("disney-plus-total") if r["period"]=="FY2024Q4"],
"revised":[(r["series_id"],r["period"],r["first_reported_value"],r["value"]) for r in R if r["revised"]=="true"],
"closed":[(s["series_id"],s["last_period"]) for s in S if s["status"]=="closed" and s["company"]!="Netflix, Inc."]})'
```

Output:

```
{'rows': 646, 'series': 24, 'auditFigures': 2073, 'auditFilings': 112, 'netflixLast': ('2024Q4', '2024-12-31', '301.63', '0001065280-25-000033'), 'netflixNetAddsQ4_2024': ('2024Q4', '2024-12-31', '18.91', '0001065280-25-000033'), 'netflixMilestone': ('0001065280-26-000033', '2026-01-20', 'ex991_q425.htm', 'crossed the 325M paid memberships milestone during the quarter'), 'spotifyPremiumLast': ('2026Q3', '2026-09-30', '306', '0001628280-26-066889'), 'spotifyMAUsLast': ('2026Q3', '2026-09-30', '788', '0001628280-26-066889'), 'disneyInclHotstarRange': ('FY2020Q1', 'FY2023Q2'), 'disneyPlusPeakInclHotstar': ('FY2022Q4', '2022-10-01', '164.2', '0001744489-22-000213'), 'disneyPlusLast': ('FY2025Q4', '2025-09-27', '131.6', '0001744489-25-000155'), 'disneyCoreFY2024Q4': ('FY2024Q4', '2024-09-28', '122.7', '0001744489-24-000276'), 'disneyTotalFY2024Q4restated': ['125.3'], 'revised': [('spotify-monthly-active-users', '2018Q1', '170', '173'), ('spotify-ad-supported-monthly-active-users', '2018Q1', '99', '102')], 'closed': [('disney-plus-total-incl-hotstar', 'FY2023Q2'), ('disney-plus-core', 'FY2024Q4'), ('disney-plus-hotstar', 'FY2024Q4'), ('disney-plus-us-canada', 'FY2025Q4'), ('disney-plus-international-excl-hotstar', 'FY2024Q4'), ('disney-plus-international', 'FY2025Q4'), ('disney-plus-total', 'FY2025Q4')]}
```

Things to check against the source documents:

- Netflix 301.63 million and 18.91 million: Q4 2024 letter, accession 0001065280-25-000033, https://www.sec.gov/Archives/edgar/data/1065280/000106528025000033/ex991_q424.htm (summary table, "Global Streaming Paid Memberships" and "Global Streaming Paid Net Additions"). That the following letters (from Q1 2025, accession 0001065280-25-000175) have no membership table, and that the Q4 2025 letter (accession 0001065280-26-000033, https://www.sec.gov/Archives/edgar/data/1065280/000106528026000033/ex991_q425.htm) says Netflix "crossed the 325M paid memberships milestone during the quarter" (a milestone, not a quarter-end count; the 2025 10-K, accession 0001065280-26-000034, gives no membership count).
- Spotify 306 million Premium Subscribers and 788 million MAUs: Q3 2026 interim report, accession 0001628280-26-066889, https://www.sec.gov/Archives/edgar/data/1639920/000162828026066889/spot-20260930x6xk.htm. 300 million for 30 June 2026: accession 0001628280-26-052543.
- Disney+ 131.6 million: fiscal 2025 10-K, accession 0001744489-25-000155, https://www.sec.gov/Archives/edgar/data/1744489/000174448925000155/dis-20250927.htm ("Key Metrics" table). That the fiscal 2026 10-Qs (from accession 0001744489-26-000019) have no subscriber table.
- Disney+ 164.2 million "Total Disney+" on 1 October 2022: fiscal 2022 10-K, accession 0001744489-22-000213.
- Spotify's MAU revision for 31 March 2018 (170 million in the Q1 2018 6-K, 0001564590-18-010464; 173 million in the Q1 2019 6-K, 0001564590-19-013731): no explanation found in the Q1 2019 report.
- The licence quote against https://www.sec.gov/about/privacy-information, section "Website Dissemination".
