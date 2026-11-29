import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "@/contexts/AuthContext";
import { getRefereeAssignmentWarnings } from "@/lib/eventPermissions";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import {
  getFitnessTestStatus,
  getLicenseExpiryStatus,
  getOverallLicenseExpiryStatus,
  type FitnessTestStatus,
  type LicenseExpiryStatus,
} from "@/lib/refereeEligibility";

export const LICENSE_LEVELS = [
  "Level 3 Kab/Kota",
  "Level 2 Provinsi",
  "Level 1 Nasional",
  "FIFA Futsal",
] as const;

export const FITNESS_TEST_TYPES = [
  "Yo-Yo Intermittent Recovery",
  "ARIET",
  "CODA",
  "Speed 20m",
] as const;

export type RefereeLicenseLevel = (typeof LICENSE_LEVELS)[number];
export type RefereeFitnessTestType = (typeof FITNESS_TEST_TYPES)[number];
export type RefereeFitnessTestResult = "passed" | "failed";

export type RefereeLicenseRow = {
  id: string;
  user_id: string;
  license_level: RefereeLicenseLevel;
  certificate_number: string | null;
  issued_date: string | null;
  expiry_date: string | null;
  certificate_file_url: string | null;
  verified_by: string | null;
  is_active: boolean;
  created_at: string;
};

export type RefereeFitnessTestRow = {
  id: string;
  user_id: string;
  test_date: string;
  test_type: RefereeFitnessTestType;
  level_achieved: number;
  distance_meters: number | null;
  status: RefereeFitnessTestResult;
  assessor_id: string;
  notes: string | null;
  created_at: string;
};

type RefereeLicenseTable = {
  Row: RefereeLicenseRow;
  Insert: Omit<RefereeLicenseRow, "id" | "created_at"> & {
    id?: string;
    created_at?: string;
  };
  Update: Partial<Omit<RefereeLicenseRow, "id" | "user_id" | "created_at">>;
  Relationships: [];
};

type RefereeFitnessTestTable = {
  Row: RefereeFitnessTestRow;
  Insert: Omit<RefereeFitnessTestRow, "id" | "created_at"> & {
    id?: string;
    created_at?: string;
  };
  Update: Partial<Omit<RefereeFitnessTestRow, "id" | "user_id" | "created_at">>;
  Relationships: [];
};

type LogbookDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      referee_licenses: RefereeLicenseTable;
      referee_fitness_tests: RefereeFitnessTestTable;
    };
  };
};

const logbookSupabase = supabase as unknown as SupabaseClient<LogbookDatabase>;

export interface LegacyLicenseProfile {
  id: string;
  full_name: string;
  license_level: string | null;
  license_expiry: string | null;
  is_active: boolean | null;
  kabupaten_kota_id: string | null;
}

export interface RefereeLogbookData {
  licenses: RefereeLicenseRow[];
  fitnessTests: RefereeFitnessTestRow[];
  legacyProfile: LegacyLicenseProfile | null;
}

export interface RefereeEligibilitySnapshot {
  licenseStatus: LicenseExpiryStatus;
  fitnessStatus: FitnessTestStatus;
  warnings: string[];
  licenses: RefereeLicenseRow[];
  fitnessTests: RefereeFitnessTestRow[];
}

export function useRefereeLogbook(refereeId: string) {
  return useQuery({
    queryKey: ["referee-logbook", refereeId],
    queryFn: async (): Promise<RefereeLogbookData> => {
      const [licenseResult, fitnessResult, profileResult] = await Promise.all([
        logbookSupabase
          .from("referee_licenses")
          .select("*")
          .eq("user_id", refereeId)
          .order("issued_date", { ascending: false, nullsFirst: false }),
        logbookSupabase
          .from("referee_fitness_tests")
          .select("*")
          .eq("user_id", refereeId)
          .order("test_date", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase
          .from("profiles")
          .select("id, full_name, license_level, license_expiry, is_active, kabupaten_kota_id")
          .eq("id", refereeId)
          .maybeSingle(),
      ]);

      if (licenseResult.error) throw licenseResult.error;
      if (fitnessResult.error) throw fitnessResult.error;
      if (profileResult.error) throw profileResult.error;

      return {
        licenses: licenseResult.data ?? [],
        fitnessTests: fitnessResult.data ?? [],
        legacyProfile: profileResult.data as LegacyLicenseProfile | null,
      };
    },
    enabled: Boolean(refereeId),
  });
}

export function useRefereeEligibility(
  referees: Array<{
    id: string;
    license_level?: string | null;
    license_expiry?: string | null;
    is_active?: boolean | null;
  }>,
) {
  const refereeIds = [...new Set(referees.map((referee) => referee.id))].sort();
  const today = new Date().toISOString().slice(0, 10);

  return useQuery({
    queryKey: ["referee-eligibility", refereeIds, today],
    queryFn: async (): Promise<Record<string, RefereeEligibilitySnapshot>> => {
      if (refereeIds.length === 0) return {};
      const [licenseResult, fitnessResult, profileResult] = await Promise.all([
        logbookSupabase
          .from("referee_licenses")
          .select(
            "id, user_id, license_level, certificate_number, issued_date, expiry_date, certificate_file_url, verified_by, is_active, created_at",
          )
          .in("user_id", refereeIds),
        logbookSupabase
          .from("referee_fitness_tests")
          .select(
            "id, user_id, test_date, test_type, level_achieved, distance_meters, status, assessor_id, notes, created_at",
          )
          .in("user_id", refereeIds)
          .order("test_date", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase
          .from("profiles")
          .select("id, license_level, license_expiry, is_active")
          .in("id", refereeIds),
      ]);

      if (licenseResult.error) throw licenseResult.error;
      if (fitnessResult.error) throw fitnessResult.error;
      if (profileResult.error) throw profileResult.error;

      const licensesByUser = new Map<string, RefereeLicenseRow[]>();
      for (const license of licenseResult.data ?? []) {
        const rows = licensesByUser.get(license.user_id) ?? [];
        rows.push(license);
        licensesByUser.set(license.user_id, rows);
      }

      const testsByUser = new Map<string, RefereeFitnessTestRow[]>();
      for (const test of fitnessResult.data ?? []) {
        const rows = testsByUser.get(test.user_id) ?? [];
        rows.push(test);
        testsByUser.set(test.user_id, rows);
      }

      const profilesById = new Map(
        (profileResult.data ?? []).map((profile) => [profile.id, profile]),
      );
      return Object.fromEntries(
        refereeIds.map((refereeId) => {
          const licenses = licensesByUser.get(refereeId) ?? [];
          const fitnessTests = testsByUser.get(refereeId) ?? [];
          const legacyProfile = profilesById.get(refereeId);
          const legacyLicense =
            legacyProfile?.license_level || legacyProfile?.license_expiry
              ? {
                  expiry_date: legacyProfile.license_expiry,
                  is_active: legacyProfile.is_active === true,
                }
              : null;

          return [
            refereeId,
            {
              licenseStatus: getOverallLicenseExpiryStatus(licenses, legacyLicense, today),
              fitnessStatus: getFitnessTestStatus(fitnessTests, today),
              warnings: getRefereeAssignmentWarnings(
                { licenses, legacyLicense, fitnessTests },
                today,
              ),
              licenses,
              fitnessTests,
            } satisfies RefereeEligibilitySnapshot,
          ];
        }),
      );
    },
    enabled: refereeIds.length > 0,
  });
}

export interface CreateRefereeLicenseInput {
  userId: string;
  licenseLevel: RefereeLicenseLevel;
  certificateNumber: string;
  issuedDate: string;
  expiryDate: string;
  certificateFileUrl: string;
}

export interface CreateRefereeFitnessTestInput {
  userId: string;
  testDate: string;
  testType: RefereeFitnessTestType;
  levelAchieved: number;
  distanceMeters: number | null;
  status: RefereeFitnessTestResult;
  notes: string;
}

function invalidateLogbookQueries(queryClient: ReturnType<typeof useQueryClient>, userId: string) {
  void queryClient.invalidateQueries({ queryKey: ["referee-logbook", userId] });
  void queryClient.invalidateQueries({ queryKey: ["referee-eligibility"] });
}

export function useCreateRefereeLicense() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (input: CreateRefereeLicenseInput) => {
      if (!user?.id) throw new Error("Sesi admin tidak tersedia");
      const { data, error } = await logbookSupabase
        .from("referee_licenses")
        .insert({
          user_id: input.userId,
          license_level: input.licenseLevel,
          certificate_number: input.certificateNumber.trim() || null,
          issued_date: input.issuedDate || null,
          expiry_date: input.expiryDate || null,
          certificate_file_url: input.certificateFileUrl.trim() || null,
          verified_by: user.id,
          is_active: input.expiryDate >= new Date().toISOString().slice(0, 10),
        })
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, input) => invalidateLogbookQueries(queryClient, input.userId),
  });
}

export function useUpdateRefereeLicense() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({
      id,
      userId,
      isActive,
    }: {
      id: string;
      userId: string;
      isActive: boolean;
    }) => {
      if (!user?.id) throw new Error("Sesi admin tidak tersedia");
      const { data, error } = await logbookSupabase
        .from("referee_licenses")
        .update({ is_active: isActive, verified_by: user.id })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      return { data, userId };
    },
    onSuccess: (result) => invalidateLogbookQueries(queryClient, result.userId),
  });
}

export function useCreateRefereeFitnessTest() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (input: CreateRefereeFitnessTestInput) => {
      if (!user?.id) throw new Error("Sesi admin tidak tersedia");
      const { data, error } = await logbookSupabase
        .from("referee_fitness_tests")
        .insert({
          user_id: input.userId,
          test_date: input.testDate,
          test_type: input.testType,
          level_achieved: input.levelAchieved,
          distance_meters: input.distanceMeters,
          status: input.status,
          assessor_id: user.id,
          notes: input.notes.trim() || null,
        })
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, input) => invalidateLogbookQueries(queryClient, input.userId),
  });
}
