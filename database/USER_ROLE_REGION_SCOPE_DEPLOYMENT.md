# User Role Region Scope Repair

Status: offline migration draft only. Do not open the `/users` route to Admin Kab/Kota or deploy the migration until it passes disposable PostgreSQL validation and the approved deployment process.

The legacy `Admins can manage roles` and `Admins can view all roles` policies use `public.is_admin()`, which includes Admin Kab/Kota. Those policies can override the intended provincial-only policy because permissive RLS policies combine with OR. The draft removes the broad policies and gives regional admins read access only to users in their own region, plus insert/delete only for the role options exposed in the regional UI (`wasit`, `panitia`, `manajer_klub`, `official_sekolah`). Provincial and Super Admins retain cross-region management.

## Validation

1. Build a fresh disposable database from the current Supabase migration baseline.
2. Run `database/scripts/preflight_20270101060000_scope_admin_user_roles_by_region.sql`.
3. Apply `database/migrations/20270101060000_scope_admin_user_roles_by_region.sql` only to that disposable database.
4. Run `database/scripts/verify_20270101060000_scope_admin_user_roles_by_region.sql` and `supabase/tests/user_roles_regional_scope_test.sql`.
5. Test direct Data API SELECT/INSERT/DELETE requests for Admin Kab/Kota across same-region, cross-region, admin-role, province-admin, Super Admin, and anon identities.
6. Only after all checks pass, promote an exact byte-identical timestamped copy to `supabase/migrations/` and deploy SQL before any UI/server change that opens regional user management.

The currently running local Supabase stack is not assumed disposable and must not be reset for this validation. No remote project has been queried or modified for this draft.
