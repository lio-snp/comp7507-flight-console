# Data and methods

Flight Console keeps flight records, monthly traffic, quarterly statements, and event disclosures at their original reporting levels. Linked views carry the relevant airline, date, or geography across pages.

## Two examples

**Endeavor Air and Delta.** In Daily operations, select CrowdStrike and operating carrier 9E. On July 19, 2024, Endeavor cancelled 294 of 600 scheduled flights (49.0%), compared with a 5.32% baseline across six pre-event Fridays. Open Financial context to see Endeavor's operating results and Delta's consolidated results for Q3. In Disclosures, Delta's Form 10-Q gives the company's own estimate of about $380 million in direct revenue impact associated with approximately 7,000 cancellations over five days. The estimate applies to Delta's group. Endeavor's quarterly results cover the full quarter. [Delta Q3 2024 Form 10-Q](https://www.sec.gov/Archives/edgar/data/27904/000002790424000012/dal-20240930.htm)

**Hurricane Beryl and Houston.** In Event response, select Beryl and all airlines. On July 8, 932 of 1,048 scheduled flights with a Houston endpoint were cancelled (88.93%). Carry that date into Airports & routes. Select IAH → LAX to inspect the direction and its comparison with the network. The table shows 19 cancellations across 233 scheduled flights over July 1–15. In Monthly passenger segments, the scope shifts to the full month of July. That view describes market size. Counting disrupted passengers would require passenger records for the event window.

## Measurement

| View | Data and reporting level |
| --- | --- |
| Network overview and Daily operations | BTS on-time records grouped by operating airline and date. Cancellation rate uses scheduled flights. Arrival delay rate uses valid arrivals. |
| Airports & routes | Ordered origin–destination pairs. The map can show the selected day, while the table aggregates the selected window. |
| Monthly passenger segments | BTS T-100 data for complete months. A passenger segment is one leg flown. Load factor is summed revenue passenger miles divided by summed available seat miles. |
| Financial context | BTS Form 41 for operating carriers and Q3 statements for consolidated parents. Peer ranks use the same quarter and reporting level. Figures are in USD millions. |
| Disclosures | Public filings and issuer materials indexed by issuer, date, and claim. Pre-event policies describe reported practices. Company estimates retain their stated scope and period. |
| Event response | Flight counts anchored to a UTC event time and daily rates compared with a weekday baseline. The Audit view shows coverage and recalculates cancellation gaps under alternative baselines. |

The weekday baseline pools flights for each airline and weekday. For CrowdStrike, the default reference period is June 1–July 18, excluding July 7–10. For Beryl, it is June 1–July 6. Results in the sensitivity view use July 19–31 and July 8–15, respectively, as fixed outcome periods.

The release includes the local SQLite extract, source index, and reconciliation metadata under `data/`. See [test_pilot.py](test_pilot.py) for the numerical checks.
