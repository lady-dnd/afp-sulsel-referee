import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  generateDspPrintHtml,
  validateFutsalDspCompliance,
  type DspTeamSection,
  type MatchDspOfficialDocument,
} from "@/lib/matchDspDocument";
import { expandTimeSlots } from "@/lib/tournamentScheduler";

const migrationSql = readFileSync(
  `${process.cwd()}/database/migrations/0041_tournament_draw_schedule_and_dsp_lineup.sql`,
  "utf8",
);
const persistentDrawMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261227020000_persistent_tournament_groups_and_schedule_officials.sql`,
  "utf8",
);
const persistentDrawMigrationMirror = readFileSync(
  `${process.cwd()}/supabase/migrations/20261227020000_persistent_tournament_groups_and_schedule_officials.sql`,
  "utf8",
);
const constraintScheduleMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261227120000_multi_field_constraint_schedule.sql`,
  "utf8",
);
const automaticBracketMigration = readFileSync(
  `${process.cwd()}/database/migrations/20261227130000_automatic_group_knockout_bracket.sql`,
  "utf8",
);
const automaticBracketMigrationMirror = readFileSync(
  `${process.cwd()}/supabase/migrations/20261227130000_automatic_group_knockout_bracket.sql`,
  "utf8",
);

describe("Phase 4: Tournament Draw, Matchday Schedule & Official DSP", () => {
  it("extends schedule previews across all required days", () => {
    const slots = expandTimeSlots({
      startDate: "2026-12-10",
      dailyStartTime: "08:00",
      endTime: "10:00",
      matchDurationMinutes: 60,
      breakMinutes: 0,
      matchesPerDayLimit: 2,
      courts: ["Lapangan 1"],
    }, 5);

    expect(slots.map((slot) => slot.date)).toEqual([
      "2026-12-10", "2026-12-10", "2026-12-11", "2026-12-11", "2026-12-12",
    ]);
  });

  it("enforces FFI futsal DSP lineup rules", () => {
    const validTeam: DspTeamSection = {
      id: "team-1",
      name: "Futsal Makassar U-18",
      jersey_color: "Biru",
      manager_name: "Ahmad",
      lineup: [
        { lineup_id: "l-1", player_id: "p-1", jersey_number: 1, player_name: "Kiper", lineup_role: "STARTER", position: "GK", is_captain: false },
        { lineup_id: "l-2", player_id: "p-2", jersey_number: 7, player_name: "Anchor", lineup_role: "STARTER", position: "ANKER", is_captain: true },
        { lineup_id: "l-3", player_id: "p-3", jersey_number: 10, player_name: "Flank 1", lineup_role: "STARTER", position: "FLANK", is_captain: false },
        { lineup_id: "l-4", player_id: "p-4", jersey_number: 11, player_name: "Flank 2", lineup_role: "STARTER", position: "FLANK", is_captain: false },
        { lineup_id: "l-5", player_id: "p-5", jersey_number: 9, player_name: "Pivot", lineup_role: "STARTER", position: "PIVOT", is_captain: false },
      ],
      officials: [
        { role: "HEAD_COACH", full_name: "Coach Syamsul", license_type: "AFC Futsal Level 1", license_number: "AFC-1234", phone: "08123456789" },
      ],
    };

    expect(validateFutsalDspCompliance(validTeam).isValid).toBe(true);
    expect(validateFutsalDspCompliance({
      ...validTeam,
      lineup: validTeam.lineup.map((player) => ({ ...player, position: "FLANK" })),
    }).isValid).toBe(false);
    expect(validateFutsalDspCompliance({
      ...validTeam,
      officials: [{ ...validTeam.officials[0], license_type: "Lisensi Lokal" }],
    }).errors).toContain("Futsal Makassar U-18: Lisensi Pelatih Kepala harus berlisensi AFC atau Nasional.");
  });

  it("generates printable official FFI/AFP matchday DSP HTML", () => {
    const mockDoc: MatchDspOfficialDocument = {
      match: {
        id: "m-1",
        match_number: 1,
        match_date: "2026-12-10",
        kickoff_time: "09:00:00",
        scheduled_kickoff: "2026-12-10T09:00:00Z",
        court_name: "Lapangan 1 GOR Sudiang",
        stage_round: "Penyisihan Grup A",
        status: "scheduled",
      },
      event: { id: "e-1", name: "Kejurda Futsal AFP Sulsel 2026", location: "Makassar" },
      category: { id: "c-1", name: "U-18 Putra", gender: "PUTRA", match_duration_minutes: 40 },
      officials_match: {
        referee_1: "Wasit Utama",
        referee_2: "Wasit Kedua",
        referee_3: "Wasit Ketiga",
        timekeeper: "Pencatat Waktu",
        match_commissioner: "Pengawas Pertandingan",
      },
      team_a: { id: "t-1", name: "Makassar FC", jersey_color: "Merah", manager_name: "Manajer A", lineup: [], officials: [] },
      team_b: { id: "t-2", name: "Gowa FC", jersey_color: "Putih", manager_name: "Manajer B", lineup: [], officials: [] },
    };

    const html = generateDspPrintHtml(mockDoc);
    expect(html).toContain("ASOSIASI FUTSAL PROVINSI SULAWESI SELATAN");
    expect(html).toContain("DAFTAR SUSUNAN PEMAIN &amp; OFISIAL (DSP)");
    expect(html).toContain("Makassar FC");
    expect(html).toContain("Gowa FC");
    expect(html).toContain("Wasit 1");
    expect(html).toContain("Wasit 2");
    expect(html).toContain("Match Commissioner");
    expect(generateDspPrintHtml({ ...mockDoc, team_a: { ...mockDoc.team_a, name: "<script>alert(1)</script>" } }))
      .not.toContain("<script>alert(1)</script>");
  });

  it("keeps database schedule, draw, and DSP invariants in migration 0041", () => {
    expect(migrationSql).toContain("generate_tournament_schedule_rpc");
    expect(migrationSql).toContain("get_match_dsp_official_document_rpc");
    expect(migrationSql).toContain("status = 'OFFICIALLY_APPROVED'::public.event_team_status");
    expect(migrationSql).toContain("AND team_row.roster_locked");
    expect(migrationSql).toContain("draw_origin");
    expect(migrationSql).toContain("p_group_count integer DEFAULT 4");
    expect(migrationSql).toContain("WHERE id = p_category_id AND event_id = p_event_id");
    expect(migrationSql).toContain("FOR UPDATE;");
    expect(migrationSql).toContain("pg_catalog.random()");
    expect(migrationSql).toContain("'bye_teams', v_byes");
    expect(migrationSql).toContain("public.event_team_officials");
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).not.toContain("public.regencies");
    expect(migrationSql).not.toContain("pg_catalog.extract");
  });

  it("keeps persistent draw migrations mirrored and protects schedule/official RPCs", () => {
    expect(persistentDrawMigrationMirror).toBe(persistentDrawMigration);
    expect(persistentDrawMigration).toContain("save_tournament_groups_rpc");
    expect(persistentDrawMigration).toContain("generate_tournament_schedule_from_groups_rpc");
    expect(persistentDrawMigration).toContain("SELECT public.generate_tournament_schedule_from_groups_rpc(");
    expect(persistentDrawMigration).toContain("p_end_time time");
    expect(persistentDrawMigration).toContain("cancel_tournament_schedule_rpc");
    expect(persistentDrawMigration).toContain("assign_match_officials_rpc");
    expect(persistentDrawMigration).toContain("NOT public.has_role(v_actor, 'panitia'::public.app_role)");
    expect(persistentDrawMigration).toContain("status_code = 'cancelled'::public.match_status");
  });

  it("validates constraint-engine fixtures and conflicts before schedule persistence", () => {
    expect(constraintScheduleMigration).toContain("generate_tournament_schedule_with_constraints_rpc");
    expect(constraintScheduleMigration).toContain("p_minimum_rest_minutes integer");
    expect(constraintScheduleMigration).toContain("FROM public.events WHERE id = p_event_id FOR UPDATE");
    expect(constraintScheduleMigration).toContain("Lapangan sudah digunakan pada interval tersebut");
    expect(constraintScheduleMigration).toContain("Waktu istirahat minimum tim tidak terpenuhi");
    expect(constraintScheduleMigration).toContain("existing_category.match_duration_minutes");
    expect(constraintScheduleMigration).toContain("FROM PUBLIC, anon, authenticated");
    expect(constraintScheduleMigration).toContain("TO authenticated");
  });

  it("creates protected bracket placeholders and advances group and match-winner sources", () => {
    expect(automaticBracketMigration).toContain("CREATE TABLE IF NOT EXISTS public.match_bracket_slots");
    expect(automaticBracketMigration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(automaticBracketMigration).toContain("FROM PUBLIC, anon, authenticated");
    expect(automaticBracketMigration).toContain("generate_group_knockout_schedule_with_constraints_rpc");
    expect(automaticBracketMigration).toContain("p_group_count * 2");
    expect(automaticBracketMigration).toContain("v_slot.home_placeholder, v_slot.away_placeholder");
    expect(automaticBracketMigration).toContain("source_type = 'group_rank'");
    expect(automaticBracketMigration).toContain("source_type = 'match_winner'");
    expect(automaticBracketMigration).toContain("source_type IN ('match_winner', 'match_loser')");
    expect(automaticBracketMigration).toContain("THIRD_PLACE");
    expect(automaticBracketMigration).toContain("Perebutan Tempat Ketiga");
    expect(automaticBracketMigration).toContain("public.get_tournament_standings_rpc");
    expect(automaticBracketMigration).toContain("AFTER UPDATE OF status_code ON public.event_matches");
    expect(automaticBracketMigration).toContain("KNOCKOUT_MATCH_REQUIRES_WINNER");
    expect(automaticBracketMigration).toContain("COMMIT;");
    expect(automaticBracketMigration).not.toContain("DROP TABLE");
    expect(automaticBracketMigrationMirror).toBe(automaticBracketMigration);
  });
});