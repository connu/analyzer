// Each learner is fitted afresh to one symbol and one horizon. These routines
// never receive dates, prices, or any features from a subsequent origin.
export type Sample = { x: number[]; y: number; index: number };
const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));
const logit = (p: number) => Math.log(p / (1 - p));
const dot = (x: number[], weights: number[]) => {
  let sum = 0;
  for (let j = 0; j < x.length; j++) sum += x[j] * weights[j];
  return sum;
};

// Compute scales from the training set alone. Bound the leverage of shocks.
export function standardize(rows: Sample[], query: number[]) {
  const mean = query.map(() => 0),
    variance = [...mean];
  for (const { x } of rows) {
    for (let j = 0; j < x.length; j++) mean[j] += x[j] / rows.length;
  }
  for (const { x } of rows) {
    for (let j = 0; j < x.length; j++)
      variance[j] += (x[j] - mean[j]) ** 2 / rows.length;
  }
  const sd = variance.map((v) => Math.sqrt(v));
  const scale = (x: number[]) =>
    x.map((v, j) =>
      sd[j] < 1e-8 ? 0 : Math.max(-4, Math.min(4, (v - mean[j]) / sd[j])),
    );
  return {
    rows: rows.map((row) => ({ ...row, x: scale(row.x) })),
    query: scale(query),
  };
}

export function ridge(rows: Sample[], query: number[], prior: number) {
  // Batch gradient descent on mean binary cross entropy + 0.15/2 * ||w||².
  const w = query.map(() => 0),
    g = [...w];
  let b = logit(prior);
  for (let step = 0; step < 40; step++) {
    let error = 0;
    g.fill(0);
    for (const { x, y } of rows) {
      const e = y - sigmoid(b + dot(x, w));
      error += e;
      for (let j = 0; j < w.length; j++) g[j] += x[j] * e;
    }
    b += (0.25 * error) / rows.length;
    for (let j = 0; j < w.length; j++)
      w[j] += 0.25 * (g[j] / rows.length - 0.15 * w[j]);
  }
  return sigmoid(b + dot(query, w));
}

// Histogram gradient boosting for binary log loss. Each leaf uses a
// regularized Newton update and the query traverses the same splits.
export function boosted(rows: Sample[], query: number[], prior: number) {
  const bins = 12;
  const bin = (x: number) =>
    Math.max(0, Math.min(bins - 1, Math.floor(x * 2 + bins / 2)));
  const data = rows.map((r) => r.x.map(bin)),
    target = query.map(bin);
  const scores = new Float64Array(rows.length).fill(logit(prior));
  const grad = new Float64Array(rows.length),
    curv = new Float64Array(rows.length);
  const all = rows.map((_, i) => i);
  const minLeaf = Math.max(12, Math.ceil(rows.length * 0.06));
  const penalty = 8;
  function fit(ids: number[], depth: number): number {
    let g = 0,
      h = 0;
    for (const i of ids) {
      g += grad[i];
      h += curv[i];
    }
    let gain = 0,
      feature = -1,
      cut = -1;
    if (depth < 2 && ids.length >= 2 * minLeaf) {
      const count = new Int32Array(bins),
        gs = new Float64Array(bins),
        hs = new Float64Array(bins);
      for (let j = 0; j < target.length; j++) {
        count.fill(0);
        gs.fill(0);
        hs.fill(0);
        for (const i of ids) {
          const k = data[i][j];
          count[k]++;
          gs[k] += grad[i];
          hs[k] += curv[i];
        }
        let n = 0,
          leftG = 0,
          leftH = 0;
        for (let k = 0; k < bins - 1; k++) {
          n += count[k];
          leftG += gs[k];
          leftH += hs[k];
          if (n < minLeaf || ids.length - n < minLeaf) continue;
          const improvement =
            leftG ** 2 / (leftH + penalty) +
            (g - leftG) ** 2 / (h - leftH + penalty) -
            g ** 2 / (h + penalty);
          if (improvement > gain) {
            gain = improvement;
            feature = j;
            cut = k;
          }
        }
      }
    }
    if (feature < 0) {
      const delta = (0.08 * g) / (h + penalty);
      for (const i of ids) scores[i] += delta;
      return delta;
    }
    const left: number[] = [],
      right: number[] = [];
    for (const i of ids) (data[i][feature] <= cut ? left : right).push(i);
    const a = fit(left, depth + 1),
      b = fit(right, depth + 1);
    return target[feature] <= cut ? a : b;
  }
  let prediction = logit(prior);
  for (let round = 0; round < 16; round++) {
    for (let i = 0; i < rows.length; i++) {
      const p = sigmoid(scores[i]);
      grad[i] = rows[i].y - p;
      curv[i] = p * (1 - p);
    }
    prediction += fit(all, 0);
  }
  return sigmoid(prediction);
}

export function neighbours(rows: Sample[], query: number[]) {
  const ranked = rows
    .map(({ x }, i) => ({
      i,
      d: Math.sqrt(x.reduce((acc, v, j) => acc + (v - query[j]) ** 2, 0)),
    }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 64);
  const total = ranked.reduce((a, { d }) => a + 1 / (1 + d), 0);
  // Retain unconditional tail outcomes even when all neighbours agree.
  const weights = new Float64Array(rows.length).fill(0.25 / rows.length);
  for (const { i, d } of ranked) weights[i] += 0.75 / (1 + d) / total;
  return {
    weights,
    probability: rows.reduce((a, r, i) => a + r.y * weights[i], 0),
  };
}
