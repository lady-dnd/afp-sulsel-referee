import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarRange, Loader2, Printer, RotateCcw, Save, ShieldCheck, Shuffle, Users } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useEventCategories } from "@/hooks/useEventCategories";
import { useEvent } from "@/hooks/useEvents";
import { useSaveTournamentGroups, useTournamentTeams } from "@/hooks/useTournamentTeams";
import { useEventAssignments } from "@/hooks/useEventAssignments";
import { useEventMatches, useUpdateMatchOfficials } from "@/hooks/useMatchSheet";
import { supabase } from "@/integrations/supabase/client";
import {
  distributeTeamsToGroups,
  getGroupOriginConflicts,
  generateMultiFieldSchedule,
  generateCompleteKnockoutBracket,
  generateSequencedMultiFieldSchedule,
  generateSingleEliminationPairings,
  validateGroupAssignments,
  type CompleteKnockoutSlot,
  type SchedulerConfig,
  type TournamentTeam,
} from "@/lib/tournamentScheduler";

interface SchedulePreviewRow {
  matchId: string | null;
  matchNumber: number;
  date: string;
  kickoffTime: string;
  court: string;
  home: string;
  away: string;
  stage: string;
}

interface GeneratedScheduleMatch {
  id: string;
  match_number: number;
  match_date: string;
  kickoff_time: string;
  court_name: string | null;
  team_a_name: string;
  team_b_name: string;
  stage_round: string;
}

interface PlannedSchedulePairing {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  homeName: string;
  awayName: string;
  stage: string;
  stageType: string;
  groupName: string | null;
  roundNumber: number;
  bracketSlot?: CompleteKnockoutSlot;
}

const scheduleRpcClient = supabase as unknown as {
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

type MatchOfficialAssignments = {
  referee1Id: string;
  referee2Id: string;
  referee3Id: string;
  timekeeperId: string;
  matchCommissionerId: string;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

function TournamentDrawStudio() {
  const { id: eventId } = Route.useParams();
  const { role, hasRole } = useAuth();
  const { data: event } = useEvent(eventId);
  const categories = useEventCategories(eventId);
  const teams = useTournamentTeams(eventId);
  const { data: assignments = [] } = useEventAssignments(eventId);
  const saveGroups = useSaveTournamentGroups();
  const updateMatchOfficials = useUpdateMatchOfficials();
  const [categoryId, setCategoryId] = useState("");
  const eventMatches = useEventMatches(eventId, categoryId || undefined);
  const allEventMatches = useEventMatches(eventId);
  const [format, setFormat] = useState<"GROUP_AND_KNOCKOUT" | "SINGLE_ELIMINATION" | "ROUND_ROBIN">("GROUP_AND_KNOCKOUT");
  const [groupCount, setGroupCount] = useState(2);
  const [drawMode, setDrawMode] = useState<"auto" | "manual">("auto");
  const [startDate, setStartDate] = useState("");
  const [dailyStartTime, setDailyStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("18:00");
  const [duration, setDuration] = useState(40);
  const [breakMinutes, setBreakMinutes] = useState(10);
  const [matchesPerDay, setMatchesPerDay] = useState(12);
  const [courtsText, setCourtsText] = useState("Lapangan 1, Lapangan 2");
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [schedulePreview, setSchedulePreview] = useState<SchedulePreviewRow[]>([]);
  const [previewByeTeams, setPreviewByeTeams] = useState<string[]>([]);
  const [officialsByMatch, setOfficialsByMatch] = useState<Record<string, MatchOfficialAssignments>>({});
  const scheduleStartDate = startDate || event?.start_date || event?.date || "";

  const approvedTeams = useMemo(() => (teams.data ?? []).filter((team) =>
    team.status === "OFFICIALLY_APPROVED" && team.roster_locked && (!categoryId || team.category_id === categoryId)
  ), [teams.data, categoryId]);

  const tournamentTeams = useMemo<TournamentTeam[]>(() => approvedTeams.map((team) => ({
    id: team.id,
    teamName: team.team_name,
    createdAt: team.created_at,
    schoolId: team.school_id,
    clubId: team.club_id,
    afkRegencyId: team.afk_regency_id,
    originRegencyId: team.origin_regency_id,
    group_name: team.group_name ?? null,
    seedNumber: null,
    potNumber: 1,
  })), [approvedTeams]);

  const [groups, setGroups] = useState<Record<string, TournamentTeam[]>>({});

  useEffect(() => {
    if (!categoryId || !tournamentTeams.length) {
      setGroupCount(2);
      setGroups({});
      return;
    }
    const storedGroupNames = new Set(tournamentTeams.map((team) => team.group_name).filter((name): name is string => Boolean(name)));
    const storedGroupCount = storedGroupNames.size;
    if (tournamentTeams.every((team) => team.group_name)
      && storedGroupCount >= 2
      && Array.from({ length: storedGroupCount }, (_, index) => `G${index + 1}`).every((name) => storedGroupNames.has(name))) {
      const savedGroups: Record<string, TournamentTeam[]> = Object.fromEntries(
        Array.from({ length: storedGroupCount }, (_, index) => [`G${index + 1}`, []]),
      );
      for (const team of tournamentTeams) {
        const groupName = team.group_name ?? "G1";
        savedGroups[groupName] = [...(savedGroups[groupName] ?? []), team];
      }
      setGroupCount(storedGroupCount);
      setGroups(savedGroups);
      return;
    }
    setGroupCount(2);
    setGroups(distributeTeamsToGroups(tournamentTeams, 2, false));
  }, [categoryId, tournamentTeams]);

  const groupValidationError = validateGroupAssignments(groups, tournamentTeams.map((team) => team.id), groupCount);
  const selectedCategory = (categories.data ?? []).find((category) => category.id === categoryId);
  const groupOriginConflicts = getGroupOriginConflicts(groups);
  const confirmedOfficials = assignments.filter(
    (assignment) => assignment.status === "confirmed" && assignment.referee,
  );
  const officialsReadOnly = role === "panitia" || hasRole("panitia");
  const activeMatches = (eventMatches.data ?? []).filter((match) =>
    match.category_id === categoryId && match.status_code !== "cancelled",
  );
  const scheduleRows: SchedulePreviewRow[] = activeMatches.length
    ? activeMatches.map((match) => ({
      matchId: match.id,
      matchNumber: match.match_number,
      date: match.match_date,
      kickoffTime: match.kickoff_time,
      court: match.court_name ?? match.venue_court ?? "-",
      home: match.team_a_name,
      away: match.team_b_name,
      stage: match.stage_round ?? "-",
    }))
    : schedulePreview;

  const changeCategory = (nextCategoryId: string) => {
    setCategoryId(nextCategoryId);
    setGroupCount(2);
    setSchedulePreview([]);
    setPreviewByeTeams([]);
    setOfficialsByMatch({});
  };

  useEffect(() => {
    if (!selectedCategory) return;
    setDuration(selectedCategory.match_duration_minutes);
    setBreakMinutes(selectedCategory.break_duration_minutes);
  }, [selectedCategory]);

  const moveTeamToGroup = (teamId: string, groupName: string) => {
    setGroups((current) => {
      const team = Object.values(current).flat().find((member) => member.id === teamId)
        ?? tournamentTeams.find((member) => member.id === teamId);
      if (!team) return current;
      const next = Object.fromEntries(
        Array.from({ length: groupCount }, (_, index) => [`G${index + 1}`, (current[`G${index + 1}`] ?? []).filter((member) => member.id !== teamId)]),
      ) as Record<string, TournamentTeam[]>;
      next[groupName] = [...(next[groupName] ?? []), { ...team, group_name: groupName }];
      return next;
    });
  };

  const persistGroups = async () => {
    if (!categoryId) throw new Error("Pilih kategori turnamen terlebih dahulu.");
    if (groupValidationError) throw new Error(groupValidationError);
    await saveGroups.mutateAsync({
      eventId,
      categoryId,
      groupCount,
      assignments: Object.entries(groups).flatMap(([groupName, members]) =>
        members.map((team) => ({ team_id: team.id, group_name: groupName })),
      ),
    });
  };

  const runAutoDraw = () => {
    if (!categoryId) {
      toast.error("Pilih kategori turnamen terlebih dahulu.");
      return;
    }
    if (!approvedTeams.length) {
      toast.error("Belum ada tim OFFICIALLY_APPROVED dengan roster terkunci.");
      return;
    }
    if (format === "GROUP_AND_KNOCKOUT" && groupCount * 2 > tournamentTeams.length) {
      toast.error("Setiap grup harus memiliki minimal dua tim yang siap diundi.");
      return;
    }

    setIsDrawing(true);
    window.setTimeout(() => {
      const shuffled = [...tournamentTeams].sort(() => Math.random() - 0.5);
      const drawnGroups = distributeTeamsToGroups(shuffled, format === "GROUP_AND_KNOCKOUT" ? groupCount : 1, true);
      setGroups(Object.fromEntries(Object.entries(drawnGroups).map(([groupName, members]) => [
        groupName,
        members.map((team) => ({ ...team, group_name: groupName })),
      ])));
      setIsDrawing(false);
      toast.success("Pengundian grup selesai.");
    }, 650);
  };

  const buildSchedulePlan = () => {
    const courts = courtsText.split(",").map((court) => court.trim()).filter(Boolean);
    if (!courts.length) throw new Error("Masukkan minimal satu nama lapangan.");
    if (!scheduleStartDate) throw new Error("Tanggal mulai event belum tersedia.");
    if (tournamentTeams.length < 2) throw new Error("Minimal dua tim resmi dengan roster terkunci diperlukan.");
    if (format === "GROUP_AND_KNOCKOUT" && groupValidationError) throw new Error(groupValidationError);
    if (allEventMatches.isLoading || allEventMatches.isError) {
      throw new Error("Jadwal kategori lain belum dapat diverifikasi. Muat ulang data sebelum membuat preview.");
    }

    const config: SchedulerConfig = {
      startDate: scheduleStartDate,
      dailyStartTime,
      endTime,
      matchDurationMinutes: duration,
      breakMinutes,
      matchesPerDayLimit: matchesPerDay,
      courts,
    };

    const pairings: PlannedSchedulePairing[] = [];
    let byeTeams: TournamentTeam[] = [];
    const phaseFixtures: Array<{ key: string; pairingIds: string[] }> = [];
    const appendPairwise = (members: TournamentTeam[], stage: string, groupName: string | null, stageKey: string) => {
      const orderedMembers = [...members].sort((left, right) => left.teamName.localeCompare(right.teamName) || left.id.localeCompare(right.id));
      const pairingIds: string[] = [];
      for (let left = 0; left < orderedMembers.length; left += 1) {
        for (let right = left + 1; right < orderedMembers.length; right += 1) {
          const home = orderedMembers[left];
          const away = orderedMembers[right];
          const id = `${stage}:${home.id}:${away.id}`;
          pairings.push({
            id,
            homeTeamId: home.id,
            awayTeamId: away.id,
            homeName: home.teamName,
            awayName: away.teamName,
            stage,
            stageType: "GROUP_STAGE",
            groupName,
            roundNumber: 1,
          });
          pairingIds.push(id);
        }
      }
      const existingPhase = phaseFixtures.find((phase) => phase.key === stageKey);
      if (existingPhase) existingPhase.pairingIds.push(...pairingIds);
      else phaseFixtures.push({ key: stageKey, pairingIds });
    };
    if (format === "GROUP_AND_KNOCKOUT" && Object.keys(groups).length > 0) {
      for (const [groupName, members] of Object.entries(groups).sort(([left], [right]) => left.localeCompare(right, undefined, { numeric: true }))) {
        appendPairwise(members, `Penyisihan ${groupName}`, groupName, "groups");
      }
      const bracket = generateCompleteKnockoutBracket(2, Object.keys(groups));
      for (const slot of bracket) {
        const id = `bracket:${slot.key}`;
        pairings.push({
          id,
          homeTeamId: slot.homeSource.token,
          awayTeamId: slot.awaySource.token,
          homeName: slot.homePlaceholder,
          awayName: slot.awayPlaceholder,
          stage: slot.stageRound,
          stageType: slot.stageType,
          groupName: null,
          roundNumber: slot.roundNumber,
          bracketSlot: slot,
        });
      }
      for (const roundNumber of [...new Set(bracket.map((slot) => slot.roundNumber))]) {
        phaseFixtures.push({
          key: `bracket-round-${roundNumber}`,
          pairingIds: bracket.filter((slot) => slot.roundNumber === roundNumber).map((slot) => `bracket:${slot.key}`),
        });
      }
    } else if (format === "ROUND_ROBIN") {
      appendPairwise(tournamentTeams, "Round Robin", null, "round-robin");
    } else {
      const knockout = generateSingleEliminationPairings(tournamentTeams);
      byeTeams = knockout.byeTeams;
      const pairingIds = knockout.pairings.map((pairing, index) => {
        const id = `knockout:${index + 1}`;
        pairings.push({
          id,
          homeTeamId: pairing.home.id,
          awayTeamId: pairing.away.id,
          homeName: pairing.home.teamName,
          awayName: pairing.away.teamName,
          stage: "Babak Gugur",
          stageType: "ROUND_OF_32",
          groupName: null,
          roundNumber: 1,
        });
        return id;
      });
      phaseFixtures.push({ key: "knockout", pairingIds });
    }

    const fixtures = pairings.map((pairing) => ({
      id: pairing.id,
      homeTeamId: pairing.homeTeamId,
      awayTeamId: pairing.awayTeamId,
      durationMinutes: duration,
    }));
    const existingMatches = (allEventMatches.data ?? [])
      .filter((match) => match.category_id !== categoryId && match.status_code !== "cancelled")
      .flatMap((match) => {
        const court = match.court_name ?? match.venue_court;
        if (!court) return [];
        const matchCategory = (categories.data ?? []).find((category) => category.id === match.category_id);
        return [{
          date: match.match_date,
          kickoffTime: match.kickoff_time,
          court,
          durationMinutes: matchCategory?.match_duration_minutes ?? duration,
          homeTeamId: match.home_team_id,
          awayTeamId: match.away_team_id,
        }];
      });
    const schedulerOptions = {
      endDate: event?.end_date,
      minimumRestMinutes: breakMinutes,
      existingMatches,
    };
    const slots = format === "GROUP_AND_KNOCKOUT"
      ? generateSequencedMultiFieldSchedule(phaseFixtures.map((phase) => ({
        key: phase.key,
        fixtures: phase.pairingIds.flatMap((id) => {
          const fixture = fixtures.find((candidate) => candidate.id === id);
          return fixture ? [fixture] : [];
        }),
      })), config, schedulerOptions)
      : generateMultiFieldSchedule(fixtures, config, schedulerOptions);
    const fixtureById = new Map(pairings.map((pairing) => [pairing.id, pairing]));
    if (slots.length !== fixtureById.size) throw new Error("Tidak semua pertandingan berhasil dijadwalkan.");
    const firstMatchNumber = Math.max(0, ...(allEventMatches.data ?? []).map((match) => match.match_number)) + 1;
    return { pairings, slots, byeTeams, fixtureById, courts, firstMatchNumber };
  };

  const generatePreview = () => {
    let plan: ReturnType<typeof buildSchedulePlan>;
    try {
      plan = buildSchedulePlan();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Konfigurasi slot jadwal tidak valid.");
      return;
    }
    const preview = plan.slots.map((slot, index) => {
      const pairing = plan.fixtureById.get(slot.matchId)!;
      return {
        matchId: null,
        matchNumber: plan.firstMatchNumber + index,
        date: slot.date,
        kickoffTime: slot.kickoffTime,
        court: slot.court,
        home: pairing.homeName,
        away: pairing.awayName,
        stage: pairing.stage,
      };
    });
    setSchedulePreview(preview);
    setPreviewByeTeams(plan.byeTeams.map((team) => team.teamName));
  };

  const saveGroupAssignments = async () => {
    try {
      await persistGroups();
      toast.success("Pembagian grup berhasil disimpan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pembagian grup gagal disimpan.");
    }
  };

  const saveAndPublish = async () => {
    if (isSaving) return;
    if (!categoryId) {
      toast.error("Pilih kategori sebelum menyimpan jadwal.");
      return;
    }
    if (!scheduleStartDate) {
      toast.error("Tanggal mulai event belum tersedia.");
      return;
    }

    if (format === "GROUP_AND_KNOCKOUT" && groupCount * 2 > approvedTeams.length) {
      toast.error("Setiap grup harus memiliki minimal dua tim yang siap diundi.");
      return;
    }
    if (format === "GROUP_AND_KNOCKOUT" && groupValidationError) {
      toast.error(groupValidationError);
      return;
    }
    setIsSaving(true);
    try {
      if (format === "GROUP_AND_KNOCKOUT") await persistGroups();
      const plan = buildSchedulePlan();
      const isGroupKnockout = format === "GROUP_AND_KNOCKOUT";
      const groupSchedule = plan.slots.flatMap((slot) => {
        const pairing = plan.fixtureById.get(slot.matchId)!;
        if (pairing.bracketSlot) return [];
        return [{
          match_id: slot.matchId,
          home_team_id: pairing.homeTeamId,
          away_team_id: pairing.awayTeamId,
          match_date: slot.date,
          kickoff_time: slot.kickoffTime,
          court_name: slot.court,
        }];
      });
      const bracketSchedule = plan.slots.flatMap((slot) => {
        const pairing = plan.fixtureById.get(slot.matchId)!;
        const bracketSlot = pairing.bracketSlot;
        if (!bracketSlot) return [];
        return [{
          match_key: bracketSlot.key,
          stage_type: bracketSlot.stageType,
          stage_round: bracketSlot.stageRound,
          round_number: bracketSlot.roundNumber,
          home_placeholder: bracketSlot.homePlaceholder,
          away_placeholder: bracketSlot.awayPlaceholder,
          home_source_type: bracketSlot.homeSource.type,
          home_source_group_name: bracketSlot.homeSource.type === "group_rank" ? bracketSlot.homeSource.groupName : null,
          home_source_rank: bracketSlot.homeSource.type === "group_rank" ? bracketSlot.homeSource.rank : null,
          home_source_match_key: bracketSlot.homeSource.type !== "group_rank" ? bracketSlot.homeSource.matchKey : null,
          away_source_type: bracketSlot.awaySource.type,
          away_source_group_name: bracketSlot.awaySource.type === "group_rank" ? bracketSlot.awaySource.groupName : null,
          away_source_rank: bracketSlot.awaySource.type === "group_rank" ? bracketSlot.awaySource.rank : null,
          away_source_match_key: bracketSlot.awaySource.type !== "group_rank" ? bracketSlot.awaySource.matchKey : null,
          match_date: slot.date,
          kickoff_time: slot.kickoffTime,
          court_name: slot.court,
        }];
      });
      const { data, error } = await scheduleRpcClient.rpc(
        isGroupKnockout
          ? "generate_group_knockout_schedule_with_constraints_rpc"
          : "generate_tournament_schedule_with_constraints_rpc",
        {
        p_event_id: eventId,
        p_category_id: categoryId,
        p_format: format,
        p_courts: plan.courts,
        p_start_date: scheduleStartDate,
        p_daily_start_time: dailyStartTime,
        p_end_time: endTime,
        p_match_duration_minutes: duration,
        p_minimum_rest_minutes: breakMinutes,
        p_matches_per_day_limit: matchesPerDay,
        p_group_count: format === "GROUP_AND_KNOCKOUT" ? groupCount : 1,
        p_schedule: isGroupKnockout ? groupSchedule : plan.slots.map((slot) => {
          const pairing = plan.fixtureById.get(slot.matchId)!;
          return {
            match_id: slot.matchId,
            home_team_id: pairing.homeTeamId,
            away_team_id: pairing.awayTeamId,
            match_date: slot.date,
            kickoff_time: slot.kickoffTime,
            court_name: slot.court,
          };
        }),
        ...(isGroupKnockout ? { p_bracket_schedule: bracketSchedule } : {}),
      });

      if (error) throw error;
      const result = data as {
        success?: boolean;
        error?: string;
        total_matches_created?: number;
        matches?: GeneratedScheduleMatch[];
        bye_teams?: Array<{ team_id: string; team_name: string }>;
      } | null;
      if (!result?.success) throw new Error(result?.error ?? "Jadwal gagal dibuat.");

      setSchedulePreview((result.matches ?? []).map((match) => ({
        matchId: match.id,
        matchNumber: match.match_number,
        date: match.match_date,
        kickoffTime: match.kickoff_time,
        court: match.court_name ?? "-",
        home: match.team_a_name,
        away: match.team_b_name,
        stage: match.stage_round,
      })));
      setPreviewByeTeams((result.bye_teams ?? []).map((team) => team.team_name));
      await eventMatches.refetch();
      if (result.bye_teams?.length) {
        toast.info(`Bye putaran pertama: ${result.bye_teams.map((team) => team.team_name).join(", ")}.`);
      }
      toast.success(`${result.total_matches_created ?? 0} pertandingan berhasil disimpan.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Jadwal gagal dibuat.");
    } finally {
      setIsSaving(false);
    }
  };

  const resetSchedule = async () => {
    if (!categoryId || isResetting) return;
    setIsResetting(true);
    try {
      const { error } = await scheduleRpcClient.rpc("cancel_tournament_schedule_rpc", {
        p_event_id: eventId,
        p_category_id: categoryId,
      });
      if (error) throw new Error(error.message);
      setSchedulePreview([]);
      await eventMatches.refetch();
      toast.success("Jadwal belum dimulai dibatalkan. Grup tersimpan tetap dipertahankan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Jadwal gagal dibatalkan.");
    } finally {
      setIsResetting(false);
    }
  };

  const saveMatchOfficials = async (matchId: string) => {
    const selected = officialsByMatch[matchId];
    if (!selected) return;
    try {
      await updateMatchOfficials.mutateAsync({
        eventId,
        matchId,
        referee1Id: selected.referee1Id || null,
        referee2Id: selected.referee2Id || null,
        referee3Id: selected.referee3Id || null,
        timekeeperId: selected.timekeeperId || null,
        matchCommissionerId: selected.matchCommissionerId || null,
      });
      toast.success("Perangkat pertandingan berhasil disimpan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Perangkat pertandingan gagal disimpan.");
    }
  };

  const printSchedule = () => {
    const rows = scheduleRows.map((row) => `
      <tr><td>${row.matchNumber}</td><td>${escapeHtml(row.date)} ${escapeHtml(row.kickoffTime)}</td><td>${escapeHtml(row.court)}</td><td>${escapeHtml(row.home)} vs ${escapeHtml(row.away)}</td><td>${escapeHtml(row.stage)}</td></tr>
    `).join("");
    const printWindow = window.open("", "_blank", "noopener,noreferrer");
    if (!printWindow) {
      toast.error("Pop-up cetak diblokir browser.");
      return;
    }
    printWindow.document.write(`<!doctype html><html><head><title>Jadwal Turnamen AFP Sulsel</title>
      <style>@page{size:A4;margin:16mm}body{font-family:Arial,sans-serif}h1{text-align:center}table{width:100%;border-collapse:collapse}th,td{border:1px solid #333;padding:7px;font-size:12px}</style></head>
      <body><h1>JADWAL PERTANDINGAN AFP SULAWESI SELATAN</h1><table><thead><tr><th>Match</th><th>Waktu</th><th>Lapangan</th><th>Pertandingan</th><th>Babak</th></tr></thead><tbody>${rows}</tbody></table>
      <script>window.onload=()=>window.print()</script></body></html>`);
    printWindow.document.close();
  };

  const knockoutPreview = format === "GROUP_AND_KNOCKOUT" && Object.keys(groups).length === groupCount
    ? generateCompleteKnockoutBracket(2, Object.keys(groups))
    : [];

  return (
    <AppLayout title="Studio Undian & Jadwal">
      <div className="space-y-4 p-4 md:p-6">
        <div className="flex items-center gap-3">
          <Link to={`/events/${eventId}`}>
            <Button variant="ghost" size="icon" aria-label="Kembali"><ArrowLeft className="h-5 w-5" /></Button>
          </Link>
          <div><h1 className="text-2xl font-semibold">Tournament Draw & Schedule</h1><p className="text-sm text-muted-foreground">Undian, jadwal otomatis, dan plotting perangkat pertandingan.</p></div>
        </div>

        <Card>
          <CardContent className="grid gap-4 pt-6 md:grid-cols-3">
            <div className="space-y-2">
              <Label>Kategori</Label>
              <Select value={categoryId} onValueChange={changeCategory}>
                <SelectTrigger><SelectValue placeholder="Pilih kategori" /></SelectTrigger>
                <SelectContent>{(categories.data ?? []).map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent>
              </Select>
              {categories.isLoading && <p role="status" className="text-sm text-muted-foreground">Memuat kategori...</p>}
              {categories.isError && <p role="alert" className="text-sm text-destructive">Kategori gagal dimuat. Coba muat ulang halaman.</p>}
              {!categories.isLoading && !categories.isError && categories.data?.length === 0 && <p className="text-sm text-muted-foreground">Event ini belum memiliki kategori.</p>}
            </div>
            <div className="space-y-2">
              <Label>Format Turnamen</Label>
              <Select value={format} onValueChange={(value: typeof format) => setFormat(value)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="GROUP_AND_KNOCKOUT">Grup + Gugur</SelectItem>
                  <SelectItem value="SINGLE_ELIMINATION">Gugur Murni</SelectItem>
                  <SelectItem value="ROUND_ROBIN">Setengah Kompetisi</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {format === "GROUP_AND_KNOCKOUT" && <div className="space-y-2"><Label>Jumlah Grup</Label><Select value={String(groupCount)} onValueChange={(value) => { const nextCount = Number(value); setGroupCount(nextCount); setGroups(distributeTeamsToGroups(tournamentTeams, nextCount, false)); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="2">2 Grup</SelectItem><SelectItem value="4">4 Grup</SelectItem><SelectItem value="8">8 Grup</SelectItem></SelectContent></Select></div>}
          </CardContent>
        </Card>

        <Tabs defaultValue="draw">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="draw">Pengundian</TabsTrigger>
            <TabsTrigger value="schedule">Generator Jadwal</TabsTrigger>
            <TabsTrigger value="officials">Perangkat Pertandingan</TabsTrigger>
          </TabsList>

          <TabsContent value="draw" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">{approvedTeams.length} tim resmi</p>
              <div className="flex gap-2">
                <Button variant={drawMode === "auto" ? "default" : "outline"} onClick={() => setDrawMode("auto")}>
                  <Shuffle className="mr-2 h-4 w-4" />Undi Otomatis
                </Button>
                <Button variant={drawMode === "manual" ? "default" : "outline"} onClick={() => setDrawMode("manual")}>
                  Atur Manual
                </Button>
              </div>
            </div>
            {format === "GROUP_AND_KNOCKOUT" && drawMode === "auto" && (
              <Button onClick={runAutoDraw} disabled={isDrawing || !categoryId}>
                {isDrawing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Shuffle className="mr-2 h-4 w-4" />}
                Acak Ulang Grup
              </Button>
            )}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {Object.entries(groups).map(([name, members]) => <Card key={name}><CardHeader><CardTitle className="text-base">Grup {name} <span className="font-normal text-muted-foreground">· {members.length} tim</span></CardTitle></CardHeader><CardContent className="space-y-2">{members.map((team) => <div key={team.id} className="grid gap-2 rounded-md border p-2 text-sm sm:grid-cols-[minmax(0,1fr)_8rem] sm:items-center"><span>{team.teamName}</span>{drawMode === "manual" && format === "GROUP_AND_KNOCKOUT" && <Select value={name} onValueChange={(value) => moveTeamToGroup(team.id, value)}><SelectTrigger aria-label={`Grup untuk ${team.teamName}`}><SelectValue /></SelectTrigger><SelectContent>{Array.from({ length: groupCount }, (_, index) => <SelectItem key={index} value={`G${index + 1}`}>G{index + 1}</SelectItem>)}</SelectContent></Select>}</div>)}</CardContent></Card>)}
            </div>
            {groupOriginConflicts.length > 0 && <p role="alert" className="text-sm text-destructive">Asal sekolah/klub/AFK berulang dalam {groupOriginConflicts.join(", ")}; pindahkan salah satu tim sebelum menyimpan.</p>}
            {format === "GROUP_AND_KNOCKOUT" && <div className="flex flex-wrap items-center gap-3"><Button onClick={() => void saveGroupAssignments()} disabled={!categoryId || Boolean(groupValidationError) || saveGroups.isPending}><Save className="mr-2 h-4 w-4" />{saveGroups.isPending ? "Menyimpan Grup..." : "Simpan Pembagian Grup"}</Button>{groupValidationError && <p className="text-sm text-muted-foreground">{groupValidationError}</p>}</div>}
            {knockoutPreview.length > 0 && <Card><CardHeader><CardTitle>Pratinjau Bagan Gugur</CardTitle></CardHeader><CardContent className="grid gap-2 md:grid-cols-2">{knockoutPreview.map((slot) => <div key={slot.key} className="rounded-md border p-3 text-sm"><span className="mr-2 text-muted-foreground">{slot.stageRound}</span>{slot.homePlaceholder} <span className="text-muted-foreground">vs</span> {slot.awayPlaceholder}</div>)}</CardContent></Card>}
          </TabsContent>

          <TabsContent value="schedule" className="mt-4 space-y-4">
            <Card>
              <CardContent className="grid gap-4 pt-6 md:grid-cols-3">
                <div className="space-y-2"><Label>Tanggal Mulai</Label><DateInput value={scheduleStartDate} onChange={setStartDate} /></div>
                <div className="space-y-2"><Label>Jam Operasional Mulai</Label><Input type="time" value={dailyStartTime} onChange={(event) => setDailyStartTime(event.target.value)} /></div>
                <div className="space-y-2"><Label>Jam Operasional Selesai</Label><Input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} /></div>
                <div className="space-y-2"><Label>Durasi Pertandingan (menit)</Label><Input type="number" min={1} value={duration} onChange={(event) => setDuration(Number(event.target.value))} /></div>
                <div className="space-y-2"><Label>Istirahat Minimum Tim (menit)</Label><Input type="number" min={0} value={breakMinutes} onChange={(event) => setBreakMinutes(Number(event.target.value))} /></div>
                <div className="space-y-2"><Label>Batas Laga/Hari</Label><Input type="number" min={1} value={matchesPerDay} onChange={(event) => setMatchesPerDay(Number(event.target.value))} /></div>
                <div className="space-y-2 md:col-span-3"><Label>Nama Lapangan</Label><Input value={courtsText} onChange={(event) => setCourtsText(event.target.value)} /></div>
              </CardContent>
            </Card>
            <div className="flex flex-wrap gap-2"><Button onClick={generatePreview} disabled={!categoryId}><CalendarRange className="mr-2 h-4 w-4" />Hasilkan Jadwal Otomatis</Button><Button variant="outline" onClick={printSchedule} disabled={!scheduleRows.length}><Printer className="mr-2 h-4 w-4" />Cetak Jadwal Resmi</Button><Button onClick={() => void saveAndPublish()} disabled={!categoryId || isSaving || activeMatches.length > 0}><ShieldCheck className="mr-2 h-4 w-4" />{isSaving ? "Menyimpan..." : "Simpan & Publikasikan"}</Button>{activeMatches.length > 0 && activeMatches.every((match) => ["scheduled", "postponed"].includes(match.status_code)) && <Button variant="destructive" onClick={() => void resetSchedule()} disabled={isResetting}><RotateCcw className="mr-2 h-4 w-4" />{isResetting ? "Membatalkan..." : "Reset Jadwal"}</Button>}</div>
            {eventMatches.isLoading && <p role="status" className="text-sm text-muted-foreground">Memuat jadwal tersimpan...</p>}
            {eventMatches.isError && <p role="alert" className="text-sm text-destructive">Jadwal tersimpan gagal dimuat.</p>}
            <Card><CardContent className="pt-6"><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Match</th><th className="p-2">Waktu</th><th className="p-2">Lapangan</th><th className="p-2">Pertandingan</th><th className="p-2">Babak</th></tr></thead><tbody>{scheduleRows.map((row) => <tr key={row.matchId ?? `preview-${row.matchNumber}`} className="border-b"><td className="p-2">{row.matchNumber}</td><td className="p-2">{row.date} · {row.kickoffTime}</td><td className="p-2">{row.court}</td><td className="p-2">{row.home} vs {row.away}</td><td className="p-2">{row.stage}</td></tr>)}</tbody></table>{!scheduleRows.length && <p className="p-4 text-center text-sm text-muted-foreground">Belum ada jadwal atau pratinjau.</p>}</div>{previewByeTeams.length > 0 && <p className="mt-3 text-sm text-muted-foreground">BYE putaran pertama: {previewByeTeams.join(", ")}</p>}</CardContent></Card>
          </TabsContent>

          <TabsContent value="officials" className="mt-4">
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Plotting Wasit Cepat</CardTitle></CardHeader><CardContent className="space-y-3">
              {officialsReadOnly && <p className="text-sm text-muted-foreground">Panitia dapat melihat perangkat pertandingan, tetapi tidak dapat mengubah penugasan.</p>}
              {confirmedOfficials.length === 0 && <p className="text-sm text-muted-foreground">Belum ada wasit terkonfirmasi untuk event ini.</p>}
              {scheduleRows.filter((row) => row.matchId).map((row) => {
                const match = activeMatches.find((item) => item.id === row.matchId);
                if (!match) return null;
                const current = officialsByMatch[match.id];
                const fields = [
                  ["referee1Id", "Wasit 1", match.referee_1_id],
                  ["referee2Id", "Wasit 2", match.referee_2_id],
                  ["referee3Id", "Wasit 3", match.referee_3_id],
                  ["timekeeperId", "Timekeeper", match.timekeeper_id],
                  ["matchCommissionerId", "Pengawas", match.match_commissioner_id],
                ] as const;
                return <div key={match.id} className="space-y-3 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong>Match {row.matchNumber}: {row.home} vs {row.away}</strong><span className="text-sm text-muted-foreground">{row.date} · {row.kickoffTime}</span></div>
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">{fields.map(([field, label, savedId]) => {
                    const value = current?.[field] ?? savedId ?? "";
                    return <Select key={field} value={value} disabled={officialsReadOnly || confirmedOfficials.length === 0} onValueChange={(nextValue) => setOfficialsByMatch((previous) => ({
                      ...previous,
                      [match.id]: {
                        referee1Id: previous[match.id]?.referee1Id ?? match.referee_1_id ?? "",
                        referee2Id: previous[match.id]?.referee2Id ?? match.referee_2_id ?? "",
                        referee3Id: previous[match.id]?.referee3Id ?? match.referee_3_id ?? "",
                        timekeeperId: previous[match.id]?.timekeeperId ?? match.timekeeper_id ?? "",
                        matchCommissionerId: previous[match.id]?.matchCommissionerId ?? match.match_commissioner_id ?? "",
                        [field]: nextValue === "__NONE__" ? "" : nextValue,
                      },
                    }))}>
                      <SelectTrigger aria-label={label}><SelectValue placeholder={label} /></SelectTrigger>
                      <SelectContent><SelectItem value="__NONE__">Belum ditugaskan</SelectItem>{confirmedOfficials.map((assignment) => <SelectItem key={assignment.referee_id} value={assignment.referee_id}>{assignment.referee?.full_name ?? "Wasit"}</SelectItem>)}</SelectContent>
                    </Select>;
                  })}</div>
                  {!officialsReadOnly && <Button size="sm" onClick={() => void saveMatchOfficials(match.id)} disabled={!officialsByMatch[match.id] || updateMatchOfficials.isPending}><Save className="mr-2 h-4 w-4" />Simpan Perangkat</Button>}
                </div>;
              })}
              {scheduleRows.some((row) => !row.matchId) && <p className="text-sm text-muted-foreground">Pratinjau lokal belum memiliki ID pertandingan. Simpan dan publikasikan jadwal untuk mengatur perangkat.</p>}
              {!scheduleRows.length && <p className="text-sm text-muted-foreground">Pilih kategori dengan jadwal tersimpan untuk mengatur perangkat.</p>}
            </CardContent></Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/tournament-draw")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Undian & Jadwal Turnamen — AFP Sulsel" },
    { name: "description", content: "Pengundian grup dan penjadwalan pertandingan turnamen AFP Sulsel." },
    { property: "og:title", content: "Undian & Jadwal Turnamen — AFP Sulsel" },
    { property: "og:description", content: "Pengundian grup dan penjadwalan pertandingan turnamen AFP Sulsel." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia"]} requireProfileComplete>
      <TournamentDrawStudio />
    </ProtectedRoute>
  ),
});
