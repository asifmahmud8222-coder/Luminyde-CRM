import { NextRequest, NextResponse } from "next/server";
import { createSessionClient, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { appBaseUrl, createOAuthState, oauthCookieOptions } from "@/lib/server/tokens";

export async function GET(request: NextRequest) {
  if (!isServerSupabaseConfigured()) return NextResponse.json({ error: "Supabase must be configured before connecting Google Sheets." }, { status: 503 });
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return NextResponse.json({ error: "Google OAuth credentials are not configured." }, { status: 503 });
  const base = appBaseUrl(request);
  const supabase = await createSessionClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/", base));
  const state = createOAuthState(user.id);
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${base}/api/integrations/google/callback`;
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid email https://www.googleapis.com/auth/spreadsheets.readonly");
  authorize.searchParams.set("access_type", "offline");
  authorize.searchParams.set("prompt", "consent");
  authorize.searchParams.set("include_granted_scopes", "true");
  authorize.searchParams.set("state", state);
  const response = NextResponse.redirect(authorize);
  response.cookies.set("crm-google-oauth-state", state, oauthCookieOptions(request));
  return response;
}
