"use client";
import Recent from "./recent";
import { parseHistory } from "./history";
import Link from "next/link";
import { useState, useEffect, useRef, useMemo } from "react";
import {
  Activity,
  FlaskConical,
  Upload,
  Search,
  ChartNoAxesColumnIncreasing,
  BookOpen,
  SlidersHorizontal,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  ChartSpline,
  Layers,
  X,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
import { predict, pivots, studies as computeStudies } from "./model";
const stocks: Record<string, string> = {
  AXISBANK: "Axis Bank",
  TATASTEEL: "Tata Steel",
  ICICIBANK: "ICICI Bank",
  TECHM: "Tech Mahindra",
  FEDERALBNK: "Federal Bank",
};
type Quote = {
  symbol: string;
  name: string;
  source: string;
  rows: [string, number][];
};
const money = (p: number) =>
  "₹" +
  p.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const date = (s: string, full = false) =>
  new Date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: full ? "numeric" : undefined,
    timeZone: "UTC",
  });
export default function Home() {
  const [quote, set] = useState<Quote>(),
    [busy, loading] = useState(false),
    [error, warn] = useState(""),
    [input, write] = useState(""),
    [revision, bump] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const importer = useRef<HTMLDialogElement>(null);
  const [problem, showProblem] = useState("");
  const latest = useRef(0);
  async function importFile(file: File) {
    if (file.size > 1000000) {
      showProblem("File too large. Use a CSV under 1 MB.");
      return;
    }
    try {
      const rows = parseHistory(await file.text());
      predict(
        rows.map((r) => r[1]),
        20,
        rows.map((r) => r[0]),
      );
      latest.current++;
      warn("");
      write("");
      loading(false);
      bump((v) => v + 1);
      set({ source: "Local CSV", symbol: "CSV", name: file.name, rows });
      importer.current?.close();
    } catch (e) {
      showProblem(e instanceof Error ? e.message : "Could not read this file.");
    }
  }
  async function load(symbol: string) {
    const request = ++latest.current;
    loading(true);
    warn("");
    try {
      const res = await fetch(
        "/api/quote?symbol=" + encodeURIComponent(symbol),
      );
      if (!res.ok) throw Error();
      const data: Quote = await res.json();
      predict(
        data.rows.map((r) => r[1]),
        20,
        data.rows.map((r) => r[0]),
      );
      if (request !== latest.current) return;
      set({ ...data, symbol });
      write("");
    } catch {
      if (request !== latest.current) return;
      warn(
        "No usable history for " +
          symbol +
          ". Check the NSE ticker or choose a sample below.",
      );
    } finally {
      if (request === latest.current) loading(false);
    }
  }
  useEffect(() => {
    load("AXISBANK");
  }, []);
  return (
    <>
      <header>
        <nav>
          <strong>
            <ChartNoAxesColumnIncreasing />
            Trendline
          </strong>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) load(input.trim().toUpperCase().replace(/\.NS$/, ""));
            }}
          >
            <Search size={18} />
            <input
              aria-label="NSE ticker"
              required
              placeholder="Search NSE ticker…"
              value={input}
              onChange={(e) => write(e.target.value)}
            />
            <button disabled={busy}>↵</button>
          </form>
          <Link href="/backtest" className="researchLink">
            <FlaskConical size={16} />
            Backtest
          </Link>
          <button onClick={() => dialog.current?.showModal()}>
            <BookOpen size={17} /> Methodology
          </button>
        </nav>
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        <div className="row stockTools">
          <div className="tickers">
            {Object.keys(stocks).map((s) => (
              <button
                disabled={busy}
                key={s}
                className={quote?.symbol === s ? "active" : ""}
                onClick={() => load(s)}
              >
                {s}
              </button>
            ))}
          </div>
          <button
            className="upload"
            onClick={() => {
              showProblem("");
              importer.current?.showModal();
            }}
          >
            <Upload size={15} /> Import CSV
          </button>
        </div>
        <div className="caution">
          <b>Research only</b> The 10-close model scored 51.3% vs 54.3% for
          always-up.{" "}
          <Link href="/backtest/caps">
            Mid &amp; large caps · 2 × 5,000 calls →
          </Link>
        </div>
        {quote ? (
          <Dashboard
            key={quote.symbol + revision}
            q={quote}
            refresh={() => load(quote.symbol)}
            busy={busy}
          />
        ) : (
          <p>
            {busy ? "Loading daily prices…" : "Choose a stock to try again."}
          </p>
        )}
      </main>
      <dialog ref={importer}>
        <button
          style={{ float: "right" }}
          aria-label="Close import"
          onClick={() => importer.current?.close()}
        >
          <X />
        </button>
        <h2>Import daily INR prices</h2>
        <p>
          Choose a CSV with 130 to 10,000 daily closes for one stock. Use
          split-adjusted prices, ISO dates and no thousands separators. The file
          stays in this browser tab.
        </p>
        <pre>{"Date,Close\n2025-01-02,1250.40\n2025-01-03,1241.05"}</pre>
        <input
          aria-label="Daily prices CSV"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importFile(f);
          }}
        />
        {problem && <p role="alert">{problem}</p>}
      </dialog>
      <dialog ref={dialog}>
        <button
          style={{ float: "right" }}
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h2>Forecast methodology</h2>
        <p>
          Each setup uses 30 closes. We calculate momentum, volatility, trend
          efficiency, RSI and Bollinger features. Each forecast fits three
          classifiers to up to 1,260 closes from this ticker. All training
          outcomes must end before the last close. Windows crossing gaps over
          seven days are excluded.
        </p>
        <p>
          We average ridge logistic regression, gradient-boosted trees and
          nearest neighbours, then shrink halfway toward the smoothed historical
          up rate. A probability above 50% calls up. Other calls include flat
          closes. Model estimates can be wrong and are not calibrated trading
          signals.
        </p>
        <p>
          The dotted path shows pointwise medians from rebased historical
          returns, weighted to match the final direction estimate when both
          outcomes exist. Shading spans weighted 10th to 90th percentiles at
          each step. The whole path can leave this range. Training windows
          overlap.
        </p>
        <h3>Chart studies</h3>
        <p>
          Bollinger Bands use a 20-close average ± 2 population standard
          deviations. Wilder’s RSI uses 14 changes with guides at 30 and 70. Dow
          swings compare closing peaks and troughs confirmed by three closes on
          either side. This is a single-stock interpretation without index
          confirmation.
        </p>
        <p>
          Yahoo Finance daily INR closes are cached for an hour. If unavailable,
          five sample stocks use archived NSE closes from QuickNSEDataFetcher.
          Samples contain gaps and are for historical exploration only.
        </p>
      </dialog>
    </>
  );
}
function Dashboard({
  q,
  refresh,
  busy,
}: {
  q: Quote;
  refresh: () => void;
  busy: boolean;
}) {
  const [h, horizon] = useState(10),
    [n, range] = useState(3),
    [flags, toggle] = useState([true, false, false, false]),
    [hover, focus] = useState<number | null>(null);
  const [show, bb, rsi, dow] = flags;
  const p = q.rows.map((r) => r[1]),
    dates = q.rows.map((r) => r[0]),
    last = p.length - 1,
    price = p[last],
    change = price - p[last - 1];
  const indicators = useMemo(
    () => computeStudies(q.rows.map((r) => r[1])),
    [q],
  );
  const { path, votes, count, rate } = useMemo(
      () =>
        predict(
          q.rows.map((r) => r[1]),
          h,
          q.rows.map((r) => r[0]),
        ),
      [q, h],
    ),
    end = path[h],
    up = Math.round(end.up * 1000) / 10;
  const cutoff = new Date(dates[last]);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - n);
  const start = Math.max(
      20,
      dates.findIndex((d) => Date.parse(d) >= cutoff.getTime()),
    ),
    values = p.slice(start),
    studies = indicators.slice(start),
    m = values.length - 1;
  const all = values.concat(
    show ? path.flatMap((d) => [d.hi, d.lo]) : [],
    bb ? studies.flatMap((d) => [d.low, d.high]) : [],
  );
  const min = Math.min(...all),
    span = Math.max(Math.max(...all) - min, price * 0.002);
  const W = show ? 770 : 1000,
    x = (i: number) => (i <= m ? (W * i) / m : W + ((1000 - W) * (i - m)) / h),
    y = (v: number) => 350 - (315 * (v - min)) / span;
  const line = (a: number[], offset = 0) =>
    a.map((v, i) => x(i + offset) + "," + y(v)).join(" ");
  const swings = pivots(p),
    highs = swings.filter((a) => a.high),
    lows = swings.filter((a) => !a.high);
  function trend(a: typeof swings) {
    return a.length < 2 ? 0 : Math.sign(p[a.at(-1)!.i] - p[a.at(-2)!.i]);
  }
  const direction = trend(highs) + trend(lows);
  const idx = hover === null ? null : Math.min(hover, m + (show ? h : 0)),
    point = idx === null ? null : idx <= m ? values[idx] : path[idx - m].mid;
  return (
    <>
      <div className="grid">
        <section className="chart">
          <div className="row">
            <div className={"logo " + q.symbol}>
              {q.symbol === "AXISBANK" ? "▲" : q.symbol.slice(0, 2)}
            </div>
            <div>
              <h1>{stocks[q.symbol] || q.name || q.symbol}</h1>
              <small>
                {q.source === "Local CSV"
                  ? "CSV · INR"
                  : q.symbol + " · NSE · INR"}
              </small>
            </div>
            <button
              style={q.source === "Local CSV" ? { display: "none" } : undefined}
              className="refresh"
              aria-label="Reload stock"
              disabled={busy}
              onClick={refresh}
            >
              <RefreshCw size={16} className={busy ? "spin" : ""} />
            </button>
          </div>
          <small className="asof">
            {q.source} · {date(dates[last], true)}
          </small>
          <div className="row price">
            {money(price)}
            <b className={change >= 0 ? "green" : "red"}>
              {change >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
              {money(Math.abs(change))} (
              {((100 * change) / p[last - 1]).toFixed(2)}%)
            </b>
            <small>1D</small>
          </div>
          <div className="row toolbar">
            <div className="ranges">
              {[1, 3, 6, 12].map((r, i) => (
                <button
                  key={r}
                  className={r === n ? "active" : ""}
                  disabled={
                    Date.parse(dates[last]) - Date.parse(dates[20]) <
                    r * 28 * 86400000
                  }
                  onClick={() => range(r)}
                >
                  {["1M", "3M", "6M", "1Y"][i]}
                </button>
              ))}
            </div>
            <button
              className={show ? "active" : ""}
              aria-pressed={show}
              onClick={() => toggle([!show, ...flags.slice(1)])}
            >
              <ChartSpline size={17} />
              Forecast
            </button>
          </div>
          <div
            className="plot"
            onPointerLeave={() => focus(null)}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect(),
                px = Math.max(0, ((e.clientX - rect.left) * 1000) / rect.width);
              focus(
                Math.round(
                  px <= W ? (px * m) / W : m + ((px - W) * h) / (1000 - W),
                ),
              );
            }}
          >
            <svg
              viewBox="0 0 1000 385"
              preserveAspectRatio="none"
              role="img"
              aria-label="Price history and optional projected closes"
            >
              <defs>
                <linearGradient id="fill" x2="0" y2="1">
                  <stop stopColor="#11b594" stopOpacity=".24" />
                  <stop offset="1" stopColor="#11b594" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <path
                  key={i}
                  stroke="#e7ebf2"
                  strokeDasharray="4 4"
                  d={"M0 " + (35 + 63 * i) + "h1000"}
                />
              ))}
              {show && (
                <>
                  <rect
                    x={W}
                    width="230"
                    height="385"
                    fill="#7356ed"
                    opacity=".035"
                  />
                  <path d="M770 0V385" stroke="#b4a5f3" strokeDasharray="4 5" />
                  <polygon
                    points={
                      line(
                        path.map((d) => d.hi),
                        m,
                      ) +
                      " " +
                      line(
                        path.map((d) => d.lo),
                        m,
                      )
                        .split(" ")
                        .reverse()
                        .join(" ")
                    }
                    fill="#7955fa"
                    opacity=".16"
                  />
                  <polyline
                    points={line(
                      path.map((d) => d.mid),
                      m,
                    )}
                    stroke="#7050e9"
                    strokeDasharray="2 7"
                  />
                </>
              )}
              {bb &&
                (["high", "low", "avg"] as const).map((k) => (
                  <polyline
                    key={k}
                    points={line(studies.map((d) => d[k]))}
                    stroke={k === "avg" ? "#eea229" : "#518aec"}
                    style={{ strokeWidth: 1.5 }}
                  />
                ))}
              <polygon
                points={"0,385 " + line(values) + " " + W + ",385"}
                fill="url(#fill)"
              />
              <polyline points={line(values)} stroke="#009e83" />
            </svg>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <small
                className="axis"
                key={i}
                style={{ top: (35 + 63 * i) / 3.85 + "%" }}
              >
                {(min + (span * (5 - i)) / 5).toFixed(price < 300 ? 2 : 0)}
              </small>
            ))}
            {[0, 1, 2, 3, 4].map((i) => (
              <small
                className="date"
                key={i}
                style={{ left: (i * W) / 40 + "%" }}
              >
                {date(dates[start + Math.round((i * m) / 4)])}
              </small>
            ))}
            {dow &&
              swings
                .filter((d) => d.i >= start)
                .map((d) => (
                  <b
                    className="pivot"
                    key={d.i}
                    style={{
                      left: x(d.i - start) / 10 + "%",
                      top: y(p[d.i]) / 3.85 + "%",
                    }}
                  >
                    {d.high ? "H" : "L"}
                  </b>
                ))}
            <i
              className="dot"
              style={{ left: W / 10 + "%", top: y(price) / 3.85 + "%" }}
            />
            {show && (
              <>
                <i
                  className="dot purple"
                  style={{ left: "100%", top: y(end.mid) / 3.85 + "%" }}
                />
                <small className="date" style={{ left: "100%" }}>
                  +{h}
                </small>
                <em>Forecast</em>
              </>
            )}
            {idx !== null && point !== null && (
              <div className="cursor" style={{ left: x(idx) / 10 + "%" }}>
                <span style={x(idx) > 550 ? { right: 4 } : { left: 4 }}>
                  {idx <= m
                    ? date(dates[start + idx], true)
                    : "Forecast +" + (idx - m)}{" "}
                  · {money(point)}
                  {rsi && idx <= m
                    ? " · RSI " + studies[idx].rsi.toFixed(1)
                    : ""}
                </span>
              </div>
            )}
          </div>
          {rsi && (
            <div className="rsi">
              RSI (14) · {studies[m].rsi.toFixed(1)}
              <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
                <path
                  stroke="#b4a5f3"
                  strokeDasharray="6 4"
                  d="M0 30H1000M0 70H1000"
                />
                <polyline
                  stroke="#7154eb"
                  points={studies
                    .map((d, i) => x(i) + "," + (100 - d.rsi))
                    .join(" ")}
                />
              </svg>
            </div>
          )}
          <div className="legend">
            <span>Close</span>
            {show && (
              <>
                <span>Median forecast</span>
                <span>80% range</span>
              </>
            )}
            {bb && <span>Bollinger Bands</span>}
            {dow && (
              <strong>
                {direction === 2
                  ? "Uptrend"
                  : direction === -2
                    ? "Downtrend"
                    : "Mixed swings"}
              </strong>
            )}
          </div>
        </section>
        <aside>
          <section>
            <h2>
              <Activity />
              Price forecast
            </h2>
            <div className="horizon">
              {[1, 5, 10, 20].map((i) => (
                <button
                  key={i}
                  className={h === i ? "selected" : ""}
                  onClick={() => horizon(i)}
                >
                  +{i}
                </button>
              ))}
            </div>
            <div className="row odds">
              <div
                className="ring"
                style={{
                  background: "conic-gradient(#09ae90 " + up + "%,#f37580 0)",
                }}
              >
                <div>
                  {Number(Math.max(up, 100 - up).toFixed(1))}%
                  <small>{end.up > 0.5 ? "Up" : "Down / flat"}</small>
                </div>
              </div>
              <div>
                <b className="green">
                  <TrendingUp />
                  Up {up}%
                </b>
                <b className="red">
                  <TrendingDown />
                  Down / flat {Number((100 - up).toFixed(1))}%
                </b>
              </div>
            </div>
            <div className="metric">
              Median at +{h}
              <strong>{money(end.mid)}</strong>
            </div>
            <div className="metric">
              80% range
              <strong>
                {money(end.lo)} – {money(end.hi)}
              </strong>
            </div>
            <small>
              {count.toLocaleString("en-IN")} training windows · {h}{" "}
              {h === 1 ? "close" : "closes"} ahead
            </small>
            <details className="breakdown">
              <summary>Model estimates · P(up)</summary>
              {[
                ["Ridge logistic", votes.ridge],
                ["Boosted trees", votes.boosted],
                ["Nearest neighbours", votes.neighbours],
                ["Training up rate", rate],
              ].map(([k, v]) => (
                <div key={k} className="metric">
                  {k}
                  <strong>{(100 * Number(v)).toFixed(1)}%</strong>
                </div>
              ))}
              <small>
                The blend shrinks halfway toward the smoothed training rate.
              </small>
            </details>
          </section>
          <section>
            <h2>
              <SlidersHorizontal />
              Indicators
            </h2>
            {["Bollinger Bands", "RSI", "Dow swings"].map((s, i) => (
              <button
                className="study"
                role="switch"
                aria-checked={flags[i + 1]}
                key={s}
                onClick={() =>
                  toggle(flags.map((v, j) => (j === i + 1 ? !v : v)))
                }
              >
                {
                  [
                    <Layers key="b" />,
                    <Activity key="a" />,
                    <TrendingUp key="t" />,
                  ][i]
                }
                {s}
                <small>{["20, 2σ", "14", "3 + 3"][i]}</small>
                <i />
              </button>
            ))}
          </section>
        </aside>
      </div>
      <Recent
        key={h + "-" + q.name + "-" + q.rows[0][0] + "-" + q.rows.length}
        rows={q.rows}
        h={h}
        name={q.symbol}
      />
      <footer>
        <span>
          {q.source} · {date(dates[last], true)}
          {q.source === "Historical sample"
            ? " · Yahoo unavailable · Gaps in history"
            : ""}
        </span>
        <span>Research model · Not investment advice</span>
      </footer>
    </>
  );
}
