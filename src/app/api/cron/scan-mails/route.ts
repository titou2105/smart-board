import { NextResponse, type NextRequest } from "next/server";
import { isCronRequest, runDailyScan } from "@/lib/mail/daily-scan";

/**
 * The daily scan of the unread emails (US-7.7), called by Vercel every morning (vercel.json).
 * The answer and the logs only hold a status and numbers, never anything from an email.
 */
export async function GET(request: NextRequest) {
  if (!isCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ status: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await runDailyScan();
    console.log("[daily scan]", JSON.stringify(result));
    return NextResponse.json(result);
  } catch (error) {
    // A 500 shows up as a failed run in Vercel; the emails not analysed are tried again the next day.
    console.error("[daily scan]", error instanceof Error ? error.message : error);
    return NextResponse.json({ status: "failed" }, { status: 500 });
  }
}
