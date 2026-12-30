import {
  boosted,
  neighbours,
  ridge,
  standardize,
  type Sample,
} from "./learners.ts";
export function studies(p: number[]) {
  let gain = 0,
    loss = 0;
  return p.map((v, i) => {
    const diff = v - (p[i - 1] ?? v);
    gain =
      (gain * (i <= 14 ? i - 1 : 13) + Math.max(diff, 0)) /
      Math.min(i || 1, 14);
    loss =
      (loss * (i <= 14 ? i - 1 : 13) + Math.max(-diff, 0)) /
      Math.min(i || 1, 14);
    const rsi = gain + loss ? (100 * gain) / (gain + loss) : 50;
    const w = p.slice(Math.max(0, i - 19), i + 1),
      avg = w.reduce((a, b) => a + b) / w.length;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - avg) ** 2, 0) / w.length);
    return { rsi, avg, high: avg + 2 * sd, low: avg - 2 * sd };
  });
}
export const CONTEXT = 30;
export const HISTORY = 1260;
export const HORIZONS = [1, 5, 10, 20];

// Compute from exactly 30 closes so even recursive indicators have a
// defined starting point. All features are invariant to price units.
export function features(prices: number[], i: number) {
  const w = prices.slice(i - CONTEXT + 1, i + 1);
  const ret = (lag: number) => Math.log(w[29] / w[29 - lag]);
  let gain = 0,
    loss = 0,
    sum = 0,
    squares = 0,
    recent = 0,
    travel = 0;
  for (let k = 1; k < w.length; k++) {
    const change = w[k] - w[k - 1],
      r = Math.log(w[k] / w[k - 1]);
    gain = (gain * Math.min(k - 1, 13) + Math.max(0, change)) / Math.min(k, 14);
    loss =
      (loss * Math.min(k - 1, 13) + Math.max(0, -change)) / Math.min(k, 14);
    sum += r;
    squares += r * r;
    travel += Math.abs(r);
    if (k >= 25) recent += r * r;
  }
  const vol = Math.sqrt(Math.max(0, (squares - (sum * sum) / 29) / 28));
  const band = w.slice(-20),
    mean = band.reduce((a, b) => a + b) / 20;
  const sd = Math.sqrt(band.reduce((a, v) => a + (v - mean) ** 2, 0) / 20);
  const high = Math.max(...w),
    low = Math.min(...w);
  return {
    vol,
    x: [
      ret(1),
      ret(5),
      ret(10),
      ret(20),
      ret(29),
      gain + loss ? gain / (gain + loss) : 0.5,
      sd ? (w[29] - mean) / sd : 0,
      sd / mean,
      vol,
      Math.sqrt(recent / 5),
      high === low ? 0.5 : (w[29] - low) / (high - low),
      travel ? ret(29) / travel : 0,
    ],
  };
}

export function predict(prices: number[], h: number, dates: string[] = []) {
  if (!HORIZONS.includes(h)) throw Error("Unsupported horizon");
  if (dates.length && dates.length !== prices.length)
    throw Error("Date/close mismatch");
  const p = prices.slice(-HISTORY),
    last = p.length - 1;
  if (
    p.length < CONTEXT + h + 40 ||
    p.some((x) => !Number.isFinite(x) || x <= 0)
  )
    throw Error("Invalid or insufficient prices");
  const days = dates.slice(-HISTORY).map(Date.parse);
  const gaps = new Int32Array(p.length);
  for (let i = 0; i < days.length; i++) {
    if (!Number.isFinite(days[i]) || (i && days[i] <= days[i - 1]))
      throw Error("Unordered or invalid dates");
    gaps[i] = i
      ? gaps[i - 1] + Number(days[i] - days[i - 1] > 7 * 86400000)
      : 0;
  }
  if (gaps[last] !== gaps[last - CONTEXT + 1])
    throw Error("Gap in latest context");
  const training: Sample[] = [];
  for (let i = CONTEXT - 1; i + h < last; i++) {
    if (gaps[i + h] !== gaps[i - CONTEXT + 1]) continue;
    training.push({
      index: i,
      x: features(p, i).x,
      y: Number(p[i + h] > p[i]),
    });
  }
  if (training.length < 40) throw Error("Insufficient continuous history");
  const current = features(p, last);
  const { rows, query } = standardize(training, current.x);
  const rate = rows.reduce((a, r) => a + r.y, 0) / rows.length;
  const prior = (rate * rows.length + 1) / (rows.length + 2);
  const { weights, probability } = neighbours(rows, query);
  const votes = {
    ridge: ridge(rows, query, prior),
    boosted: boosted(rows, query, prior),
    neighbours: probability,
  };
  // Shrink the equal-weight blend toward the base rate. No fitted thresholds.
  const up = 0.5 * prior + (votes.ridge + votes.boosted + votes.neighbours) / 6;
  // Match endpoint class mass to the vote while retaining the historical
  // distribution of paths within each class. Fall back to observed paths
  // only if a class has no examples (e.g. a completely flat series).
  if (rate > 0 && rate < 1) {
    rows.forEach((r, i) => {
      weights[i] *= r.y ? up / probability : (1 - up) / (1 - probability);
    });
  }
  const anchor = p[last];
  const path = Array.from({ length: h + 1 }, (_, step) => {
    if (!step) return { mid: anchor, lo: anchor, hi: anchor, up: 0 };
    const outcomes = rows
      .map(({ index }, i) => ({
        value: anchor * (p[index + step] / p[index]),
        weight: weights[i],
      }))
      .sort((a, b) => a.value - b.value);
    function quantile(q: number) {
      let mass = 0;
      for (const o of outcomes) {
        mass += o.weight;
        if (mass >= q) return o.value;
      }
      return outcomes[outcomes.length - 1].value;
    }
    return {
      mid: quantile(0.5),
      lo: quantile(0.1),
      hi: quantile(0.9),
      up:
        step === h
          ? up
          : outcomes.reduce((a, o) => a + (o.value > anchor ? o.weight : 0), 0),
    };
  });
  return {
    path,
    votes,
    rate,
    annualVol: current.vol * Math.sqrt(252),
    count: rows.length,
    lastLabel: prices.length - p.length + rows[rows.length - 1].index + h,
  };
}
export function pivots(p: number[]) {
  return p.flatMap((v, i) => {
    if (i < 3 || i >= p.length - 3) return [];
    const w = p.slice(i - 3, i + 4);
    if (w.filter((x) => x === v).length > 1) return [];
    return Math.max(...w) === v || Math.min(...w) === v
      ? [{ i, high: v === Math.max(...w) }]
      : [];
  });
}
