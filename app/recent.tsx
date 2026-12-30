"use client";
import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { type Row, recentCase } from "./history";

type Result = NonNullable<ReturnType<typeof recentCase>>;
export default function Recent({
  rows,
  h,
  name,
}: {
  rows: Row[];
  h: number;
  name: string;
}) {
  const [active, start] = useState(false),
    [results, setResults] = useState<Result[]>([]),
    [done, progress] = useState(0),
    [failed, error] = useState(false);
  const n = Math.min(30, Math.floor((rows.length - 100) / h));
  useEffect(() => {
    if (!active) return;
    let i = 0;
    // Yield to interactions between fits. A new series or horizon unmounts this run.
    const outcomes: Result[] = [];
    function step() {
      try {
        const result = recentCase(rows, h, rows.length - 1 - (i + 1) * h);
        if (result) outcomes.push(result);
        progress(++i);
        if (i < n) timer = window.setTimeout(step, 0);
        else setResults(outcomes);
      } catch {
        error(true);
      }
    }
    let timer = window.setTimeout(step, 0);
    return () => clearTimeout(timer);
  }, [active, h, n, rows]);
  const count = (field: "hit" | "positive" | "covered") =>
    results.filter((x) => x[field]).length;
  return (
    <section className="recent">
      <div className="row">
        <div>
          <h2>
            <History />
            Check this series
          </h2>
          <small>
            {name} · Up to {n} recent windows · {h} closes ahead · Exploratory
          </small>
        </div>
        {!active && (
          <button className="active" onClick={() => start(true)}>
            Run local test
          </button>
        )}
      </div>
      {failed ? (
        <p role="alert">
          Unable to complete the test. Check the price history.
        </p>
      ) : active && done < n ? (
        <progress value={done} max={n} aria-label="Completed forecasts" />
      ) : (
        active && (
          <>
            <p role="status">
              {results.length > 0 && (
                <>
                  Correct{" "}
                  <b>
                    {count("hit")}/{results.length}
                  </b>{" "}
                  · Always up{" "}
                  <b>
                    {count("positive")}/{results.length}
                  </b>{" "}
                  · In range{" "}
                  <b>
                    {count("covered")}/{results.length}
                  </b>
                  .{" "}
                </>
              )}
              {n - results.length} windows skipped for gaps or insufficient
              history.
            </p>
            {!!results.length && (
              <details className="breakdown">
                <summary>See predictions</summary>
                <p>
                  Each fit ends at the origin, with at least 100 available
                  closes. Training length varies. Model and baseline count a tie
                  as down or flat.
                </p>
                <div className="cases">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Origin",
                          "Target",
                          "Up",
                          "Median",
                          "Actual",
                          "Direction",
                        ].map((x) => (
                          <th key={x}>{x}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((r) => (
                        <tr key={r.origin}>
                          <td>{r.origin}</td>
                          <td>{r.end}</td>
                          <td>{(100 * r.up).toFixed(2)}%</td>
                          <td>₹{r.mid.toFixed(2)}</td>
                          <td>₹{r.actual.toFixed(2)}</td>
                          <td className={r.hit ? "green" : "red"}>
                            {r.hit ? "Pass" : "Miss"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </>
        )
      )}
    </section>
  );
}
