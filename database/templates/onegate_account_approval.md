# OneGate account approval template

Create an approved WhatsApp template in OneGate, then set the returned template ID as `ONEGATE_ACCOUNT_APPROVAL_TEMPLATE_ID` on the application server.

- Template name: `afp_sulsel_account_approved`
- Language: Indonesian
- Variables: `full_name`, `requested_role`, `region_name`
- Body:

```text
Halo {{full_name}}, akun AFP Sulsel Anda telah diverifikasi dan disetujui admin.
Peran: {{requested_role}}
Wilayah: {{region_name}}
Silakan masuk ke aplikasi untuk mulai menggunakan layanan.
Jangan bagikan kata sandi atau kode OTP.
```

The approval sender uses the configured OneGate template when its ID is set. Without an ID, it sends the equivalent plain-text message through OneGate.