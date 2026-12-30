# Size and ownership study · locked design

Target **3,500 correct calls out of 5,000**. A pass uses the previous task's definition, a strictly higher tenth subsequent close when P(up) exceeds 0.50 and a lower or equal close otherwise. Every case counts. No abstentions, threshold search, short horizons, retrospective ticker selection or replacement of misses.

## Population and data

The as-of size proxies are the reconstructed Nifty 100 (large) and Nifty Midcap 150 (mid). At each origin require valid_from ≤ date < valid_to or an open interval. Drop ambiguous multiple memberships, the 11 previously benchmarked tickers, and names without 30 consecutive positive closes and positive volumes on the existing NSE study calendar. Keep the first 50 per size by ascending SHA-256 of trendline-cap-v2|YYYY-MM-DD|SYMBOL. This determines membership without any forward label. Fit on all eligible historical rows with completed outcomes. Fail on incomplete test outcomes. Membership, quoted prices and institutional filings are pinned by prepare.py. There is no claim of complete point-in-time coverage.

Use every tenth close counting backward from 31 Oct 2023, starting in Dec 2016. The last 50 forecast dates (22 Oct 2021 through the final October 2023 outcome) are the final 5,000. The earlier 50 tuning dates score 5,000 separate calls between 3 Oct 2019 and 7 Oct 2021. There is a ten-session gap before the final set begins. Test dates are shared, so 5,000 cases are not 5,000 independent observations. These stocks are distinct from the previous study but the calendar overlaps it.

## Tuning and stopping

Run three feature rounds, each with six fixed model configurations and an equal probability blend of those six. Price technicals first, then relative strength, market context and volume, then the same features plus lagged institutional ownership. Fit L2 logistic regression at C 0.001 and 0.1, histogram gradient boosting with 5 and 15 leaves, and extremely randomized trees with minimum leaf sizes 40 and 160. Rank by tuning hits, then lower Brier loss, then configuration name. Keep the winning model family, parameter setting and feature set. Stop at the end of these 21 trials. If the 70% target is missed, do not keep fitting to the same historical outcomes. No further tuning on the final 5,000.

Re-fit every five origins. Use only the last 60 eligible ten-session blocks with labels ending strictly before the first prediction date of each fold. Previously resolved windows can enter future folds. Standardize only in-sample for logistic regression. Compare the chosen configuration across the same three feature sets on identical held-out cases. Also compare always-up, past training majority and previous ten-close direction. Report all results even on a miss.

FII and DII percentages are delayed ownership snapshots, not transaction flows or proof of manipulation. Use only quarters with broadcast date strictly earlier than origin and period end no later than broadcast. Use the most recent available quarter no older than 180 days, and changes only for consecutive quarters known then. Zero-fill missing values with explicit availability flags. No backward fill.

Report the accuracy gap vs always-up and the contribution of disclosures with paired five-date circular block bootstraps, resampling all names together. Evaluate hypothetical equal-weight long/cash positions from the next close through +10 against entering every window under the same 0, 20, 50 and 100 bp round-trip costs. Show results by size, year, and disclosure coverage. The model is a research challenger. Do not replace the single-ticker chart with a panel model that requires unavailable live context.
