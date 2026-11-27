import { NextRequest, NextResponse } from "next/server";
import { getOperationErrorMessage } from "@/lib/error-message";
import { getAuthenticatedUser, isAdministrator, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { getWorkspaceSettings, saveWorkspaceSettings } from "@/lib/server/workspace";
import type { WorkspaceSettings } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    if (isServerSupabaseConfigured()) {
      const { user } = await getAuthenticatedUser(request);
      if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const settings = await getWorkspaceSettings();
    return NextResponse.json(settings);
  } catch (cause) {
    console.error("[/api/workspace GET]", cause);
    return NextResponse.json(
      { error: getOperationErrorMessage(cause, "Could not load workspace settings.") },
      { status: 500 },
    );
  }
}

async function handleSave(request: NextRequest) {
  try {
    if (isServerSupabaseConfigured()) {
      const { user } = await getAuthenticatedUser(request);
      if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
      if (!await isAdministrator(user.id)) {
        return NextResponse.json({ error: "Only administrators can update workspace settings." }, { status: 403 });
      }
    }

    let patch: Partial<WorkspaceSettings>;
    try {
      patch = await request.json() as Partial<WorkspaceSettings>;
    } catch {
      return NextResponse.json({ error: "Invalid workspace settings payload." }, { status: 400 });
    }

    const updated = await saveWorkspaceSettings(patch);
    return NextResponse.json(updated);
  } catch (cause) {
    console.error("[/api/workspace SAVE]", cause);
    return NextResponse.json(
      { error: getOperationErrorMessage(cause, "Could not update workspace settings.") },
      { status: 400 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  return handleSave(request);
}

export async function POST(request: NextRequest) {
  return handleSave(request);
}
