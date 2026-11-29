import type { SupabaseClient } from "@supabase/supabase-js";
import { getOperationErrorMessage } from "@/lib/error-message";
import { createServiceClient, createTokenClient } from "@/lib/server/supabase";
import type { CRMUser, UserRole } from "@/lib/types";

const PROFILE_COLUMNS = "id,full_name,email,role,avatar_color,slack_user_id";

export class TeamRoleUpdateError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function mapProfileRow(row: Record<string, unknown>): CRMUser {
  return {
    id: String(row.id),
    name: String(row.full_name || "Team member"),
    email: String(row.email || ""),
    role: row.role === "admin" ? "admin" : "member",
    color: String(row.avatar_color || "#1FA463"),
    slackUserId: (row.slack_user_id as string | null) ?? null,
  };
}

/**
 * Updates a teammate's role reliably whether or not migration 0008 has been run:
 * tries the verified admin's JWT-scoped client first, then falls back to service_role.
 */
export async function updateTeamMemberRole({
  targetUserId,
  role,
  adminClient,
  accessToken,
}: {
  targetUserId: string;
  role: UserRole;
  adminClient: SupabaseClient | null;
  accessToken: string | null;
}): Promise<CRMUser> {
  const service = createServiceClient();
  const { data: existing, error: fetchError } = await service
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", targetUserId)
    .maybeSingle();

  if (fetchError) {
    throw new TeamRoleUpdateError(getOperationErrorMessage(fetchError, "Could not load team member profile."), 500);
  }
  if (!existing) {
    throw new TeamRoleUpdateError("Team member was not found.", 404);
  }
  if (existing.role === role) {
    return mapProfileRow(existing as Record<string, unknown>);
  }

  let userError: unknown = null;
  const scopedClient = accessToken ? createTokenClient(accessToken) : adminClient;
  if (scopedClient) {
    const { data, error } = await scopedClient
      .from("profiles")
      .update({ role })
      .eq("id", targetUserId)
      .select(PROFILE_COLUMNS)
      .maybeSingle();
    if (!error && data && data.role === role) {
      return mapProfileRow(data as Record<string, unknown>);
    }
    userError = error;
  }

  const { data: serviceData, error: serviceError } = await service
    .from("profiles")
    .update({ role })
    .eq("id", targetUserId)
    .select(PROFILE_COLUMNS)
    .maybeSingle();

  if (!serviceError && serviceData && serviceData.role === role) {
    return mapProfileRow(serviceData as Record<string, unknown>);
  }

  const combinedMessage = getOperationErrorMessage(serviceError ?? userError, "");
  if (/only an administrator can change a team role/i.test(combinedMessage)) {
    throw new TeamRoleUpdateError(
      "Could not update role in Supabase. Verify you are signed in as an administrator and run supabase/migrations/0008_team_role_management.sql in Supabase SQL Editor.",
      400,
    );
  }
  throw new TeamRoleUpdateError(combinedMessage || "Could not update that team member's role.", 400);
}
