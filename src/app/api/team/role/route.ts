import { NextRequest, NextResponse } from "next/server";
import { getOperationErrorMessage } from "@/lib/error-message";
import { getAuthenticatedUser, isAdministrator, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { TeamRoleUpdateError, updateTeamMemberRole } from "@/lib/server/team";
import type { UserRole } from "@/lib/types";

export const runtime = "nodejs";

async function handleRoleUpdate(request: NextRequest) {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Supabase service access is not configured." }, { status: 503 });
  }

  const { user, client, accessToken } = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    if (!await isAdministrator(user.id)) {
      return NextResponse.json({ error: "Only administrators can change team roles." }, { status: 403 });
    }

    let body: { userId?: string; role?: string };
    try {
      body = await request.json() as { userId?: string; role?: string };
    } catch {
      return NextResponse.json({ error: "Invalid team role request." }, { status: 400 });
    }

    const targetUserId = typeof body.userId === "string" ? body.userId.trim() : "";
    const role: UserRole | null = body.role === "admin" || body.role === "member" ? body.role : null;

    if (!targetUserId) {
      return NextResponse.json({ error: "Choose a team member to update." }, { status: 400 });
    }
    if (!role) {
      return NextResponse.json({ error: "Role must be either Administrator or Team member." }, { status: 400 });
    }
    if (targetUserId === user.id && role !== "admin") {
      return NextResponse.json(
        { error: "Ask another administrator before removing your own administrator access." },
        { status: 400 },
      );
    }

    const profile = await updateTeamMemberRole({
      targetUserId,
      role,
      adminClient: client,
      accessToken,
    });

    return NextResponse.json({ profile });
  } catch (cause) {
    if (cause instanceof TeamRoleUpdateError) {
      return NextResponse.json({ error: cause.message }, { status: cause.status });
    }
    console.error("[/api/team/role]", cause);
    return NextResponse.json(
      { error: getOperationErrorMessage(cause, "Could not update that team role.") },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  return handleRoleUpdate(request);
}

export async function PATCH(request: NextRequest) {
  return handleRoleUpdate(request);
}
