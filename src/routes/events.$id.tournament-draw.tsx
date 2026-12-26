import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, CalendarRange, Printer, ShieldCheck, Shuffle, Users } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useEventCategories } from "@/hooks/useEventCategories";
import { useEvent } from "@/hooks/useEvents";
import { useTournamentTeams } from "@/hooks/useTournamentTeams";
import { supabase } from "@/integrations/supabase/client";
import {
  distributeTeamsToGroups,
  expandTimeSlots,
  generateKnockoutBracket,
  type SchedulerConfig,
  type TournamentTeam,
} from "@/lib/tournamentScheduler";

interface SchedulePreviewRow {
  matchNumber: number;
  date: string;
  kickoffTime: string;
  court: string;
  home: string;
  away: string;
  stage: string;
}

interface GeneratedGroupAssignment {
  team_id: string;
  group_name: string;
}

interface GeneratedScheduleMatch {
  match_number: number;
  match_date: string;
  kickoff_time: string;
  court_name: string | null;
  team_a_name: string;
  team_b_name: string;
  stage_round: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

function TournamentDrawStudio() {
  const { id: eventId } = Route.useParams();
  const { role } = useAuth();
  const { data: event } = useEvent(eventId);
  const categories = useEventCategories(eventId);
  const teams = useTournamentTeams(eventId);
  const [categoryId, setCategoryId] = useState("");
  const [format, setFormat] = useState<"GROUP_AND_KNOCKOUT" | "SINGLE_ELIMINATION" | "ROUND_ROBIN">("GROUP_AND_KNOCKOUT");
  const [groupCount, setGroupCount] = useState(2);
  const [startDate, setStartDate] = useState("");
  const [dailyStartTime, setDailyStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("18:00");
  const [duration, setDuration] = useState(40);
  const [breakMinutes, setBreakMinutes] = useState(10);
  const [matchesPerDay, setMatchesPerDay] = useState(12);
  const [courtsText, setCourtsText] = useState("Lapangan 1, Lapangan 2");
  const [isDrawing, setIsDrawing] = useState(false);
  const [schedulePreview, setSchedulePreview] = useState<SchedulePreviewRow[]>([]);
  const scheduleStartDate = startDate || event?.start_date || event?.date || "";

  const approvedTeams = useMemo(() => (teams.data ?? []).filter((team) =>
    team.status === "OFFICIALLY_APPROVED" && team.roster_locked && (!categoryId || team.category_id === categoryId)
  ), [teams.data, categoryId]);

  const tournamentTeams = useMemo<TournamentTeam[]>(() => approvedTeams.map((team) => ({
    id: team.id,
    teamName: team.team_name,
    schoolId: team.school_id,
    clubId: team.club_id,
    afkRegencyId: team.afk_regency_id,
    originRegencyId: team.origin_regency_id,
    seedNumber: null,
    potNumber: 1,
  })), [approvedTeams]);

  const [groups, setGroups] = useState<Record<string, TournamentTeam[]>>({});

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
      setGroups(distributeTeamsToGroups(shuffled, format === "GROUP_AND_KNOCKOUT" ? groupCount : 1, true));
      setIsDrawing(false);
      toast.success("Pengundian grup selesai.");
    }, 650);
  };

  const generatePreview = () => {
    const courts = courtsText.split(",").map((court) => court.trim()).filter(Boolean);
    if (!courts.length) {
      toast.error("Masukkan minimal satu nama lapangan.");
      return;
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

    const pairings: Array<{ home: TournamentTeam; away: TournamentTeam; stage: string }> = [];
    if (format === "GROUP_AND_KNOCKOUT" && Object.keys(groups).length > 0) {
      for (const [groupName, members] of Object.entries(groups)) {
        for (let left = 0; left < members.length; left += 1) {
          for (let right = left + 1; right < members.length; right += 1) {
            pairings.push({ home: members[left], away: members[right], stage: `Penyisihan ${groupName}` });
          }
        }
      }
    } else {
      for (let left = 0; left < tournamentTeams.length; left += 1) {
        for (let right = left + 1; right < tournamentTeams.length; right += 1) {
          pairings.push({ home: tournamentTeams[left], away: tournamentTeams[right], stage: format === "ROUND_ROBIN" ? "Round Robin" : "Babak Gugur" });
        }
      }
    }

    if (!config.startDate) {
      toast.error("Tanggal mulai event belum tersedia.");
      return;
    }

    const slots = expandTimeSlots(config, pairings.length);
    if (pairings.length > 0 && !slots.length) {
      toast.error("Tidak ada slot pertandingan yang tersedia. Periksa jam operasional dan batas laga per hari.");
      return;
    }
    const preview = pairings.map((pairing, index) => {
      const slot = slots[index];
      return {
        matchNumber: index + 1,
        date: slot?.date ?? startDate,
        kickoffTime: slot?.kickoffTime ?? dailyStartTime,
        court: slot?.court ?? courts[0],
        home: pairing.home.teamName,
        away: pairing.away.teamName,
        stage: pairing.stage,
      };
    });
    setSchedulePreview(preview);
  };

  const saveAndPublish = async () => {
    if (!categoryId) {
      toast.error("Pilih kategori sebelum menyimpan jadwal.");
      return;
    }
    if (!scheduleStartDate) {
      toast.error("Tanggal mulai event belum tersedia.");
      return;
    }

    const courts = courtsText.split(",").map((court) => court.trim()).filter(Boolean);
    if (format === "GROUP_AND_KNOCKOUT" && groupCount * 2 > approvedTeams.length) {
      toast.error("Setiap grup harus memiliki minimal dua tim yang siap diundi.");
      return;
    }
    try {
      const { data, error } = await supabase.rpc("generate_tournament_schedule_rpc", {
        p_event_id: eventId,
        p_category_id: categoryId,
        p_format: format,
        p_courts: courts,
        p_start_date: scheduleStartDate,
        p_daily_start_time: dailyStartTime,
        p_match_duration_minutes: duration,
        p_break_minutes: breakMinutes,
        p_matches_per_day_limit: matchesPerDay,
        p_group_count: format === "GROUP_AND_KNOCKOUT" ? groupCount : 1,
      });

      if (error) throw error;
      const result = data as {
        success?: boolean;
        error?: string;
        total_matches_created?: number;
        groups?: GeneratedGroupAssignment[];
        matches?: GeneratedScheduleMatch[];
        bye_teams?: Array<{ team_id: string; team_name: string }>;
      } | null;
      if (!result?.success) throw new Error(result?.error ?? "Jadwal gagal dibuat.");

      const teamById = new Map(approvedTeams.map((team) => [team.id, team]));
      const persistedGroups: Record<string, TournamentTeam[]> = {};
      for (const assignment of result.groups ?? []) {
        const team = teamById.get(assignment.team_id);
        if (team) persistedGroups[assignment.group_name] = [...(persistedGroups[assignment.group_name] ?? []), {
          id: team.id,
          teamName: team.team_name,
          schoolId: team.school_id,
          clubId: team.club_id,
          afkRegencyId: team.afk_regency_id,
          seedNumber: null,
          potNumber: 1,
        }];
      }
      setGroups(persistedGroups);
      setSchedulePreview((result.matches ?? []).map((match) => ({
        matchNumber: match.match_number,
        date: match.match_date,
        kickoffTime: match.kickoff_time,
        court: match.court_name ?? "-",
        home: match.team_a_name,
        away: match.team_b_name,
        stage: match.stage_round,
      })));
      if (result.bye_teams?.length) {
        toast.info(`Bye putaran pertama: ${result.bye_teams.map((team) => team.team_name).join(", ")}.`);
      }
      toast.success(`${result.total_matches_created ?? 0} pertandingan berhasil disimpan.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Jadwal gagal dibuat.");
    }
  };

  const printSchedule = () => {
    const rows = schedulePreview.map((row) => `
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

  const knockoutPreview = generateKnockoutBracket(2, Object.keys(groups));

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
              <Select value={categoryId} onValueChange={setCategoryId}>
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
            {format === "GROUP_AND_KNOCKOUT" && <div className="space-y-2"><Label>Jumlah Grup</Label><Select value={String(groupCount)} onValueChange={(value) => setGroupCount(Number(value))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="2">2 Grup</SelectItem><SelectItem value="4">4 Grup</SelectItem><SelectItem value="8">8 Grup</SelectItem></SelectContent></Select></div>}
          </CardContent>
        </Card>

        <Tabs defaultValue="draw">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="draw">Pengundian</TabsTrigger>
            <TabsTrigger value="schedule">Generator Jadwal</TabsTrigger>
            <TabsTrigger value="officials">Perangkat Pertandingan</TabsTrigger>
          </TabsList>

          <TabsContent value="draw" className="mt-4 space-y-4">
            <div className="flex items-center justify-between"><p className="text-sm text-muted-foreground">{approvedTeams.length} tim resmi</p><Button onClick={runAutoDraw} disabled={isDrawing}>{isDrawing ? <Shuffle className="mr-2 h-4 w-4 animate-pulse" /> : <Shuffle className="mr-2 h-4 w-4" />}Undi Otomatis</Button></div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {Object.entries(groups).map(([name, members]) => <Card key={name}><CardHeader><CardTitle className="text-base">Grup {name}</CardTitle></CardHeader><CardContent className="space-y-2">{members.map((team) => <div key={team.id} className="rounded-md border px-3 py-2 text-sm">{team.teamName}</div>)}</CardContent></Card>)}
            </div>
            {knockoutPreview.length > 0 && <Card><CardHeader><CardTitle>Pratinjau Bagan Gugur</CardTitle></CardHeader><CardContent className="grid gap-2 md:grid-cols-2">{knockoutPreview.map((slot, index) => <div key={`${slot.homePlaceholder}-${index}`} className="rounded-md border p-3 text-sm">{slot.homePlaceholder} <span className="text-muted-foreground">vs</span> {slot.awayPlaceholder}</div>)}</CardContent></Card>}
          </TabsContent>

          <TabsContent value="schedule" className="mt-4 space-y-4">
            <Card>
              <CardContent className="grid gap-4 pt-6 md:grid-cols-3">
                <div className="space-y-2"><Label>Tanggal Mulai</Label><Input type="date" value={scheduleStartDate} onChange={(event) => setStartDate(event.target.value)} /></div>
                <div className="space-y-2"><Label>Jam Operasional Mulai</Label><Input type="time" value={dailyStartTime} onChange={(event) => setDailyStartTime(event.target.value)} /></div>
                <div className="space-y-2"><Label>Jam Operasional Selesai</Label><Input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} /></div>
                <div className="space-y-2"><Label>Durasi Pertandingan (menit)</Label><Input type="number" min={1} value={duration} onChange={(event) => setDuration(Number(event.target.value))} /></div>
                <div className="space-y-2"><Label>Jeda (menit)</Label><Input type="number" min={0} value={breakMinutes} onChange={(event) => setBreakMinutes(Number(event.target.value))} /></div>
                <div className="space-y-2"><Label>Batas Laga/Hari</Label><Input type="number" min={1} value={matchesPerDay} onChange={(event) => setMatchesPerDay(Number(event.target.value))} /></div>
                <div className="space-y-2 md:col-span-3"><Label>Nama Lapangan</Label><Input value={courtsText} onChange={(event) => setCourtsText(event.target.value)} /></div>
              </CardContent>
            </Card>
            <div className="flex flex-wrap gap-2"><Button onClick={generatePreview}><CalendarRange className="mr-2 h-4 w-4" />Hasilkan Jadwal Otomatis</Button><Button variant="outline" onClick={printSchedule}><Printer className="mr-2 h-4 w-4" />Cetak Jadwal Resmi</Button><Button onClick={() => void saveAndPublish()}><ShieldCheck className="mr-2 h-4 w-4" />Simpan &amp; Publikasikan</Button></div>
            <Card><CardContent className="pt-6"><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Match</th><th className="p-2">Waktu</th><th className="p-2">Lapangan</th><th className="p-2">Pertandingan</th><th className="p-2">Babak</th></tr></thead><tbody>{schedulePreview.map((row) => <tr key={row.matchNumber} className="border-b"><td className="p-2">{row.matchNumber}</td><td className="p-2">{row.date} · {row.kickoffTime}</td><td className="p-2">{row.court}</td><td className="p-2">{row.home} vs {row.away}</td><td className="p-2">{row.stage}</td></tr>)}</tbody></table>{!schedulePreview.length && <p className="p-4 text-center text-sm text-muted-foreground">Belum ada pratinjau jadwal.</p>}</div></CardContent></Card>
          </TabsContent>

          <TabsContent value="officials" className="mt-4">
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Plotting Wasit Cepat</CardTitle></CardHeader><CardContent className="space-y-3">{schedulePreview.length ? schedulePreview.map((row) => <div key={row.matchNumber} className="grid gap-2 rounded-md border p-3 md:grid-cols-[100px_1fr_1fr_1fr_1fr]"><strong>Match {row.matchNumber}</strong><Select><SelectTrigger><SelectValue placeholder="Wasit 1" /></SelectTrigger><SelectContent /></Select><Select><SelectTrigger><SelectValue placeholder="Wasit 2" /></SelectTrigger><SelectContent /></Select><Select><SelectTrigger><SelectValue placeholder="Wasit 3" /></SelectTrigger><SelectContent /></Select><Select><SelectTrigger><SelectValue placeholder="Timekeeper" /></SelectTrigger><SelectContent /></Select></div>) : <p className="text-sm text-muted-foreground">Hasilkan pratinjau jadwal terlebih dahulu.</p>}</CardContent></Card>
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
