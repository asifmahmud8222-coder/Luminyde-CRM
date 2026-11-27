import { NextRequest, NextResponse } from "next/server";
import { createSessionClient, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { appBaseUrl, createOAuthState, oauthCookieOptions } from "@/lib/server/tokens";

export async function GET(request: NextRequest) {
  if (!isServerSupabaseConfigured()) return NextResponse.json({ error: "Supabase must be configured before connecting Slack." }, { status: 503 });
  const base = appBaseUrl(request);
  const redirectUri = (process.env.SLACK_REDIRECT_URI || `${base}/api/integrations/slack/callback`).trim();
  if (!process.env.SLACK_CLIENT_ID || !process.env.SLACK_CLIENT_SECRET || !redirectUri) return NextResponse.json({ error: "Slack OAuth credentials and an HTTPS redirect URI are required." }, { status: 503 });
  try {
    const parsed = new URL(redirectUri);
    if (parsed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsed.hostname)) throw new Error();
  } catch {
    return NextResponse.json({ error: "Slack requires a valid HTTPS OAuth redirect URI (or http://localhost for local testing)." }, { status: 503 });
  }
  const supabase = await createSessionClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/", base));
  const state = createOAuthState(user.id);
  const authorize = new URL("https://slack.com/oauth/v2/authorize");
  authorize.searchParams.set("client_id", process.env.SLACK_CLIENT_ID);
  authorize.searchParams.set("scope", "chat:write,im:write,users:read,users:read.email");
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("state", state);
  const response = NextResponse.redirect(authorize);
  response.cookies.set("crm-slack-oauth-state", state, oauthCookieOptions(request));
  return response;
}
