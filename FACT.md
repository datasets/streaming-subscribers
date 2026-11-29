# Fact check: streaming-subscribers

Claim (README "What stands out"): Spotify had 306 million Premium Subscribers on 30 September 2026, more than the 301.63 million paid memberships Netflix reported at the end of 2024, its last count. Q3 2026 is the first quarter in which Spotify's count is above that figure (300 million on 30 June 2026). Disney's last reported count was 131.6 million Disney+ paid subscribers on 27 September 2025; the highest Disney+ total it reported was 164.2 million, including Disney+ Hotstar, on 1 October 2022.

The comparison is between two different measures and the README says so: Spotify counts every Family and Duo plan account as a Premium Subscriber; Netflix counts paid memberships (accounts) and excludes extra member sub-accounts (definitions in `data/series.csv`, quoted from the filings). No figures are added across companies.

Other numbers in README and PACK that the command reproduces: 646 rows, 24 series, 2,073 audit figures from 112 filings; Netflix Q4 2024 global paid net additions 18.91 million; Spotify MAUs 788 million (30 September 2026); Disney+ Core 122.7 million and the restated Disney+ total 125.3 million on 28 September 2024; the two revised rows; the last quarter of each Disney series.

Recompute (run in the dataset root; uses only the CSVs):

```sh
python3 -c '
import csv
R=list(csv.DictReader(open("data/streaming-subscribers.csv")));S=list(csv.DictReader(open("data/series.csv")));A=list(csv.DictReader(open("data/all-reported.csv")))
ser=lambda i:[r for r in R if r["series_id"]==i]
last=lambda i:(ser(i)[-1]["period"],ser(i)[-1]["period_end"],ser(i)[-1]["value"],ser(i)[-1]["accession"])
nf=last("netflix-paid-memberships-global");sp=ser("spotify-premium-subscribers")
above=[(r["period"],r["value"]) for r in sp if float(r["value"])>float(nf[2])]
dt=ser("disney-plus-total-incl-hotstar");pk=max(dt,key=lambda r:float(r["value"]))
print({"rows":len(R),"series":len(S),"auditFigures":len(A),"auditFilings":len({a["accession"] for a in A}),
"netflixLast":nf,"netflixNetAddsQ4_2024":last("netflix-paid-net-additions-global"),
"spotifyPremiumLast":last("spotify-premium-subscribers"),"spotifyPremium2026Q2":[r["value"] for r in sp if r["period"]=="2026Q2"],
"spotifyQuartersAboveNetflixLast":above,"spotifyMAUsLast":last("spotify-monthly-active-users"),
"disneyPlusLast":last("disney-plus-total"),"disneyPlusPeakInclHotstar":(pk["period"],pk["period_end"],pk["value"],pk["accession"]),
"disneyCoreFY2024Q4":last("disney-plus-core"),"disneyTotalFY2024Q4restated":[r["value"] for r in ser("disney-plus-total") if r["period"]=="FY2024Q4"],
"revised":[(r["series_id"],r["period"],r["first_reported_value"],r["value"]) for r in R if r["revised"]=="true"],
"closed":[(s["series_id"],s["last_period"]) for s in S if s["status"]=="closed" and s["company"]!="Netflix, Inc."]})'
```

Output:

```
{'rows': 646, 'series': 24, 'auditFigures': 2073, 'auditFilings': 112, 'netflixLast': ('2024Q4', '2024-12-31', '301.63', '0001065280-25-000033'), 'netflixNetAddsQ4_2024': ('2024Q4', '2024-12-31', '18.91', '0001065280-25-000033'), 'spotifyPremiumLast': ('2026Q3', '2026-09-30', '306', '0001628280-26-066889'), 'spotifyPremium2026Q2': ['300'], 'spotifyQuartersAboveNetflixLast': [('2026Q3', '306')], 'spotifyMAUsLast': ('2026Q3', '2026-09-30', '788', '0001628280-26-066889'), 'disneyPlusLast': ('FY2025Q4', '2025-09-27', '131.6', '0001744489-25-000155'), 'disneyPlusPeakInclHotstar': ('FY2022Q4', '2022-10-01', '164.2', '0001744489-22-000213'), 'disneyCoreFY2024Q4': ('FY2024Q4', '2024-09-28', '122.7', '0001744489-24-000276'), 'disneyTotalFY2024Q4restated': ['125.3'], 'revised': [('spotify-monthly-active-users', '2018Q1', '170', '173'), ('spotify-ad-supported-monthly-active-users', '2018Q1', '99', '102')], 'closed': [('disney-plus-total-incl-hotstar', 'FY2023Q2'), ('disney-plus-core', 'FY2024Q4'), ('disney-plus-hotstar', 'FY2024Q4'), ('disney-plus-us-canada', 'FY2025Q4'), ('disney-plus-international-excl-hotstar', 'FY2024Q4'), ('disney-plus-international', 'FY2025Q4'), ('disney-plus-total', 'FY2025Q4')]}
```

Things to check against the source documents:

- Netflix 301.63 million and 18.91 million: Q4 2024 letter, accession 0001065280-25-000033, https://www.sec.gov/Archives/edgar/data/1065280/000106528025000033/ex991_q424.htm (summary table, "Global Streaming Paid Memberships" and "Global Streaming Paid Net Additions"). That the following letter (Q1 2025, accession 0001065280-25-000175) gives no membership figures.
- Spotify 306 million Premium Subscribers and 788 million MAUs: Q3 2026 interim report, accession 0001628280-26-066889, https://www.sec.gov/Archives/edgar/data/1639920/000162828026066889/spot-20260930x6xk.htm. 300 million for 30 June 2026: accession 0001628280-26-052543.
- Disney+ 131.6 million: fiscal 2025 10-K, accession 0001744489-25-000155, https://www.sec.gov/Archives/edgar/data/1744489/000174448925000155/dis-20250927.htm ("Key Metrics" table). That the fiscal 2026 10-Qs (from accession 0001744489-26-000019) have no subscriber table.
- Disney+ 164.2 million "Total Disney+" on 1 October 2022: fiscal 2022 10-K, accession 0001744489-22-000213.
- Spotify's MAU revision for 31 March 2018 (170 million in the Q1 2018 6-K, 0001564590-18-010464; 173 million in the Q1 2019 6-K, 0001564590-19-013731): no explanation found in the Q1 2019 report.
- The licence quote against https://www.sec.gov/about/privacy-information, section "Website Dissemination".
