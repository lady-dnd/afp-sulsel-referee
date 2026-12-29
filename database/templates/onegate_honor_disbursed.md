# OneGate honor disbursed template

Create and approve this WhatsApp template in OneGate, then set its returned template ID as `ONEGATE_HONOR_TEMPLATE_ID` on the application server.

- Template name: `afp_sulsel_honor_disbursed`
- Language: Indonesian (`id`)
- Variables: `referee_name`, `event_name`, `amount`, `payment_reference`
- Body:

```text
Halo {{referee_name}}, honor Anda untuk {{event_name}} sebesar {{amount}} telah dicairkan.
Referensi pembayaran: {{payment_reference}}.
AFP Sulsel
```

The `amount` value is sent formatted as Indonesian Rupiah. The sender provides a plain-text fallback with the same information.