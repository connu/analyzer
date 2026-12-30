# Trendline · NSE research dashboard

**New study** · [Mid- and large-cap results](research/caps/README.md) · [Open the local replay](http://localhost:3000/backtest/caps). Two separate 5,000-case tests missed the 70% target. The later model scored 50.36% versus 50.38% for always-up.

Next.js and TypeScript. Compare probabilistic stock forecasts with realized prices. The main ten-close experiment got **513/1,000 directions right**, versus **543/1,000** from always predicting up. Treat this as a research tool. These tests provide no basis to risk capital on the signals.

[Read the findings](research/REPORT.md) · [Frozen protocol](research/PROTOCOL.md) · [All 1,000 cases](public/research/primary.csv) · [Later 500 cases](public/research/later.csv)

## Run locally

Use Node.js 24 with npm. From the repository root run

```sh
npm ci
npm test
npm run dev
```

Open [the analyzer](http://localhost:3000) or [the backtest](http://localhost:3000/backtest) on your own computer. To serve an optimized build, stop the development server and run `npm run build` followed by `npm start`.

- Enter the NSE symbol, e.g. RELIANCE or M&M. The server requests one five-year daily Yahoo Finance chart per ticker. The request has a one-hour cache and uses no API key. This unofficial provider can deny requests, serve stale data or change its format. Check the source and last date before using any chart. The daily cutoff assumes a normal 15:30 IST close, and may differ on special sessions.
- When Yahoo fails, the five preset tickers can display a **historical sample** from [QuickNSEDataFetcher](https://github.com/ShahAnuj2610/QuickNSEDataFetcher) using metadata.lastUpdateTime and priceInfo.close through 1 October 2025. Sessions are missing in this demo data. The scored study uses a separate, longer panel.
- **Import CSV** accepts a single stock with two columns, `Date,Close`, and 130–10,000 daily rows such as `2025-03-03,1175.40`. Use split-adjusted INR closes. Remove thousands separators, duplicate dates, placeholders and partial sessions. Files are processed in memory in your browser. Importing does not upload prices or persist them after a reload.
- Forecasts support 1, 5, 10 and 20 observed closes. Open **Model estimates** for the individual models. Indicator switches affect the display only. Dow swings mark confirmed peaks/troughs with a three-close delay. They are an interpretation of one Dow Theory principle, without cross-index confirmation.
- **Run local test** scores up to 30 recent non-overlapping windows on that series and horizon. It requires at least 100 prior closes and skips windows with long gaps or insufficient continuous training data. These small exploratory samples differ from the locked ten-close study.
- **Backtest** replays any of the 1,000 primary predictions. Choose a ticker and forecast date. Hide the outcome and then reveal the next ten closes. Compare direction, probability quality and cost assumptions. Both runs have downloadable CSV ledgers.

## Reproduce the study

The pinned primary input is included. These commands rebuild the output in memory and compare it with the checked-in summaries and CSVs.

```sh
npm run backtest -- --verify
```

The extra sample uses a separate workbook. Run the following with Python 3.10+ and Internet access to raw.githubusercontent.com. Python uses only the standard library.

```sh
python3 research/data.py --later
npm run backtest:later -- --verify
```

To reconstruct the primary panel from the five upstream CSVs run `python3 research/data.py`. The importer verifies pinned SHA-256 digests and requires aligned trading dates. Omit `--verify` from a backtest command to regenerate its files. Byte-for-byte verification was tested on Linux with Node 24.22.3. Different floating-point libraries or line-ending conversions may change file hashes. Keep published benchmark inputs and outputs unchanged when developing a new experiment.

See the [data notice](public/research/NOTICE.txt) and [upstream license](public/research/ARCHIVE-LICENSE.txt). Verify exchange and vendor data rights before redistribution or commercial use.
