import { CONTEXT, HISTORY, predict } from "./model.ts";

export type Row = [string, number];

// Deliberately narrow CSV dialect: one series, two columns, no guessing
// local date or decimal formats. Never interpolate or merge observations.
export function parseHistory(text: string): Row[] {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const fields = (line: string) =>
    line.split(",").map((s) =>
      s
        .trim()
        .replace(/^"([^"]*)"$/, "$1")
        .trim(),
    );
  if (fields(header).join(",").toLowerCase() !== "date,close")
    throw Error("Use exactly two CSV columns named Date,Close.");
  if (lines.length < 130 || lines.length > 10000)
    throw Error("Supply between 130 and 10,000 daily closes.");
  const rows = lines.map((line, i): Row => {
    const [day, value, ...extra] = fields(line);
    if (
      extra.length ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      !/^\d+(\.\d+)?$/.test(value) ||
      !Number.isFinite(+value) ||
      +value <= 0
    )
      throw Error("Invalid date or closing price on CSV line " + (i + 2) + ".");
    return [day, +value];
  });
  rows.sort(([a], [b]) => a.localeCompare(b));
  if (rows.some(([day], i) => day === rows[i - 1]?.[0]))
    throw Error("Each date must appear once.");
  return rows;
}

// Most recent independent return windows for an exploratory check.
// Training rows can overlap. Unlike the fixed benchmark, data length varies.
export function recentCase(rows: Row[], h: number, t: number) {
  const slice = rows.slice(Math.max(0, t - HISTORY + 1), t + 1);
  const dates = slice.map((r) => r[0]),
    prices = slice.map((r) => r[1]);
  const span = rows.slice(t - CONTEXT + 1, t + h + 1);
  if (
    span.some(
      ([d], i) =>
        i > 0 && Date.parse(d) - Date.parse(span[i - 1][0]) > 7 * 86400000,
    )
  )
    return null;
  try {
    const { up, mid, lo, hi } = predict(prices, h, dates).path[h];
    const actual = rows[t + h][1],
      positive = actual > rows[t][1];
    return {
      origin: dates.at(-1)!,
      end: rows[t + h][0],
      up,
      mid,
      actual,
      positive,
      hit: up > 0.5 === positive,
      covered: actual >= lo && actual <= hi,
    };
  } catch (e) {
    if (e instanceof Error && e.message === "Insufficient continuous history")
      return null;
    throw e;
  }
}
