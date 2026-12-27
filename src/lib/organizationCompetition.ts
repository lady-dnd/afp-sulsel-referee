export type TournamentScope = "LOKAL_KABUPATEN" | "LINTAS_WILAYAH" | "PROVINSI" | "NASIONAL_OPEN";
export type RegionEligibility = "ELIGIBLE" | "NOT_ELIGIBLE" | "UNKNOWN";

export interface OrganizationCompetitionCategory {
  id: string;
  name: string;
  category_type: string;
  gender: string;
  min_birth_date: string | null;
  max_birth_date: string | null;
  min_players: number;
  max_players: number;
  max_officials: number;
  max_teams: number;
  registration_deadline: string | null;
  registration_fee: number;
  is_active: boolean;
  is_registration_open: boolean;
}

export interface OrganizationCompetition {
  id: string;
  name: string;
  date: string;
  start_date: string | null;
  end_date: string | null;
  location: string | null;
  category: string | null;
  status: "DISETUJUI" | "SELESAI";
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
  tournament_scope: TournamentScope;
  allowed_regency_ids: string[] | null;
  organization_region_id: string | null;
  organization_region_name: string | null;
  region_eligibility: RegionEligibility;
  region_eligibility_reason: string;
  requires_cross_region_letter: boolean;
  categories: OrganizationCompetitionCategory[];
  is_registered: boolean;
  registered_team_id: string | null;
  registration_state: string | null;
}

export function evaluateOrganizationCompetition(
  competition: Pick<OrganizationCompetition,
    "tournament_scope" | "allowed_regency_ids" | "kabupaten_kota_id" | "organization_region_id"
  >,
): { eligibility: RegionEligibility; reason: string } {
  const organizationRegionId = competition.organization_region_id;

  if (!organizationRegionId) {
    return {
      eligibility: "UNKNOWN",
      reason: "Wilayah organisasi belum diketahui. Lengkapi profil organisasi sebelum menilai kelayakan.",
    };
  }

  if (competition.tournament_scope === "LOKAL_KABUPATEN") {
    return organizationRegionId === competition.kabupaten_kota_id
      ? { eligibility: "ELIGIBLE", reason: "Wilayah organisasi cocok dengan kabupaten tuan rumah." }
      : { eligibility: "NOT_ELIGIBLE", reason: "Kompetisi ini terbatas pada tim lokal kabupaten tuan rumah." };
  }

  if (
    competition.tournament_scope === "LINTAS_WILAYAH"
    && competition.allowed_regency_ids !== null
  ) {
    return competition.allowed_regency_ids.includes(organizationRegionId)
      ? { eligibility: "ELIGIBLE", reason: "Wilayah organisasi termasuk daftar wilayah yang diizinkan." }
      : { eligibility: "NOT_ELIGIBLE", reason: "Wilayah organisasi tidak termasuk daftar wilayah yang diizinkan." };
  }

  return { eligibility: "ELIGIBLE", reason: "Memenuhi aturan wilayah kontrak turnamen." };
}
