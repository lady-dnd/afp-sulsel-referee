# OneGate event approved, awaiting referee assignment template

Create and approve this template in OneGate, then store its returned template ID as `ONEGATE_EVENT_APPROVED_PENDING_REF_TEMPLATE_ID` on the application server. fa37a52f-24e5-1b80-6737-a139bb8bf82f

- Template name: `afp_sulsel_event_waiting_referee_assignment`
- Language: Indonesian (`id`)
- Variables: `applicant_name`, `event_name`, `event_dates`, `venue`
- Body:

```text
Halo {{applicant_name}}, pengajuan kegiatan "{{event_name}}" telah DISETUJUI oleh AFP Sulawesi Selatan.
Pelaksanaan: {{event_dates}}
Lokasi: {{venue}}
Status: Menunggu Penugasan Wasit. Surat rekomendasi akan dikirim setelah perangkat wasit ditetapkan.
```

This is the stage-one approval notice. It is distinct from the final recommendation notice sent after the recommendation document is issued.
