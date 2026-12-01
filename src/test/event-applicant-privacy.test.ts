import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("event applicant contact privacy contract", () => {
  it("moves legacy contacts into a private event-linked table and clears public event values", () => {
    const migration = read("database/migrations/0019_protect_applicant_contact_privacy.sql");

    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.event_applicant_contacts");
    expect(migration).toContain("event_id uuid NOT NULL UNIQUE REFERENCES public.events(id) ON DELETE CASCADE");
    expect(migration).toContain("INSERT INTO public.event_applicant_contacts (event_id, applicant_phone, applicant_email)");
    expect(migration).toContain("ON CONFLICT (event_id) DO UPDATE SET");
    expect(migration).toContain("SET applicant_phone = NULL");
    expect(migration).toContain("CREATE TRIGGER capture_event_applicant_contact");
    expect(migration).toContain("SECURITY DEFINER");
    expect(migration).toContain("SET search_path = ''");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.capture_event_applicant_contact() FROM PUBLIC, anon, authenticated");
    expect(migration).not.toMatch(/DROP COLUMN\s+IF EXISTS\s+applicant_(phone|email)/i);
  });

  it("limits contact table grants and RLS policies to province admins, matching regional admins, and event creators", () => {
    const migration = read("database/migrations/0019_protect_applicant_contact_privacy.sql");

    expect(migration).toContain("REVOKE ALL ON TABLE public.event_applicant_contacts FROM anon, authenticated");
    expect(migration).toContain("GRANT SELECT, INSERT, UPDATE ON TABLE public.event_applicant_contacts TO authenticated");
    expect(migration).toContain("ALTER TABLE public.event_applicant_contacts ENABLE ROW LEVEL SECURITY");
    expect(migration.match(/CREATE POLICY "Admins and event creators can (view|insert|update) applicant contacts"/g)).toHaveLength(3);
    expect(migration).toContain("public.is_admin_provinsi((SELECT auth.uid()))");
    expect(migration).toContain("public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)");
    expect(migration).toContain("e.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))");
    expect(migration).toContain("e.created_by = (SELECT auth.uid())");
    expect(migration).toContain("WITH CHECK (");
    expect(migration).not.toContain("CREATE POLICY \"Anyone");
  });

  it("writes contact data only to the private table and reads it for approval snapshots", () => {
    const hook = read("src/hooks/useEvents.ts");
    const task = read("src/server/edge/send-event-notification.ts");
    const submission = read("src/routes/events.submit.tsx");
    const eventInsert = hook.match(/\.from\("events"\)\s*\.insert\(\{([\s\S]*?)\}\s*as never\)/)?.[1] ?? "";

    expect(eventInsert).not.toContain("applicant_phone");
    expect(eventInsert).not.toContain("applicant_email");
    expect(hook).toContain('.from("event_applicant_contacts" as never)');
    expect(hook).toContain('.upsert({');
    expect(hook).toContain("applicant_phone: contact?.applicant_phone ?? null");
    expect(hook).toContain("applicant_email: contact?.applicant_email ?? null");
    expect(task).toContain('.from("event_applicant_contacts" as never)');
    expect(task).toContain("applicantEmail = applicantContact?.applicant_email ?? null");
    expect(task).toContain("applicantPhone = applicantContact?.applicant_phone ?? null");
    expect(submission).toContain("applicant_phone: normalizedApplicantPhone");
    expect(submission).toContain("applicant_email: formData.applicantEmail.trim()");
  });
});