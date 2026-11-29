import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl } from "@/lib/server/tokens";
import { createServiceClient, getAuthenticatedUser, isAdministrator, isServerSupabaseConfigured } from "@/lib/server/supabase";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Supabase service access is not configured." }, { status: 503 });
  }
  const { user } = await getAuthenticatedUser(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  try {
    if (!await isAdministrator(user.id)) {
      return NextResponse.json({ error: "Only administrators can generate password reset links." }, { status: 403 });
    }

    const body = await request.json() as { email?: string };
    const email = body.email?.trim().toLowerCase() ?? "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "A valid teammate email address is required." }, { status: 400 });
    }

    const service = createServiceClient();
    const { data, error } = await service.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${appBaseUrl(request)}/` },
    });
    if (error || !data?.properties?.action_link) {
      return NextResponse.json({ error: error?.message || "Could not generate a password reset link." }, { status: 400 });
    }

    return NextResponse.json({
      email,
      actionLink: data.properties.action_link,
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Could not generate a password reset link.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
