import type { EmailOtpType } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createSessionClient, isServerSupabaseConfigured } from "@/lib/server/supabase";
import { appBaseUrl } from "@/lib/server/tokens";

export async function GET(request: NextRequest) {
  const base = appBaseUrl(request);
  if (!isServerSupabaseConfigured()) {
    return NextResponse.redirect(new URL("/", base));
  }

  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const next = url.searchParams.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  const supabase = await createSessionClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const target = type === "recovery" || type === "invite" ? `/reset-password?type=${type}` : safeNext;
      return NextResponse.redirect(new URL(target, base));
    }
    return NextResponse.redirect(new URL(`/?error=access_denied&error_description=${encodeURIComponent(error.message)}`, base));
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) {
      const target = type === "recovery" || type === "invite" ? `/?auth_flow=${type}` : safeNext;
      return NextResponse.redirect(new URL(target, base));
    }
    return NextResponse.redirect(new URL(`/?error=access_denied&error_description=${encodeURIComponent(error.message)}`, base));
  }

  return NextResponse.redirect(new URL(safeNext, base));
}
