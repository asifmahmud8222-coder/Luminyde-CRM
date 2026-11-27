import { NextRequest, NextResponse } from "next/server";
import { getWorkspaceSlackToken, listSlackWorkspaceMembers, syncSlackProfilesFromWorkspace } from "@/lib/server/notifications";
import { createServiceClient, getAuthenticatedUser, isAdministrator, isServerSupabaseConfigured } from "@/lib/server/supabase";

export const runtime = "nodejs";

export async function GET() {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Supabase service access is not configured." }, { status: 503 });
  }
  const { user } = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    if (!await isAdministrator(user.id)) {
      return NextResponse.json({ error: "Only administrators can manage team Slack connections." }, { status: 403 });
    }
    const token = await getWorkspaceSlackToken();
    if (!token) {
      return NextResponse.json({ connected: false, missingScope: false, members: [] });
    }
    const { members, missingScope } = await listSlackWorkspaceMembers(token);
    return NextResponse.json({ connected: true, missingScope, members });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Could not load Slack workspace members.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Supabase service access is not configured." }, { status: 503 });
  }
  const { user } = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    if (!await isAdministrator(user.id)) {
      return NextResponse.json({ error: "Only administrators can update team Slack connections." }, { status: 403 });
    }
    const body = await request.json() as { action?: string; profileId?: string; slackUserId?: string | null };
    const service = createServiceClient();

    if (body.action === "sync") {
      const token = await getWorkspaceSlackToken(service);
      if (!token) return NextResponse.json({ error: "Connect Slack before syncing team members." }, { status: 400 });
      const result = await syncSlackProfilesFromWorkspace(token, service);
      return NextResponse.json(result);
    }

    const profileId = body.profileId?.trim() ?? "";
    const rawSlackId = typeof body.slackUserId === "string" ? body.slackUserId.trim() : "";
    const slackUserId = rawSlackId ? rawSlackId.toUpperCase() : null;
    if (!profileId) {
      return NextResponse.json({ error: "Select a team member to update." }, { status: 400 });
    }
    if (slackUserId && !/^[UW][A-Z0-9]{5,20}$/.test(slackUserId)) {
      return NextResponse.json({ error: "Enter a valid Slack Member ID (e.g. U0123ABCD) or leave empty to unlink." }, { status: 400 });
    }

    const { error } = await service.from("profiles").update({ slack_user_id: slackUserId }).eq("id", profileId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ updated: true, profileId, slackUserId });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Could not update Slack member mapping.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
