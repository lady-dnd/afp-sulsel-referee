# OneGate account registration template

Create an approved WhatsApp template in OneGate with these values, then set the returned template ID as `ONEGATE_ACCOUNT_REGISTRATION_TEMPLATE_ID` on the application server.

- Template name: `afp_sulsel_pendaftaran_akun`
- Language: Indonesian
- Variables: `full_name`, `email`, `requested_role`, `region_name`
- Body:

```text
Halo {{full_name}}, pendaftaran akun AFP Sulsel Anda telah kami terima.
Email: {{email}}
Peran: {{requested_role}}
Wilayah: {{region_name}}
Status: menunggu verifikasi admin. Kami akan menghubungi Anda melalui WhatsApp ini jika diperlukan.
Jangan bagikan kata sandi atau kode OTP.
```

The app's OneGate request sends the variable names above. If the template is not yet configured or OneGate rejects its ID, the sender falls back once to the equivalent plain-text notification.