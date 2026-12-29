# OneGate WhatsApp Management Center Deployment

## Status

The OWMC migrations are drafts. They have not been applied to production or staging.

## Required Secrets

Set these server-side Supabase secrets only:

- `ONEGATE_API_KEY`
- `ONEGATE_API_URL=https://api.onegate.id/onegate/v1`
- `OTP_HASH_SECRET`

Do not add any of these secrets to browser environment variables or PostgreSQL settings.

## Migration Order

1. Back up the target database.
2. Apply `20261230160000_onegate_whatsapp_management_foundation.sql`.
3. Apply `20261230170000_onegate_whatsapp_queue_otp_operations.sql`.
4. Verify all ten OWMC tables have RLS enabled.
5. Verify `super_admin` exists in `public.app_role` and `public.is_admin(uuid)` includes it.
6. Verify no raw OneGate key column is present in public tables.

The Supabase mirror migration names must match the database mirror names.

## Health and Queue Scheduling

Deploy the server tasks, then configure external Supabase Cron or platform scheduling to invoke:

- `check-whatsapp-device` every five minutes.
- `process-whatsapp-queue` every one minute.
- `cleanup_expired_whatsapp_otp` daily or as part of the queue schedule.

Cron invocation must use signed server authentication or a dedicated cron secret. It must never call OneGate directly from browser code.

## Pairing

The application only exposes the external OneGate dashboard link until an officially documented dashboard pairing API is confirmed. Do not implement QR scraping or undocumented QR endpoints.

## OTP

- OTP lifetime is five minutes.
- Maximum attempts are five.
- Requests are rate-limited per authenticated user.
- OTP values are sent by OneGate and stored only as HMAC SHA-256 candidates; no verification session is created.

## Verification

Run:

```powershell
bun run typecheck
bun run test src/test/onegate-foundation-contract.test.ts src/test/whatsapp-device-health.test.ts src/test/onegate-otp-queue-contract.test.ts
bun run build
```

Do not use production OneGate credentials or send real WhatsApp messages during local tests.

## Outstanding Integration

- Confirm official pairing endpoints before enabling dashboard QR pairing.
- Configure Supabase Cron after deployment credentials are available.
- Connect assignment, schedule, announcement, course, and CPD module triggers to `send-whatsapp-notification`.
- Confirm OneGate delivery webhook authentication if future receipt processing is enabled.
