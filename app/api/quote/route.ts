import archive from "../../archive.json";
export async function GET(req: Request) {
  const s = new URL(req.url).searchParams.get("symbol") || "";
  if (!/^[A-Z0-9&-]{1,24}$/.test(s)) return new Response(null, { status: 400 });
  try {
    const r = await fetch(
      "https://query1.finance.yahoo.com/v8/finance/chart/" +
        encodeURIComponent(s) +
        ".NS?range=5y&interval=1d",
      {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(6000),
        headers: { "User-Agent": "Mozilla/5.0" },
      },
    );
    const data = (await r.json()).chart.result[0];
    const rows = data.timestamp
      .map((t: number, i: number) => [
        new Date((t + 19800) * 1000).toISOString().slice(0, 10),
        data.indicators.quote[0].close[i],
      ])
      .filter(
        ([d, p]: [string, number]) =>
          Number.isFinite(p) &&
          p > 0 &&
          d < new Date(Date.now() - 10 * 3600000).toISOString().slice(0, 10),
      );
    if (rows.length >= 130 && data.meta.currency === "INR")
      return Response.json({
        rows,
        name: data.meta.longName,
        source: "Yahoo Finance",
      });
  } catch {}
  if (Object.hasOwn(archive, s))
    return Response.json({
      rows: archive[s as keyof typeof archive],
      source: "Historical sample",
    });
  return new Response(null, { status: 404 });
}
