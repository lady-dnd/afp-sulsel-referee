import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, CreditCard, FileText, LockKeyhole, Printer, QrCode, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { TournamentPlayerScanPanel } from "@/components/player/TournamentPlayerScanPanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useEventCategories, type EventCategory } from "@/hooks/useEventCategories";
import { useSignedUrl } from "@/hooks/useSignedUrl";
import { useTournamentOfficials } from "@/hooks/useTournamentOfficials";
import {
  useEventScreeningStats,
  useLockTeamRoster,
  useReviewTeamDeposit,
  useResolveTournamentWithdrawalDeposit,
  useTournamentRosters,
  useTournamentTeams,
  useTournamentDepositSubmissions,
  useTournamentWithdrawalReview,
  useVerifyTeamPayment,
  useVerifyTeamScreening,
  type ScreeningVerdictStatus,
  type TournamentRosterRow,
  type TournamentTeam,
} from "@/hooks/useTournamentTeams";
import { calculateAge, canFreezeRoster, validateFinalRoster } from "@/lib/tournamentScreeningDesk";

const screeningLabels: Record<ScreeningVerdictStatus, string> = {
  ELIGIBLE: "Sah",
  AGE_INVALID: "Diskualifikasi: usia",
  AFFILIATION_INVALID: "Diskualifikasi: afiliasi",
  DUAL_REPRESENTATION: "Diskualifikasi: rangkap tim",
  DOCUMENT_UNVERIFIED: "Butuh dokumen",
  SUSPENDED: "Diskualifikasi: sanksi",
};

const officialLabels: Record<string, string> = {
  HEAD_COACH: "Pelatih Kepala",
  ASSISTANT_COACH: "Asisten Pelatih",
  TEAM_MANAGER: "Manajer Tim",
  MEDIC: "Tenaga Medis",
  KITMAN: "Kitman",
};

const money = (amount: number) => new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
}).format(amount);

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function SignedDocumentLink({ path, label }: { path: string; label: string }) {
  const signedUrl = useSignedUrl(path, "player-verification");
  if (signedUrl.isLoading) return <span className="text-xs text-muted-foreground">Memuat dokumen...</span>;
  if (signedUrl.error || !signedUrl.data) return <span className="text-xs text-muted-foreground">Dokumen tidak dapat dibuka</span>;
  return <a className="text-sm text-primary underline" href={signedUrl.data} target="_blank" rel="noreferrer">{label}</a>;
}

function SignedDepositLink({ path, label }: { path: string; label: string }) {
  const signedUrl = useSignedUrl(path, "tournament-payment-proofs");
  if (signedUrl.isLoading) return <span className="text-xs text-muted-foreground">Memuat bukti DP...</span>;
  if (signedUrl.error || !signedUrl.data) return <span className="text-xs text-muted-foreground">Bukti DP tidak dapat dibuka</span>;
  return <a className="text-sm text-primary underline" href={signedUrl.data} target="_blank" rel="noreferrer">{label}</a>;
}

function PlayerPhoto({ row }: { row: TournamentRosterRow }) {
  const barcode = row.player?.barcode_value;
  if (!barcode) return <div className="h-12 w-12 rounded-sm bg-muted" aria-label="Foto tidak tersedia" />;
  return <img
    className="h-12 w-12 rounded-sm object-cover"
    src={`/api/public/players/${encodeURIComponent(barcode)}/photo`}
    alt={`Foto ${row.player?.full_name ?? "pemain"}`}
    loading="lazy"
  />;
}

function TeamInspection({
  eventId,
  team,
  category,
}: {
  eventId: string;
  team: TournamentTeam;
  category?: Pick<EventCategory, "registration_fee" | "min_birth_date" | "max_birth_date" | "name">;
}) {
  const { role } = useAuth();
  const isPanitia = role === "panitia";
  const rosters = useTournamentRosters(team.id, !isPanitia);
  const officials = useTournamentOfficials(team.id, !isPanitia);
  const verifyPayment = useVerifyTeamPayment();
  const depositSubmissions = useTournamentDepositSubmissions(team.id);
  const reviewDeposit = useReviewTeamDeposit();
  const withdrawalReview = useTournamentWithdrawalReview(team.id);
  const resolveWithdrawal = useResolveTournamentWithdrawalDeposit();
  const verifyScreening = useVerifyTeamScreening();
  const lockRoster = useLockTeamRoster();
  const [activeTab, setActiveTab] = useState("payment");
  const [paymentNotes, setPaymentNotes] = useState(team.payment_notes ?? "");
  const [refundReference, setRefundReference] = useState("");
  const [screeningNotes, setScreeningNotes] = useState(team.screening_notes ?? "");
  const [verdicts, setVerdicts] = useState<Record<string, { status: ScreeningVerdictStatus; reason: string }>>({});
  const [freezeDialogOpen, setFreezeDialogOpen] = useState(false);

  useEffect(() => {
    setPaymentNotes(team.payment_notes ?? "");
    setScreeningNotes(team.screening_notes ?? "");
    setVerdicts({});
    setActiveTab(isPanitia ? "scan" : "payment");
  }, [team.id, team.payment_notes, team.screening_notes, isPanitia]);

  const finalRosterErrors = useMemo(() => validateFinalRoster((rosters.data ?? []).map((row) => ({
    jersey_number: row.jersey_number,
    position: row.position,
    is_captain: row.is_captain,
  }))), [rosters.data]);

  const savePayment = async (paymentStatus: TournamentTeam["payment_status"]) => {
    if (paymentStatus === "UNPAID" && !paymentNotes.trim()) {
      toast.error("Tuliskan alasan penolakan bukti pembayaran.");
      return;
    }
    try {
      await verifyPayment.mutateAsync({ teamId: team.id, paymentStatus, notes: paymentNotes.trim() || null });
      toast.success(paymentStatus === "PAID" ? "Pembayaran disahkan lunas." : paymentStatus === "WAIVED" ? "Biaya tim dibebaskan." : "Status pembayaran diperbarui.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Status pembayaran gagal diperbarui.");
    }
  };

  const decideScreening = async (status: "OFFICIALLY_APPROVED" | "NEEDS_REVISION" | "REJECTED") => {
    const playerVerdicts = (rosters.data ?? []).map((row) => ({
      roster_id: row.id,
      screening_status: verdicts[row.id]?.status ?? row.screening_status,
      screening_reason: verdicts[row.id]?.reason ?? row.screening_reason,
    }));
    if (status === "OFFICIALLY_APPROVED") {
      const rosterErrors = validateFinalRoster((rosters.data ?? []).map((row) => ({
        jersey_number: row.jersey_number,
        position: row.position,
        is_captain: row.is_captain,
      })));
      const hasIneligiblePlayer = playerVerdicts.some((verdict) => verdict.screening_status !== "ELIGIBLE");
      if (rosterErrors.length || hasIneligiblePlayer) {
        toast.error(rosterErrors[0] ?? "Semua pemain harus memiliki verdict Sah sebelum skuad disahkan.");
        return;
      }
    }
    try {
      await verifyScreening.mutateAsync({
        teamId: team.id,
        status,
        notes: screeningNotes.trim() || null,
        playerVerdicts,
      });
      toast.success(status === "OFFICIALLY_APPROVED" ? "Skuad resmi disahkan." : status === "NEEDS_REVISION" ? "Permintaan perbaikan dikirim." : "Tim ditolak.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Keputusan keabsahan gagal disimpan.");
    }
  };

  const toggleFreeze = async (locked: boolean) => {
    try {
      await lockRoster.mutateAsync({ teamId: team.id, locked });
      setFreezeDialogOpen(false);
      toast.success(locked ? "Roster dikunci untuk Technical Meeting." : "Roster dibuka kembali.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Status roster gagal diperbarui.");
    }
  };

  const printDocument = (kind: "BAK" | "DSP") => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Pop-up cetak diblokir browser.");
      return;
    }
    const rosterRows = (rosters.data ?? []).map((row) => `<tr>
      <td>${escapeHtml(row.jersey_number)}</td>
      <td>${row.player?.barcode_value ? `<img width="36" height="36" src="/api/public/players/${encodeURIComponent(row.player.barcode_value)}/photo" alt=""> ` : ""}${escapeHtml(row.player?.full_name ?? row.player_id)}</td>
      <td>${escapeHtml(row.position)}${row.position === "GK" ? " (GK)" : ""}${row.is_captain ? " (Kapten)" : ""}</td>
      <td>${escapeHtml(row.screening_status)}</td>
    </tr>`).join("");
    const officialRows = (officials.data ?? []).map((official) => `<li>${escapeHtml(officialLabels[official.role] ?? official.role)}: ${escapeHtml(official.full_name)} · ${escapeHtml(official.license_type ?? "")}</li>`).join("");
    const content = kind === "DSP"
      ? `<h1>Daftar Susunan Pemain Resmi</h1><h2>${escapeHtml(team.team_name)}</h2><table><thead><tr><th>No.</th><th>Pemain</th><th>Posisi</th><th>Keabsahan</th></tr></thead><tbody>${rosterRows}</tbody></table>`
      : `<h1>Berita Acara Keabsahan</h1><h2>${escapeHtml(team.team_name)}</h2><p>Status: ${escapeHtml(team.status)} · Pembayaran: ${escapeHtml(team.payment_status)}</p><table><thead><tr><th>No.</th><th>Pemain</th><th>Posisi</th><th>Keabsahan</th></tr></thead><tbody>${rosterRows}</tbody></table><h3>Ofisial Tim</h3><ul>${officialRows}</ul><div class="signatures"><div>Panitia<br><br><br>(________________)</div><div>Manajer Tim<br><br><br>(________________)</div></div>`;
    printWindow.document.write(`<!doctype html><html><head><title>${kind} ${escapeHtml(team.team_name)}</title><style>body{font:14px Arial,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #444;padding:7px;text-align:left}.signatures{display:flex;justify-content:space-between;margin-top:64px}.signatures div{width:42%;text-align:center}</style></head><body>${content}<script>window.onload=()=>window.print()</script></body></html>`);
    printWindow.document.close();
  };

  return <Card>
    <CardHeader className="border-b">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>{team.team_name}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{team.status.replaceAll("_", " ")} · Pembayaran {team.payment_status.replaceAll("_", " ")}</p>
        </div>
        {!isPanitia && <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => printDocument("BAK")}><FileText className="mr-2 h-4 w-4" />Cetak BAK</Button>
          <Button variant="outline" size="sm" onClick={() => printDocument("DSP")}><Printer className="mr-2 h-4 w-4" />Cetak DSP</Button>
        </div>}
      </div>
    </CardHeader>
    <CardContent className="pt-4">
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList scrollable>
          <TabsTrigger value="payment"><CreditCard className="mr-2 h-4 w-4" />Pembayaran</TabsTrigger>
            {isPanitia ? (
              <TabsTrigger value="scan"><QrCode className="mr-2 h-4 w-4" />Scan pemain</TabsTrigger>
            ) : (
              <>
                <TabsTrigger value="roster"><Users className="mr-2 h-4 w-4" />Skuad Atlet</TabsTrigger>
                <TabsTrigger value="officials"><ShieldCheck className="mr-2 h-4 w-4" />Ofisial</TabsTrigger>
                <TabsTrigger value="decision"><LockKeyhole className="mr-2 h-4 w-4" />Keputusan & Freeze</TabsTrigger>
              </>
            )}
        </TabsList>

        <TabsContent value="payment" className="space-y-4 pt-4">
          <section className="space-y-3 border-b pb-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-medium">DP pendaftaran 50%</h3>
                <p className="text-sm text-muted-foreground">{team.deposit_status?.replaceAll("_", " ") ?? "BELUM ADA STATUS DP"}</p>
              </div>
              <div className="text-right text-sm">
                <p className="font-medium">{money(team.deposit_amount_due ?? 0)}</p>
                <p className="text-muted-foreground">Tenggat {team.deposit_due_at ? new Date(team.deposit_due_at).toLocaleString("id-ID") : "tidak tersedia"}</p>
              </div>
            </div>
            {depositSubmissions.isLoading && <p className="text-sm text-muted-foreground">Memuat riwayat bukti DP...</p>}
            {depositSubmissions.error && <p role="alert" className="text-sm text-destructive">Riwayat bukti DP tidak dapat dimuat.</p>}
            {(depositSubmissions.data ?? []).map((submission) => (
              <div key={submission.id} className="grid gap-2 border p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div>
                  <SignedDepositLink path={submission.proof_path} label="Buka bukti transfer" />
                  <p className="mt-1 text-xs text-muted-foreground">{money(submission.amount)} · {new Date(submission.uploaded_at).toLocaleString("id-ID")} · {submission.status.replaceAll("_", " ")}</p>
                  {submission.review_notes && <p className="mt-1 text-xs text-muted-foreground">Catatan: {submission.review_notes}</p>}
                </div>
                {submission.status === "PENDING_VERIFICATION" && <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void reviewDeposit.mutateAsync({ teamId: team.id, submissionId: submission.id, approved: true, notes: paymentNotes.trim() || null }).then(() => toast.success("DP terverifikasi.")).catch((error) => toast.error(error instanceof Error ? error.message : "Verifikasi DP gagal."))} disabled={reviewDeposit.isPending}>
                    <BadgeCheck className="mr-2 h-4 w-4" />Verifikasi DP
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => void reviewDeposit.mutateAsync({ teamId: team.id, submissionId: submission.id, approved: false, notes: paymentNotes.trim() || null }).then(() => toast.success("Bukti DP ditolak.")).catch((error) => toast.error(error instanceof Error ? error.message : "Penolakan DP gagal."))} disabled={reviewDeposit.isPending || !paymentNotes.trim()}>
                    Tolak DP
                  </Button>
                </div>}
              </div>
            ))}
            {!depositSubmissions.isLoading && !depositSubmissions.data?.length && <p className="border p-3 text-sm text-muted-foreground">Belum ada bukti DP dari organisasi.</p>}
          </section>

          {team.cross_region_permit_url && <section className="space-y-2 border-b pb-4">
            <h3 className="font-medium">Surat rekomendasi lintas wilayah</h3>
            <SignedDocumentLink path={team.cross_region_permit_url} label="Buka surat rekomendasi" />
          </section>}

          {withdrawalReview.data?.status === "PENDING_DECISION" && <section className="space-y-3 border-b pb-5">
            <div><h3 className="font-medium">Keputusan DP setelah withdrawal</h3><p className="text-sm text-muted-foreground">Tim telah mundur. Slot sudah dilepas; tentukan apakah DP ditahan atau refund telah diselesaikan.</p></div>
            <p className="text-sm">Nilai DP: {money(withdrawalReview.data.amount)}</p>
            <Textarea value={paymentNotes} onChange={(event) => setPaymentNotes(event.target.value)} placeholder="Catatan keputusan dana" />
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
              <div className="space-y-2"><Label htmlFor={`refund-reference-${team.id}`}>Referensi refund jika sudah dibayar</Label><Input id={`refund-reference-${team.id}`} value={refundReference} onChange={(event) => setRefundReference(event.target.value)} /></div>
              <Button variant="outline" onClick={() => void resolveWithdrawal.mutateAsync({ teamId: team.id, decision: "RETAINED", notes: paymentNotes.trim() || null }).then(() => toast.success("Keputusan DP ditahan dicatat.")).catch((error) => toast.error(error instanceof Error ? error.message : "Keputusan gagal dicatat."))} disabled={resolveWithdrawal.isPending}>
                Catat DP ditahan
              </Button>
              <Button onClick={() => void resolveWithdrawal.mutateAsync({ teamId: team.id, decision: "REFUND_COMPLETED", notes: paymentNotes.trim() || null, refundReference }).then(() => toast.success("Refund selesai dicatat.")).catch((error) => toast.error(error instanceof Error ? error.message : "Refund gagal dicatat."))} disabled={resolveWithdrawal.isPending || !refundReference.trim()}>
                Catat refund selesai
              </Button>
            </div>
          </section>}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Bukti transfer</p>
              {team.payment_proof_url ? <a href={team.payment_proof_url} target="_blank" rel="noreferrer" className="block">
                {/\.(png|jpe?g|webp)(\?.*)?$/i.test(team.payment_proof_url)
                  ? <img className="max-h-64 max-w-full border object-contain" src={team.payment_proof_url} alt={`Bukti pembayaran ${team.team_name}`} />
                  : <span className="text-sm text-primary underline">Buka berkas bukti pembayaran</span>}
              </a> : <p className="border p-4 text-sm text-muted-foreground">Belum ada bukti pembayaran.</p>}
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Biaya kategori</dt><dd className="font-medium">{money(category?.registration_fee ?? 0)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Status</dt><dd>{team.payment_status.replaceAll("_", " ")}</dd></div>
              {team.payment_verified_at && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Diverifikasi</dt><dd>{new Date(team.payment_verified_at).toLocaleString("id-ID")}</dd></div>}
              {team.payment_notes && <div className="border-l-2 border-muted pl-3">{team.payment_notes}</div>}
            </dl>
          </div>
          <Textarea value={paymentNotes} onChange={(event) => setPaymentNotes(event.target.value)} placeholder="Catatan pembayaran atau alasan penolakan bukti" />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void savePayment("PENDING_VERIFICATION")} disabled={verifyPayment.isPending}>Tandai Menunggu Verifikasi</Button>
            <Button onClick={() => void savePayment("PAID")} disabled={verifyPayment.isPending}>Sahkan Pembayaran (LUNAS)</Button>
            <Button variant="outline" onClick={() => void savePayment("WAIVED")} disabled={verifyPayment.isPending}>Bebaskan Biaya (WAIVED)</Button>
            <Button variant="destructive" onClick={() => void savePayment("UNPAID")} disabled={verifyPayment.isPending}>Tolak Bukti Pembayaran</Button>
          </div>
        </TabsContent>

        {isPanitia && <TabsContent value="scan" className="space-y-4 pt-4">
          <TournamentPlayerScanPanel eventId={eventId} />
        </TabsContent>}

        {!isPanitia && <TabsContent value="roster" className="space-y-4 pt-4">
          {rosters.isLoading && <p className="text-sm text-muted-foreground">Memuat roster...</p>}
          {rosters.error && <p className="text-sm text-destructive">Data roster tidak dapat dimuat.</p>}
          <div className="space-y-3 md:hidden">
            {(rosters.data ?? []).map((row) => {
              const age = row.player ? row.player.age_years ?? calculateAge(row.player.date_of_birth) : null;
              const ageEligible = row.player && isWithinCutoff(row.player.date_of_birth, category?.min_birth_date ?? null, category?.max_birth_date ?? null);
              return <article key={row.id} className="space-y-3 rounded-lg border p-3">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                  <PlayerPhoto row={row} />
                  <div className="min-w-0"><p className="break-words font-semibold">{row.player?.full_name ?? row.player_id}</p><p className="text-xs text-muted-foreground">#{row.jersey_number} · {row.position}{row.is_captain ? " · Kapten" : ""}</p></div>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div><dt className="text-muted-foreground">Usia / Tanggal lahir</dt><dd>{age === null ? "-" : `${age} tahun`} · {row.player?.date_of_birth ?? "-"}</dd></div>
                  <div><dt className="text-muted-foreground">Batas usia</dt><dd className={ageEligible === false ? "text-destructive" : "text-foreground"}>{ageEligible === false ? "Di luar cut-off" : `Layak ${category?.name ?? "kategori"}`}</dd></div>
                  <div className="col-span-2"><dt className="text-muted-foreground">NISN / Afiliasi</dt><dd className="break-words">{row.player?.nisn ?? row.academic_history.find((history) => history.is_current)?.student_id_number ?? "Belum tercatat"} · {row.academic_history.find((history) => history.is_current)?.institution_name ?? "-"}</dd></div>
                </dl>
                {row.screening_reason && <p className="text-xs text-muted-foreground">{row.screening_reason}</p>}
                <div className="flex flex-wrap gap-3">{row.documents.map((document) => <SignedDocumentLink key={document.id} path={document.file_url} label={document.document_type.replaceAll("_", " ")} />)}{row.documents.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada dokumen</p>}</div>
                <Select value={verdicts[row.id]?.status ?? row.screening_status} onValueChange={(value: ScreeningVerdictStatus) => setVerdicts((current) => ({ ...current, [row.id]: { status: value, reason: current[row.id]?.reason ?? row.screening_reason ?? "" } }))}>
                  <SelectTrigger aria-label={`Keabsahan ${row.player?.full_name ?? row.player_id}`} className="min-h-11 w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(screeningLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                </Select>
                <Textarea aria-label={`Catatan ${row.player?.full_name ?? row.player_id}`} value={verdicts[row.id]?.reason ?? row.screening_reason ?? ""} onChange={(event) => setVerdicts((current) => ({ ...current, [row.id]: { status: current[row.id]?.status ?? row.screening_status, reason: event.target.value } }))} placeholder="Catatan pemain" />
              </article>;
            })}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead><tr className="border-b text-muted-foreground"><th className="p-2">Pemain</th><th className="p-2">Nomor / Posisi</th><th className="p-2">Usia / Cut-off</th><th className="p-2">Afiliasi</th><th className="p-2">Dokumen</th><th className="p-2">Verdict</th></tr></thead>
              <tbody>{(rosters.data ?? []).map((row) => {
                const age = row.player ? row.player.age_years ?? calculateAge(row.player.date_of_birth) : null;
                const ageEligible = row.player && isWithinCutoff(row.player.date_of_birth, category?.min_birth_date ?? null, category?.max_birth_date ?? null);
                return <tr key={row.id} className="border-b align-top">
                  <td className="p-2"><div className="flex items-center gap-3"><PlayerPhoto row={row} /><div><p className="font-medium">{row.player?.full_name ?? row.player_id}</p><p className="text-xs text-muted-foreground">NISN: {row.player?.nisn ?? row.academic_history.find((history) => history.is_current)?.student_id_number ?? "Belum tercatat"}</p></div></div></td>
                  <td className="p-2">#{row.jersey_number} · {row.position}{row.is_captain && <p className="text-xs font-medium text-primary">Kapten</p>}</td>
                  <td className="p-2">{age === null ? "-" : `${age} tahun`}<p className={`text-xs ${ageEligible === false ? "text-destructive" : "text-muted-foreground"}`}>{ageEligible === false ? "Di luar cut-off" : `Layak ${category?.name ?? "kategori"}`}</p><p className="text-xs text-muted-foreground">Lahir {row.player?.date_of_birth ?? "-"}</p></td>
                  <td className="p-2"><span>{row.screening_status === "AFFILIATION_INVALID" ? "Tidak cocok" : "Periksa verdict"}</span><p className="max-w-40 text-xs text-muted-foreground">{row.screening_reason ?? row.academic_history.find((history) => history.is_current)?.institution_name ?? ""}</p></td>
                  <td className="space-y-1 p-2">{row.documents.map((document) => <div key={document.id}><SignedDocumentLink path={document.file_url} label={document.document_type.replaceAll("_", " ")} /></div>)}{row.documents.length === 0 && <span className="text-xs text-muted-foreground">Tidak ada dokumen</span>}</td>
                  <td className="p-2"><Select value={verdicts[row.id]?.status ?? row.screening_status} onValueChange={(value: ScreeningVerdictStatus) => setVerdicts((current) => ({ ...current, [row.id]: { status: value, reason: current[row.id]?.reason ?? row.screening_reason ?? "" } }))}>
                    <SelectTrigger className="w-48"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(screeningLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                  </Select><Textarea className="mt-2 min-h-16 w-48" value={verdicts[row.id]?.reason ?? row.screening_reason ?? ""} onChange={(event) => setVerdicts((current) => ({ ...current, [row.id]: { status: current[row.id]?.status ?? row.screening_status, reason: event.target.value } }))} placeholder="Catatan pemain" /></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
            <span>{(rosters.data ?? []).length} pemain · {(rosters.data ?? []).filter((row) => row.position === "GK").length} kiper · {(rosters.data ?? []).filter((row) => row.is_captain).length} kapten</span>
            {finalRosterErrors.length > 0 && <span className="text-destructive">{finalRosterErrors[0]}</span>}
          </div>
        </TabsContent>}

        {!isPanitia && <TabsContent value="officials" className="space-y-3 pt-4">
          {officials.isLoading && <p className="text-sm text-muted-foreground">Memuat ofisial...</p>}
          {(officials.data ?? []).map((official) => <div key={official.id} className="grid gap-2 border-b pb-3 text-sm md:grid-cols-[1fr_1fr_1fr]">
            <div><p className="font-medium">{officialLabels[official.role] ?? official.role}</p><p>{official.full_name}</p></div>
            <div><p className="text-muted-foreground">Kontak</p><p>{official.phone}</p><p className="text-xs">No. KTP: {official.id_card_number ?? "-"}</p></div>
            <div><p className="text-muted-foreground">Lisensi</p><p>{official.license_type ?? "Tidak ada lisensi tercatat"}</p><p className="text-xs">{official.license_number ?? "-"}</p></div>
          </div>)}
          {!officials.isLoading && officials.data?.length === 0 && <p className="text-sm text-muted-foreground">Belum ada data ofisial.</p>}
        </TabsContent>}

        {!isPanitia && <TabsContent value="decision" className="space-y-4 pt-4">
          <div className="grid gap-3 text-sm md:grid-cols-3">
            <p>Pembayaran: <strong>{team.payment_status}</strong></p>
            <p>Keabsahan: <strong>{team.status}</strong></p>
            <p>Roster: <strong>{team.roster_locked ? "TERKUNCI" : "TERBUKA"}</strong></p>
          </div>
          <Textarea value={screeningNotes} onChange={(event) => setScreeningNotes(event.target.value)} placeholder="Catatan revisi atau berita acara panitia" />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void decideScreening("NEEDS_REVISION")} disabled={verifyScreening.isPending}>Minta Perbaikan Berkas</Button>
            <Button onClick={() => void decideScreening("OFFICIALLY_APPROVED")} disabled={verifyScreening.isPending}><BadgeCheck className="mr-2 h-4 w-4" />Sahkan Skuad Resmi</Button>
            <Button variant="destructive" onClick={() => void decideScreening("REJECTED")} disabled={verifyScreening.isPending}>Tolak Tim</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div><p className="font-medium">Roster Freeze / Technical Meeting</p><p className="text-xs text-muted-foreground">Wajib LUNAS/WAIVED dan status keabsahan disahkan.</p></div>
            {team.roster_locked
              ? <Button variant="outline" onClick={() => void toggleFreeze(false)} disabled={lockRoster.isPending}>Buka Kunci Roster</Button>
              : <Button onClick={() => setFreezeDialogOpen(true)} disabled={!canFreezeRoster(team) || lockRoster.isPending}><LockKeyhole className="mr-2 h-4 w-4" />Kunci Skuad (Roster Freeze TM)</Button>}
          </div>
          {team.roster_locked_at && <p className="text-xs text-muted-foreground">Dikunci {new Date(team.roster_locked_at).toLocaleString("id-ID")}</p>}
        </TabsContent>}
      </Tabs>
    </CardContent>
    <AlertDialog open={freezeDialogOpen} onOpenChange={setFreezeDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Kunci roster untuk Technical Meeting?</AlertDialogTitle>
          <AlertDialogDescription>Setelah dikunci, manajer tidak dapat menambah, mengubah, atau menghapus pemain sampai panitia membuka kunci roster.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Batal</AlertDialogCancel>
          <AlertDialogAction onClick={(event) => { event.preventDefault(); void toggleFreeze(true); }}>Kunci Roster</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Card>;
}

function isWithinCutoff(birthDate: string, minBirthDate: string | null, maxBirthDate: string | null): boolean | null {
  if (!birthDate) return null;
  return (!minBirthDate || birthDate >= minBirthDate) && (!maxBirthDate || birthDate <= maxBirthDate);
}

function ScreeningPanel() {
  const { id: eventId } = Route.useParams();
  const teams = useTournamentTeams(eventId);
  const categories = useEventCategories(eventId);
  const stats = useEventScreeningStats(eventId);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [screeningFilter, setScreeningFilter] = useState("ALL");
  const [paymentFilter, setPaymentFilter] = useState("ALL");
  const [selectedTeamId, setSelectedTeamId] = useState("");

  const filteredTeams = useMemo(() => (teams.data ?? []).filter((team) =>
    (categoryFilter === "ALL" || team.category_id === categoryFilter)
      && (screeningFilter === "ALL" || team.status === screeningFilter)
      && (paymentFilter === "ALL" || team.payment_status === paymentFilter),
  ), [teams.data, categoryFilter, screeningFilter, paymentFilter]);
  const selectedTeam = filteredTeams.find((team) => team.id === selectedTeamId) ?? filteredTeams[0];
  const selectedCategory = categories.data?.find((category) => category.id === selectedTeam?.category_id);
  const metrics = stats.data ?? {
    total_teams: 0, pending_screening: 0, needs_revision: 0, approved_teams: 0,
    paid_teams: 0, unpaid_teams: 0, locked_teams: 0,
  };
  const metricCards = [
    ["Total pendaftar", metrics.total_teams],
    ["Menunggu keabsahan", metrics.pending_screening],
    ["Butuh revisi", metrics.needs_revision],
    ["Lolos sah", metrics.approved_teams],
    ["Lunas / dibebaskan", metrics.paid_teams],
    ["Siap TM", metrics.locked_teams],
  ] as const;

  useEffect(() => {
    if (selectedTeam && selectedTeamId !== selectedTeam.id) setSelectedTeamId(selectedTeam.id);
  }, [selectedTeam, selectedTeamId]);

  return <AppLayout title="Meja Keabsahan Turnamen">
    <div className="space-y-5 p-4 md:p-6 [&_button]:min-h-11 [&_button]:whitespace-normal [&_button]:h-auto [&_button]:py-2">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <Link to={`/events/${eventId}`}><Button variant="ghost" size="icon" aria-label="Kembali"><ArrowLeft className="h-5 w-5" /></Button></Link>
        <div><h1 className="break-words text-xl font-semibold sm:text-2xl">Meja Keabsahan & Kasir Turnamen</h1><p className="text-sm text-muted-foreground">Pemeriksaan roster, pembayaran, dan pengesahan Technical Meeting.</p></div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {metricCards.map(([label, count]) => <Card key={label} className="rounded-sm"><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold">{count}</p></CardContent></Card>)}
      </section>

      <section className="grid gap-3 border-y py-4 md:grid-cols-3">
        <Select value={categoryFilter} onValueChange={setCategoryFilter}><SelectTrigger><SelectValue placeholder="Semua kategori" /></SelectTrigger><SelectContent><SelectItem value="ALL">Semua kategori</SelectItem>{(categories.data ?? []).map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent></Select>
        <Select value={screeningFilter} onValueChange={setScreeningFilter}><SelectTrigger><SelectValue placeholder="Semua status keabsahan" /></SelectTrigger><SelectContent><SelectItem value="ALL">Semua status keabsahan</SelectItem>{["SUBMITTED", "NEEDS_REVISION", "SCREENING_PASSED", "OFFICIALLY_APPROVED", "REJECTED"].map((status) => <SelectItem key={status} value={status}>{status.replaceAll("_", " ")}</SelectItem>)}</SelectContent></Select>
        <Select value={paymentFilter} onValueChange={setPaymentFilter}><SelectTrigger><SelectValue placeholder="Semua status pembayaran" /></SelectTrigger><SelectContent><SelectItem value="ALL">Semua status pembayaran</SelectItem>{["UNPAID", "PENDING_VERIFICATION", "PAID", "WAIVED"].map((status) => <SelectItem key={status} value={status}>{status.replaceAll("_", " ")}</SelectItem>)}</SelectContent></Select>
      </section>

      {teams.error && <p className="text-sm text-destructive">Daftar tim tidak dapat dimuat.</p>}
      {teams.isLoading && <p className="text-sm text-muted-foreground">Memuat pendaftar...</p>}
      <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Pendaftar ({filteredTeams.length})</h2>
          {filteredTeams.map((team) => <button key={team.id} type="button" onClick={() => setSelectedTeamId(team.id)} className={`w-full border-l-2 px-3 py-3 text-left ${selectedTeam?.id === team.id ? "border-primary bg-muted/50" : "border-transparent hover:bg-muted/30"}`}>
            <span className="block font-medium">{team.team_name}</span><span className="mt-1 block text-xs text-muted-foreground">{team.status.replaceAll("_", " ")} · {team.payment_status.replaceAll("_", " ")}</span>
          </button>)}
          {!teams.isLoading && filteredTeams.length === 0 && <p className="text-sm text-muted-foreground">Tidak ada tim yang sesuai filter.</p>}
        </section>
        <section className="min-w-0">
          {selectedTeam
            ? <TeamInspection key={selectedTeam.id} eventId={eventId} team={selectedTeam} category={selectedCategory} />
            : <div className="border p-8 text-center text-sm text-muted-foreground">Pilih pendaftar untuk memulai pemeriksaan.</div>}
        </section>
      </div>
    </div>
  </AppLayout>;
}

export const Route = createFileRoute("/events/$id/screening")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Meja Keabsahan Turnamen — AFP Sulsel" },
    { name: "description", content: "Pusat verifikasi roster, pembayaran, dan penguncian skuad turnamen AFP Sulsel." },
    { property: "og:title", content: "Meja Keabsahan Turnamen — AFP Sulsel" },
    { property: "og:description", content: "Pusat verifikasi roster, pembayaran, dan penguncian skuad turnamen AFP Sulsel." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia"]} requireProfileComplete>
      <ScreeningPanel />
    </ProtectedRoute>
  ),
});