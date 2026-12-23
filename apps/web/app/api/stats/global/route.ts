import { NextRequest, NextResponse } from "next/server";
import { fetchGlobalStatsRow, toGlobalStatsResponse } from "@/lib/stats";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const year = Number(req.nextUrl.searchParams.get("year")) || 2026;
  const row = await fetchGlobalStatsRow(year);
  return NextResponse.json(toGlobalStatsResponse(row, year), {
    headers: {
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
