import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl, encryptToken, oauthCookieOptions, verifyAndConsumeOAuthState } from "@/lib/server/tokens";
import { createServiceClient, createSessionClient, isServerSupabaseConfigured } from "@/lib/server/supabase";

interface GoogleTokenResponse { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }

export async function GET(request: NextRequest) {
  const base = appBaseUrl(request);
  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  const expectedState = request.cookies.get("crm-google-oauth-state")?.value;
  const clearCookie = (response: NextResponse) => {
    response.cookies.set("crm-google-oauth-state", "", { ...oauthCookieOptions(request), maxAge: 0 });
    return response;
  };
  const memoryValidation = state ? verifyAndConsumeOAuthState(state) : { valid: false };
  const isValidState = Boolean(state && ((expectedState && state === expectedState) || memoryValidation.valid));
  if (!state || !isValidState) return clearCookie(NextResponse.redirect(new URL("/settings?integration_error=google_state", base)));
  if (request.nextUrl.searchParams.has("error")) return clearCookie(NextResponse.redirect(new URL("/settings?integration_error=google_denied", base)));
  if (!code || !isServerSupabaseConfigured() || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return clearCookie(NextResponse.redirect(new URL("/settings?integration_error=google_config", base)));
  try {
    const sessionClient = await createSessionClient();
    const { data: { user } } = await sessionClient.auth.getUser();
    const targetUserId = user?.id || memoryValidation.userId;
    if (!targetUserId) return clearCookie(NextResponse.redirect(new URL("/", base)));
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${base}/api/integrations/google/callback`;
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: "authorization_code" }), cache: "no-store" });
    const tokens = await tokenResponse.json() as GoogleTokenResponse;
    if (!tokenResponse.ok || !tokens.access_token) throw new Error(tokens.error || "Google did not return an access token.");
    if (!process.env.CRM_TOKEN_ENCRYPTION_KEY) throw new Error("Token encryption is not configured.");
    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store" });
    const account = await profileResponse.json() as { id?: string; email?: string };
    if (!profileResponse.ok || !account.id) throw new Error("Google account identity could not be read.");
    const service = createServiceClient();
    const { error: clearError } = await service.from("integration_connections").delete().eq("provider", "google").eq("connection_scope", "user").eq("profile_id", targetUserId);
    if (clearError) throw clearError;
    const { error: saveError } = await service.from("integration_connections").insert({
      provider: "google", connection_scope: "user", profile_id: targetUserId, external_account_id: account.id,
      access_token_ciphertext: encryptToken(tokens.access_token),
      refresh_token_ciphertext: tokens.refresh_token ? encryptToken(tokens.refresh_token) : null,
      expires_at: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
      metadata: { email: account.email ?? "" },
    });
    if (saveError) throw saveError;
    return clearCookie(NextResponse.redirect(new URL("/settings?connected=google", base)));
  } catch (cause) {
    console.error("Google OAuth callback failed", cause);
    return clearCookie(NextResponse.redirect(new URL("/settings?integration_error=google_exchange", base)));
  }
}
