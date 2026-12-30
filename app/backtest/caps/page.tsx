"use client";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft,
  ChartNoAxesColumnIncreasing,
  Download,
  Wallet,
  Scale,
  Layers,
  ChartColumn,
} from "lucide-react";
import first from "../../../research/caps/results.json";
import second from "../../../research/caps/followup-results.json";
import tuning from "../../../research/caps/tuning.json";
import followup from "../../../research/caps/followup-tuning.json";
import Explorer from "./explorer";
import "../research.css";
import "./caps.css";

const pct = (v: number) => (100 * v).toFixed(2) + "%";
const count = (n: number) => n.toLocaleString("en-IN");
const interval = (a: number[]) =>
  a.map((x) => (100 * x).toFixed(2)).join(" to ") + " pp";

export default function Caps() {
  const [recent, setRecent] = useState(true);
  const report = recent ? second : first,
    stats = report.overall,
    experiment = recent ? followup : tuning;
  const variants = [
    ["Price technicals", stats.price],
    ["Plus volume & context", stats.context],
    ["Plus ownership", stats.ownership],
    ["Always up", stats.always],
    ["Momentum", stats.momentum],
  ] as const;
  const improvement = stats.ownership - stats.context;
  return (
    <>
      <header>
        <nav>
          <strong>
            <ChartNoAxesColumnIncreasing />
            Trendline
          </strong>
          <Link href="/backtest">
            <ArrowLeft size={16} />
            Earlier tests
          </Link>
          <Link href="/">Analyzer</Link>
        </nav>
      </header>
      <main className="lab caps">
        <div className="heading">
          <div>
            <h1>Mid-cap & large-cap study</h1>
            <p>
              {report.start} – {report.finish} · {stats.names} stocks · 50
              forecast dates · 10 closes ahead
            </p>
          </div>
          <a
            href={recent ? "/research/followup.csv" : "/research/caps.csv"}
            download
          >
            <Download size={16} />
            Download 5,000 cases
          </a>
        </div>
        <div className="row dataset">
          {["2021–23 · Round 1", "2024–26 · Round 2"].map((s, i) => (
            <button
              key={s}
              className={recent === !!i ? "selected" : ""}
              aria-pressed={recent === !!i}
              onClick={() => setRecent(!!i)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="stats">
          {[
            [
              "Correct direction",
              pct(stats.hits / stats.n),
              count(stats.hits) + " of 5,000 passed",
            ],
            ...[...report.sizes]
              .reverse()
              .map((r) => [
                r.name + " cap",
                pct(r.hits / r.n),
                count(r.hits) + " of 2,500 passed",
              ]),
            [
              "Always up",
              pct(stats.always / stats.n),
              count(stats.always) + " of 5,000 passed",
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
          <Scale size={22} />
          <div>
            <b>Below the 70% target by {count(3500 - stats.hits)} calls</b>
            <p>
              {recent
                ? "The ridge model called up 4,997 times and finished one hit behind always-up."
                : "The Extra Trees model finished 357 hits behind always-up."}{" "}
              These are historical research results. The analyzer’s single-stock
              model is separate.
            </p>
          </div>
        </div>
        <Explorer recent={recent} key={String(recent)} />
        {recent && (
          <p className="examples">
            Lenskart entered the mid-cap index for just three test dates.
            Aurionpro’s 50 calls are separate from the 5,000.{" "}
            <a href="/research/aurionpro.csv" download>
              Download Aurionpro
            </a>
          </p>
        )}
        <div className="panels">
          <section>
            <h2>
              <Layers />
              Do ownership filings help?
            </h2>
            {variants.map(([name, hits]) => (
              <div className="bar" key={name}>
                <div className="row">
                  {name}
                  <strong>
                    {count(hits)} · {pct(hits / stats.n)}
                  </strong>
                </div>
                <div>
                  <i style={{ width: pct(hits / stats.n) }} />
                </div>
              </div>
            ))}
            <p>
              Adding quarterly holdings {improvement > 0 ? "gained" : "lost"}{" "}
              {Math.abs(improvement)} hits with the same model settings. The
              paired 95% interval for the difference is{" "}
              {interval(report.filingGap)}. It includes zero.
            </p>
            <p>
              {count(stats.coverage)} cases had a recent disclosure, including{" "}
              {count(stats.pairs)} with a previous quarter. Holdings cannot
              identify who traded on a given day.
            </p>
          </section>
          <section>
            <h2>
              <ChartColumn />
              Performance breakdown
            </h2>
            <table>
              <thead>
                <tr>
                  <th>Group</th>
                  <th>Cases</th>
                  <th>Model</th>
                  <th>Always up</th>
                </tr>
              </thead>
              <tbody>
                {[...report.sizes, ...report.years, ...report.disclosures].map(
                  (r) => (
                    <tr key={r.name}>
                      <td>{r.name}</td>
                      <td>{count(r.n)}</td>
                      <td>{pct(r.hits / r.n)}</td>
                      <td>{pct(r.always / r.n)}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            <p>
              Each date includes 50 Nifty 100 and 50 Nifty Midcap 150 members.
              Stocks can move together or change groups. The interval versus
              always-up is {interval(report.gap)}.
            </p>
          </section>
          <section>
            <h2>
              <Wallet />
              Trading costs
            </h2>
            <table>
              <thead>
                <tr>
                  <th>Round trip</th>
                  <th>Model</th>
                  <th>All entries</th>
                  <th>Drawdown</th>
                </tr>
              </thead>
              <tbody>
                {report.costs.map((r) => (
                  <tr key={r.bps}>
                    <td>{r.bps} bp</td>
                    <td>{pct(r.model.net)}</td>
                    <td>{pct(r.always.net)}</td>
                    <td>{pct(r.model.drawdown)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Cumulative simulated returns. Enter at the next close, exit at
              +10. The model holds cash on down calls. The comparator buys every
              name. Model drawdown uses window ends. Corporate actions can
              distort these price returns.
            </p>
          </section>
          <section>
            <h2>
              <Scale />
              Model selection
            </h2>
            <p>
              {recent
                ? "Ridge regression on relative price ranks with a 0.25 signal weight."
                : "64 extremely randomized trees using price, context and ownership with 40 observations per leaf."}{" "}
              Selected on {experiment.trials.length} trials spanning{" "}
              {experiment.start} to {experiment.finish}.
            </p>
            <p>
              On the later test dates the Brier loss was{" "}
              {stats.brier.toFixed(4)} versus 0.2500 for constant 50%
              probability. Lower is better.
            </p>
            <details className="breakdown">
              <summary>
                Show all {experiment.trials.length} tuning trials
              </summary>
              <table>
                <thead>
                  <tr>
                    <th>Inputs</th>
                    <th>Model</th>
                    <th>Hits</th>
                    <th>Accuracy</th>
                  </tr>
                </thead>
                <tbody>
                  {experiment.trials.map((r, i) => (
                    <tr key={i}>
                      <td>{r.features}</td>
                      <td>
                        {r.model} {"scale" in r ? String(r.scale) : ""}
                      </td>
                      <td>{count(r.hits)}</td>
                      <td>{pct(r.hits / experiment.n)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                Tuning cases do not count toward the displayed score. Round two
                reused earlier dates for development.
              </p>
            </details>
          </section>
        </div>
        <section>
          <h2>How the study works</h2>
          <p>
            The models use 30 observed closes. Each training outcome must end
            before the fold starts. An estimate above 50% calls up. Other calls
            pass when the tenth close is unchanged or lower. No forecasts are
            omitted. Uncertainty intervals resample blocks of five dates with
            all stocks together.
          </p>
          <p>
            Data come from archived NSE prices and reconstructed membership and
            ownership disclosures. Index membership is a size proxy. The second
            round also tests delivery volume. No test establishes institutional
            interference.{" "}
            <a href="https://github.com/connu/analyzer/tree/main/research/caps">
              Methods and data sources
            </a>
          </p>
        </section>
      </main>
    </>
  );
}
