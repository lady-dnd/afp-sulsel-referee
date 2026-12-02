import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayers } from "@/hooks/usePlayers";
import { useMyManagedEntities, useVerifiedClubs, useVerifiedSchools } from "@/hooks/useOrganizations";
import { useCreateTournamentTeam, useRunTournamentScreening, useSaveTournamentRoster, useTournamentCategories, type TournamentCategory } from "@/hooks/useTournamentTeams";

interface RosterSelection {
  jerseyNumber: number;
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
}

function RegisterTeam() {
  const { id: eventId } = Route.useParams();
  const { user, profile, role } = useAuth();
  const backDashboardPath = role === "official_sekolah"
    ? "/school-dashboard"
    : role === "manajer_klub"
      ? "/club-dashboard"
      : "/events";
  const backDashboardLabel = role === "official_sekolah"
    ? "Dashboard Sekolah"
    : role === "manajer_klub"
      ? "Dashboard Klub"
      : "Daftar Event";
  const categories = useTournamentCategories(eventId);
  const players = usePlayers({ status: "verified" });
  const createTeam = useCreateTournamentTeam();
  const saveRoster = useSaveTournamentRoster();
  const runScreening = useRunTournamentScreening();
  const managedEntities = useMyManagedEntities();
  const verifiedSchools = useVerifiedSchools(profile?.kabupaten_kota_id ?? undefined);
  const verifiedClubs = useVerifiedClubs(profile?.kabupaten_kota_id ?? undefined);

  const [categoryId, setCategoryId] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [clubId, setClubId] = useState("");
  const [teamName, setTeamName] = useState("");
  const [managerName, setManagerName] = useState(profile?.full_name ?? "");
  const [managerPhone, setManagerPhone] = useState("");
  const [primaryColor, setPrimaryColor] = useState("Merah");
  const [secondaryColor, setSecondaryColor] = useState("Putih");
  const [selected, setSelected] = useState<Record<string, RosterSelection>>({});
  const [teamId, setTeamId] = useState<string | null>(null);
  const [screeningResult, setScreeningResult] = useState<unknown>(null);

  const category: TournamentCategory | undefined = categories.data?.find((item) => item.id === categoryId);
  const isSchoolCategory = category?.category_type === "SEKOLAH_SD" || category?.category_type === "SEKOLAH_SMP" || category?.category_type === "SEKOLAH_SMA";
  const isClubCategory = category?.category_type === "AKADEMI_USIA_DINI" || category?.category_type === "KLUB_UMUM";
  const managedSchools = (managedEntities.data ?? []).filter((entity) => entity.entity_type === "school" && entity.is_verified);
  const managedClubs = (managedEntities.data ?? []).filter((entity) => entity.entity_type === "club" && entity.is_verified);
  const schoolOptions = (managedSchools.length ? managedSchools : verifiedSchools.data ?? []).map((entity) => "entity_id" in entity ? { id: entity.entity_id, name: entity.name } : { id: entity.id, name: entity.name });
  const clubOptions = (managedClubs.length ? managedClubs : verifiedClubs.data ?? []).map((entity) => "entity_id" in entity ? { id: entity.entity_id, name: entity.name } : { id: entity.id, name: entity.name });

  useEffect(() => {
    if (isSchoolCategory && schoolOptions.length === 1 && !schoolId) setSchoolId(schoolOptions[0].id);
  }, [isSchoolCategory, schoolOptions, schoolId]);

  useEffect(() => {
    if (isClubCategory && clubOptions.length === 1 && !clubId) setClubId(clubOptions[0].id);
  }, [isClubCategory, clubOptions, clubId]);

  const togglePlayer = (playerId: string, checked: boolean) => {
    setSelected((current) => {
      const next = { ...current };
      if (checked) next[playerId] = { jerseyNumber: 0, position: "ALL_ROUND" };
      else delete next[playerId];
      return next;
    });
  };

  const runValidation = async () => {
    if (!user || !category || !teamName.trim() || !managerName.trim() || !managerPhone.trim()) {
      toast.error("Lengkapi kategori, profil tim, dan data manajer.");
      return;
    }

    const rows = Object.entries(selected);
    if (rows.length < category.min_players || rows.length > category.max_players) {
      toast.error(`Jumlah roster harus ${category.min_players}-${category.max_players} pemain.`);
      return;
    }

    if (isSchoolCategory && !schoolId) {
      toast.error("Pilih sekolah resmi untuk kategori sekolah.");
      return;
    }
    if (isClubCategory && !clubId) {
      toast.error("Pilih klub resmi untuk kategori klub.");
      return;
    }

    const jerseys = rows.map(([, selection]) => selection.jerseyNumber);
    if (jerseys.some((number) => number < 1 || number > 99)) {
      toast.error("Nomor punggung harus antara 1 sampai 99.");
      return;
    }
    if (new Set(jerseys).size !== jerseys.length) {
      toast.error("Nomor punggung tidak boleh duplikat.");
      return;
    }

    try {
      const team = teamId ? { id: teamId } : await createTeam.mutateAsync({
        event_id: eventId,
        category_id: category.id,
        school_id: isSchoolCategory ? schoolId : null,
        club_id: isClubCategory ? clubId : null,
        afk_regency_id: category.category_type === "KEJURDA_AFK" ? (profile?.kabupaten_kota_id ?? null) : null,
        team_name: teamName.trim(),
        manager_user_id: user.id,
        manager_name: managerName.trim(),
        manager_phone: managerPhone.trim(),
        official_color_primary: primaryColor,
        official_color_secondary: secondaryColor,
      });
      setTeamId(team.id);
      await saveRoster.mutateAsync(rows.map(([playerId, selection]) => ({
        team_id: team.id,
        player_id: playerId,
        jersey_number: selection.jerseyNumber,
        position: selection.position,
        is_captain: false,
      })));
      const result = await runScreening.mutateAsync(team.id);
      setScreeningResult(result);
      toast.success("Skrining otomatis selesai.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Skrining tidak dapat dijalankan.");
    }
  };

  return (
    <AppLayout title="Pendaftaran Tim">
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex items-center gap-3">
          <Link to={backDashboardPath}>
            <Button variant="ghost" size="sm">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {backDashboardLabel}
            </Button>
          </Link>
          <Link to={`/events/${eventId}`}>
            <Button variant="ghost" size="icon" aria-label="Kembali"><ArrowLeft className="h-5 w-5" /></Button>
          </Link>
          <div>
            <h1 className="text-2xl font-semibold">Pendaftaran Tim</h1>
            <p className="text-sm text-muted-foreground">Pilih kategori, susun roster, dan jalankan skrining.</p>
          </div>
        </div>

        <Card>
          <CardHeader><CardTitle>Kategori dan Profil Tim</CardTitle></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label>Kategori Turnamen</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger><SelectValue placeholder="Pilih kategori aktif" /></SelectTrigger>
                <SelectContent>
                  {(categories.data ?? []).map((item) => (
                    <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {category && <p className="text-sm text-muted-foreground md:col-span-2">Kuota {category.min_players}-{category.max_players} pemain · maksimal {category.max_teams} tim · batas: {category.registration_deadline ? new Date(category.registration_deadline).toLocaleString("id-ID") : "Tidak ditetapkan"}</p>}
            {isSchoolCategory && (
              <div className="space-y-2 md:col-span-2"><Label>Pilih Sekolah Resmi</Label><Select value={schoolId} onValueChange={setSchoolId}><SelectTrigger><SelectValue placeholder="Pilih sekolah terverifikasi" /></SelectTrigger><SelectContent>{schoolOptions.map((school) => <SelectItem key={school.id} value={school.id}>{school.name}</SelectItem>)}</SelectContent></Select></div>
            )}
            {isClubCategory && (
              <div className="space-y-2 md:col-span-2"><Label>Pilih Klub Resmi</Label><Select value={clubId} onValueChange={setClubId}><SelectTrigger><SelectValue placeholder="Pilih klub terverifikasi" /></SelectTrigger><SelectContent>{clubOptions.map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select></div>
            )}
            <div className="space-y-2"><Label>Nama Tim</Label><Input value={teamName} onChange={(event) => setTeamName(event.target.value)} /></div>
            <div className="space-y-2"><Label>Nama Manajer</Label><Input value={managerName} onChange={(event) => setManagerName(event.target.value)} /></div>
            <div className="space-y-2"><Label>WhatsApp Manajer</Label><Input value={managerPhone} onChange={(event) => setManagerPhone(event.target.value)} /></div>
            <div className="space-y-2"><Label>Warna Utama</Label><Input value={primaryColor} onChange={(event) => setPrimaryColor(event.target.value)} /></div>
            <div className="space-y-2"><Label>Warna Cadangan</Label><Input value={secondaryColor} onChange={(event) => setSecondaryColor(event.target.value)} /></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Roster Pemain</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {(players.data ?? []).map((player) => {
              const isSelected = Boolean(selected[player.id]);
              const selection = selected[player.id];
              const tooOld = Boolean(category?.min_birth_date && player.date_of_birth < category.min_birth_date);
              const tooYoung = Boolean(category?.max_birth_date && player.date_of_birth > category.max_birth_date);
              return (
                <div key={player.id} className="grid items-center gap-3 rounded-md border p-3 md:grid-cols-[auto_1fr_120px_150px]">
                  <Checkbox checked={isSelected} disabled={tooOld || tooYoung} onCheckedChange={(checked) => togglePlayer(player.id, checked === true)} aria-label={`Pilih ${player.full_name}`} />
                  <div>
                    <p className="font-medium">{player.full_name}</p>
                    <p className="text-sm text-muted-foreground">{player.date_of_birth} · {player.primary_position ?? "Posisi belum diisi"}</p>
                    <p className={`text-xs ${tooOld || tooYoung ? "text-destructive" : "text-success"}`}>
                      {tooOld ? "Terlalu tua" : tooYoung ? "Terlalu muda" : "Lolos batas usia"} · Berkas terverifikasi
                    </p>
                    {(isSchoolCategory || isSchoolCategory) && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {schoolId ? "Afiliasi akan diuji terhadap sekolah terpilih" : "Pilih sekolah untuk melihat kesesuaian afiliasi"}
                      </p>
                    )}
                    {isClubCategory && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {clubId ? "Afiliasi akan diuji terhadap klub terpilih" : "Pilih klub untuk melihat kesesuaian afiliasi"}
                      </p>
                    )}
                  </div>
                  {isSelected && selection && (
                    <>
                      <Input type="number" min={1} max={99} placeholder="Nomor" value={selection.jerseyNumber || ""} onChange={(event) => setSelected((current) => ({ ...current, [player.id]: { ...selection, jerseyNumber: Number(event.target.value) } }))} />
                      <Select value={selection.position} onValueChange={(position: RosterSelection["position"]) => setSelected((current) => ({ ...current, [player.id]: { ...selection, position } }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="GK">GK</SelectItem><SelectItem value="ANKER">ANKER</SelectItem><SelectItem value="FLANK">FLANK</SelectItem><SelectItem value="PIVOT">PIVOT</SelectItem><SelectItem value="ALL_ROUND">ALL_ROUND</SelectItem>
                        </SelectContent>
                      </Select>
                    </>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>

        {Boolean(screeningResult) && <Card><CardContent className="pt-6"><BadgeCheck className="mb-2 h-6 w-6 text-success" /><pre className="max-h-64 overflow-auto text-xs">{JSON.stringify(screeningResult, null, 2)}</pre></CardContent></Card>}

        <div className="flex justify-end">
          <Button onClick={() => void runValidation()} disabled={createTeam.isPending || saveRoster.isPending || runScreening.isPending}>
            {(createTeam.isPending || saveRoster.isPending || runScreening.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Jalankan Skrining Otomatis
          </Button>
        </div>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/register-team")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Pendaftaran Tim - AFP Sulsel" },
      { name: "description", content: "Pendaftaran dan skrining otomatis roster tim turnamen AFP Sulsel." },
      { property: "og:title", content: "Pendaftaran Tim - AFP Sulsel" },
      { property: "og:description", content: "Pilih asal tim, susun roster, dan jalankan skrining afiliasi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia", "manajer_klub", "official_sekolah"]} requireProfileComplete>
      <RegisterTeam />
    </ProtectedRoute>
  ),
});
