import { NextRequest, NextResponse } from "next/server";
import { createServiceClient, getAuthenticatedUser, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { decryptToken, encryptToken } from "@/lib/server/tokens";

interface TokenRow { id: string; access_token_ciphertext: string; refresh_token_ciphertext: string | null; expires_at: string | null }

async function getGoogleAccessToken(profileId: string) {
  const service = createServiceClient();
  const { data, error } = await service.from("integration_connections").select("id,access_token_ciphertext,refresh_token_ciphertext,expires_at").eq("provider", "google").eq("connection_scope", "user").eq("profile_id", profileId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Connect your Google account in Settings before importing a Sheet.");
  const connection = data as TokenRow;
  if (!connection.expires_at || new Date(connection.expires_at).getTime() > Date.now() + 60_000) return { token: decryptToken(connection.access_token_ciphertext), service, connection };
  if (!connection.refresh_token_ciphertext || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) throw new Error("Your Google connection has expired. Reconnect it in Settings.");
  const refreshToken = decryptToken(connection.refresh_token_ciphertext);
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: refreshToken, grant_type: "refresh_token" }), cache: "no-store" });
  const result = await response.json() as { access_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !result.access_token) throw new Error(result.error || "Google access could not be refreshed. Reconnect it in Settings.");
  const expiresAt = new Date(Date.now() + (result.expires_in ?? 3600) * 1000).toISOString();
  const { error: updateError } = await service.from("integration_connections").update({ access_token_ciphertext: encryptToken(result.access_token), expires_at: expiresAt }).eq("id", connection.id);
  if (updateError) throw updateError;
  return { token: result.access_token, service, connection: { ...connection, expires_at: expiresAt } };
}

export async function GET(request: NextRequest) {
  if (!isServerSupabaseConfigured()) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  const { user } = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const sheetUrl = request.nextUrl.searchParams.get("url") ?? "";
  const customRange = request.nextUrl.searchParams.get("range")?.trim() ?? "";
  const idMatch = sheetUrl.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!idMatch) return NextResponse.json({ error: "Paste a valid Google Sheets URL." }, { status: 400 });
  if (customRange.length > 250) return NextResponse.json({ error: "The range is too long." }, { status: 400 });
  try {
    const { token } = await getGoogleAccessToken(user.id);
    const headers = { Authorization: `Bearer ${token}` };
    const spreadsheetId = idMatch[1];
    const metadataResponse = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties`, { headers, cache: "no-store" });
    const metadata = await metadataResponse.json() as { properties?: { title?: string }; sheets?: Array<{ properties?: { title?: string } }>; error?: { message?: string } };
    if (!metadataResponse.ok) throw new Error(metadata.error?.message || "Google could not open this spreadsheet. Check that your account has access.");
    const firstTab = metadata.sheets?.[0]?.properties?.title ?? "Sheet1";
    const defaultRange = `'${firstTab.replace(/'/g, "''")}'!A1:Z5000`;
    const range = customRange || defaultRange;
    const valuesResponse = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`, { headers, cache: "no-store" });
    const result = await valuesResponse.json() as { values?: unknown[][]; error?: { message?: string } };
    if (!valuesResponse.ok) throw new Error(result.error?.message || "The selected range could not be read.");
    return NextResponse.json({ title: metadata.properties?.title ?? "Google Sheet", range, values: result.values ?? [] });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Google Sheets import failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
