# OneGate referee assignment letter template

Create and approve this template in OneGate, then store its returned template ID as `ONEGATE_REFEREE_ASSIGNMENT_LETTER_TEMPLATE_ID` on the application server.

- Template name: `afp_sulsel_event_referee_assignment`
- Language: Indonesian (`id`)
- Variables: `referee_name`, `role`, `event_name`, `event_dates`, `venue`, `document_number`, `confirmation_status`, `verify_url`
- Body:

```text
Halo {{referee_name}}, Anda tercatat sebagai {{role}} untuk kegiatan "{{event_name}}".
Pelaksanaan: {{event_dates}}
Lokasi: {{venue}}
Nomor Surat Tugas Wasit: {{document_number}}
Status Konfirmasi: {{confirmation_status}}
Verifikasi dan unduh Surat Tugas: {{verify_url}}
```

Do not use the routine assignment template ID here. Routine assignment notifications use `ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID` and a different seven-variable schema.
