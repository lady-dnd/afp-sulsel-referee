import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { canManageTournamentOperations, isEventOrganizer } from "@/lib/tournamentOperationsPermissions";
import { getDefaultRouteByRole } from "@/lib/routeUtils";

const detailRoute = readFileSync(`${process.cwd()}/src/routes/events.$id.index.tsx`, "utf8");
const eventsRoute = readFileSync(`${process.cwd()}/src/routes/events.index.tsx`, "utf8");
const sidebar = readFileSync(`${process.cwd()}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const mobileNav = readFileSync(`${process.cwd()}/src/components/layout/MobileNav.tsx`, "utf8");
const controlCenter = readFileSync(`${process.cwd()}/src/routes/tournament-control-center.tsx`, "utf8");
const ticketingPreview = readFileSync(`${process.cwd()}/src/routes/ticketing-preview.tsx`, "utf8");
const schedulePage = readFileSync(`${process.cwd()}/src/routes/tournament-schedule.tsx`, "utf8");
const eventSubmit = readFileSync(`${process.cwd()}/src/routes/events.submit.tsx`, "utf8");
const organizerMigration = readFileSync(`${process.cwd()}/database/migrations/0043_panitia_organizer_auto_link_and_dossier_sync.sql`, "utf8");
const organizerAssignmentMigration = readFileSync(`${process.cwd()}/database/migrations/0075_event_organizer_assignment_province_admin_only.sql`, "utf8");

describe("tournament organizer workflow", () => {
  it("auto-links a panitia submission to the logged-in user", () => {
    expect(eventSubmit).toContain("const effectiveOrganizerUserId = isProvinceAdmin ? formData.organizerUserId || null : user.id;");
    expect(eventSubmit).toContain("organizer_user_id: effectiveOrganizerUserId");
    expect(organizerMigration).toContain("NEW.organizer_user_id := caller;");
  });

  it("restricts cross-account event organizer assignment to Admin Provinsi", () => {
    expect(organizerAssignmentMigration).toContain("p_organizer_user_id IS DISTINCT FROM v_caller");
    expect(organizerAssignmentMigration).toContain("NEW.organizer_user_id IS DISTINCT FROM caller");
    expect(organizerAssignmentMigration.match(/Only Admin Provinsi may assign an event organizer/g)).toHaveLength(2);
    expect(organizerAssignmentMigration).toContain("IF public.is_admin_provinsi(caller) THEN");
  });

  it("allows Panitia to manage only events they organize or created", () => {
    const ownedEvent = { status: "DISETUJUI", organizer_user_id: "panitia-1", created_by: "creator-1" };
    const otherEvent = { status: "DISETUJUI", organizer_user_id: "panitia-2", created_by: "creator-2" };

    expect(isEventOrganizer("panitia", "panitia-1", ownedEvent)).toBe(true);
    expect(isEventOrganizer("panitia", "panitia-1", otherEvent)).toBe(false);
    expect(canManageTournamentOperations("panitia", "panitia-1", ownedEvent)).toBe(true);
    expect(canManageTournamentOperations("panitia", "panitia-1", otherEvent)).toBe(false);
  });

  it("keeps recommendation legal details and one control-center action on event detail", () => {
    expect(detailRoute).toContain("Buka Pusat Kendali Turnamen");
    expect(detailRoute).not.toContain("Lihat Klasemen &amp; Top Scorer");
    expect(detailRoute).not.toContain("Match Center");
    expect(detailRoute).not.toContain("Pusat E-Sertifikat");
    expect(detailRoute).toContain("Unduh Surat Rekomendasi Resmi (PDF)");
    expect(detailRoute).not.toContain("Kategori &amp; Kuota Tim");
    expect(detailRoute).not.toContain("Meja Keabsahan");
    expect(detailRoute).not.toContain("Studio Undian");
    expect(detailRoute).not.toContain("Jadwal &amp; Lembar Laga");
    expect(detailRoute).not.toContain("Klasemen &amp; Top Scorer");
    expect(detailRoute).not.toContain("Penerbitan Sertifikat");
  });

  it("routes Panitia to Organizer Dashboard and exposes dedicated navigation", () => {
    expect(getDefaultRouteByRole("panitia", false)).toBe("/organizer-dashboard");
    expect(sidebar).toContain('label: "Dashboard"');
    expect(sidebar).toContain('label: "Pusat Kendali Turnamen"');
    expect(sidebar).toContain('label: "Jadwal & Lembar Laga"');
    expect(sidebar).toContain('label: "Ajukan Turnamen"');
    expect(sidebar).toContain('label: "Kalender Wilayah"');
    expect(controlCenter).toContain("Kategori & Kuota");
    expect(controlCenter).toContain("Meja Keabsahan");
    expect(controlCenter).toContain("Studio Undian & Bagan");
    expect(controlCenter).not.toContain("Jadwal & Lembar Laga");
    expect(schedulePage).toContain("Jadwal &amp; Lembar Laga");
    expect(schedulePage).toContain("EventMatchesTab");
    expect(controlCenter).toContain("Klasemen & Top Scorer");
    expect(controlCenter).toContain("Penerbitan E-Sertifikat");
    expect(controlCenter).toContain("Tiketing & Gate Check-In");
    expect(controlCenter).toContain("Dalam Pengembangan");
    expect(controlCenter).toContain("Segera Hadir");
    expect(sidebar).toContain('label: "Tiketing"');
    expect(sidebar).toContain('statusBadge: "Segera Hadir"');
    expect(mobileNav).toContain('label: "Tiketing"');
    expect(mobileNav).toContain('statusBadge: "Segera Hadir"');
    expect(ticketingPreview).toContain("Kategori Tiket");
    expect(ticketingPreview).toContain("Pembayaran & E-Ticket QR");
    expect(ticketingPreview).toContain("Gate Check-In");
    expect(ticketingPreview).toContain("Laporan Penjualan");
  });

  it("hides association governance tabs and exposes panitia-specific event navigation", () => {
    expect(detailRoute).toContain("const isOrganizerOfEvent");
    expect(detailRoute).toContain("const isPurePanitia = role === \"panitia\"");
    expect(eventsRoute).toContain("const [scope, setScope] = useState<\"my_events\">(\"my_events\")");
    expect(eventsRoute).toContain("event.organizer_user_id === user?.id || event.created_by === user?.id");
    expect(eventsRoute).toContain("Penyelenggara Anda");
    expect(sidebar).toContain('label: "Ajukan Turnamen"');
    expect(sidebar).toContain('label: "Kalender Wilayah"');
  });
});
