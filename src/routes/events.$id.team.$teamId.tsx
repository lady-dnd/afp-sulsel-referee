import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  CreditCard,
  LoaderCircle,
  LockKeyhole,
  Search,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  useSaveManagerTournamentOfficials,
  useSaveManagerTournamentRoster,
  useSubmitTeamDepositProof,
  useWithdrawTournamentTeam,
  type TournamentOfficial,
} from "@/hooks/useTournamentTeams";
import { useTournamentOfficials } from "@/hooks/useTournamentOfficials";
import { useSignedUrl } from "@/hooks/useSignedUrl";
import { supabase } from "@/integrations/supabase/client";
import {
  validateFutsalRoster,
  type FutsalPosition,
  type RegistrationRosterEntry,
  type TournamentOfficialRole,
} from "@/lib/tournamentRegistration";

interface OfficialForm {
  fullName: string;
  phone: string;
  idCardNumber: string;
  licenseType: string;
  licenseNumber: string;
}

const positions: FutsalPosition[] = ["GK", "ANKER", "FLANK", "PIVOT", "ALL_ROUND"];
const requiredOfficialRoles: TournamentOfficialRole[] = ["HEAD_COACH", "TEAM_MANAGER"];
const money = (amount: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);

function emptyOfficial(): OfficialForm {
  return { fullName: "", phone: "", idCardNumber: "", licenseType: "", licenseNumber: "" };
}

function ManagerTournamentTeamPage() {
  const { id: eventId, teamId } = Route.useParams();
  const { role } = useAuth();
  const team = useManagerTournamentTeam(teamId);
  const canEdit = Boolean(
    team.data?.registration_state === "CONFIRMED" &&
    !team.data.roster_locked &&
    ["DRAFT", "NEEDS_REVISION"].includes(team.data.team_status),
  );
  const currentRoster = useManagerTournamentRoster(teamId);
  const officials = useTournamentOfficials(teamId);
  const [search, setSearch] = useState("");
  const playerCandidates = useManagerTeamRosterCandidates(teamId, search, canEdit);
  const saveRoster = useSaveManagerTournamentRoster();
  const saveOfficials = useSaveManagerTournamentOfficials();
  const submitDeposit = useSubmitTeamDepositProof();
  const withdrawTeam = useWithdrawTournamentTeam();
  const [selected, setSelected] = useState<Record<string, RegistrationRosterEntry>>({});
  const [officialForms, setOfficialForms] = useState<Record<TournamentOfficialRole, OfficialForm>>({
    HEAD_COACH: emptyOfficial(),
    TEAM_MANAGER: emptyOfficial(),
    ASSISTANT_COACH: emptyOfficial(),
    MEDIC: emptyOfficial(),
    KITMAN: emptyOfficial(),
  });
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [withdrawalReason, setWithdrawalReason] = useState("");
  const roster = useMemo(() => Object.values(selected), [selected]);
  const composition = useMemo(
    () => validateFutsalRoster(roster, team.data?.min_players ?? 10, team.data?.max_players ?? 14),
    [roster, team.data],
  );
  const proofUrl = useSignedUrl(team.data?.deposit_proof_path ?? null, "tournament-payment-proofs");
  const hasExistingRoster = (currentRoster.data?.length ?? 0) > 0;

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
    setOfficialForms((current) => {
      const next = { ...current };
      for (const official of officials.data ?? []) {
        next[official.role] = {
          fullName: official.full_name,
          phone: official.phone,
          idCardNumber: official.id_card_number ?? "",
          licenseType: official.license_type ?? "",
          licenseNumber: official.license_number ?? "",
        };
      }
      return next;
    });
  }, [officials.data]);

  const togglePlayer = (playerId: string, checked: boolean) => {
    setSelected((current) => {
      const next = { ...current };
      if (checked)
        next[playerId] = { playerId, jerseyNumber: 0, position: "ALL_ROUND", isCaptain: false };
      else delete next[playerId];
      return next;
    });
  };

  const setOfficialField = (
    officialRole: TournamentOfficialRole,
    field: keyof OfficialForm,
    value: string,
  ) => {
    setOfficialForms((current) => ({
      ...current,
      [officialRole]: { ...current[officialRole], [field]: value },
    }));
  };

  const saveTeamRoster = async () => {
    if (composition.errors.length) {
      toast.error(composition.errors[0]);
      return;
    }
    try {
      await saveRoster.mutateAsync({ teamId, roster });
      toast.success("Roster disimpan dan dikirim ke meja screening panitia.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Roster tidak dapat disimpan.");
    }
  };

  const saveTeamOfficials = async () => {
    const headCoach = officialForms.HEAD_COACH;
    const manager = officialForms.TEAM_MANAGER;
    if (
      [
        headCoach.fullName,
        headCoach.phone,
        headCoach.idCardNumber,
        headCoach.licenseType,
        headCoach.licenseNumber,
        manager.fullName,
        manager.phone,
      ].some((value) => !value.trim())
    ) {
      toast.error("Lengkapi pelatih kepala berlisensi dan manajer tim.");
      return;
    }
    const payload: TournamentOfficial[] = requiredOfficialRoles.map((officialRole) => ({
      role: officialRole,
      fullName: officialForms[officialRole].fullName.trim(),
      phone: officialForms[officialRole].phone.trim(),
      idCardNumber: officialForms[officialRole].idCardNumber.trim() || undefined,
      licenseType: officialForms[officialRole].licenseType.trim() || undefined,
      licenseNumber: officialForms[officialRole].licenseNumber.trim() || undefined,
    }));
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
            Status {team.data.team_status.replaceAll("_", " ")} ·{" "}
            {team.data.event_location ?? "Lokasi belum ditentukan"}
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
                Pilih pemain terverifikasi dari organisasi dan tetapkan nomor, posisi, serta kapten.
              </p>
            </div>
            <span className="text-sm">
              {roster.length} / {Math.min(team.data.max_players, 14)} pemain ·{" "}
              {composition.goalkeepers} kiper
            </span>
          </div>
          {!canEdit && (
            <p className="border-l-2 border-amber-500 pl-3 text-sm text-muted-foreground">
              Roster tidak dapat diedit pada status tim saat ini atau setelah dikunci panitia.
            </p>
          )}
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari pemain terafiliasi"
              disabled={!canEdit}
            />
          </div>
          {composition.errors.map((error) => (
            <p key={error} className="text-sm text-destructive">
              {error}
            </p>
          ))}
          {playerCandidates.isLoading && (
            <p className="text-sm text-muted-foreground">Memuat pemain yang memenuhi syarat...</p>
          )}
          {playerCandidates.isError && (
            <p role="alert" className="text-sm text-destructive">
              Daftar pemain tidak dapat dimuat.
            </p>
          )}
          {(playerCandidates.data ?? []).map((player) => {
            const selection = selected[player.id];
            return (
              <div
                key={player.id}
                className="grid items-center gap-3 border-b py-3 md:grid-cols-[auto_minmax(0,1fr)_110px_145px_auto]"
              >
                <Checkbox
                  checked={Boolean(selection)}
                  disabled={!canEdit}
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
                    <Input
                      type="number"
                      min={1}
                      max={99}
                      value={selection.jerseyNumber || ""}
                      disabled={!canEdit}
                      aria-label={`Nomor punggung ${player.full_name}`}
                      placeholder="Nomor"
                      onChange={(event) =>
                        setSelected((current) => ({
                          ...current,
                          [player.id]: { ...selection, jerseyNumber: Number(event.target.value) },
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
          {!playerCandidates.isLoading && !playerCandidates.data?.length && (
            <p className="text-sm text-muted-foreground">
              Belum ada pemain terverifikasi dan terafiliasi yang memenuhi kategori.
            </p>
          )}
          <div className="flex justify-end">
            <Button
              onClick={() => void saveTeamRoster()}
              disabled={!canEdit || saveRoster.isPending || composition.errors.length > 0}
            >
              {saveRoster.isPending && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}Simpan
              roster
            </Button>
          </div>
          {!hasExistingRoster && (
            <p className="text-xs text-muted-foreground">
              Setelah roster tersimpan, panitia event akan melakukan pemeriksaan akhir.
            </p>
          )}
        </section>

        <section className="space-y-3 border-y py-5">
          <div>
            <h2 className="font-semibold">Ofisial tim</h2>
            <p className="text-sm text-muted-foreground">
              Pelatih kepala berlisensi dan manajer tim wajib diisi.
            </p>
          </div>
          {requiredOfficialRoles.map((officialRole) => (
            <fieldset
              key={officialRole}
              disabled={!canEdit || saveOfficials.isPending}
              className="grid gap-3 border-b pb-4 md:grid-cols-2"
            >
              <legend className="pb-2 font-medium">
                {officialRole === "HEAD_COACH" ? "Pelatih Kepala" : "Manajer Tim"}
              </legend>
              <div className="space-y-2">
                <Label>Nama lengkap</Label>
                <Input
                  value={officialForms[officialRole].fullName}
                  onChange={(event) =>
                    setOfficialField(officialRole, "fullName", event.target.value)
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Telepon</Label>
                <Input
                  value={officialForms[officialRole].phone}
                  onChange={(event) => setOfficialField(officialRole, "phone", event.target.value)}
                />
              </div>
              {officialRole === "HEAD_COACH" && (
                <>
                  <div className="space-y-2">
                    <Label>No. identitas</Label>
                    <Input
                      value={officialForms.HEAD_COACH.idCardNumber}
                      onChange={(event) =>
                        setOfficialField("HEAD_COACH", "idCardNumber", event.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Jenis lisensi</Label>
                    <Input
                      value={officialForms.HEAD_COACH.licenseType}
                      onChange={(event) =>
                        setOfficialField("HEAD_COACH", "licenseType", event.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Nomor lisensi</Label>
                    <Input
                      value={officialForms.HEAD_COACH.licenseNumber}
                      onChange={(event) =>
                        setOfficialField("HEAD_COACH", "licenseNumber", event.target.value)
                      }
                    />
                  </div>
                </>
              )}
            </fieldset>
          ))}
          <div className="flex justify-end">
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

        {team.data.registration_state === "CONFIRMED" && (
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
