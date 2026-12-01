import { NextRequest, NextResponse } from "next/server";
import { getOperationErrorMessage } from "@/lib/error-message";
import { executeManagementAction, getManagementSnapshot, ManagementActionError } from "@/lib/server/management";
import { getAuthenticatedUser, isServerSupabaseConfigured } from "@/lib/server/supabase";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(await getManagementSnapshot("user-asif"));
  }

  const { user } = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const snapshot = await getManagementSnapshot(user.id);
    return NextResponse.json(snapshot);
  } catch (cause) {
    console.error("[/api/management GET]", cause);
    return NextResponse.json(
      { error: getOperationErrorMessage(cause, "Could not load Management workspace.") },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Supabase service access is required for remote persistence." },
      { status: 503 },
    );
  }

  const { user, client, accessToken } = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    let body: { action?: string; [key: string]: unknown };
    try {
      body = (await request.json()) as { action?: string; [key: string]: unknown };
    } catch {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const action = typeof body.action === "string" ? body.action.trim() : "";
    if (!action) {
      return NextResponse.json({ error: "Management action is required." }, { status: 400 });
    }

    const result = await executeManagementAction({
      actorId: user.id,
      action,
      payload: body,
      adminClient: client,
      accessToken,
    });

    return NextResponse.json(result);
  } catch (cause) {
    if (cause instanceof ManagementActionError) {
      return NextResponse.json({ error: cause.message }, { status: cause.status });
    }
    console.error("[/api/management POST]", cause);
    return NextResponse.json(
      { error: getOperationErrorMessage(cause, "Could not complete management action.") },
      { status: 400 },
    );
  }
}
