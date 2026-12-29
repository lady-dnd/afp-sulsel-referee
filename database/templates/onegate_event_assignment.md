# OneGate referee assignment template

Create and approve this WhatsApp template in OneGate, then set its returned template ID as `ONEGATE_EVENT_ASSIGNMENT_TEMPLATE_ID` on the application server.

- Template name: `afp_sulsel_penugasan_wasit`
- Language: Indonesian (`id`)
- Variables: `referee_name`, `assignment_role`, `competition_name`, `kickoff_time`, `match_date`, `venue`, `assignment_status`
- Body:

```text
Halo {{referee_name}}, Anda ditugaskan sebagai {{assignment_role}} pada {{competition_name}}.
Jadwal: {{match_date}}, pukul {{kickoff_time}}.
Lokasi: {{venue}}.
Status: {{assignment_status}}.
AFP Sulsel
```

The admin test-send path currently reuses this template. Assignment notifications have a readable plain-text fallback if no template ID is configured or OneGate rejects the template with HTTP 400/404.