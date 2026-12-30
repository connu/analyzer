import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { run, report } from "./evaluate.mjs";
const later = process.argv.includes("--later");
const raw = readFileSync(
  later ? "research/later.json" : "public/research/nse.json",
);
const panel = JSON.parse(raw);
const digest = (data) => createHash("sha256").update(data).digest("hex");
const expected = later
  ? "AXISBANK TATASTEEL ICICIBANK TECHM INFY ASIANPAINT SBIN TCS RELIANCE SUNPHARMA"
  : "AXISBANK FEDERALBNK ICICIBANK TATASTEEL TECHM";
assert.deepEqual(Object.keys(panel.prices), expected.split(" "));
assert.equal(panel.dates.at(-1), later ? "2025-12-31" : "2023-10-31");
const rows = run(panel, later ? 50 : 200);
assert.equal(rows.length, later ? 500 : 1000);
const stats = { ...report(rows), inputSHA256: digest(raw) };
const name = later ? "later" : "primary";
const save = (file, text) => {
  if (process.argv.includes("--verify"))
    assert.equal(digest(readFileSync(file)), digest(text), file + " changed");
  else writeFileSync(file, text);
};
save(
  "research/" + name + "-summary.json",
  JSON.stringify(stats, null, 2) + "\n",
);
const cols = Object.keys(rows[0]);
save(
  "public/research/" + name + ".csv",
  [cols.join(","), ...rows.map((r) => cols.map((k) => r[k]).join(","))].join(
    "\n",
  ) + "\n",
);
console.log(
  name,
  stats.start,
  stats.finish,
  stats.overall,
  stats.low,
  stats.high,
);
console.table(
  stats.costs.map(({ bps, model, always }) => ({
    bps,
    ...model,
    always: always.net,
  })),
);
