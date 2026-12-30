# Trendline

Use Node 24. Run `npm ci`, `npm test`, `npm run build` and `npm run dev`. Open port 3000. Enter a ticker such as RELIANCE or M&M and press Enter.

The Next.js server requests a single five-year daily chart per NSE ticker from query1.finance.yahoo.com with a one-hour cache. No API key is required. This unofficial endpoint may change or rate-limit requests. The chart uses INR closing prices, not dividend-adjusted total returns. The current date is omitted before 15:30 IST.

If the request fails, five example stocks use archived closes extracted from [QuickNSEDataFetcher](https://github.com/ShahAnuj2610/QuickNSEDataFetcher), using metadata.lastUpdateTime and priceInfo.close through 1 October 2025. Some sessions are missing. The chart spaces observations equally. Check source rights before redistribution or commercial use.

The forecast uses the 40 nearest historical states of the same ticker. See app/model.ts for the fixed feature scales. The shaded area spans order statistics 5 to 36 at each horizon. This is an exploratory comparison with overlapping matches, not a calibrated probability model. Tests check calculations and data handling. Predictive performance has not been validated out of sample.
