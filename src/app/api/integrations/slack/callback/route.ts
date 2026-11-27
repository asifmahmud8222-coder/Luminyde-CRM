import { NextRequest, NextResponse } from "next/server";
import { syncSlackProfilesFromWorkspace } from "@/lib/server/notifications";
import { appBaseUrl, encryptToken, oauthCookieOptions, verifyAndConsumeOAuthState } from "@/lib/server/tokens";
import { createServiceClient, createSessionClient, isServerSupabaseConfigured } from "@/lib/server/supabase";

export async function GET(request: NextRequest) {
  const base = appBaseUrl(request);
  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  const expectedState = request.cookies.get("crm-slack-oauth-state")?.value;
  const clearCookie = (response: NextResponse) => {
    response.cookies.set("crm-slack-oauth-state", "", { ...oauthCookieOptions(request), maxAge: 0 });
    return response;
  };

  const memoryValidation = state ? verifyAndConsumeOAuthState(state) : { valid: false };
  const isValidState = Boolean(state && ((expectedState && state === expectedState) || memoryValidation.valid));

  if (!state || !isValidState) {
    console.error("Slack OAuth state mismatch", { state, expectedState, memoryValid: memoryValidation.valid });
    return clearCookie(NextResponse.redirect(new URL("/settings?integration_error=OAuth state verification failed. Please try connecting again.", base)));
  }

  if (request.nextUrl.searchParams.has("error")) {
    const slackError = request.nextUrl.searchParams.get("error") || "access_denied";
    return clearCookie(NextResponse.redirect(new URL(`/settings?integration_error=${encodeURIComponent(`Slack access was not granted: ${slackError}`)}`, base)));
  }

  const redirectUri = (process.env.SLACK_REDIRECT_URI || `${base}/api/integrations/slack/callback`).trim();
  if (!code || !isServerSupabaseConfigured() || !process.env.SLACK_CLIENT_ID || !process.env.SLACK_CLIENT_SECRET || !redirectUri) {
    return clearCookie(NextResponse.redirect(new URL("/settings?integration_error=Slack configuration missing in environment variables", base)));
  }

  try {
    const sessionClient = await createSessionClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    const targetUserId = user?.id || memoryValidation.userId;
    if (!targetUserId) {
      return clearCookie(NextResponse.redirect(new URL("/settings?integration_error=User session expired during authentication. Please refresh and try again.", base)));
    }

    const form = new URLSearchParams({
      code,
      client_id: process.env.SLACK_CLIENT_ID,
      client_secret: process.env.SLACK_CLIENT_SECRET,
      redirect_uri: redirectUri,
    });
    const exchange = await fetch("https://slack.com/api/oauth.v2.access", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      cache: "no-store",
    });
    const result = await exchange.json() as { ok?: boolean; error?: string; access_token?: string; authed_user?: { id?: string }; team?: { id?: string; name?: string } };
    if (!exchange.ok || !result.ok || !result.access_token || !result.authed_user?.id || !result.team?.id) {
      const err = result.error || exchange.statusText || "Slack did not return a usable workspace connection.";
      throw new Error(`Slack API error: ${err}`);
    }
    if (!process.env.CRM_TOKEN_ENCRYPTION_KEY) {
      throw new Error("CRM_TOKEN_ENCRYPTION_KEY is not configured in .env.local");
    }

    const service = createServiceClient();
    const { error: profileError } = await service.from("profiles").update({ slack_user_id: result.authed_user.id }).eq("id", targetUserId);
    if (profileError) throw new Error(`Could not update user profile: ${profileError.message}`);

    const { error: clearError } = await service.from("integration_connections").delete().eq("provider", "slack").eq("connection_scope", "workspace").eq("external_account_id", result.team.id);
    if (clearError) throw new Error(`Could not clear old connection: ${clearError.message}`);

    const { error: saveError } = await service.from("integration_connections").insert({
      provider: "slack",
      connection_scope: "workspace",
      external_account_id: result.team.id,
      access_token_ciphertext: encryptToken(result.access_token),
      metadata: { workspace: result.team.name ?? "Slack workspace" },
    });
    if (saveError) throw new Error(`Could not save connection credentials: ${saveError.message}`);

    await syncSlackProfilesFromWorkspace(result.access_token, service).catch((syncCause) => {
      console.warn("Slack teammate sync after OAuth failed:", syncCause);
    });

    return clearCookie(NextResponse.redirect(new URL("/settings?connected=slack", base)));
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Slack OAuth connection failed.";
    console.error("Slack OAuth callback failed:", cause);
    return clearCookie(NextResponse.redirect(new URL(`/settings?integration_error=${encodeURIComponent(message)}`, base)));
  }
}
