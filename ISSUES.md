# Verified Authorization Behavior

The repository migrations enforce recent re-authentication inside PostgreSQL for direct authenticated PostgREST calls to the sensitive RPCs reviewed here. The effective `has_recent_admin_reauth()` check requires an AAL2 session, a TOTP authentication-method timestamp within the past 10 minutes, and an authentication session no older than 8 hours. The Next.js route checks are not the only enforcement boundary.

The database checks cover `grant_admin`, `revoke_admin`, authenticated `erase_team`, `grant_override`, `change_problem_statement`, `admin_correct_eligibility`, the super-admin-only settings, and `export_decisions`. Direct authenticated RPC calls to these functions therefore cannot bypass their applicable recent-reauthentication policy.

`erase_team` also grants execution to `service_role`. Its service-role branch intentionally does not require a signed-in admin; the cleanup script uses that trusted server-side path. This does not change the authorization requirements for authenticated callers.

This conclusion is based on the checked-in migrations, including `0007_security_and_cleanup_hardening.sql` and `0008_review_findings_hardening.sql`. A deployment must apply those migrations for the same database behavior to be effective; the repository alone cannot verify a remote project's migration state.

## Unscanned uploads (accepted risk)

- Unscanned uploads have no antivirus protection.
- Only MFA-verified admins with a valid admin session can download them; participants cannot.
- Each authorized unscanned-download request is audit-logged without filename or storage path.
- Open unscanned files only in a sandbox or on a managed device. Do not open them on a personal device.
- The organiser must sign off in writing before enabling this in production.

TODO: replace with a real scanner (Option A).
