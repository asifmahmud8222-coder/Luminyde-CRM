import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export function isServerSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export async function createSessionClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) {
          try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); }
          catch { /* Server Components cannot mutate cookies; route handlers can. */ }
        },
      },
    },
  );
}

export function createServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service role credentials are not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function getAuthenticatedUser(request?: Request): Promise<{ user: User | null; client: Awaited<ReturnType<typeof createSessionClient>> | null }> {
  if (!isServerSupabaseConfigured()) return { user: null, client: null };
  const client = await createSessionClient();
  const authHeader = request?.headers.get("authorization");
  const bearerToken = authHeader && /^bearer\s+/i.test(authHeader) ? authHeader.replace(/^bearer\s+/i, "").trim() : "";

  const { data } = await client.auth.getUser();
  if (data.user) return { user: data.user, client };

  if (bearerToken) {
    const bearerResult = await client.auth.getUser(bearerToken);
    if (bearerResult.data.user) {
      return { user: bearerResult.data.user, client };
    }
  }
  return { user: null, client };
}

export async function isAdministrator(userId: string) {
  const service = createServiceClient();
  const { data, error } = await service.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message || "Could not verify administrator permissions.");
  return data?.role === "admin";
}
