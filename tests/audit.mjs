// Independent accounting from published case files. No model or runner imports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-10, actual + " vs " + expected);
for (const [name, names, count] of [
  ["primary", 5, 1000],
  ["later", 10, 500],
]) {
  test(name + " CSV scores, return windows and cost arithmetic", () => {
    const report = JSON.parse(
      readFileSync("research/" + name + "-summary.json"),
    );
    const [header, ...lines] = readFileSync(
      "public/research/" + name + ".csv",
      "utf8",
    )
      .trim()
      .split(/\r?\n/);
    const keys = header.split(",");
    const rows = lines.map((line) => {
      const values = line.split(",");
      assert.equal(values.length, keys.length);
      return Object.fromEntries(keys.map((key, i) => [key, values[i]]));
    });
    assert.equal(rows.length, count);
    const last = new Map();
    let hits = 0,
      up = 0,
      always = 0,
      covered = 0,
      brier = 0,
      momentum = 0;
    for (const r of rows) {
      assert.ok(r.origin < r.entryDate && r.entryDate < r.end);
      const previous = last.get(r.symbol);
      if (previous) {
        assert.equal(previous.end, r.origin);
        assert.equal(previous.actual, r.close);
        assert.equal(previous.positive, r.momentum);
      }
      last.set(r.symbol, r);
      const actual = Number(r.actual) > Number(r.close);
      const call = Number(r.up) > 0.5;
      assert.equal(r.positive, String(actual));
      assert.equal(r.hit, String(call === actual));
      hits += Number(actual === call);
      momentum += Number(r.momentum === r.positive);
      up += Number(call);
      always += Number(actual);
      covered += Number(+r.lo <= +r.actual && +r.actual <= +r.hi);
      brier += (Number(actual) - Number(r.up)) ** 2;
    }
    assert.equal(last.size, names);
    const s = report.overall;
    assert.deepEqual(
      [hits, always, up, momentum],
      [s.hits, s.always, s.calledUp, s.momentum],
    );
    near(brier / count, s.brier);
    near(covered / count, s.coverage);
    for (const cost of report.costs) {
      for (const strategy of ["always", "model"]) {
        let capital = 100,
          peak = 100,
          loss = 0;
        for (let i = 0; i < rows.length; i += names) {
          let gains = 0;
          for (const r of rows.slice(i, i + names)) {
            assert.equal(r.origin, rows[i].origin);
            if (strategy === "model" && Number(r.up) <= 0.5) continue;
            const amount = capital / names;
            gains +=
              (amount / Number(r.entry)) *
                (Number(r.actual) - Number(r.entry)) -
              (amount * cost.bps) / 10000;
          }
          capital += gains;
          peak = Math.max(peak, capital);
          loss = Math.max(loss, (peak - capital) / peak);
        }
        near(capital / 100 - 1, cost[strategy].net);
        near(-loss, cost[strategy].drawdown);
      }
    }
    if (name === "primary") {
      const raw = readFileSync("public/research/nse.json");
      assert.equal(
        createHash("sha256").update(raw).digest("hex"),
        report.inputSHA256,
      );
      const { dates, prices } = JSON.parse(raw);
      for (const r of rows) {
        const i = dates.indexOf(r.origin);
        assert.equal(r.end, dates[i + 10]);
        assert.equal(r.entryDate, dates[i + 1]);
        assert.equal(Number(r.entry), prices[r.symbol][i + 1]);
        assert.equal(Number(r.close), prices[r.symbol][i]);
        assert.equal(Number(r.actual), prices[r.symbol][i + 10]);
      }
    }
  });
}
