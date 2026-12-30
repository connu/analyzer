import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHistory, recentCase } from "../app/history.ts";
import { dailyRows } from "../app/quotes.ts";
import { forecast } from "../research/evaluate.mjs";
import panel from "../public/research/nse.json" with { type: "json" };
const p = panel.prices.TECHM;
const rows = panel.dates.map((day, i) => [day, p[i]]);
const header = "Date,Close\n",
  data = rows.slice(-150).toReversed().join("\n");
test("local imports sort without interpolation and reject bad data", () => {
  assert.deepEqual(parseHistory(header + data), rows.slice(-150));
  assert.throws(() => parseHistory(header + data + "\n" + rows.at(-1)));
  assert.throws(() => parseHistory(header + data + "\n2024-02-30,200"));
  assert.throws(() => parseHistory(header + data + "\n2024-02-29,NaN"));
  assert.throws(() => parseHistory(header + "2024-01-01,122"));
});
test("exploratory scoring agrees with locked predictor and rejects broken windows", () => {
  const t = 1749;
  const score = forecast(p, panel.dates, t);
  const r = recentCase(rows, 10, t);
  assert.equal(r.up, score.up);
  assert.equal(r.actual, p[t + 10]);
  assert.equal(r.mid, score.mid);
  assert.equal(recentCase(rows.toSpliced(t + 2, 12), 10, t), null);
});
test("before NSE close retain yesterday, after close allow today", () => {
  const data = {
    timestamp: ["2025-01-06", "2025-01-07", "2025-01-08", "2025-01-09"].map(
      (d) => Date.parse(d) / 1000,
    ),
    meta: { symbol: "TECHM.NS", currency: "INR" },
    indicators: {
      quote: [{ close: [null, 99, 100, 101], volume: [32, 0, 10, 70] }],
    },
  };
  assert.deepEqual(dailyRows(data, "TECHM", Date.parse("2025-01-09T09:59Z")), [
    ["2025-01-08", 100],
  ]);
  assert.equal(
    dailyRows(data, "TECHM", Date.parse("2025-01-09T10:00Z")).length,
    2,
  );
  assert.throws(() => dailyRows(data, "INFY"));
});
