# OneGate honor verified template

Create and approve this WhatsApp template in OneGate, then set its returned template ID as `ONEGATE_HONOR_VERIFIED_TEMPLATE_ID` on the application server.

- Template name: `afp_sulsel_honor_verified`
- Language: Indonesian (`id`)
- Variables: `referee_name`, `event_name`, `amount`
- Body:

```text
Halo {{referee_name}}, honor Anda untuk {{event_name}} sebesar {{amount}} telah terverifikasi.
AFP Sulsel
```

The `amount` value is sent formatted as Indonesian Rupiah. The sender provides a plain-text fallback with the same information.