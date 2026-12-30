import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const load = (f) => readFileSync(f, "utf8").trim();
function cases(name) {
  const [header, ...rows] = load("public/research/" + name + ".csv").split(
    /\r?\n/,
  );
  const keys = header.split(",");
  return rows.map((line) => {
    const cols = line.split(",");
    assert.equal(cols.length, keys.length);
    return Object.fromEntries(keys.map((k, i) => [k, cols[i]]));
  });
}

function audit(rows, stats) {
  const wins = (key) =>
    rows.filter((r) => Number(r[key]) > 0.5 === +r.actual > +r.close).length;
  assert.equal(rows.length, stats.n);
  assert.equal(wins("probability"), stats.hits);
  assert.equal(rows.filter((r) => +r.actual > +r.close).length, stats.always);
  assert.equal(rows.filter((r) => +r.probability > 0.5).length, stats.calls);
  assert.equal(wins("ownershipP"), stats.ownership);
  assert.equal(wins("contextP"), stats.context);
  assert.equal(wins("priceP"), stats.price);
  assert.equal(rows.filter((r) => r.previous).length, stats.pairs);
}
for (const [file, prefix] of [
  ["caps", ""],
  ["followup", "followup-"],
]) {
  const report = JSON.parse(load("research/caps/" + prefix + "results.json"));
  const tuning = JSON.parse(load("research/caps/" + prefix + "tuning.json"));
  const rows = cases(file);
  const group = Object.groupBy(rows, (r) => r.origin);
  const { prices, calendar } = JSON.parse(
    load("public/research/" + file + "-paths.json"),
  );
  test(file + " · unbroken time split and 5,000 unique decisions", () => {
    assert.ok(tuning.finish < report.start);
    assert.deepEqual(report.winner, tuning.trials[0]);
    assert.ok(tuning.trials.every((r) => r.hits <= report.winner.hits));
    assert.equal(rows.length, 5000);
    assert.equal(Object.keys(group).length, 50);
    assert.equal(new Set(rows.map((r) => r.origin + r.symbol)).size, 5000);
    for (const [i, block] of Object.values(group).entries()) {
      for (const size of ["Large", "Mid"])
        assert.equal(block.filter((r) => r.size === size).length, 50);
      for (const r of block) {
        assert.equal(r.origin, calendar[i * 10 + 29]);
        assert.equal(r.end, calendar[i * 10 + 39]);
        assert.ok(
          r.trainThrough < r.origin &&
            r.filing < r.origin &&
            r.previous < r.origin,
        );
        assert.equal(
          r.hit,
          String(+r.actual > +r.close === +r.probability > 0.5).replace(
            /^./,
            (x) => x.toUpperCase(),
          ),
        );
      }
    }
    audit(rows, report.overall);
    for (const s of report.sizes)
      audit(
        rows.filter((r) => r.size === s.name),
        s,
      );
    if (prefix) {
      audit(
        rows.filter((r) => r.symbol === "LENSKART"),
        report.lenskart,
      );
      assert.equal(rows.filter((r) => r.symbol === "AURIONPRO").length, 0);
      audit(cases("aurionpro"), report.aurionpro);
    }
  });
  test(file + " · path and realized execution prices match scorecards", () => {
    const data = prefix ? [...rows, ...cases("aurionpro")] : rows;
    assert.equal(data.length, prices.length);
    for (const [i, r] of data.entries()) {
      const path = prices[i];
      assert.equal(path.length, 40);
      assert.ok(path.every((v) => Number.isFinite(v) && v > 0));
      for (const [day, key] of [
        [29, "close"],
        [30, "entry"],
        [39, "actual"],
      ])
        assert.ok(Math.abs(path[day] - Number(r[key])) < 0.000006);
    }
    for (const c of report.costs)
      for (const mode of ["always", "model"]) {
        let capital = 1000,
          peak = capital,
          dd = 0;
        for (const block of Object.values(group)) {
          const amount = capital / block.length;
          for (const r of block)
            if (mode === "always" || +r.probability > 0.5)
              capital +=
                amount * ((r.actual - r.entry) / r.entry - c.bps / 10000);
          peak = Math.max(peak, capital);
          dd = Math.min(dd, (capital - peak) / peak);
        }
        assert.ok(Math.abs(capital / 1000 - 1 - c[mode].net) < 1e-10);
        assert.ok(Math.abs(dd - c[mode].drawdown) < 1e-10);
      }
  });
}
