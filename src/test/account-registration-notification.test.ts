import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildAccountApprovalNotification,
  buildAccountRegistrationNotification,
  buildIncompleteAccountWarningNotification,
} from "@/lib/accountRegistration";
import {
  buildAdminNewAccountNotification,
  buildAdminNewEventNotification,
} from "@/lib/adminNotifications";

const databaseMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261229160000_account_registration_notifications.sql`,
  "utf8",
);
const supabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/20261229160000_account_registration_notifications.sql`,
  "utf8",
);
const approvalDatabaseMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261229170000_account_approval_whatsapp_notification.sql`,
  "utf8",
);
const approvalSupabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/20261229170000_account_approval_whatsapp_notification.sql`,
  "utf8",
);
const approvalProviderDatabaseMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261230130000_allow_active_provider_for_account_approval.sql`,
  "utf8",
);
const approvalProviderSupabaseMigration = readFileSync(
  `${process.cwd()}/supabase/migrations/20261230130000_allow_active_provider_for_account_approval.sql`,
  "utf8",
);
const pendingApprovalRoute = readFileSync(
  `${process.cwd()}/src/routes/pending-approval.tsx`,
  "utf8",
);
const notificationHandler = readFileSync(
  `${process.cwd()}/src/server/edge/send-account-registration-notification.ts`,
  "utf8",
);
const approvalNotificationHandler = readFileSync(
  `${process.cwd()}/src/server/edge/send-account-approval-notification.ts`,
  "utf8",
);
const eventNotificationHandler = readFileSync(
  `${process.cwd()}/src/server/edge/send-event-notification.ts`,
  "utf8",
);

describe("account registration notifications", () => {
  it("builds named OneGate variables and a safe text fallback", () => {
    const content = buildAccountRegistrationNotification({
      fullName: "Ayu",
      email: "ayu@example.test",
      requestedRole: "wasit",
      regionName: "Makassar",
    });

    expect(content.variables).toEqual({
      full_name: "Ayu",
      email: "ayu@example.test",
      requested_role: "Wasit Futsal",
      region_name: "Makassar",
    });
    expect(content.text).toContain("menunggu verifikasi admin");
    expect(content.text).toContain("Jangan bagikan kata sandi atau kode OTP");
    expect(content.text).not.toContain("{{");
  });

  it("builds an approval message without exposing credentials", () => {
    const content = buildAccountApprovalNotification({
      fullName: "Ayu",
      email: "ayu@example.test",
      requestedRole: "wasit",
      regionName: "Makassar",
    });

    expect(content.variables).toEqual({
      full_name: "Ayu",
      requested_role: "Wasit Futsal",
      region_name: "Makassar",
    });
    expect(content.text).toContain("telah diverifikasi dan disetujui admin");
    expect(content.text).not.toContain("ayu@example.test");
    expect(content.text).not.toContain("{{");
  });

  it("builds a seven-day incomplete-account warning with a completion link", () => {
    const content = buildIncompleteAccountWarningNotification({
      fullName: "Ayu",
      requestedRole: "wasit",
      deadlineDate: "2027-01-08",
      actionUrl: "https://afpsulsel.com/profile/complete",
    });

    expect(content.variables).toMatchObject({ full_name: "Ayu", requested_role: "Wasit Futsal" });
    expect(content.text).toContain("8 Januari 2027");
    expect(content.text).toContain("https://afpsulsel.com/profile/complete");
    expect(content.text).toContain("Jangan bagikan kata sandi atau kode OTP");
  });

  it("builds admin account and event messages with review links and text fallbacks", () => {
    const account = buildAdminNewAccountNotification({
      fullName: "Ayu",
      requestedRole: "wasit",
      regionName: "Makassar",
      submittedAt: "2027-01-01T10:00:00Z",
      reviewUrl: "https://afpsulsel.com/user-approvals",
    });
    const event = buildAdminNewEventNotification({
      eventName: "Piala Futsal",
      organizerName: "Panitia AFP",
      regionName: "Gowa",
      startDate: "2027-02-01",
      category: "Senior",
      reviewUrl: "https://afpsulsel.com/events/event-id",
    });

    expect(account.text).toContain("Pendaftaran akun baru menunggu verifikasi");
    expect(account.text).toContain("AFK Makassar");
    expect(account.text).toContain("/user-approvals");
    expect(event.text).toContain("Piala Futsal");
    expect(event.text).toContain("Panitia AFP");
    expect(event.text).toContain("AFK Gowa");
    expect(event.text).toContain("/events/event-id");
  });

  it("keeps signup contacts private and enqueues the in-app and WhatsApp notices", () => {
    expect(databaseMigration).toBe(supabaseMigration);
    expect(databaseMigration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(databaseMigration).toContain(
      "REVOKE ALL ON TABLE public.account_registration_contacts FROM PUBLIC, anon, authenticated",
    );
    expect(databaseMigration).toContain(
      "INSERT INTO public.account_registration_whatsapp_notifications",
    );
    expect(databaseMigration).toContain("INSERT INTO public.notifications");
    expect(databaseMigration).toContain("SECURITY DEFINER");
  });

  it("dispatches only from the signed-in pending account and claims once", () => {
    expect(notificationHandler).toContain("const userId = caller.user.id");
    expect(notificationHandler).toContain('.eq("whatsapp_status", "pending")');
    expect(notificationHandler).toContain('whatsapp_status: "sending"');
    expect(pendingApprovalRoute).toContain('"send-account-registration-notification"');
  });

  it("fans out idempotent admin alerts for new account and event submissions", () => {
    expect(notificationHandler).toContain("dispatchAdminWhatsAppFanout");
    expect(notificationHandler).toContain('notificationType: "account_registration_pending"');
    expect(eventNotificationHandler).toContain('if (type === "submission")');
    expect(eventNotificationHandler).toContain("dispatchAdminWhatsAppFanout");
    expect(eventNotificationHandler).toContain('notificationType: "event_submission_pending"');
    expect(eventNotificationHandler).toContain("ONEGATE_ADMIN_EVENT_PENDING_TEMPLATE_ID");
  });

  it("queues only real approval transitions and restricts OneGate dispatch to the approving admin", () => {
    expect(approvalDatabaseMigration).toBe(approvalSupabaseMigration);
    expect(approvalDatabaseMigration).toContain(
      "OLD.registration_status IS DISTINCT FROM NEW.registration_status",
    );
    expect(approvalDatabaseMigration).toContain("NEW.approved_by IS NOT NULL");
    expect(approvalDatabaseMigration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(approvalNotificationHandler).toContain(
      'hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])',
    );
    expect(approvalNotificationHandler).toContain("profile.approved_by !== caller.user.id");
    expect(approvalNotificationHandler).toContain("ONEGATE_ACCOUNT_APPROVAL_TEMPLATE_ID");
    expect(approvalNotificationHandler).toContain("getActiveWhatsAppProvider(supabase)");
    expect(approvalNotificationHandler).not.toContain('sendWhatsAppTemplate("onegate"');
    expect(approvalProviderDatabaseMigration).toBe(approvalProviderSupabaseMigration);
    expect(approvalProviderDatabaseMigration).toContain("IN ('meta', 'onegate')");
  });
});
