import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const draftPath = path.join(root, "database/migrations/20261230160000_onegate_whatsapp_management_foundation.sql");
const mirrorPath = path.join(root, "supabase/migrations/20261230160000_onegate_whatsapp_management_foundation.sql");

describe("OneGate WhatsApp management database foundation", () => {
  it("provides mirrored foundation migrations", () => {
    const draft = fs.readFileSync(draftPath, "utf8");
    const mirror = fs.readFileSync(mirrorPath, "utf8");
    expect(mirror).toBe(draft);
  });

  it("creates the ten OWMC tables with UUID, timestamps, constraints, and indexes", () => {
    const sql = fs.readFileSync(draftPath, "utf8");
    const tables = [
      "whatsapp_device_settings",
      "whatsapp_device_health_logs",
      "whatsapp_notification_templates",
      "whatsapp_notification_settings",
      "whatsapp_notification_logs",
      "whatsapp_notification_queue",
      "whatsapp_delivery_events",
      "whatsapp_audit_logs",
      "whatsapp_notification_recipients",
      "whatsapp_otp_challenges",
    ];

    for (const table of tables) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
    }
    expect(sql).toContain("gen_random_uuid()");
    expect(sql).toContain("created_at timestamptz NOT NULL DEFAULT now()");
    expect(sql).toContain("whatsapp_device_settings_single_active");
    expect(sql).toContain("whatsapp_notification_queue_ready_idx");
  });

  it("seeds the approved template keys and hardens OTP storage", () => {
    const sql = fs.readFileSync(draftPath, "utf8");
    for (const key of [
      "OTP_VERIFICATION",
      "REFEREE_ASSIGNMENT",
      "MATCH_SCHEDULE",
      "MATCH_SCHEDULE_UPDATE",
      "OFFICIAL_ANNOUNCEMENT",
      "CPD_REMINDER",
      "COURSE_REMINDER",
    ]) {
      expect(sql).toContain(`('${key}'`);
    }
    expect(sql).toContain("otp_hash text NOT NULL");
    expect(sql).toContain("max_attempts integer NOT NULL DEFAULT 5");
  });

  it("does not expose tables publicly and applies admin RLS", () => {
    const sql = fs.readFileSync(draftPath, "utf8");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon");
    expect(sql).toContain("public.is_admin(auth.uid())");
    expect(sql).not.toContain("api_key_ciphertext");
  });
});
