import { test } from "node:test";
import assert from "node:assert/strict";
import { features, predict, HISTORY } from "../app/model.ts";
import { boosted, neighbours, ridge, standardize } from "../app/learners.ts";
import {
  forecast,
  checkPanel,
  stress,
  pairedInterval,
  summary,
} from "../research/evaluate.mjs";
import panel from "../public/research/nse.json" with { type: "json" };
const {
  dates,
  prices: { AXISBANK: p },
} = panel;
test("calendar integrity and exact dataset size", () => {
  checkPanel(panel, 200);
  assert.equal(Object.keys(panel.prices).length, 5);
  assert.throws(() => checkPanel({ ...panel, dates: dates.toReversed() }, 200));
});
test("30-close feature cutoff and unit invariance", () => {
  const a = features(p, 500).x;
  const b = features(
    p.slice(471, 501).map((v) => v * 5),
    29,
  ).x;
  assert.equal(a.length, 12);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9));
});
test("future corruption cannot change any forecast, and 1,260-price cutoff is strict", () => {
  const origin = 2000;
  const expected = forecast(p, dates, origin);
  const changed = p.map((v, i) =>
    i > origin || i <= origin - HISTORY ? NaN : v,
  );
  assert.deepEqual(forecast(changed, dates, origin), expected);
  assert.deepEqual(
    predict(changed.slice(0, origin + 1), 10, dates.slice(0, origin + 1))
      .path[10].up,
    expected.up,
  );
});
test("scaling excludes the query, learners detect a separable signal", () => {
  const data = Array.from({ length: 200 }, (_, index) => ({
    x: [index % 2, 1],
    y: index % 2,
    index,
  }));
  const { rows, query } = standardize(data, [1, 1]);
  assert.deepEqual(rows, standardize(data, [100, 100]).rows);
  assert.equal(query[1], 0);
  assert.ok(boosted(rows, query, 0.5) > 0.7);
  assert.ok(ridge(rows, query, 0.5) > 0.7);
  const { weights, probability } = neighbours(rows, query);
  assert.ok(Math.abs(weights.reduce((a, b) => a + b) - 1) < 1e-10);
  assert.ok(probability > 0.7);
});
test("malformed, duplicate or stale context fails closed", () => {
  for (const x of [0, -2, NaN, Infinity])
    assert.throws(() => predict([...p, x], 10));
  assert.throws(() => predict(p, 10, dates.with(-1, dates.at(-2))));
  assert.throws(() => predict(p, 10, dates.with(-1, "2030-01-01")));
  assert.throws(() => predict(p, 10, dates.slice(1)));
  assert.throws(() => predict(p, 3));
  const flat = predict(Array(180).fill(5), 10);
  assert.ok(
    flat.path.every((d) => d.lo === 5 && d.hi === 5 && Number.isFinite(d.up)),
  );
});
test("drawdown, net costs and cash weights use next-close execution", () => {
  const a = { up: 0.8, entry: 100, actual: 110 },
    b = { up: 0.2, entry: 100, actual: 10 };
  const r = stress(
    [
      [a, b],
      [{ ...a, actual: 80 }, b],
    ],
    50,
  );
  assert.equal(r.entries, 2);
  assert.ok(Math.abs(r.net - (1.0475 * 0.8975 - 1)) < 1e-10);
  assert.ok(Math.abs(r.drawdown + 0.1025) < 1e-10);
});
test("paired uncertainty clusters stocks, exact ties down/flat", () => {
  const row = {
    hit: true,
    up: 0.5,
    positive: false,
    prior: 0.5,
    momentum: false,
    close: 5,
    actual: 5,
    hi: 6,
    lo: 4,
    mid: 5,
  };
  assert.deepEqual(pairedInterval([[row, { ...row, hit: false }]]), [0.5, 0.5]);
  const stats = summary([row]);
  assert.equal(stats.calledUp, 0);
  assert.equal(stats.coverage, 1);
  assert.equal(stats.brier, 0.25);
});
