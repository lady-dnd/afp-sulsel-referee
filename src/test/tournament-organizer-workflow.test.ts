import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { canManageTournamentOperations, isEventOrganizer } from "@/lib/tournamentOperationsPermissions";
import { getDefaultRouteByRole } from "@/lib/routeUtils";

const detailRoute = readFileSync(`${process.cwd()}/src/routes/events.$id.index.tsx`, "utf8");
const eventsRoute = readFileSync(`${process.cwd()}/src/routes/events.index.tsx`, "utf8");
const sidebar = readFileSync(`${process.cwd()}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const controlCenter = readFileSync(`${process.cwd()}/src/routes/tournament-control-center.tsx`, "utf8");
const eventSubmit = readFileSync(`${process.cwd()}/src/routes/events.submit.tsx`, "utf8");
const organizerMigration = readFileSync(`${process.cwd()}/database/migrations/0043_panitia_organizer_auto_link_and_dossier_sync.sql`, "utf8");

describe("tournament organizer workflow", () => {
  it("auto-links a panitia submission to the logged-in user", () => {
    expect(eventSubmit).toContain("const effectiveOrganizerUserId = isProvinceAdmin ? formData.organizerUserId || null : user.id;");
    expect(eventSubmit).toContain("organizer_user_id: effectiveOrganizerUserId");
    expect(organizerMigration).toContain("NEW.organizer_user_id := caller;");
  });

  it("allows Panitia to manage only events they organize or created", () => {
    const ownedEvent = { status: "DISETUJUI", organizer_user_id: "panitia-1", created_by: "creator-1" };
    const otherEvent = { status: "DISETUJUI", organizer_user_id: "panitia-2", created_by: "creator-2" };

    expect(isEventOrganizer("panitia", "panitia-1", ownedEvent)).toBe(true);
    expect(isEventOrganizer("panitia", "panitia-1", otherEvent)).toBe(false);
    expect(canManageTournamentOperations("panitia", "panitia-1", ownedEvent)).toBe(true);
    expect(canManageTournamentOperations("panitia", "panitia-1", otherEvent)).toBe(false);
  });

  it("provides recommendation download and all six operational modules to the organizer hub", () => {
    expect(detailRoute).toContain("Pusat Kendali Turnamen");
    expect(detailRoute).not.toContain("Lihat Klasemen &amp; Top Scorer");
    expect(detailRoute).not.toContain("Match Center");
    expect(detailRoute).not.toContain("Pusat E-Sertifikat");
    expect(detailRoute).toContain("Unduh Surat Rekomendasi Resmi (PDF)");
    expect(detailRoute).toContain("Kategori &amp; Kuota Tim");
    expect(detailRoute).toContain("Meja Keabsahan");
    expect(detailRoute).toContain("Studio Undian");
    expect(detailRoute).toContain("Jadwal &amp; Lembar Laga");
    expect(detailRoute).toContain("Klasemen &amp; Top Scorer");
    expect(detailRoute).toContain("Penerbitan Sertifikat");
  });

  it("routes Panitia to Organizer Dashboard and exposes dedicated navigation", () => {
    expect(getDefaultRouteByRole("panitia", false)).toBe("/organizer-dashboard");
    expect(sidebar).toContain('label: "Dashboard"');
    expect(sidebar).toContain('label: "Pusat Kendali Turnamen"');
    expect(sidebar).toContain('label: "Ajukan Turnamen"');
    expect(sidebar).toContain('label: "Kalender Wilayah"');
    expect(controlCenter).toContain("Kategori & Kuota");
    expect(controlCenter).toContain("Meja Keabsahan");
    expect(controlCenter).toContain("Studio Undian & Bagan");
    expect(controlCenter).toContain("Jadwal & Lembar Laga");
    expect(controlCenter).toContain("Klasemen & Top Scorer");
    expect(controlCenter).toContain("Penerbitan E-Sertifikat");
  });

  it("hides association governance tabs and exposes panitia-specific event navigation", () => {
    expect(detailRoute).toContain("const isOrganizerOfEvent");
    expect(detailRoute).toContain("const isPurePanitia = role === \"panitia\"");
    expect(eventsRoute).toContain('searchParams.get("scope") === "my_events"');
    expect(eventsRoute).toContain("Penyelenggara Anda");
    expect(sidebar).toContain('label: "Ajukan Turnamen"');
    expect(sidebar).toContain('label: "Kalender Wilayah"');
  });
});
