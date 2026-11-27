import { NextRequest, NextResponse } from "next/server";
import { appBaseUrl } from "@/lib/server/tokens";
import { createServiceClient, getAuthenticatedUser, isAdministrator, isServerSupabaseConfigured } from "@/lib/server/supabase";

export async function POST(request: NextRequest) {
  if (!isServerSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: "Supabase service access is not configured." }, { status: 503 });
  const { user } = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  try {
    if (!await isAdministrator(user.id)) return NextResponse.json({ error: "Only administrators can invite team members." }, { status: 403 });
    const body = await request.json() as { name?: string; email?: string };
    const name = body.name?.trim() ?? "";
    const email = body.email?.trim().toLowerCase() ?? "";
    if (name.length < 2 || name.length > 120) return NextResponse.json({ error: "Enter a name between 2 and 120 characters." }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid work email address." }, { status: 400 });
    const service = createServiceClient();
    const redirectTo = `${appBaseUrl(request)}/`;
    const { data, error } = await service.auth.admin.inviteUserByEmail(email, { data: { full_name: name }, redirectTo });
    if (!error) return NextResponse.json({ invited: true, userId: data.user?.id });

    if (/rate limit|too many/i.test(error.message)) {
      const { data: linkData, error: linkError } = await service.auth.admin.generateLink({
        type: "invite",
        email,
        options: { data: { full_name: name }, redirectTo },
      });
      if (!linkError && linkData?.properties?.action_link) {
        return NextResponse.json({
          invited: true,
          userId: linkData.user?.id,
          actionLink: linkData.properties.action_link,
          emailFallback: true,
        });
      }
      return NextResponse.json({ error: linkError?.message || error.message }, { status: 429 });
    }

    return NextResponse.json({ error: error.message }, { status: 400 });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "The invitation could not be sent.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
