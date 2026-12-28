import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  ClipboardList,
  CreditCard,
  LoaderCircle,
  LockKeyhole,
  Search,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { JerseyNumberField, RosterJerseySummary } from "@/components/tournament/RosterJerseyControls";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import {
  useManagerTeamRosterCandidates,
  useManagerTournamentRoster,
  useManagerTournamentTeam,
  useTeamJerseyLocks,
  useSaveManagerTournamentOfficialAssignments,
  useSaveManagerTournamentRoster,
  useSubmitTeamDepositProof,
  useWithdrawTournamentTeam,
} from "@/hooks/useTournamentTeams";
import { useTournamentOfficials } from "@/hooks/useTournamentOfficials";
import { useOrganizationOfficials } from "@/hooks/useOrganizationOfficials";
import { useSignedUrl } from "@/hooks/useSignedUrl";
import { supabase } from "@/integrations/supabase/client";
import {
  validateFutsalRoster,
  getJerseyNumberIssues,
  type FutsalPosition,
  type RegistrationRosterEntry,
  type TournamentOfficialRole,
} from "@/lib/tournamentRegistration";

const positions: FutsalPosition[] = ["GK", "ANKER", "FLANK", "PIVOT", "ALL_ROUND"];
const officialRoleLabels: Record<TournamentOfficialRole, string> = {
  HEAD_COACH: "Pelatih Kepala",
  TEAM_MANAGER: "Manajer Tim",
  ASSISTANT_COACH: "Asisten Pelatih",
  MEDIC: "Medis",
  KITMAN: "Kitman",
};
const teamStatusLabels: Record<string, string> = {
  DRAFT: "Draf",
  SUBMITTED: "Diajukan",
  NEEDS_REVISION: "Perlu Revisi",
  SCREENING_PASSED: "Lolos Pemeriksaan",
  OFFICIALLY_APPROVED: "Disahkan Resmi",
  REJECTED: "Ditolak",
};
const money = (amount: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);

function ManagerTournamentTeamPage() {
  const { id: eventId, teamId } = Route.useParams();
  const { role } = useAuth();
  const team = useManagerTournamentTeam(teamId);
  const jerseyLocks = useTeamJerseyLocks(teamId);
  const canEdit = Boolean(
    team.data?.registration_state === "CONFIRMED" &&
    !team.data.roster_locked &&
    ["DRAFT", "NEEDS_REVISION"].includes(team.data.team_status),
  );
  const currentRoster = useManagerTournamentRoster(teamId);
  const officials = useTournamentOfficials(teamId);
  const organizationType = team.data?.school_id ? "school" : "club";
  const organizationId = team.data?.school_id ?? team.data?.club_id ?? undefined;
  const organizationOfficials = useOrganizationOfficials(organizationType, organizationId);
  const [search, setSearch] = useState("");
  const playerCandidates = useManagerTeamRosterCandidates(teamId, search, canEdit);
  const saveRoster = useSaveManagerTournamentRoster();
  const saveOfficials = useSaveManagerTournamentOfficialAssignments();
  const submitDeposit = useSubmitTeamDepositProof();
  const withdrawTeam = useWithdrawTournamentTeam();
  const [selected, setSelected] = useState<Record<string, RegistrationRosterEntry>>({});
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [rosterConfirmationOpen, setRosterConfirmationOpen] = useState(false);
  const [withdrawalReason, setWithdrawalReason] = useState("");
  const [assignedOfficialIds, setAssignedOfficialIds] = useState<Record<TournamentOfficialRole, string>>({
    HEAD_COACH: "",
    TEAM_MANAGER: "",
    ASSISTANT_COACH: "",
    MEDIC: "",
    KITMAN: "",
  });
  const roster = useMemo(() => Object.values(selected), [selected]);
  const composition = useMemo(
    () => validateFutsalRoster(roster, team.data?.min_players ?? 10, team.data?.max_players ?? 14),
    [roster, team.data],
  );
  const jerseyLocksByPlayer = new Map((jerseyLocks.data ?? []).map((lock) => [lock.player_id, lock]));
  const jerseyNumberIssues = getJerseyNumberIssues(roster);
  for (const player of roster) {
    const reservedLock = (jerseyLocks.data ?? []).find((lock) =>
      lock.jersey_number === player.jerseyNumber && lock.player_id !== player.playerId,
    );
    if (reservedLock) {
      jerseyNumberIssues.set(player.playerId, `Nomor ${player.jerseyNumber} tetap untuk pemain lain di turnamen ini.`);
    }
  }
  const playerNames = new Map([
    ...(currentRoster.data ?? []).map((player) => [player.player_id, player.full_name] as const),
    ...(playerCandidates.data ?? []).map((player) => [player.id, player.full_name] as const),
  ]);
  const proofUrl = useSignedUrl(team.data?.deposit_proof_path ?? null, "tournament-payment-proofs");
  const hasExistingRoster = (currentRoster.data?.length ?? 0) > 0;
  const displayedRosterCount = canEdit ? roster.length : currentRoster.data?.length ?? 0;
  const isOfficiallyApproved = team.data?.team_status === "OFFICIALLY_APPROVED";

  useEffect(() => {
    if (!currentRoster.data) return;
    setSelected(
      Object.fromEntries(
        currentRoster.data.map((row) => [
          row.player_id,
          {
            playerId: row.player_id,
            jerseyNumber: row.jersey_number,
            position: row.player_position,
            isCaptain: row.is_captain,
          },
        ]),
      ),
    );
  }, [currentRoster.data]);

  useEffect(() => {
    if (!officials.data) return;
    setAssignedOfficialIds((current) => {
      const next = { ...current };
      for (const official of officials.data ?? []) {
        if (official.official_id) next[official.role] = official.official_id;
      }
      return next;
    });
  }, [officials.data]);

  const togglePlayer = (playerId: string, checked: boolean) => {
    setSelected((current) => {
      const next = { ...current };
      if (checked) {
        next[playerId] = {
          playerId,
          jerseyNumber: jerseyLocksByPlayer.get(playerId)?.jersey_number ?? 0,
          position: "ALL_ROUND",
          isCaptain: false,
        };
      } else delete next[playerId];
      return next;
    });
  };

  const saveTeamRoster = async () => {
    if (jerseyNumberIssues.size > 0) {
      toast.error(jerseyNumberIssues.values().next().value ?? "Periksa nomor punggung roster.");
      return;
    }
    if (composition.errors.length) {
      toast.error(composition.errors[0]);
      return;
    }
    try {
      await saveRoster.mutateAsync({ teamId, roster });
      setRosterConfirmationOpen(false);
      toast.success("Roster disimpan dan dikirim ke meja screening panitia.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Roster tidak dapat disimpan.");
    }
  };

  const saveTeamOfficials = async () => {
    if (!assignedOfficialIds.HEAD_COACH || !assignedOfficialIds.TEAM_MANAGER) {
      toast.error("Pelatih Kepala dan Manajer Tim wajib dipilih.");
      return;
    }
    const payload = (["HEAD_COACH", "TEAM_MANAGER", "ASSISTANT_COACH", "MEDIC", "KITMAN"] as TournamentOfficialRole[])
      .filter((role) => Boolean(assignedOfficialIds[role]))
      .map((role) => ({ role, officialId: assignedOfficialIds[role] }));
    try {
      await saveOfficials.mutateAsync({ teamId, officials: payload });
      toast.success("Data ofisial disimpan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Data ofisial tidak dapat disimpan.");
    }
  };

  const uploadDeposit = async () => {
    if (!proofFile || !team.data) {
      toast.error("Pilih bukti transfer terlebih dahulu.");
      return;
    }
    if (
      !/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(proofFile.type) ||
      proofFile.size > 5 * 1024 * 1024
    ) {
      toast.error("Bukti harus berupa PNG, JPG, WebP, atau PDF maksimal 5 MB.");
      return;
    }
    const extension = proofFile.name.split(".").pop()?.toLowerCase() || "pdf";
    const proofPath = `${teamId}/deposits/${crypto.randomUUID()}.${extension}`;
    try {
      const { error: uploadError } = await supabase.storage
        .from("tournament-payment-proofs")
        .upload(proofPath, proofFile, { contentType: proofFile.type, upsert: false });
      if (uploadError) throw new Error(uploadError.message);
      await submitDeposit.mutateAsync({ teamId, amount: team.data.deposit_amount_due, proofPath });
      setProofFile(null);
      toast.success("Bukti DP dikirim dan menunggu verifikasi panitia event.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Bukti DP gagal dikirim.");
    }
  };

  const withdraw = async () => {
    if (!withdrawalReason.trim()) {
      toast.error("Tuliskan alasan withdrawal.");
      return;
    }
    try {
      await withdrawTeam.mutateAsync({ teamId, reason: withdrawalReason.trim() });
      toast.success("Pendaftaran dibatalkan dan slot kategori dilepas.");
      setWithdrawalReason("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Withdrawal gagal diproses.");
    }
  };

  if (team.isLoading)
    return (
      <AppLayout title="Kelola Tim">
        <div className="p-6 text-sm text-muted-foreground">Memuat data tim...</div>
      </AppLayout>
    );
  if (team.isError || !team.data)
    return (
      <AppLayout title="Kelola Tim">
        <div
          role="alert"
          className="m-4 border border-destructive/40 bg-destructive/10 p-4 text-sm"
        >
          Tim tidak ditemukan atau Anda bukan manajer yang berwenang.
        </div>
      </AppLayout>
    );

  return (
    <AppLayout title="Kelola Tim Turnamen">
      <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
        <div className="flex items-center gap-3">
          <Link to={role === "official_sekolah" ? "/school-dashboard" : "/club-dashboard"}>
            <Button variant="ghost" size="sm">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Dashboard Organisasi
            </Button>
          </Link>
        </div>
        <header className="border-b pb-4">
          <h1 className="text-xl font-semibold">{team.data.team_name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {team.data.event_name} · {team.data.category_name} · {team.data.event_date}
          </p>
          <p className="mt-1 text-sm">
            Status {teamStatusLabels[team.data.team_status] ?? team.data.team_status.replaceAll("_", " ")} ·{" "}
            {team.data.event_location ?? "Lokasi belum ditentukan"}
            {team.data.roster_locked && " · Nomor punggung terkunci"}
          </p>
          {team.data.screening_notes && (
            <p className="mt-2 text-sm text-amber-700">
              Catatan panitia: {team.data.screening_notes}
            </p>
          )}
        </header>

        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-2">
            <div>
              <h2 className="font-semibold">Susunan pemain</h2>
              <p className="text-sm text-muted-foreground">
                {canEdit
                  ? "Pilih pemain terverifikasi dari organisasi dan tetapkan nomor, posisi, serta kapten."
                  : "Daftar pemain yang terdaftar untuk turnamen ini."}
              </p>
            </div>
            <span className="text-sm">
              {displayedRosterCount} / {Math.min(team.data.max_players, 14)} pemain
              {canEdit && <> · {composition.goalkeepers} kiper</>}
            </span>
          </div>
          <div className="relative max-w-md" hidden={!canEdit}>
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari pemain terafiliasi"
              disabled={!canEdit}
            />
          </div>
          {canEdit && composition.errors.map((error) => (
            <p key={error} className="text-sm text-destructive">
              {error}
            </p>
          ))}
          {canEdit && playerCandidates.isLoading && (
            <p className="text-sm text-muted-foreground">Memuat pemain yang memenuhi syarat...</p>
          )}
          {canEdit && playerCandidates.isError && (
            <p role="alert" className="text-sm text-destructive">
              Daftar pemain tidak dapat dimuat.
            </p>
          )}
          {canEdit && (playerCandidates.data ?? []).map((player) => {
            const selection = selected[player.id];
            return (
              <div
                key={player.id}
                className="grid items-center gap-3 border-b py-3 md:grid-cols-[auto_minmax(0,1fr)_110px_145px_auto]"
              >
                <Checkbox
                  checked={Boolean(selection)}
                  disabled={!canEdit || jerseyLocks.isLoading || jerseyLocks.isError}
                  onCheckedChange={(checked) => togglePlayer(player.id, checked === true)}
                  aria-label={`Pilih ${player.full_name}`}
                />
                <div className="min-w-0">
                  <p className="font-medium">{player.full_name}</p>
                  <p className="text-sm text-muted-foreground">
                    {player.primary_position ?? "Posisi belum diisi"} · memenuhi cut-off usia
                  </p>
                </div>
                {selection && (
                  <>
                    <JerseyNumberField
                      playerName={player.full_name}
                      value={selection.jerseyNumber}
                      disabled={!canEdit || jerseyLocks.isLoading || jerseyLocks.isError}
                      locked={jerseyLocksByPlayer.has(player.id)}
                      issue={jerseyNumberIssues.get(player.id)}
                      onChange={(jerseyNumber) =>
                        setSelected((current) => ({
                          ...current,
                          [player.id]: { ...selection, jerseyNumber },
                        }))
                      }
                    />
                    <Select
                      value={selection.position}
                      disabled={!canEdit}
                      onValueChange={(position: FutsalPosition) =>
                        setSelected((current) => ({
                          ...current,
                          [player.id]: { ...selection, position },
                        }))
                      }
                    >
                      <SelectTrigger aria-label={`Posisi ${player.full_name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {positions.map((position) => (
                          <SelectItem key={position} value={position}>
                            {position}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={selection.isCaptain}
                        disabled={!canEdit}
                        onCheckedChange={(checked) =>
                          setSelected((current) =>
                            Object.fromEntries(
                              Object.entries(current).map(([id, item]) => [
                                id,
                                { ...item, isCaptain: id === player.id ? checked === true : false },
                              ]),
                            ),
                          )
                        }
                      />
                      Kapten
                    </label>
                  </>
                )}
              </div>
            );
          })}
          {canEdit && !playerCandidates.isLoading && !playerCandidates.data?.length && (
            <p className="text-sm text-muted-foreground">
              Belum ada pemain terverifikasi dan terafiliasi yang memenuhi kategori.
            </p>
          )}
          {canEdit && jerseyLocks.isError && (
            <p role="alert" className="text-sm text-destructive">
              Kunci nomor punggung tidak dapat diverifikasi. Roster belum dapat disimpan.
            </p>
          )}
          <div className="flex justify-end" hidden={!canEdit}>
            <Button
              onClick={() => setRosterConfirmationOpen(true)}
              disabled={!canEdit || jerseyLocks.isLoading || jerseyLocks.isError || saveRoster.isPending || composition.errors.length > 0 || jerseyNumberIssues.size > 0}
            >
              Simpan roster
            </Button>
          </div>
          {canEdit && !hasExistingRoster && (
            <p className="text-xs text-muted-foreground">
              Setelah roster tersimpan, panitia event akan melakukan pemeriksaan akhir.
            </p>
          )}
          {!canEdit && (
            <>
              {team.data.roster_locked && (
                <p className="flex items-center gap-2 border-l-2 border-amber-500 pl-3 text-sm text-muted-foreground">
                  <LockKeyhole className="h-4 w-4" />
                  Roster dan nomor punggung telah dikunci panitia.
                </p>
              )}
              {currentRoster.isLoading ? (
                <p className="text-sm text-muted-foreground">Memuat roster terdaftar...</p>
              ) : currentRoster.isError ? (
                <p role="alert" className="text-sm text-destructive">Roster terdaftar tidak dapat dimuat.</p>
              ) : (currentRoster.data ?? []).length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b text-left text-muted-foreground">
                      <tr>
                        <th className="p-3">No.</th>
                        <th className="p-3">Nama pemain</th>
                        <th className="p-3">Posisi</th>
                        <th className="p-3">Kapten</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(currentRoster.data ?? []).map((player) => (
                        <tr key={player.roster_id} className="border-b last:border-0">
                          <td className="p-3 font-semibold">{player.jersey_number}</td>
                          <td className="p-3">{player.full_name}</td>
                          <td className="p-3">{player.player_position}</td>
                          <td className="p-3">{player.is_captain ? "Kapten" : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Belum ada pemain terdaftar pada roster tim.</p>
              )}
            </>
          )}
        </section>

        <Dialog open={rosterConfirmationOpen} onOpenChange={setRosterConfirmationOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Konfirmasi roster turnamen</DialogTitle>
            </DialogHeader>
            <RosterJerseySummary roster={roster.map((player) => ({
              ...player,
              fullName: playerNames.get(player.playerId) ?? "Pemain",
            }))} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRosterConfirmationOpen(false)}>
                Kembali
              </Button>
              <Button type="button" onClick={() => void saveTeamRoster()} disabled={saveRoster.isPending}>
                {saveRoster.isPending && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
                Konfirmasi dan simpan
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <section className="space-y-3 border-y py-5">
          {canEdit ? <div>
            <h2 className="font-semibold">Ofisial tim</h2>
            <p className="text-sm text-muted-foreground">
              Pelatih kepala berlisensi dan manajer tim wajib diisi.
            </p>
          </div> : <h2 className="font-semibold">Ofisial terdaftar</h2>}
          {!canEdit && (officials.isLoading ? (
            <p className="text-sm text-muted-foreground">Memuat ofisial tim...</p>
          ) : officials.isError ? (
            <p role="alert" className="text-sm text-destructive">Ofisial tim tidak dapat dimuat.</p>
          ) : (officials.data ?? []).length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-muted-foreground">
                  <tr><th className="p-3">Jabatan</th><th className="p-3">Nama</th><th className="p-3">Lisensi</th><th className="p-3">Kontak</th></tr>
                </thead>
                <tbody>
                  {(officials.data ?? []).map((official) => (
                    <tr key={official.id} className="border-b last:border-0">
                      <td className="p-3">{officialRoleLabels[official.role]}</td>
                      <td className="p-3">{official.full_name}</td>
                      <td className="p-3">{official.license_number ?? official.license_type ?? "-"}</td>
                      <td className="p-3">{official.phone || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Belum ada ofisial tersimpan untuk tim ini.</p>
          ))}
          {(["HEAD_COACH", "TEAM_MANAGER", "ASSISTANT_COACH", "MEDIC", "KITMAN"] as TournamentOfficialRole[]).map((officialRole) => (
            <fieldset
              key={officialRole}
              disabled={!canEdit || saveOfficials.isPending}
              hidden={!canEdit}
              className="grid gap-3 border-b pb-4 md:grid-cols-2"
            >
              <legend className="pb-2 font-medium">
                {officialRoleLabels[officialRole]}{(officialRole === "HEAD_COACH" || officialRole === "TEAM_MANAGER") && <span className="text-destructive"> *</span>}
              </legend>
              <div className="space-y-2">
                <Label>Pilih dari daftar ofisial organisasi</Label>
                <Select
                  value={assignedOfficialIds[officialRole] || undefined}
                  onValueChange={(officialId) =>
                    setAssignedOfficialIds((current) => ({ ...current, [officialRole]: officialId }))
                  }
                >
                  <SelectTrigger aria-label={officialRoleLabels[officialRole]}>
                    <SelectValue placeholder={(organizationOfficials.data ?? []).some((official) => official.roles.includes(officialRole))
                      ? `Pilih jabatan`
                      : `Belum ada ofisial dengan jabatan ini`} />
                  </SelectTrigger>
                  <SelectContent>
                    {(organizationOfficials.data ?? []).filter((official) =>
                      official.is_active && official.roles.includes(officialRole)
                    ).map((official) => (
                      <SelectItem key={official.id} value={official.id}>
                        {official.full_name} · NIK {official.nik.replace(/\d(?=\d{4})/g, "*")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </fieldset>
          ))}
          <div className="flex justify-end" hidden={!canEdit}>
            <Button
              variant="outline"
              onClick={() => void saveTeamOfficials()}
              disabled={!canEdit || saveOfficials.isPending}
            >
              {saveOfficials.isPending && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
              Simpan ofisial
            </Button>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            <h2 className="font-semibold">DP pendaftaran</h2>
          </div>
          <Card className="rounded-sm">
            <CardContent className="grid gap-3 p-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-muted-foreground">Biaya pendaftaran</p>
                <p className="font-medium">{money(team.data.registration_fee)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">DP 50%</p>
                <p className="font-medium">
                  {team.data.deposit_amount_due > 0
                    ? money(team.data.deposit_amount_due)
                    : "Tidak ada DP"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Status bukti</p>
                <p>{team.data.deposit_status.replaceAll("_", " ")}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Tenggat</p>
                <p>
                  {team.data.deposit_due_at
                    ? new Date(team.data.deposit_due_at).toLocaleString("id-ID")
                    : "Tidak ditetapkan"}
                </p>
              </div>
            </CardContent>
          </Card>
          {team.data.deposit_proof_path && proofUrl.data && (
            <a
              className="text-sm text-primary underline"
              href={proofUrl.data}
              target="_blank"
              rel="noreferrer"
            >
              Lihat bukti DP yang dikirim
            </a>
          )}
          {team.data.deposit_status === "PENDING_VERIFICATION" && (
            <p className="text-sm text-muted-foreground">
              Bukti sedang diperiksa panitia event. Anda dapat mengunggah ulang setelah bukti
              ditolak.
            </p>
          )}
          {team.data.deposit_amount_due > 0 &&
            ["UNPAID", "REJECTED"].includes(team.data.deposit_status) && (
              <div className="grid gap-3 border-t pt-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <div className="space-y-2">
                  <Label htmlFor="tournament-deposit-proof">Bukti transfer</Label>
                  <Input
                    id="tournament-deposit-proof"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={(event) => setProofFile(event.target.files?.[0] ?? null)}
                  />
                  <p className="text-xs text-muted-foreground">
                    PNG, JPG, WebP, atau PDF; maksimal 5 MB.
                  </p>
                </div>
                <Button
                  onClick={() => void uploadDeposit()}
                  disabled={!proofFile || submitDeposit.isPending}
                >
                  {submitDeposit.isPending && (
                    <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Kirim bukti DP
                </Button>
              </div>
            )}
        </section>

        {team.data.deposit_status === "VERIFIED" && (
          <p className="flex items-center gap-2 border-l-2 border-success pl-3 text-sm text-success">
            <BadgeCheck className="h-4 w-4" />
            DP telah diverifikasi panitia. Status ini tidak berarti pelunasan penuh.
          </p>
        )}
        {team.data.roster_locked && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LockKeyhole className="h-4 w-4" />
            Roster dikunci panitia.
          </p>
        )}

        {isOfficiallyApproved && (
          <section className="flex flex-wrap gap-2 border-t pt-4" aria-label="Langkah turnamen berikutnya">
            <Button variant="outline" asChild>
              <Link to={`/events/${eventId}/standings?tab=schedule`}>
                <CalendarDays className="mr-2 h-4 w-4" />Jadwal &amp; DSP
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/events/${eventId}/standings?tab=bracket`}>
                <Trophy className="mr-2 h-4 w-4" />Klasemen &amp; Bagan
              </Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link to={`/events/${eventId}/tournament-draw`}>
                <ClipboardList className="mr-2 h-4 w-4" />Studio Undian
              </Link>
            </Button>
          </section>
        )}

        {team.data.registration_state === "CONFIRMED" && !team.data.roster_locked && !isOfficiallyApproved && (
          <section className="border-t pt-4">
            <h2 className="font-semibold">Batalkan pendaftaran</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Withdrawal melepaskan slot kategori. DP terverifikasi akan masuk tinjauan manual
              panitia terkait.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor="withdrawal-reason">Alasan withdrawal</Label>
                <Textarea
                  id="withdrawal-reason"
                  value={withdrawalReason}
                  onChange={(event) => setWithdrawalReason(event.target.value)}
                />
              </div>
              <Button
                variant="destructive"
                onClick={() => void withdraw()}
                disabled={withdrawTeam.isPending || !withdrawalReason.trim()}
              >
                {withdrawTeam.isPending && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
                Lepaskan slot
              </Button>
            </div>
          </section>
        )}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/team/$teamId")({
  ssr: false,
  head: () => ({ meta: [{ title: "Kelola Tim Turnamen - AFP Sulsel" }] }),
  component: () => (
    <ProtectedRoute requireRole={["official_sekolah", "manajer_klub"]} requireProfileComplete>
      <ManagerTournamentTeamPage />
    </ProtectedRoute>
  ),
});
