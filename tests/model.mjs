import { test } from "node:test";
import assert from "node:assert/strict";
import { studies, predict, pivots } from "../app/model.ts";
import archive from "../app/archive.json" with { type: "json" };
const rising = Array.from({ length: 180 }, (_, i) => 100 + i);
test("Wilder RSI handles rising, falling and flat markets", () => {
  for (const [a, v] of [
    [rising, 100],
    [rising.toReversed(), 0],
    [rising.map(() => 1), 50],
  ])
    assert.equal(studies(a).at(-1).rsi, v);
});
test("Bollinger envelope uses 20 prices and two population deviations", () => {
  const { avg, high, low } = studies(rising).at(-1);
  assert.equal(avg, 269.5);
  assert.equal(high, avg + 2 * Math.sqrt(33.25));
  assert.equal(low, avg - 2 * Math.sqrt(33.25));
});
test("swing requires three subsequent observations", () => {
  assert.deepEqual(pivots([1, 2, 3, 4, 3, 2]), []);
  assert.deepEqual(pivots([1, 2, 3, 4, 3, 2, 1]), [{ i: 3, high: true }]);
});
test("outcomes use completed matches only", () => {
  const up = predict([...rising, 1], 10);
  assert.equal(up.rate, 1);
  assert.ok(up.path[10].up > 0.95 && up.path[10].up < 1);
  const down = predict(rising.toReversed(), 10);
  assert.equal(down.rate, 0);
  assert.ok(down.path[10].up < 0.05 && down.path[10].up > 0);
});
test("every sample supports all horizons with ordered bands and anchored paths", () => {
  for (const rows of Object.values(archive))
    for (const h of [1, 5, 10, 20]) {
      const { path } = predict(
        rows.map((r) => r[1]),
        h,
        rows.map((r) => r[0]),
      );
      assert.equal(path.length, h + 1);
      assert.equal(path[0].mid, rows.at(-1)[1]);
      for (const { lo, hi, mid, up } of path)
        assert.ok(lo <= mid && mid <= hi && up >= 0 && up <= 1);
    }
});
