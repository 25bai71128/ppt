import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { getAdminContext } from "@/lib/security/admin-session";

describe("Admin session context", () => {
  it("expires an authenticated admin session when no access token is available", async () => {
    const supabase = {
      auth: {
        getUser: async () => ({
          data: { user: { id: "admin-user" } },
          error: null,
        }),
        getSession: async () => ({
          data: { session: null },
          error: null,
        }),
        mfa: {
          getAuthenticatorAssuranceLevel: async () => ({
            data: { currentLevel: "aal2" },
            error: null,
          }),
        },
      },
      rpc: async () => ({ data: true, error: null }),
    } as unknown as SupabaseClient;

    const context = await getAdminContext(supabase);

    expect(context).toMatchObject({
      userId: "admin-user",
      hasAdminAccount: true,
      aal: "aal2",
      sessionExpired: true,
      isAdmin: false,
      isSuperAdmin: false,
    });
  });
});
