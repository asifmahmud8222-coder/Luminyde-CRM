import { NextResponse } from "next/server";
import { createServiceClient, getAuthenticatedUser, isServerSupabaseConfigured } from "@/lib/server/supabase";

export async function GET() {
  if (!isServerSupabaseConfigured()) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  const { user } = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const service = createServiceClient();
  const [profile, slack, google] = await Promise.all([
    service.from("profiles").select("slack_user_id").eq("id", user.id).maybeSingle(),
    service.from("integration_connections").select("metadata").eq("provider", "slack").eq("connection_scope", "workspace").limit(1).maybeSingle(),
    service.from("integration_connections").select("id").eq("provider", "google").eq("connection_scope", "user").eq("profile_id", user.id).maybeSingle(),
  ]);
  const error = profile.error || slack.error || google.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    slack: Boolean(profile.data?.slack_user_id && slack.data),
    slackWorkspaceConnected: Boolean(slack.data),
    google: Boolean(google.data),
    workspace: (slack.data?.metadata as { workspace?: string } | null)?.workspace ?? null,
  });
}
