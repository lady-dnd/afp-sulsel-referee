# OneGate event completion template

Create and approve this WhatsApp template in OneGate, then set its returned template ID as `ONEGATE_EVENT_COMPLETION_TEMPLATE_ID` on the application server.

- Template name: `afp_sulsel_event_selesai_honor`
- Language: Indonesian (`id`)
- Variables: `referee_name`, `event_name`, `role_label`
- Body:

```text
Halo {{referee_name}}, event {{event_name}} telah selesai.
Terima kasih atas tugas Anda sebagai {{role_label}}.
Honor Anda akan segera diproses.
AFP Sulsel
```

The sender provides a plain-text fallback with the same information.