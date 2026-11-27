import { NextRequest, NextResponse } from "next/server";
import { processDueNotifications } from "@/lib/server/notifications";

export const runtime = "nodejs";

async function handleCron(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Notification worker is not configured." }, { status: 503 });
  }
  try {
    const summary = await processDueNotifications();
    return NextResponse.json(summary);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Notification worker failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handleCron(request);
}

export async function POST(request: NextRequest) {
  return handleCron(request);
}
