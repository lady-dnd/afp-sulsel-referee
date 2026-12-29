# OneGate WhatsApp templates

These nine templates correspond to template-based WhatsApp notifications currently dispatched by the application. Create and approve each template in OneGate, then store its returned template ID in the server environment variable listed below. Do not put template IDs or provider credentials in browser code.

| Notification | OneGate template name | Server environment variable | Dispatch behavior |
| --- | --- | --- | --- |
| Account registration | `afp_sulsel_pendaftaran_akun` | `ONEGATE_ACCOUNT_REGISTRATION_TEMPLATE_ID` | Uses the active WhatsApp provider. |
| Account approval | `afp_sulsel_account_approved` | `ONEGATE_ACCOUNT_APPROVAL_TEMPLATE_ID` | Uses the active WhatsApp provider. |
| Referee assignment | `afp_sulsel_penugasan_wasit` | `ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID` | Uses the active WhatsApp provider; also used by the current admin test-send path. |
| Event approved, awaiting referee assignment | `afp_sulsel_event_waiting_referee_assignment` | `ONEGATE_EVENT_APPROVED_PENDING_REF_TEMPLATE_ID` | Uses the active provider before referee assignment is finalized. |
| Event recommendation approval | `afp_sulsel_event_recommendation_approved` | `ONEGATE_RECOMMENDATION_TEMPLATE_ID` (legacy alias: `ONEGATE_EVENT_APPROVAL_TEMPLATE_ID`) | Uses the active WhatsApp provider after the recommendation document is issued. |
| Referee assignment letter | `afp_sulsel_event_referee_assignment` | `ONEGATE_REFEREE_ASSIGNMENT_LETTER_TEMPLATE_ID` | Uses a separate template because its 8 variables differ from routine assignment notifications. |
| Event completion | `afp_sulsel_event_selesai_honor` | `ONEGATE_EVENT_COMPLETION_TEMPLATE_ID` | Uses the active WhatsApp provider. |
| Honor verified | `afp_sulsel_honor_verified` | `ONEGATE_HONOR_VERIFIED_TEMPLATE_ID` | Uses the active WhatsApp provider. |
| Honor disbursed | `afp_sulsel_honor_disbursed` | `ONEGATE_HONOR_TEMPLATE_ID` | Uses the active WhatsApp provider. |

Each linked file contains the exact variable names and suggested Indonesian body. When a template ID is absent, the sender submits its plain-text message. If OneGate explicitly rejects a configured template with HTTP 400 or 404, the shared sender retries once as plain text when that notification provides a text fallback.

Event submission/rejection, honor rejection, and license-expiry reminders do not currently dispatch WhatsApp messages. The admin's test-send path reuses the routine assignment template rather than defining a separate notification template.