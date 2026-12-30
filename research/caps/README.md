# Mid-cap and large-cap forecasting study

**Neither experiment reached 70% or beat always predicting up.** Keep these models in research use. The later winner made only three down/flat calls. It did little to distinguish gainers from losers. This study has its own [dashboard route](http://localhost:3000/backtest/caps) when the app runs locally.

Each forecast is scored on whether the tenth subsequent close exceeded the origin close. P(up) above 50% calls up, with no abstentions or exclusions after prediction. There are 50 non-overlapping return windows per round, each with 50 large-cap and 50 mid-cap names. Market shocks affect many stocks at once. Treating 5,000 calls as independent would substantially overstate precision.

| Held-out metric | Round 1 | Round 2 |
|---|---:|---:|
| First forecast to last outcome | 22 Oct 2021 – 31 Oct 2023 | 9 May 2024 – 15 May 2026 |
| Unique tickers | 257 | 279 |
| Selected model | Extra Trees, ownership inputs | Ridge, price ranks |
| **Passes** | **2,241/5,000 (44.82%)** | **2,518/5,000 (50.36%)** |
| Misses | 2,759 | 2,482 |
| Shortfall from 3,500 | 1,259 | 982 |
| Mid-cap passes | 1,169/2,500 (46.76%) | 1,233/2,500 (49.32%) |
| Large-cap passes | 1,072/2,500 (42.88%) | 1,285/2,500 (51.40%) |
| Always up | 2,598 (51.96%) | 2,519 (50.38%) |
| Repeat previous ten-close direction | 2,617 (52.34%) | 2,388 (47.76%) |
| Up calls | 2,355 | 4,997 |
| Brier loss (lower is better) | 0.26578 | 0.25088 |
| Approximate 95% interval for accuracy gap vs always-up | −16.68 to +1.58 pp | −0.10 to +0.02 pp |

A constant 50% estimate has Brier loss 0.25. Neither model improved on it. The intervals are paired circular block bootstrap percentiles using 5,000 draws of ten five-date blocks, keeping the full cross-section together. They are conditional on the chosen dates, stocks and historical data. They do not capture model-selection or data-revision risk.

## What changed between runs

1. [Round 1 protocol](PROTOCOL.md) was committed in `c8b67d4`. We tested 21 combinations of L2 logistic regression, extremely randomized trees, histogram gradient boosting and equal-weight blends with three feature sets. The best model on the earlier tuning period scored 2,445/5,000 versus 2,815 always-up. It used 64 trees, at least 40 training examples per leaf, and the ownership features. Settings were committed in `ce0c34a` before publishing the held-out results in `33f92ab`.
2. [Round 2 protocol](FOLLOWUP.md) was committed in `605885e`. Because market-wide moves can dominate pooled labels, we centered training labels by their date's up fraction, ranked inputs within each date, weighted each date equally, and added delivery volume. Ridge, boosting and randomized tree regressors were tested with three sets of input features and three strengths for the estimated stock-specific deviation. The best of 27 scored 2,761/5,000 versus 2,762 always-up on tuning. Its price-only model used a quarter-strength deviation around the smoothed historical up rate. We committed the selection in `5cfc657` before scoring. Shrinkage left it effectively always bullish.
3. Both experiments used 5,000 earlier tuning cases each and refit every five forecast dates. Only completed outcomes ending strictly before a fold entered its 60-block training period. Test windows have 30 trailing closes. The second tuning period overlaps the first test. **Do not pool the two rounds or count tuning results as independent wins.** Different dates, sources and regimes mean the difference between headline scores cannot be attributed to the algorithm alone. No further candidates were selected against either final period.

[Tuning 1](tuning.json) · [Test 1](results.json) · [5,000 cases](../../public/research/caps.csv) · [Tuning 2](followup-tuning.json) · [Test 2](followup-results.json) · [5,000 later cases](../../public/research/followup.csv)

## Do institutional holdings help?

We refit the same selected configuration with different inputs for a paired comparison. The table shows passes out of 5,000. These comparisons were planned before scoring. They do not replace the selected model.

| Inputs | Round 1 | Round 2 |
|---|---:|---:|
| Price signals and size | 2,490 | 2,518 |
| Plus volume and context | 2,288 | 2,521 |
| Plus delayed foreign and domestic ownership | 2,241 | 2,523 |
| Change from adding ownership | −47 | +2 |
| 95% interval for ownership difference | −4.48 to +2.70 pp | −0.22 to +0.36 pp |
| Recent filing available | 4,631 | 4,836 |
| Consecutive pair available | 4,451 | 4,739 |

There is no consistent improvement. The ownership input uses foreign and domestic institutional percentages and their quarter-on-quarter changes, filing age and missingness indicators. An observation is eligible only after its broadcast day. We reject disclosures dated before the reported quarter ends and expire them after 180 days from quarter-end. The underlying wide file cannot reconstruct every historical revision. Reported categories and parser conventions can change over time. Delivery shares and signed volume are proxies for participation. Neither identifies an institution or establishes interference.

**Lenskart** had only three eligible mid-cap forecasts from 30 March 2026. One passed and two missed. **Aurionpro** appeared in the micro-cap records and was outside the main universe. A [separate probe](../../public/research/aurionpro.csv) using mid-cap reference features passed 20/50, identical to always-up. The model called up every time on both names. These examples do not support a stock-specific trading conclusion.

## Trading-cost sensitivity

Simulated cumulative returns. Reallocate equally on each forecast date. Enter at the next close on an up call, otherwise keep that slot in cash earning zero. Exit at +10 and deduct round-trip costs from the starting position. The comparator buys all 100 names on the same schedule. This is a nine-interval exposure after the one-close execution delay. These figures omit actual fills, taxes beyond modeled costs, liquidity constraints and any separate distributions.

| Round-trip cost | Round 1 model | Round 1 buy all | Round 2 model | Round 2 buy all |
|---|---:|---:|---:|---:|
| 0 bp | −2.61% | +22.15% | +15.42% | +15.49% |
| 20 bp | −7.10% | +10.55% | +4.46% | +4.52% |
| 50 bp | −13.47% | −4.85% | −10.10% | −10.06% |
| 100 bp | −23.17% | −25.97% | −30.06% | −30.04% |

Maximum window-end drawdown at 20 bp was 14.68% and 19.04% respectively. Intraperiod drawdown can be worse. Price adjustments vary across vendors. A post-run quality check found absolute single-session price moves above 25% during the outcome windows for ADANIENT in round 1 and RECLTD, ABFRL and TMPV in round 2. Corporate actions can distort these returns. Every flagged case remains in the headline scores. Omitting them only as a sensitivity check gives 2,240/4,999 and 2,518/4,997. These price simulations are unsuitable for claims about realized profit.

## Reproduce

Node 24 and the existing app dependencies suffice for viewing and auditing the published results with `npm test`. For retraining, use Python 3.12 and the pinned scientific stack. From the repository root on macOS or Linux run

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r research/caps/requirements.txt
python research/caps/test_protocol.py
python research/caps/train.py tune --rebuild
python research/caps/train.py score
python research/caps/followup.py tune --rebuild
python research/caps/followup.py score
python research/caps/audit.py
npm test
```

Downloads are limited to the pinned price and disclosure archives, approximately 345 MB. Input hashes are checked during preparation. The scripts write generated files in this checkout. The data cache under research/caps/cache is ignored. The chart paths contain 30 observed prices and the subsequent ten closes in CSV order. The 50 Aurionpro paths follow the main 5,000 in the second path file. The Python audit independently checks prices, disclosures and membership against source records. Node tests recompute hits and portfolio accounting. The web UI plays back recorded estimates without Python or a market API. The two research models require market-wide inputs, so neither replaces the single-stock analyzer.

## Sources and limitations

- [BhaktijPatil price history](https://github.com/BhaktijPatil/NSE-stock-market-historical-data/tree/1743aef9276dce33811185d34bb6d844fd713cb1) and [partha186 daily data](https://github.com/partha186/NSE_daily_data/tree/3195d5f1f936d21dbcdadef02dcefaa132999cda). The first uses the original historical calendar. The second uses archived Nifty 50 dates through 15 May 2026, omitting 11 May 2022 because constituent records were missing. This affects development only. Later records after the cutoff include malformed data and are excluded. No missing test outcomes were replaced.
- [NSE historical membership and shareholding tables](https://github.com/yurukatsu/nse-historical-membership/tree/6695e8468c42ed5222265a5078a53a298cec88f7), CC BY 4.0. Underlying source: NSE press releases / NSE Exchange circulars (publicly published), and NSE filings. Data were transformed into dated eligibility and lagged ownership features. See [attribution and license notices](../../public/research/NOTICE.txt).
- Nifty 100 and Nifty Midcap 150 are size proxies. Membership is reconstructed, corporate names may be backfilled and missing or delisted symbols create potential survivor bias. The fixed sampling rule excludes overlapping memberships and previously tested tickers. Lenskart has a reserved slot only after eligibility. The experiments are retrospective. A new version should be evaluated against fresh, timestamped forecasts before considering capital allocation.
