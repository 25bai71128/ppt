import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAdminContext, type AdminContext } from "@/lib/security/admin-session";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";

export async function requireAdminPage(options?: {
  superAdminOnly?: boolean;
  currentPath?: string;
}): Promise<{ supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>; ctx: AdminContext }> {
  const supabase = await createServerSupabaseClient();
  const ctx = await getAdminContext(supabase);
  const nextPath = options?.currentPath || "/admin";

  if (!ctx || ctx.sessionExpired) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }

  if (!ctx.hasAdminAccount) {
    redirect("/dashboard");
  }

  if (ctx.aal !== "aal2") {
    redirect(`/admin/mfa?next=${encodeURIComponent(nextPath)}`);
  }

  if (options?.superAdminOnly && !ctx.isSuperAdmin) {
    redirect("/admin");
  }

  return { supabase, ctx };
}

export async function requireAdminApi(options?: {
  superAdminOnly?: boolean;
  requireRecentReauth?: boolean;
  skipDefaultRateLimit?: boolean;
}): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
      ctx: AdminContext;
    }
  | { ok: false; response: NextResponse }
> {
  const supabase = await createServerSupabaseClient();
  const ctx = await getAdminContext(supabase);

  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }

  if (ctx.sessionExpired) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Admin session expired (8h max). Please sign in again." },
        { status: 401 }
      ),
    };
  }

  if (!ctx.hasAdminAccount || !ctx.isAdmin) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  if (options?.superAdminOnly && !ctx.isSuperAdmin) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Super Admin required" }, { status: 403 }),
    };
  }

  if (options?.requireRecentReauth && !ctx.recentlyReauthenticated) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "This sensitive action requires MFA re-authentication within the last 10 minutes.",
          reauthRequired: true,
        },
        { status: 403 }
      ),
    };
  }

  if (!options?.skipDefaultRateLimit) {
    const rl = await enforceRateLimit(
      `admin_mut:${ctx.userId}`,
      RATE_LIMITS.adminMutation.limit,
      RATE_LIMITS.adminMutation.windowSeconds
    );
    if (!rl.allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Admin rate limit exceeded" },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
        ),
      };
    }
  }

  return { ok: true, supabase, ctx };
}
