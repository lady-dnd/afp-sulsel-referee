import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateTournamentDepositAmount } from "@/lib/tournamentRegistration";

const root = process.cwd();
const migration = readFileSync(
  `${root}/database/migrations/0056_tournament_confirmation_deposit_withdrawal.sql`,
  "utf8",
);
const supabaseMirror = readFileSync(
  `${root}/supabase/migrations/0056_tournament_confirmation_deposit_withdrawal.sql`,
  "utf8",
);
const organizerRoute = readFileSync(`${root}/src/routes/events.$id.register-team.tsx`, "utf8");
const managerRoute = readFileSync(`${root}/src/routes/events.$id.team.$teamId.tsx`, "utf8");
const organizationDashboard = readFileSync(
  `${root}/src/components/organization/OrganizationManagerDashboard.tsx`,
  "utf8",
);
const screeningRoute = readFileSync(`${root}/src/routes/events.$id.screening.tsx`, "utf8");

describe("tournament registration lifecycle", () => {
  it("rounds half of the registration fee to whole rupiah and leaves free categories at zero", () => {
    expect(calculateTournamentDepositAmount(100_000)).toBe(50_000);
    expect(calculateTournamentDepositAmount(101)).toBe(51);
    expect(calculateTournamentDepositAmount(0)).toBe(0);
    expect(calculateTournamentDepositAmount(Number.NaN)).toBe(0);
  });

  it("keeps the database migration mirror identical", () => {
    expect(supabaseMirror.replaceAll("\r\n", "\n")).toBe(migration.replaceAll("\r\n", "\n"));
  });

  it("keeps organizer candidates outside event-team quota until confirmation", () => {
    const createCandidate = migration.match(
      /CREATE OR REPLACE FUNCTION public\.create_tournament_registration_candidate_rpc\([\s\S]*?\n\$\$;/,
    )?.[0];
    const acceptCandidate = migration.match(
      /CREATE OR REPLACE FUNCTION public\.respond_tournament_registration_candidate_rpc\([\s\S]*?\n\$\$;/,
    )?.[0];

    expect(createCandidate).toBeDefined();
    expect(createCandidate).not.toContain("INSERT INTO public.event_teams");
    expect(acceptCandidate).toContain("FOR UPDATE");
    expect(acceptCandidate).toContain("v_registered >= v_category.max_teams");
    expect(acceptCandidate).toContain("registration_origin");
    expect(organizerRoute).toContain("useCreateTournamentRegistrationCandidate");
    expect(organizerRoute).toContain('["Calon Tim"]');
    expect(organizationDashboard).toContain("Konfirmasi dan ambil slot");
  });

  it("snapshots the 50-percent deposit and category deadline when a team is confirmed", () => {
    expect(migration).toContain("pg_catalog.round(v_category.registration_fee * 0.50)");
    expect(migration).toContain("registration_deadline_snapshot");
    expect(migration).toContain("deposit_due_at");
    expect(migration).toContain("Kategori berbayar wajib memiliki batas akhir pendaftaran");
    expect(managerRoute).toContain("Kirim bukti DP");
    expect(screeningRoute).toContain("Verifikasi DP");
  });

  it("keeps deposit proofs private and makes withdrawn teams eligible for re-registration", () => {
    expect(migration).toMatch(
      /INSERT INTO storage\.buckets[\s\S]*?'tournament-payment-proofs'[\s\S]*?false/,
    );
    expect(migration).toContain("registration_state = 'WITHDRAWN'");
    expect(migration).toContain("status = 'REJECTED'::public.event_team_status");
    expect(migration).toContain("uq_event_category_school_registration");
    expect(migration).toContain("resolve_tournament_withdrawal_deposit_rpc");
    expect(organizationDashboard).toContain("Mundur · slot dilepas");
  });
});
