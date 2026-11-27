import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser, isAdministrator, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { getWorkspaceSettings, saveWorkspaceSettings } from "@/lib/server/workspace";
import type { WorkspaceSettings } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  if (isServerSupabaseConfigured()) {
    const { user } = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  try {
    const settings = await getWorkspaceSettings();
    return NextResponse.json(settings);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Could not load workspace settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handleSave(request: NextRequest) {
  if (isServerSupabaseConfigured()) {
    const { user } = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (!await isAdministrator(user.id)) {
      return NextResponse.json({ error: "Only administrators can update workspace settings." }, { status: 403 });
    }
  }

  try {
    const patch = await request.json() as Partial<WorkspaceSettings>;
    const updated = await saveWorkspaceSettings(patch);
    return NextResponse.json(updated);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Could not update workspace settings.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  return handleSave(request);
}

export async function POST(request: NextRequest) {
  return handleSave(request);
}
