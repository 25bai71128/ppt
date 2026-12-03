# Known Security / Architecture Limitations

## 1. 10-Minute MFA Re-Authentication Window Enforced at App Server Layer Only (`revoke_admin`, `erase_team`)

- **Affected RPCs:** `public.revoke_admin(uuid)` and `public.erase_team(uuid, text)` in [0004_team_update_revoke_erase_rpcs.sql](supabase/migrations/0004_team_update_revoke_erase_rpcs.sql) (and `public.grant_admin` / `public.grant_override` in [0003_submissions_tables_and_core_rpcs.sql](supabase/migrations/0003_submissions_tables_and_core_rpcs.sql)).
- **Current Behaviour:**
  - The Next.js API routes (`POST/DELETE /api/admin/admins`, `POST /api/admin/erase-team`, `POST /api/admin/override`, `POST /api/admin/settings`, `GET /api/admin/export`) enforce `requireRecentReauth: true` via [require-admin.ts](src/lib/security/require-admin.ts) and [admin-session.ts](src/lib/security/admin-session.ts), checking that the JWT `amr` authentication timestamp is within the last 10 minutes (`TEN_MINUTES_SECONDS`).
  - Inside PostgreSQL, the `SECURITY DEFINER` RPCs verify `public.is_super_admin()`, which confirms `admin_users.role = 'super_admin'` and `auth.jwt() ->> 'aal' = 'aal2'`, but do **not** inspect `auth.jwt() -> 'amr'` timestamps in SQL.
- **Risk / Impact:** A direct PostgREST client holding a valid `AAL2` Super Admin session older than 10 minutes (up to session expiry) could invoke those RPCs directly, bypassing the 10-minute recent re-auth check enforced by the Next.js API routes.
- **Status:** Accepted as a documented MVP limitation; no SQL or server code changes planned here.
