# OneGate event recommendation approval template

Create and approve this WhatsApp template in OneGate, then set its returned template ID as `ONEGATE_RECOMMENDATION_TEMPLATE_ID` on the application server. `ONEGATE_EVENT_APPROVAL_TEMPLATE_ID` is also accepted as a legacy alias.

- Template name: `afp_sulsel_event_recommendation_approved`
- Language: Indonesian (`id`)
- Variables: `applicant_name`, `event_name`, `document_number`, `verify_url`
- Body:

```text
Halo {{applicant_name}}, pengajuan event "{{event_name}}" telah resmi disetujui oleh Asosiasi Futsal Provinsi (AFP) Sulawesi Selatan.
Surat Rekomendasi Resmi No. {{document_number}} telah diterbitkan.
Unduh dan verifikasi keabsahan dokumen Anda di: {{verify_url}}
```

This WhatsApp notification is dispatched after the recommendation document has been issued. Its plain-text fallback contains the same four values.