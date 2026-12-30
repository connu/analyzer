import type { Row } from "./history";

type Chart = {
  timestamp: number[];
  meta: { currency: string; symbol: string; longName?: string };
  indicators: {
    quote: { close: (number | null)[]; volume?: (number | null)[] }[];
  };
};

// A daily timestamp marks a session, not its completion. Only include
// today's ordinary NSE session after 15:30 IST, preserving yesterday before then.
export function dailyRows(
  data: Chart,
  symbol: string,
  now = Date.now(),
): Row[] {
  if (data.meta.currency !== "INR" || data.meta.symbol !== symbol + ".NS")
    throw Error("Unexpected instrument");
  const ist = (ms: number) => new Date(ms + 19800000).toISOString();
  const today = ist(now),
    day = today.slice(0, 10),
    closed = today.slice(11, 16) >= "15:30";
  const { close, volume } = data.indicators.quote[0];
  const rows: Row[] = [];
  for (const [i, timestamp] of data.timestamp.entries()) {
    const date = ist(timestamp * 1000).slice(0, 10),
      price = close[i];
    if (
      date > day ||
      (date === day && !closed) ||
      price === null ||
      !Number.isFinite(price) ||
      price <= 0 ||
      volume?.[i] === 0
    )
      continue;
    if (rows.length && rows[rows.length - 1][0] >= date)
      throw Error("Unexpected date order");
    rows.push([date, price]);
  }
  return rows;
}
