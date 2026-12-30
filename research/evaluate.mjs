import assert from "node:assert/strict";
import { predict, HISTORY } from "../app/model.ts";
const H = 10;
const mean = (rows, fn) =>
  rows.reduce((sum, r) => sum + fn(r), 0) / rows.length;
const total = (rows, fn) => rows.reduce((sum, r) => sum + Number(fn(r)), 0);
const call = (r) => r.up > 0.5;

export function checkPanel({ dates, prices }, periods) {
  assert.equal(dates.length, HISTORY + periods * H);
  for (const [i, d] of dates.entries()) {
    assert.equal(new Date(d).toISOString().slice(0, 10), d);
    if (i)
      assert(
        d > dates[i - 1] &&
          Date.parse(d) - Date.parse(dates[i - 1]) <= 7 * 86400000,
      );
  }
  for (const p of Object.values(prices)) {
    assert.equal(p.length, dates.length);
    assert(p.every((x) => x > 0 && Number.isFinite(x)));
  }
}

// Keep the scoring boundary explicit. The predictor cannot see the test block.
export function forecast(p, dates, t) {
  const result = predict(
    p.slice(t - HISTORY + 1, t + 1),
    H,
    dates.slice(t - HISTORY + 1, t + 1),
  );
  assert.equal(result.lastLabel, HISTORY - 2);
  assert.equal(result.count, HISTORY - 30 - H);
  const { mid, lo, hi, up } = result.path[H];
  assert(up > 0 && up < 1 && lo <= mid && mid <= hi);
  return {
    up,
    mid,
    lo,
    hi,
    prior: result.rate,
    vol: result.annualVol,
    ...result.votes,
  };
}

export function run(panel, periods) {
  checkPanel(panel, periods);
  const { dates, prices } = panel,
    rows = [];
  for (let t = HISTORY - 1; t + H < dates.length; t += H) {
    for (const [symbol, p] of Object.entries(prices)) {
      const estimate = forecast(p, dates, t);
      const actual = p[t + H],
        positive = actual > p[t];
      rows.push({
        symbol,
        origin: dates[t],
        end: dates[t + H],
        close: p[t],
        ...estimate,
        actual,
        positive,
        hit: estimate.up > 0.5 === positive,
        momentum: p[t] > p[t - H],
        entry: p[t + 1],
        entryDate: dates[t + 1],
      });
    }
  }
  assert.equal(
    new Set(rows.map((r) => r.symbol + r.origin)).size,
    periods * Object.keys(prices).length,
  );
  return rows;
}

export function summary(rows) {
  const hits = total(rows, (r) => r.hit),
    always = total(rows, (r) => r.positive);
  return {
    n: rows.length,
    hits,
    always,
    momentum: total(rows, (r) => r.momentum === r.positive),
    historical: total(rows, (r) => r.prior > 0.5 === r.positive),
    calledUp: total(rows, call),
    trueUp: total(rows, (r) => call(r) && r.positive),
    brier: mean(rows, (r) => (r.up - Number(r.positive)) ** 2),
    priorBrier: mean(rows, (r) => (r.prior - Number(r.positive)) ** 2),
    logLoss: mean(rows, (r) => -Math.log(r.positive ? r.up : 1 - r.up)),
    coverage: mean(rows, (r) => Number(r.actual >= r.lo && r.actual <= r.hi)),
    width: mean(rows, (r) => (r.hi - r.lo) / r.close),
    mape: mean(rows, (r) => Math.abs(r.mid / r.actual - 1)),
    flatMape: mean(rows, (r) => Math.abs(r.close / r.actual - 1)),
  };
}

function grouped(rows, key) {
  return Object.entries(Object.groupBy(rows, key)).map(([name, group]) => ({
    name,
    ...summary(group),
  }));
}

// Paired circular moving-block bootstrap. A date includes every security.
// Deterministic seed makes the diagnostic repeatable across reruns.
export function pairedInterval(blocks) {
  const differences = blocks.map((block) =>
    mean(block, (r) => Number(r.hit) - Number(r.positive)),
  );
  let seed = 1234567;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const samples = Array.from({ length: 5000 }, () => {
    let sum = 0;
    for (let i = 0; i < blocks.length; i += 5) {
      const start = Math.floor(random() * blocks.length);
      for (let j = 0; j < 5 && i + j < blocks.length; j++)
        sum += differences[(start + j) % blocks.length];
    }
    return sum / blocks.length;
  }).sort((a, b) => a - b);
  return [samples[124], samples[4874]];
}

export function stress(blocks, bps, all = false) {
  let wealth = 1,
    peak = 1,
    drawdown = 0,
    entries = 0;
  for (const block of blocks) {
    const change = mean(block, (r) => {
      if (!all && !call(r)) return 0;
      entries++;
      return r.actual / r.entry - 1 - bps / 10000;
    });
    wealth *= 1 + change;
    peak = Math.max(peak, wealth);
    drawdown = Math.min(drawdown, wealth / peak - 1);
  }
  return { entries, net: wealth - 1, drawdown };
}

export function report(rows) {
  const blocks = Object.values(Object.groupBy(rows, (r) => r.origin));
  const [low, high] = pairedInterval(blocks);
  return {
    start: rows[0].origin,
    finish: rows.at(-1).end,
    periods: blocks.length,
    overall: summary(rows),
    low,
    high,
    symbols: grouped(rows, (r) => r.symbol),
    years: grouped(rows, (r) => r.origin.slice(0, 4)),
    regimes: grouped(rows, (r) =>
      r.vol >= 0.3 ? "High volatility" : "Lower volatility",
    ),
    learners: ["ridge", "boosted", "neighbours"].map((name) => ({
      name,
      hits: total(rows, (r) => r[name] > 0.5 === r.positive),
      brier: mean(rows, (r) => (r[name] - Number(r.positive)) ** 2),
    })),
    calibration: Array.from({ length: 10 }, (_, i) =>
      rows.filter((r) => Math.floor(r.up * 10) === i),
    )
      .filter((g) => g.length)
      .map((g) => ({
        floor: Math.floor(g[0].up * 10) * 10,
        n: g.length,
        expected: mean(g, (r) => r.up),
        observed: mean(g, (r) => Number(r.positive)),
      })),
    costs: [0, 20, 50, 100].map((bps) => ({
      bps,
      model: stress(blocks, bps),
      always: stress(blocks, bps, true),
    })),
    buyHold: mean(
      blocks[0],
      (r) =>
        blocks.at(-1).find((x) => x.symbol === r.symbol).actual / r.close - 1,
    ),
  };
}
