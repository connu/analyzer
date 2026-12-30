"use client";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft,
  ChartNoAxesColumnIncreasing,
  Download,
  Scale,
  ChartColumn,
  Target,
  Wallet,
} from "lucide-react";
import primary from "../../research/primary-summary.json";
import later from "../../research/later-summary.json";
import Replay from "./replay";
import "./research.css";

const pct = (v: number) => (100 * v).toFixed(1) + "%";
const number = (v: number) => v.toLocaleString("en-IN");
const metrics = ["Stock", "Year", "Volatility"];
export default function Backtest() {
  const [extra, setExtra] = useState(false),
    [group, setGroup] = useState(0),
    [cost, setCost] = useState(1);
  const report = extra ? later : primary,
    s = report.overall,
    stress = report.costs[cost];
  const rows = [report.symbols, report.years, report.regimes][group];
  const choices = [
    ["Model", s.hits],
    ["Always up", s.always],
    ["10-close momentum", s.momentum],
    ["Training rate", s.historical],
  ] as const;
  return (
    <>
      <header>
        <nav>
          <strong>
            <ChartNoAxesColumnIncreasing />
            Trendline
          </strong>
          <Link href="/">
            <ArrowLeft size={16} /> Analyzer
          </Link>
        </nav>
      </header>
      <main className="lab">
        <div className="heading">
          <div>
            <h1>Walk-forward results</h1>
            <p>
              {report.start} – {report.finish} · {report.symbols.length} stocks
              · {report.periods} windows per stock
            </p>
          </div>
          <a
            href={"/research/" + (extra ? "later" : "primary") + ".csv"}
            download
          >
            <Download size={16} />
            Download cases
          </a>
        </div>
        <p style={{ marginBottom: 16 }}>
          <Link href="/backtest/caps">
            Mid &amp; large caps · Compare two 5,000-call studies →
          </Link>
        </p>
        <div className="row dataset">
          {["Primary · 1,000 calls", "Later · 500 calls"].map((name, i) => (
            <button
              key={name}
              aria-pressed={extra === !!i}
              className={extra === !!i ? "selected" : ""}
              onClick={() => setExtra(!!i)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="stats">
          {[
            [
              "Correct direction",
              pct(s.hits / s.n),
              number(s.hits) + " of " + number(s.n) + " passed",
            ],
            [
              "Always up",
              pct(s.always / s.n),
              (s.hits - s.always > 0 ? "+" : "") +
                (s.hits - s.always) +
                " model hits vs baseline",
            ],
            ["80% range coverage", pct(s.coverage), "At the tenth close"],
            [
              "Brier loss",
              s.brier.toFixed(4),
              "Coin flip 0.2500 · Lower is better",
            ],
          ].map(([name, value, sub]) => (
            <section key={name}>
              <small>{name}</small>
              <strong>{value}</strong>
              <small>{sub}</small>
            </section>
          ))}
        </div>
        <div className="finding">
          <Scale size={21} />
          <div>
            <b>No demonstrated trading edge</b>
            <p>
              {extra
                ? "The model called up 499 times in 500 cases. One correct down call accounts for its entire lead over always-up."
                : "Always-up beat the model by 30 calls. The model also missed more often than momentum. Higher forecast probabilities did not reliably identify better trades."}{" "}
              The estimated 95% interval for the accuracy difference versus
              always-up is {(100 * report.low).toFixed(1)} to{" "}
              {(100 * report.high).toFixed(1)} percentage points.
            </p>
          </div>
        </div>
        {!extra && <Replay />}
        <div className="panels">
          <section>
            <h2>
              <Target />
              Direction checks
            </h2>
            {choices.map(([name, hits]) => (
              <div key={name} className="bar">
                <div className="row">
                  {name}
                  <strong>
                    {hits} · {pct(hits / s.n)}
                  </strong>
                </div>
                <div>
                  <i style={{ width: pct(hits / s.n) }} />
                </div>
              </div>
            ))}
            <p>
              The model called up {s.calledUp} times and got {s.trueUp} right.
              It called down or flat {s.n - s.calledUp} times and got{" "}
              {s.hits - s.trueUp} right.
            </p>
            <p>
              A pass requires the correct direction at +10. An up call needs an
              unrounded probability above 50%. Momentum repeats the previous
              ten-close direction.
            </p>
          </section>
          <section>
            <h2>
              <ChartColumn />
              Performance breakdown
            </h2>
            <div className="row horizon">
              {metrics.map((name, i) => (
                <button
                  key={name}
                  className={group === i ? "selected" : ""}
                  onClick={() => setGroup(i)}
                >
                  {name}
                </button>
              ))}
            </div>
            <table>
              <thead>
                <tr>
                  <th>{metrics[group]}</th>
                  <th>Cases</th>
                  <th>Model</th>
                  <th>Always up</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name}>
                    <td>{r.name}</td>
                    <td>{r.n}</td>
                    <td>{pct(r.hits / r.n)}</td>
                    <td>{pct(r.always / r.n)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              {
                [
                  "Stocks share test dates and can move together.",
                  "Grouped by forecast date. Boundary years can be partial.",
                  "High volatility starts at a 30% annualized standard deviation of the last 29 log returns.",
                ][group]
              }
            </p>
          </section>
          <section>
            <h2>
              <Scale />
              Probability calibration
            </h2>
            <table>
              <thead>
                <tr>
                  <th>Up estimate</th>
                  <th>Cases</th>
                  <th>Mean</th>
                  <th>Actual up</th>
                </tr>
              </thead>
              <tbody>
                {report.calibration.map((r) => (
                  <tr key={r.floor}>
                    <td>
                      {r.floor}–{r.floor + 10}%
                    </td>
                    <td>{r.n}</td>
                    <td>{pct(r.expected)}</td>
                    <td>{pct(r.observed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Compare each group’s mean estimate with the observed up rate.
              Small groups are noisy. The median forecast’s mean absolute
              percentage error was {(s.mape * 100).toFixed(2)}% versus{" "}
              {(s.flatMape * 100).toFixed(2)}% for an unchanged price.
            </p>
            <details className="breakdown">
              <summary>Individual models</summary>
              <table>
                <thead>
                  <tr>
                    <th>Estimator</th>
                    <th>Hits</th>
                    <th>Brier loss</th>
                  </tr>
                </thead>
                <tbody>
                  {report.learners.map((r) => (
                    <tr key={r.name}>
                      <td>{r.name}</td>
                      <td>{r.hits}</td>
                      <td>{r.brier.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
          <section>
            <h2>
              <Wallet />
              Trading costs
            </h2>
            <div className="horizon">
              {report.costs.map((r, i) => (
                <button
                  key={r.bps}
                  className={cost === i ? "selected" : ""}
                  onClick={() => setCost(i)}
                >
                  {r.bps} bp
                </button>
              ))}
            </div>
            <table>
              <thead>
                <tr>
                  <th>Cumulative</th>
                  <th>Model</th>
                  <th>Always in*</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Net return</td>
                  <td>{pct(stress.model.net)}</td>
                  <td>{pct(stress.always.net)}</td>
                </tr>
                <tr>
                  <td>Max drawdown</td>
                  <td>{pct(stress.model.drawdown)}</td>
                  <td>{pct(stress.always.drawdown)}</td>
                </tr>
                <tr>
                  <td>Entries</td>
                  <td>{stress.model.entries}</td>
                  <td>{stress.always.entries}</td>
                </tr>
              </tbody>
            </table>
            <p>
              *Both enter at the next close and exit at +10. The model holds
              cash on down calls. The comparator enters every window. Cost per
              round trip is {(stress.bps / 100).toFixed(2)}%. Drawdowns use
              window ends only. Continuous buy and hold returned{" "}
              {pct(report.buyHold)} before costs.
            </p>
          </section>
        </div>
        <section>
          <h2>How to read this test</h2>
          <p>
            Each stock gets a fresh fit from 1,260 closes at each forecast date.
            Every training outcome ends before that date. We test consecutive
            ten-close windows without overlapping returns within a stock.
            Neither test measures performance at the other horizons.
          </p>
          <p>
            The interval uses 5,000 paired bootstrap draws in blocks of five
            consecutive forecast dates across all stocks. These retrospective
            samples have survivor bias and possible price revisions. The later
            sample uses different securities and a different data source.
            Results exclude taxes beyond assumed costs and cannot guarantee
            future returns.
          </p>
          <p>
            Source ·{" "}
            {extra ? (
              <a href="https://github.com/mahendramahtorock/nifty50-investment-dashboard/tree/26b94635bc1e36aeeb404113ba90f05a5b42faf0">
                Nifty 50 workbook · Close
              </a>
            ) : (
              <a href="https://github.com/BhaktijPatil/NSE-stock-market-historical-data/tree/1743aef9276dce33811185d34bb6d844fd713cb1">
                NSE historical archive · Adjusted closes
              </a>
            )}
          </p>
        </section>
      </main>
    </>
  );
}
