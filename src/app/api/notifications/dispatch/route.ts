import { NextRequest, NextResponse } from "next/server";
import { processDueNotifications } from "@/lib/server/notifications";
import { createServiceClient, getAuthenticatedUser, isServerSupabaseConfigured } from "@/lib/server/supabase";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Notification service is not configured." }, { status: 503 });
  }
  const { user } = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({})) as { commentId?: string };
    const commentId = typeof body.commentId === "string" ? body.commentId.trim() : "";

    if (commentId) {
      const service = createServiceClient();
      const { data: comment, error } = await service
        .from("lead_comments")
        .select("id,user_id")
        .eq("id", commentId)
        .maybeSingle();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      if (!comment || comment.user_id !== user.id) {
        return NextResponse.json({ error: "Comment not found." }, { status: 404 });
      }
      const summary = await processDueNotifications({ commentId });
      return NextResponse.json(summary);
    }

    const summary = await processDueNotifications();
    return NextResponse.json(summary);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Notification dispatch failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
