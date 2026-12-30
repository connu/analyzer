# Do the technical signals beat simple rules?

**No demonstrated advantage.** The model passed 513 of 1,000 ten-close forecasts and missed 487. Always predicting up got 30 more right. The median forecast price was also less accurate than carrying forward the last close. I would keep this version in research use.

The [scoring protocol](PROTOCOL.md) was committed in `5751037` and the predictor and evaluation code in `756ada3` before scoring. The two samples below were evaluated separately with the same frozen estimator. No parameter search or selection of winning tickers followed the results.

| Measure | Primary | Later sample |
|---|---:|---:|
| Forecast dates through final outcome | 21 Sep 2015 – 31 Oct 2023 | 20 Dec 2023 – 31 Dec 2025 |
| Stocks × non-overlapping periods | 5 × 200 | 10 × 50 |
| Correct direction | **513/1,000 (51.3%)** | **280/500 (56.0%)** |
| Always up | 543 (54.3%) | 279 (55.8%) |
| Repeat last 10-close direction | 525 (52.5%) | 236 (47.2%) |
| Majority direction in training | 520 (52.0%) | 279 (55.8%) |
| Accuracy difference vs always up | −3.0 pp | +0.2 pp |
| Approximate 95% paired bootstrap interval | −5.5 to −0.6 pp | 0.0 to +0.6 pp |
| Brier loss, lower is better | 0.2533 | 0.2488 |
| Training-rate Brier loss | 0.2521 | 0.2484 |
| Constant 50% Brier loss | 0.2500 | 0.2500 |
| Median price MAPE | 4.86% | 3.55% |
| Unchanged price MAPE | 4.78% | 3.48% |
| Coverage of nominal 80% interval | 80.5% | 83.8% |
| Mean interval width / origin price | 15.66% | 12.58% |

**The main failure is the down call.** Of 852 up calls, 454 were correct. Of 148 down/flat calls, only 59 were right. The later model called up in 499 of 500 cases. A single correct down call explains its entire one-hit lead. In the primary sample, 64 calls had estimated up probabilities between 60% and 70%. Their mean estimate was 61.4%, but only 33 of 64 (51.6%) actually rose. Confidence in the displayed percentage does not justify sizing trades.

## Where it struggled

| Primary slice | Correct | Always up |
|---|---:|---:|
| AXISBANK | 105/200 | 104/200 |
| FEDERALBNK | 105/200 | 109/200 |
| ICICIBANK | 99/200 | 107/200 |
| TATASTEEL | 109/200 | 123/200 |
| TECHM | 95/200 | 100/200 |
| High volatility | 263/491 | 286/491 |
| Lower volatility | 250/509 | 257/509 |

High volatility means trailing daily log-return standard deviation times √252 at least 30%. In 2020, the model got 85/130 right against 81/130 for always-up. In 2022 it scored 65/125 against 70/125. These are descriptive slices. No segment was chosen as a trading rule. Individually, logistic regression got 532 right, boosted trees 493 and nearest neighbours 488. None beat always-up on the primary period.

## Transaction cost stress

These are hypothetical cumulative returns over the full periods, without leverage. Start each interval with equal capital per name. On an up call, enter at the next close and exit at close +10. Otherwise hold cash earning zero. The comparator always enters on that same delayed schedule. Charge the specified round-trip cost on initial position value. One basis point is 0.01%. Reset weights and compound each window's portfolio return.

| Cost per round trip | Primary model | Primary always enter | Later model | Later always enter |
|---|---:|---:|---:|---:|
| 0 bp | +304.7% | +417.4% | +20.3% | +20.5% |
| 20 bp | +188.4% | +247.7% | +8.9% | +9.0% |
| 50 bp | +73.2% | +91.3% | −6.2% | −6.2% |
| 100 bp | −26.1% | −29.7% | −27.0% | −27.0% |

At 20 bp the primary model's maximum drawdown at window ends was 28.0%. Losses between endpoints can be larger. Continuous equal-initial-weight buy and hold returned 248.2% and 20.6% before costs for the respective samples. The model spent less time invested. This comparison does not isolate risk-adjusted alpha. Actual fees, taxes, spreads, slippage, liquidity constraints and timing can differ materially.

## What was fitted

At forecast close t, slice 1,260 observed closes through t. Form 1,220 overlapping training examples per stock, each with exactly 30 closes and a ten-step binary label ending strictly before t. Standardize with training statistics only and clip at four standard deviations. The query uses the most recent 30 closes. Refit for every origin. No subsequent prices enter the features, fitting or threshold. A completed test outcome can enter training on later dates once it is historical.

The 12 features are five log returns (1, 5, 10, 20 and 29 intervals), Wilder RSI fraction initialized within the 30-close context, 20-close Bollinger z-score and relative dispersion, realized volatility, short-horizon root mean square return, location in the recent range and signed trend efficiency. The chart's RSI uses all available history for smoothing. Display-only Dow swing markers play no role in prediction.

- **Ridge logistic regression** uses a 0.15 L2 penalty, unpenalized intercept and 40 gradient steps.
- **Histogram gradient boosting** uses 16 depth-two trees with regularized Newton leaf values and a learning rate of 0.08.
- **Nearest neighbours** use inverse one-plus-distance weights on 64 neighbours mixed with 25% unconditional history.

Average the three probabilities, then shrink halfway toward the Laplace-smoothed training up rate. A pass requires the realized direction to match the unrounded forecast above 0.50 for up, otherwise down/flat. Every prediction counts. The price path uses historical trajectories rebased to the origin, with neighbour weights adjusted to match the final probability by direction when both classes exist. The dotted line and fan are pointwise weighted quantiles (50th and 10th–90th). They are neither price guarantees nor a simultaneous band for all ten steps.

## Evidence and limits

[Primary cases](../public/research/primary.csv) · [Later cases](../public/research/later.csv) · [Primary statistics](primary-summary.json) · [Later statistics](later-summary.json) · [Run instructions](../README.md)

The primary input uses the [archived NSE CSVs](https://github.com/BhaktijPatil/NSE-stock-market-historical-data/tree/1743aef9276dce33811185d34bb6d844fd713cb1) with zero-volume placeholders removed. The later input uses Close from the [Nifty 50 workbook](https://github.com/mahendramahtorock/nifty50-investment-dashboard/tree/26b94635bc1e36aeeb404113ba90f05a5b42faf0), also excluding zero volume. Both were pinned and checked for calendar alignment. Price adjustment conventions can differ between snapshots and the daily Yahoo chart. Historical data may be revised. A close is an observed session in each source. Exchange calendars were not independently certified.

The stocks are surviving names and the primary set includes three banks. The later period overlaps neither the primary scoring dates nor the same exact universe, but does reuse four symbols and some training history. The observations share market shocks. We resample the paired hit difference in circular moving blocks of five consecutive dates, keeping all stocks together, with 5,000 seeded draws. This diagnostic interval does not cover selection bias, future regime shifts or other horizons. Replaying the same test after tuning would contaminate the evidence. A new candidate needs a separately frozen, untouched sample and timestamped paper forecasts before any capital decision.

## Reading applied to the design

- Zhang, Lipton, Li and Smola, *Dive into Deep Learning*, [Working with Sequences](https://github.com/d2l-ai/d2l-en/blob/23d7a5aecceee57d1292c56e90cce307f183bb0a/chapter_recurrent-neural-networks/sequence.md) and [Weight Decay](https://github.com/d2l-ai/d2l-en/blob/23d7a5aecceee57d1292c56e90cce307f183bb0a/chapter_linear-regression/weight-decay.md). Preserve time order and penalize excessive parameter size. Fit the requested horizon directly to avoid feeding estimated closes back into the next prediction.
- Christoph Molnar, *Interpretable Machine Learning*, [Logistic Regression](https://github.com/christophM/interpretable-ml-book/blob/8f470c85e5ed4ebd69de74425cb9832f1bdc25eb/manuscript/logistic.qmd) and [Decision Tree](https://github.com/christophM/interpretable-ml-book/blob/8f470c85e5ed4ebd69de74425cb9832f1bdc25eb/manuscript/tree.qmd). Separate probabilistic estimation from classification and constrain the depth of individual trees. The dashboard exposes each model's estimate so disagreement is visible.

These references inform implementation choices. They do not validate this strategy or its particular parameters.
