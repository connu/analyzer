"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import { predict, HISTORY } from "../model";

type Panel = { dates: string[]; prices: Record<string, number[]> };
const pct = (x: number) => (x * 100).toFixed(2) + "%";
const price = (x: number) => "₹" + x.toFixed(2);

export default function Replay() {
  const [data, setData] = useState<Panel>(),
    [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/research/nse.json", { signal: controller.signal })
      .then((r) => r.json())
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);
  return (
    <section className="replay">
      <h2>
        <History />
        Replay a forecast
      </h2>
      {data ? (
        <Explorer data={data} />
      ) : error ? (
        <p role="alert">
          Could not load the research archive. Reload to retry.
        </p>
      ) : (
        <p>Opening price history…</p>
      )}
    </section>
  );
}
function Explorer({ data }: { data: Panel }) {
  const [symbol, setSymbol] = useState("AXISBANK"),
    [block, setBlock] = useState(199),
    [reveal, setReveal] = useState(true);
  const { dates, prices } = data,
    p = prices[symbol];
  const origins = dates.slice(HISTORY - 1, -10).filter((_, i) => i % 10 === 0);
  const t = HISTORY - 1 + 10 * block;
  const { path } = useMemo(
    () =>
      predict(
        p.slice(t - HISTORY + 1, t + 1),
        10,
        dates.slice(t - HISTORY + 1, t + 1),
      ),
    [p, dates, t],
  );
  const end = path[10],
    actual = p.slice(t, t + 11),
    past = p.slice(t - 29, t + 1),
    last = p[t];
  const hit = end.up > 0.5 === actual[10] > last;
  const bounds = past.concat(
    path.flatMap((d) => [d.lo, d.hi]),
    reveal ? actual : [],
  );
  const min = Math.min(...bounds),
    max = Math.max(...bounds);
  const y = (v: number) => 240 - (215 * (v - min)) / (max - min || 1);
  const points = (a: number[], offset = 29) =>
    a.map((v, i) => (offset + i) * 20 + "," + y(v)).join(" ");
  return (
    <>
      <div className="controls">
        <select
          aria-label="Replay stock"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
        >
          {Object.keys(prices).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <div className="row">
          <button
            aria-label="Previous window"
            disabled={!block}
            onClick={() => setBlock(block - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <select
            aria-label="Forecast date"
            value={block}
            onChange={(e) => setBlock(Number(e.target.value))}
          >
            {origins.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
          <button
            aria-label="Next window"
            disabled={block === origins.length - 1}
            onClick={() => setBlock(block + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <button
          className="active"
          aria-pressed={reveal}
          onClick={() => setReveal(!reveal)}
        >
          {reveal ? "Hide outcome" : "Reveal outcome"}
        </button>
      </div>
      <div className="replayPlot">
        <svg
          role="img"
          aria-label="Thirty observed closes followed by a ten-close prediction and optional realized prices"
          viewBox="0 0 780 265"
          preserveAspectRatio="none"
        >
          <rect x="580" width="200" height="265" fill="#f8f6ff" />
          {[0, 0.25, 0.5, 0.75, 1].map((i) => (
            <path
              key={i}
              stroke="#e1e6ef"
              strokeDasharray="5 5"
              d={"M0 " + (240 - 215 * i) + "h780"}
            />
          ))}
          <path stroke="#a697eb" strokeDasharray="5 5" d="M580 0V265" />
          <polygon
            points={
              points(path.map((d) => d.hi)) +
              " " +
              points(path.map((d) => d.lo))
                .split(" ")
                .reverse()
                .join(" ")
            }
            fill="#dcd3ff"
          />
          <polyline points={points(past, 0)} stroke="#009e83" />
          {reveal && (
            <polyline
              data-testid="realized"
              points={points(actual)}
              stroke="#1d2945"
            />
          )}
          <polyline
            points={points(path.map((d) => d.mid))}
            stroke="#714deb"
            strokeDasharray="2 6"
          />
        </svg>
        {[0, 0.5, 1].map((i) => (
          <small
            className="axis"
            key={i}
            style={{ top: (240 - 215 * i) / 2.65 + "%" }}
          >
            {price(min + i * (max - min))}
          </small>
        ))}
      </div>
      <div className="row timeline">
        <small>{dates[t - 29]}</small>
        <small>{dates[t]}</small>
        <small>+10</small>
      </div>
      <div className="legend">
        <span>Close</span>
        <span>Forecast</span>
        <span>80% range</span>
        {reveal && <span>Actual</span>}
      </div>
      <div className="observed" aria-live="polite">
        <div>
          <small>At forecast</small>
          <b>{price(last)}</b>
        </div>
        <div>
          <small>Up estimate</small>
          <b>{pct(end.up)}</b>
        </div>
        <div>
          <small>Median at +10</small>
          <b>{price(end.mid)}</b>
        </div>
        <div>
          <small>{dates[t + 10]}</small>
          <b>{reveal ? price(actual[10]) : "Hidden"}</b>
        </div>
        <div>
          <small>Direction</small>
          <b className={reveal ? (hit ? "green" : "red") : ""}>
            {reveal
              ? hit
                ? "Pass"
                : "Miss"
              : end.up > 0.5
                ? "Up"
                : "Down / flat"}
          </b>
        </div>
      </div>
      <p>
        Window {block + 1} of {origins.length} · 30 closes shown, 1,260
        available for fitting. Adjusted historical prices. The model sees only
        data through {dates[t]}.
      </p>
    </>
  );
}
