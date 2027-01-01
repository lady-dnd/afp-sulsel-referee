# Production and Staging Environment Checklist

Set values through the deployment secret manager. Never commit values to the repository, print them in logs, or place them in client-visible configuration. Verify production and staging independently; use isolated credentials and destinations for staging.

- OneGate: `ONEGATE_API_BASE_URL`, `ONEGATE_DEVICE_KEY`, `ONEGATE_WEBHOOK_SECRET`, and each configured `ONEGATE_*_TEMPLATE_ID`.
- Scheduled cleanup and backups: `CLEANUP_CRON_SECRET`, `BACKUP_CRON_SECRET`.
- Google Drive integration: `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`.
- Email: `RESEND_API_KEY` when Resend is enabled.
- Meta integration: required `META_*` credentials and webhook verification settings when the Meta provider is enabled.

For each enabled integration, verify secret rotation ownership, environment separation, least privilege, webhook URL/signature configuration, and a documented rotation procedure. Confirm no real WhatsApp or email delivery occurs in staging unless explicitly approved.