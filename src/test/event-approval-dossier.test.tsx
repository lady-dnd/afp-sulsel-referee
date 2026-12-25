import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventApprovalDossier } from "@/components/events/EventApprovalDossier";
import type { Event, EventApplicantContact } from "@/hooks/useEvents";
import type { EventCategory } from "@/hooks/useEventCategories";
import type { IssuedDocument } from "@/hooks/useEvents";
import type { BookedDateRange } from "@/lib/eventBooking";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async () => ({ data: [], error: null }),
    storage: {
      from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://example.test/${path}` } }) }),
    },
  },
}));

const approveClick = vi.fn();
const rejectClick = vi.fn();
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const event: Event = {
  id: "event-1",
  name: "Turnamen Pelajar Sulsel",
  date: "2026-12-10",
  start_date: "2026-12-10",
  end_date: "2026-12-12",
  location: "GOR Sungguminasa",
  category: "Pelajar",
  status: "DIAJUKAN",
  description: "Turnamen lintas wilayah pelajar",
  created_by: "creator-1",
  organizer_user_id: "organizer-1",
  kabupaten_kota_id: "gowa",
  tournament_scope: "LINTAS_WILAYAH",
  allowed_regency_ids: ["gowa", "makassar"],
  applicant_name: "Ahmad Syukur",
  applicant_organization: "SMPN 1 Gowa",
  yellow_card_fine: 25000,
  red_card_fine: 50000,
  document_path: "documents/proposal.pdf",
  created_at: "2026-12-01T08:30:00Z",
  updated_at: "2026-12-01T08:30:00Z",
  creator: { id: "creator-1", full_name: "Panitia Gowa" },
  organizer: { id: "organizer-1", full_name: "Yayasan Futsal Gowa" },
  kabupaten_kota: { id: "gowa", name: "Kabupaten Gowa" },
};

const contact: EventApplicantContact = {
  applicant_phone: "081234567890",
  applicant_email: "pic@example.test",
};

const categories: EventCategory[] = [{
  id: "category-1",
  event_id: event.id,
  category_type: "SEKOLAH_SMP",
  name: "SMP Putra",
  gender: "PUTRA",
  min_birth_date: "2009-01-01",
  max_birth_date: "2012-12-31",
  min_players: 10,
  max_players: 14,
  max_officials: 4,
  max_teams: 16,
  registration_deadline: null,
  is_active: true,
  is_registration_open: true,
  stats_available: true,
  registration_fee: 750000,
  match_duration_minutes: 20,
  extra_time_minutes: 5,
  break_duration_minutes: 5,
  yellow_card_fine: 25000,
  red_card_fine: 50000,
  description: null,
  total_registered_teams: 0,
  approved_teams: 0,
  pending_screening_teams: 0,
  team_records_count: 0,
  slots_remaining: 16,
}];

function renderDossier(
  bookedRanges: BookedDateRange[] = [],
  permissions: {
    canApprove?: boolean;
    canReject?: boolean;
    role?: "admin_provinsi" | "admin_kab_kota";
    authorityWarning?: string;
    canAddRegionalAdvisory?: boolean;
    recommendationDocument?: IssuedDocument | null;
  } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
    <EventApprovalDossier
      event={event}
      contact={contact}
      categories={categories}
      approvals={[]}
      bookedRanges={bookedRanges}
      kabupatenKotaList={[
        { id: "gowa", name: "Kabupaten Gowa" },
        { id: "makassar", name: "Kota Makassar" },
      ]}
      onApproveClick={approveClick}
      onRejectClick={rejectClick}
      isApproving={false}
      isRejecting={false}
      canApprove={permissions.canApprove ?? true}
      canReject={permissions.canReject ?? true}
      role={permissions.role ?? "admin_provinsi"}
      authorityWarning={permissions.authorityWarning}
      recommendationDocument={permissions.recommendationDocument}
      onReissueClick={() => undefined}
      canAddRegionalAdvisory={permissions.canAddRegionalAdvisory}
      canManageOrganizer={true}
    />
    </QueryClientProvider>,
  );
}

describe("event approval dossier", () => {
  it("opens the approve flow without invoking rejection", () => {
    renderDossier();
    fireEvent.click(screen.getByRole("button", { name: "Setujui Pengajuan" }));
    expect(approveClick).toHaveBeenCalledTimes(1);
    expect(rejectClick).not.toHaveBeenCalled();
  });

  it("opens the rejection flow without approving the event", () => {
    renderDossier();
    fireEvent.click(screen.getByRole("button", { name: "Tolak Pengajuan" }));
    expect(rejectClick).toHaveBeenCalledTimes(1);
    expect(approveClick).not.toHaveBeenCalled();
  });

  it("disables AFK decisions for cross-region events and offers regional advisory notes", () => {
    renderDossier([], {
      canApprove: false,
      canReject: false,
      role: "admin_kab_kota",
      authorityWarning: "Turnamen berskala Lintas Wilayah/Provinsi wajib ditinjau langsung oleh AFP Sulsel.",
      canAddRegionalAdvisory: true,
    });

    expect(screen.getByRole("button", { name: "Setujui Pengajuan" }).getAttribute("disabled")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Tolak Pengajuan" }).getAttribute("disabled")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Beri Catatan Masukan Wilayah" }));
    expect(screen.getByText("Evaluasi lapangan *")).toBeTruthy();
  });

  it("shows recommendation reissue only to Admin Provinsi", () => {
    const recommendationDocument: IssuedDocument = {
      id: "document-1",
      document_number: "AFP-SULSEL/REK-EVENT/2026/000001",
      verification_token: "token-1",
      document_type: "event_recommendation",
      source_entity_type: "events",
      source_entity_id: event.id,
      snapshot: { name: event.name, start_date: event.start_date ?? "", end_date: event.end_date ?? "" },
      content_hash: "hash-1",
      status: "issued",
      issued_at: "2026-12-01T08:30:00Z",
    };

    renderDossier([], { role: "admin_provinsi", recommendationDocument });
    expect(screen.getByRole("button", { name: "Terbitkan Ulang Surat Rekomendasi" })).toBeTruthy();

    cleanup();
    renderDossier([], { role: "admin_kab_kota", recommendationDocument });
    expect(screen.queryByRole("button", { name: "Terbitkan Ulang Surat Rekomendasi" })).toBeNull();
  });

  it("displays drift details from the issued snapshot", () => {
    const recommendationDocument: IssuedDocument = {
      id: "document-2",
      document_number: "AFP-SULSEL/REK-EVENT/2026/000002",
      verification_token: "token-2",
      document_type: "event_recommendation",
      source_entity_type: "events",
      source_entity_id: event.id,
      snapshot: { name: "Nama Sebelumnya", start_date: "2026-12-09" },
      content_hash: "hash-2",
      status: "issued",
      issued_at: "2026-12-01T08:30:00Z",
    };

    renderDossier([], { recommendationDocument });
    expect(screen.getByText("Data turnamen telah diperbarui sejak Surat Rekomendasi diterbitkan.")).toBeTruthy();
    expect(screen.getByText(/Nama turnamen berubah/)).toBeTruthy();
    expect(screen.getByText(/Tanggal mulai berubah/)).toBeTruthy();
  });

  it("renders applicant, organization, phone, and email details", () => {
    renderDossier();
    expect(screen.getByText("Ahmad Syukur")).toBeTruthy();
    expect(screen.getByText("SMPN 1 Gowa")).toBeTruthy();
    expect(screen.getByText("081234567890")).toBeTruthy();
    expect(screen.getByText("pic@example.test")).toBeTruthy();
  });

  it("shows overlapping booking conflicts", () => {
    renderDossier([{
      event_id: "event-2",
      event_name: "Liga Gowa",
      start_date: "2026-12-11",
      end_date: "2026-12-13",
      status: "DISETUJUI",
      category: "Pelajar",
    }]);
    expect(screen.getByText("Peringatan Bentrok Jadwal!")).toBeTruthy();
    expect(screen.getByText(/Liga Gowa/)).toBeTruthy();
  });

  it("does not report overlapping events in a different category", () => {
    renderDossier([{
      event_id: "event-2",
      event_name: "Liga Gowa",
      start_date: "2026-12-11",
      end_date: "2026-12-13",
      status: "DISETUJUI",
      category: "Liga",
    }]);
    expect(screen.getByText("Jadwal Aman.")).toBeTruthy();
    expect(screen.queryByText("Peringatan Bentrok Jadwal!")).toBeNull();
  });

  it("renders cross-region scope and invited regency names", () => {
    renderDossier();
    expect(screen.getByText("Lintas Wilayah Terbuka")).toBeTruthy();
    expect(screen.getByText("Kabupaten Gowa, Kota Makassar")).toBeTruthy();
  });

  it("renders connected organizer status and province-admin linking control", () => {
    renderDossier();
    expect(screen.getByText("Akun Penyelenggara Resmi")).toBeTruthy();
    expect(screen.getByText("Terhubung")).toBeTruthy();
    expect(screen.getByText("Tautkan / Ubah Penyelenggara")).toBeTruthy();
  });

  it("renders unlinked organizer status when organizer is null", () => {
    cleanup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
      <EventApprovalDossier
        event={{ ...event, organizer: null, organizer_user_id: null }}
        contact={contact}
        categories={categories}
        approvals={[]}
        bookedRanges={[]}
        kabupatenKotaList={[{ id: "gowa", name: "Kabupaten Gowa" }, { id: "makassar", name: "Kota Makassar" }]}
        onApproveClick={() => undefined}
        onRejectClick={() => undefined}
        isApproving={false}
        isRejecting={false}
        canApprove={true}
        canReject={true}
        role="admin_kab_kota"
        canManageOrganizer={false}
      />
      </QueryClientProvider>,
    );
    expect(screen.getAllByText("Belum ditautkan").length).toBeGreaterThanOrEqual(2);
  });

  it("renders yellow and red card fines", () => {
    renderDossier();
    expect(screen.getAllByText(/Rp\s*25\.000/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Rp\s*50\.000/).length).toBeGreaterThanOrEqual(2);
  });
});
