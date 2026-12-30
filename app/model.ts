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
    const features = [
      (rsi - 50) / 15,
      (v - avg) / (sd || 1),
      (v / (p[i - 5] || v) - 1) * 40,
      (v / (p[i - 20] || v) - 1) * 20,
      (sd / avg) * 50,
    ];
    return { rsi, avg, high: avg + 2 * sd, low: avg - 2 * sd, features };
  });
}
export function predict(p: number[], h: number, dates: string[] = []) {
  const indicators = studies(p),
    last = p.length - 1,
    features = indicators[last].features;
  const matches = indicators
    .map(({ features: f }, i) => ({
      i,
      d: f.reduce((a, x, k) => a + (x - features[k]) ** 2, 0),
    }))
    .filter(
      ({ i }) =>
        i >= 30 &&
        i + h < last &&
        !dates
          .slice(i - 20, i + h + 1)
          .some(
            (d, j) =>
              j > 0 &&
              Date.parse(d) - Date.parse(dates[i - 21 + j]) > 7 * 86400000,
          ),
    )
    .sort((a, b) => a.d - b.d)
    .slice(0, 40);
  if (matches.length < 40) throw Error("Insufficient continuous history");
  const path = Array.from({ length: h + 1 }, (_, j) => {
    const values = matches
      .map(({ i }) => (p[i + j] / p[i]) * p[last])
      .sort((a, b) => a - b);
    return {
      mid: (values[19] + values[20]) / 2,
      lo: values[4],
      hi: values[35],
      up: values.filter((x) => x > p[last]).length / 40,
    };
  });
  return { path, indicators };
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
