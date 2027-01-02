import { invokeServerTask } from "@/lib/server-tasks";
import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { createNotification } from "./useNotifications";
import { useAuth } from "@/contexts/AuthContext";
import { isRefereeRegionLocked } from "@/lib/refereeRegionAccess";
import { fetchAllActiveReferees, type ActiveRefereeRpcRow } from "@/lib/fetchAllActiveReferees";
import {
  getFitnessDaysRemaining,
  getRefereeAssignmentWarnings,
  type FitnessTestStatus,
} from "@/lib/refereeEligibility";

export interface SmartReferee {
  id: string;
  full_name: string;
  license_level: string | null;
  profile_photo_url: string | null;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
  is_active: boolean;
  // Scoring metrics
  proximityScore: number;       // 0-100 based on location match
  licenseLevelScore: number;    // 0-100 based on license match
  availabilityScore: number;    // 0-100 based on availability
  fitnessScore: number;         // 0-100 based on annual fitness clearance
  fitnessStatus: FitnessTestStatus;
  fitnessDaysRemaining: number | null;
  totalScore: number;           // Combined weighted score
  has_schedule_conflict: boolean;
  has_fitness_conflict: boolean;
  eligibilityWarnings: string[];
  has_conflict: boolean;
  recommendation: "high" | "medium" | "low";
}

export interface AssignmentTemplate {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  referees: {
    referee_id: string;
    role: "UTAMA" | "CADANGAN";
  }[];
  created_at: string;
  created_by: string;
}

export interface BatchAssignmentResult {
  success: boolean;
  referee_id: string;
  error?: string;
}

interface DispatcherReadinessRow {
  referee_id: string;
  full_name: string;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
  license_level: string | null;
  is_license_active: boolean;
  latest_fitness_date: string | null;
  latest_fitness_type: string | null;
  latest_fitness_status: "passed" | "failed" | null;
  fitness_clearance_status: FitnessTestStatus;
  has_schedule_conflict: boolean;
}

// Get smart referee suggestions for an event
export function useSmartRefereeSuggestions(
  eventId: string,
  eventKabupatenKotaId: string | null,
  eventCategory: string | null
) {
  const { user, activeRole, kabupatenKotaId, hasRole } = useAuth();
  const isAfkOnly = isRefereeRegionLocked(
    hasRole("admin_kab_kota"),
    hasRole("admin_provinsi") || hasRole("super_admin"),
  );

  return useQuery({
    queryKey: ["smart-referee-suggestions", eventId, eventKabupatenKotaId, eventCategory, user?.id ?? null, activeRole ?? null, kabupatenKotaId, isAfkOnly],
    queryFn: async () => {
      // Get event details for date overlap checking
      const { data: event, error: eventError } = await supabase
        .from("events")
        .select("start_date, end_date, status, kabupaten_kota_id, tournament_scope")
        .eq("id", eventId)
        .single();

      if (eventError) throw eventError;
      if (!event || event.status !== "DISETUJUI") {
        return [];
      }
      if (isAfkOnly && (event.kabupaten_kota_id !== kabupatenKotaId
        || (event.tournament_scope ?? "LOKAL_KABUPATEN") !== "LOKAL_KABUPATEN")) {
        return [];
      }
      const eventRegionId = event.kabupaten_kota_id ?? eventKabupatenKotaId ?? undefined;
      const isProvinceWide = (hasRole("admin_provinsi") || hasRole("super_admin"))
        && (event.tournament_scope ?? "LOKAL_KABUPATEN") !== "LOKAL_KABUPATEN";

      // Get all active referees
      const referees = await fetchAllActiveReferees({
        kabupatenKotaId: isProvinceWide ? undefined : eventRegionId,
        fetchPage: async (args) => {
          const result = await supabase.rpc("get_referees", args);
          return { data: result.data as ActiveRefereeRpcRow[] | null, error: result.error };
        },
      });

      // Get existing assignments for this event
      const { data: existingAssignments, error: existingAssignmentsError } = await supabase
        .from("event_assignments")
        .select("referee_id")
        .eq("event_id", eventId)
        .is("deleted_at", null)
        .in("status", ["pending", "confirmed"]);
      if (existingAssignmentsError) throw existingAssignmentsError;

      const assignedRefereeIds = new Set(
        existingAssignments?.map((a) => a.referee_id) || []
      );

      const { data: readinessData, error: readinessError } = await supabase.rpc(
        "get_referee_dispatcher_readiness" as never,
        {
          p_event_id: eventId,
          p_kabupaten_kota_id: eventRegionId ?? null,
        } as never,
      );
      if (readinessError) throw readinessError;
      const readinessRows = (readinessData ?? []) as unknown as DispatcherReadinessRow[];
      const readinessByReferee = new Map(
        readinessRows.map((readiness) => [readiness.referee_id, readiness] as const),
      );
      const missingReadinessCount = referees.filter((referee) =>
        !assignedRefereeIds.has(referee.id) && !readinessByReferee.has(referee.id)
      ).length;
      if (missingReadinessCount > 0) {
        console.warn("Smart assignment readiness rows are missing for candidates", { count: missingReadinessCount });
      }

      // Score and rank referees
      const smartReferees: SmartReferee[] = (referees ?? [])
        .filter((referee) => !assignedRefereeIds.has(referee.id))
        .flatMap((referee) => {
          const readiness = readinessByReferee.get(referee.id);
          const fitnessStatus = readiness?.fitness_clearance_status ?? "missing";
          const fitnessScore = calculateFitnessScore(fitnessStatus);
          const hasFitnessConflict = fitnessStatus === "failed";
          const hasScheduleConflict = readiness?.has_schedule_conflict ?? false;
          const licenseLevel = readiness?.license_level ?? referee.license_level;
          const licenseLevelScore = calculateLicenseLevelScore(licenseLevel, eventCategory);
          const proximityScore =
            eventKabupatenKotaId && referee.kabupaten_kota_id === eventKabupatenKotaId ? 100 : 50;
          const availabilityScore = hasScheduleConflict ? 0 : 100;
          const totalScore = calculateAssignmentTotalScore({
            availabilityScore,
            fitnessScore,
            licenseLevelScore,
            proximityScore,
          });
          const fitnessTests = readiness?.latest_fitness_date && readiness.latest_fitness_status
            ? [{ test_date: readiness.latest_fitness_date, status: readiness.latest_fitness_status }]
            : [];
          const eligibilityWarnings = getRefereeAssignmentWarnings({
            licenses: licenseLevel ? [{ is_active: readiness?.is_license_active ?? false }] : [],
            fitnessTests,
          }, new Date().toISOString().slice(0, 10));

          const recommendation = getAssignmentRecommendation({
            totalScore,
            hasScheduleConflict,
            fitnessStatus,
            licenseActive: readiness?.is_license_active ?? false,
          });

          return [{
            id: referee.id,
            full_name: readiness?.full_name || referee.full_name,
            license_level: licenseLevel,
            profile_photo_url: referee.profile_photo_url,
            kabupaten_kota_id: readiness?.kabupaten_kota_id ?? referee.kabupaten_kota_id,
            kabupaten_kota_name: readiness?.kabupaten_kota_name ?? referee.kabupaten_kota_name,
            is_active: referee.is_active,
            proximityScore,
            licenseLevelScore,
            availabilityScore,
            fitnessScore,
            fitnessStatus,
            fitnessDaysRemaining: getFitnessDaysRemaining(fitnessTests, new Date().toISOString().slice(0, 10)),
            totalScore,
            has_schedule_conflict: hasScheduleConflict,
            has_fitness_conflict: hasFitnessConflict,
            eligibilityWarnings,
            has_conflict: hasScheduleConflict || hasFitnessConflict,
            recommendation,
          } satisfies SmartReferee];
        })
        .sort((a, b) => b.totalScore - a.totalScore);

      return smartReferees;
    },
    enabled: !!eventId,
  });
}

// Calculate license level score based on event category
export function calculateLicenseLevelScore(
  licenseLevel: string | null,
  eventCategory: string | null,
): number {
  const levelRank: Record<string, number> = {
    "fifa futsal": 4,
    "fifa": 4,
    "level 1 nasional": 3,
    "level_1": 3,
    "level 1": 3,
    "level 2 provinsi": 2,
    "level_2": 2,
    "level 2": 2,
    "level 3 kab/kota": 1,
    "level_3": 1,
    "level 3": 1,
  };

  const categoryRequirements: Record<string, number> = {
    "liga 1": 4,
    "liga 2": 3,
    "liga 3": 2,
    "pro futsal league": 4,
    "piala indonesia": 3,
    "turnamen provinsi": 2,
    "turnamen kabupaten": 1,
    "turnamen lokal": 1,
  };

  if (!licenseLevel) return 30;

  const normalizedLicenseLevel = licenseLevel.trim().toLowerCase();
  const refereeRank = levelRank[normalizedLicenseLevel] ?? 1;
  const requiredRank = eventCategory
    ? categoryRequirements[eventCategory.trim().toLowerCase()] ?? 2
    : 2;

  // Perfect match or overqualified
  if (refereeRank >= requiredRank) {
    return 100;
  }

  if (refereeRank === requiredRank - 1) {
    return 70;
  }

  return Math.max(0, 100 - (requiredRank - refereeRank) * 30);
}

export function calculateFitnessScore(status: FitnessTestStatus): number {
  const scores: Record<FitnessTestStatus, number> = {
    passed: 100,
    stale: 50,
    missing: 40,
    failed: 0,
  };
  return scores[status];
}

export function calculateAssignmentTotalScore(scores: {
  availabilityScore: number;
  fitnessScore: number;
  licenseLevelScore: number;
  proximityScore: number;
}): number {
  return Math.round(
    scores.availabilityScore * 0.35 +
      scores.fitnessScore * 0.25 +
      scores.licenseLevelScore * 0.25 +
      scores.proximityScore * 0.15,
  );
}

export function getAssignmentRecommendation(input: {
  totalScore: number;
  hasScheduleConflict: boolean;
  fitnessStatus: FitnessTestStatus;
  licenseActive: boolean;
}): SmartReferee["recommendation"] {
  if (
    input.hasScheduleConflict ||
    input.fitnessStatus === "failed" ||
    !input.licenseActive
  ) {
    return "low";
  }
  if (input.totalScore >= 80) return "high";
  if (input.totalScore >= 60) return "medium";
  return "low";
}

// Assignment templates storage (using localStorage for now)
export function useAssignmentTemplates() {
  return useQuery({
    queryKey: ["assignment-templates"],
    queryFn: async () => {
      const stored = localStorage.getItem("assignment-templates");
      if (stored) {
        return JSON.parse(stored) as AssignmentTemplate[];
      }
      return [];
    },
  });
}

export function useSaveAssignmentTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (template: Omit<AssignmentTemplate, "id" | "created_at">) => {
      const stored = localStorage.getItem("assignment-templates");
      const templates: AssignmentTemplate[] = stored ? JSON.parse(stored) : [];

      const newTemplate: AssignmentTemplate = {
        ...template,
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
      };

      templates.push(newTemplate);
      localStorage.setItem("assignment-templates", JSON.stringify(templates));

      return newTemplate;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assignment-templates"] });
      toast.success("Template berhasil disimpan");
    },
    onError: (error) => {
      toast.error("Gagal menyimpan template: " + error.message);
    },
  });
}

export function useDeleteAssignmentTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (templateId: string) => {
      const stored = localStorage.getItem("assignment-templates");
      const templates: AssignmentTemplate[] = stored ? JSON.parse(stored) : [];
      const filtered = templates.filter((t) => t.id !== templateId);
      localStorage.setItem("assignment-templates", JSON.stringify(filtered));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assignment-templates"] });
      toast.success("Template berhasil dihapus");
    },
  });
}

// Batch assign referees to an event
export function useBatchAssignReferees() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      eventId,
      assignments,
    }: {
      eventId: string;
      assignments: { refereeId: string; role: "UTAMA" | "CADANGAN" }[];
    }) => {
      const results: BatchAssignmentResult[] = [];

      // Get event name for notifications
      const { data: event } = await supabase
        .from("events")
        .select("name")
        .eq("id", eventId)
        .single();

      for (const assignment of assignments) {
        try {
          const { data, error } = await supabase
            .from("event_assignments")
            .insert({
              event_id: eventId,
              referee_id: assignment.refereeId,
              role: assignment.role,
              status: "pending",
            })
            .select()
            .single();

          if (error) {
            results.push({
              success: false,
              referee_id: assignment.refereeId,
              error: error.message,
            });
          } else {
            results.push({
              success: true,
              referee_id: assignment.refereeId,
            });

            // Create notification
            await createNotification({
              userId: assignment.refereeId,
              type: "assignment",
              action: "assigned",
              title: "Penugasan Baru",
              message: `Anda ditugaskan sebagai wasit ${assignment.role} pada ${event?.name || "event"}.`,
              entityType: "event_assignments",
              entityId: data.id,
            });

            // Send assignment notification through the canonical orchestrator (async)
            invokeServerTask("notification-orchestrator", {
                body: {
                  assignmentId: data.id,
                },
              })
              .catch(console.error);
          }
        } catch (err: any) {
          results.push({
            success: false,
            referee_id: assignment.refereeId,
            error: err.message,
          });
        }
      }

      return results;
    },
    onSuccess: (results, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["event-assignments", variables.eventId],
      });
      queryClient.invalidateQueries({
        queryKey: ["available-referees", variables.eventId],
      });
      queryClient.invalidateQueries({
        queryKey: ["smart-referee-suggestions", variables.eventId],
      });

      const successCount = results.filter((r) => r.success).length;
      const failCount = results.filter((r) => !r.success).length;

      if (failCount === 0) {
        toast.success(`${successCount} wasit berhasil ditugaskan`);
      } else {
        toast.warning(
          `${successCount} berhasil, ${failCount} gagal ditugaskan`
        );
      }
    },
    onError: (error) => {
      toast.error("Gagal menugaskan wasit: " + error.message);
    },
  });
}

// Apply template to event
export function useApplyTemplate() {
  const batchAssign = useBatchAssignReferees();

  return useMutation({
    mutationFn: async ({
      eventId,
      template,
    }: {
      eventId: string;
      template: AssignmentTemplate;
    }) => {
      return batchAssign.mutateAsync({
        eventId,
        assignments: template.referees.map((r) => ({
          refereeId: r.referee_id,
          role: r.role,
        })),
      });
    },
    onSuccess: () => {
      toast.success("Template berhasil diterapkan");
    },
  });
}
