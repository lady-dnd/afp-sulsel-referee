import { useEffect, useState } from "react";
import { Copy, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMatchTeamLineup, useSaveMatchTeamLineup } from "@/hooks/useMatchTeamLineup";
import { useMatchLineupChangeStatus } from "@/hooks/useMatchLineupChangeApproval";
import { validateLineupCounts } from "@/lib/matchLineupEligibility";

interface DraftRow {
  roster_id: string;
  player_id: string;
  lineup_role: "STARTER" | "SUBSTITUTE";
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  is_captain: boolean;
}

export function MatchLineupEditor({ matchId, teamId, readOnly = false, canRequestChanges = true, canApproveEmergencyGoalkeeper = false, onPrint }: { matchId: string; teamId: string; readOnly?: boolean; canRequestChanges?: boolean; canApproveEmergencyGoalkeeper?: boolean; onPrint?: () => void }) {
  const editor = useMatchTeamLineup(matchId, teamId);
  const changeStatus = useMatchLineupChangeStatus(matchId, teamId);
  const save = useSaveMatchTeamLineup(matchId);
  const [draft, setDraft] = useState<DraftRow[]>([]);

  useEffect(() => {
    if (!editor.data) return;
    setDraft((editor.data.lineup as unknown as DraftRow[]).map((row) => ({
      roster_id: String(row.roster_id),
      player_id: String(row.player_id),
      lineup_role: row.lineup_role,
      position: row.position,
      is_captain: Boolean(row.is_captain),
    })));
  }, [editor.data]);

  const roster = editor.data?.roster ?? [];
  const jerseyByRosterId = new Map(roster.map((row) => [row.roster_id, row.jersey_number]));
  const starters = draft.filter((row) => row.lineup_role === "STARTER");
  const substitutes = draft.filter((row) => row.lineup_role === "SUBSTITUTE");
  const withJerseyNumber = (row: DraftRow) => ({
    ...row,
    jersey_number: jerseyByRosterId.get(row.roster_id) ?? 0,
  });
  const validation = validateLineupCounts(starters.map(withJerseyNumber), substitutes.map(withJerseyNumber), draft);
  const goalkeeperCount = starters.filter((row) => row.position === "GK").length;
  const latestRequest = changeStatus.data?.latest_request;
  const requestPending = latestRequest?.status === "PENDING";
  const approvalRequired = changeStatus.data?.submission_state === "APPROVAL_REQUIRED";
  const locked = readOnly
    || changeStatus.isLoading
    || changeStatus.isError
    || !changeStatus.data
    || editor.data?.match.status === "in_progress"
    || Boolean(editor.data?.match.status === "completed")
    || Boolean(editor.data?.match.finalized_at)
    || changeStatus.data?.submission_state === "CLOSED"
    || (approvalRequired && !canRequestChanges);

  const copyPrevious = () => {
    const previous = (editor.data?.previous_lineup ?? []) as unknown as DraftRow[];
    const eligibleIds = new Set(roster.filter((row) => row.eligible).map((row) => row.player_id));
    setDraft(previous.filter((row) => eligibleIds.has(row.player_id)).map((row) => ({ ...row })));
  };

  const setRole = (rosterRow: typeof roster[number], role: "NONE" | "STARTER" | "SUBSTITUTE") => {
    if (!rosterRow.eligible || locked) return;
    setDraft((current) => {
      const without = current.filter((row) => row.player_id !== rosterRow.player_id);
      if (role === "NONE") return without;
      return [...without, { roster_id: rosterRow.roster_id, player_id: rosterRow.player_id, lineup_role: role, position: rosterRow.position, is_captain: false }];
    });
  };

  const captains = draft.filter((row) => row.is_captain).length;
  const summary = { starters: starters.length, substitutes: substitutes.length, goalkeeperCount, captains };

  if (editor.isLoading) return <div className="flex min-h-32 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (editor.isError) return <p role="alert" className="text-sm text-destructive">DSP gagal dimuat: {editor.error instanceof Error ? editor.error.message : "Terjadi kesalahan"}</p>;

  return (
    <div className="space-y-4">
      <Card><CardContent className="grid grid-cols-2 gap-2 p-3 text-sm sm:grid-cols-4"><div>Starter <b>{summary.starters}/5</b></div><div>Kiper <b>{summary.goalkeeperCount}/1</b></div><div>Cadangan <b>{summary.substitutes}/9</b></div><div>Kapten <b>{summary.captains}/1</b></div></CardContent></Card>
      {changeStatus.isLoading ? (
        <p className="text-sm text-muted-foreground">Memeriksa batas pengiriman DSP...</p>
      ) : changeStatus.isError ? (
        <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">
          Informasi batas DSP tidak tersedia. Server tetap memverifikasi waktu dan persetujuan saat penyimpanan.
        </p>
      ) : changeStatus.data && (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm" aria-live="polite">
          <p>
            {changeStatus.data.submission_state === "OPEN"
              ? `Kirim atau ubah DSP langsung paling lambat ${new Date(changeStatus.data.deadline_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })} (30 menit sebelum kick-off).`
              : changeStatus.data.submission_state === "APPROVAL_REQUIRED"
                ? "Batas pengiriman mandiri terlewati. Perubahan berikutnya menunggu persetujuan Panitia, Wasit, atau Match Commissioner sebelum diterapkan."
                : "Jendela perubahan DSP telah ditutup karena kick-off sudah lewat atau pertandingan telah dimulai."}
          </p>
          {latestRequest && (
            <p className="mt-1 font-medium">
              Permintaan terakhir: {latestRequest.status === "PENDING" && changeStatus.data.submission_state === "CLOSED"
                ? "Belum diterapkan; persetujuan tidak dapat diproses setelah kick-off"
                : latestRequest.status === "PENDING"
                  ? "Menunggu persetujuan petugas"
                  : latestRequest.status === "APPROVED"
                    ? "Disetujui"
                    : latestRequest.status === "REJECTED"
                      ? "Ditolak"
                      : "Dibatalkan"}
              {latestRequest.reviewed_by_name ? ` oleh ${latestRequest.reviewed_by_name}` : ""}
              {latestRequest.review_note ? ` · ${latestRequest.review_note}` : ""}
            </p>
          )}
        </div>
      )}
      {locked && <p className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">{changeStatus.isLoading || changeStatus.isError || !changeStatus.data ? "Pengubahan DSP dikunci sampai status batas waktu dapat diverifikasi." : approvalRequired && !canRequestChanges ? "DSP hanya dapat diubah tim melalui permintaan yang disetujui petugas." : "DSP sudah terkunci untuk pengubahan oleh klub/sekolah."}</p>}
      <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={locked} onClick={copyPrevious}><Copy className="mr-2 h-4 w-4" />Salin DSP laga sebelumnya</Button>{onPrint && <Button type="button" variant="outline" onClick={onPrint}><Printer className="mr-2 h-4 w-4" />Cetak DSP</Button>}</div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2">No.</th>
              <th className="px-3 py-2">Pemain</th>
              <th className="px-3 py-2">Kelayakan</th>
              <th className="px-3 py-2">Susunan</th>
              <th className="px-3 py-2">Posisi</th>
              <th className="px-3 py-2 text-center">Kapten</th>
            </tr>
          </thead>
          <tbody>
            {roster.map((row) => {
              const selected = draft.find((item) => item.player_id === row.player_id);
              const eligibilityMessage = row.eligible ? "Siap Main" : row.reason ?? "Tidak memenuhi syarat";
              return (
                <tr key={row.roster_id} className="border-t align-middle">
                  <td className="whitespace-nowrap px-3 py-2 font-mono">#{row.jersey_number}</td>
                  <td className="min-w-48 px-3 py-2 font-medium">{row.player_name}</td>
                  <td className="max-w-56 px-3 py-2">
                    <span
                      className={row.eligible ? "text-muted-foreground" : "text-destructive"}
                      title={eligibilityMessage}
                    >
                      {eligibilityMessage}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <Select
                      value={selected?.lineup_role ?? "NONE"}
                      disabled={!row.eligible || locked}
                      onValueChange={(value) => setRole(row, value as "NONE" | "STARTER" | "SUBSTITUTE")}
                    >
                      <SelectTrigger className="h-9 w-36" aria-label={`Susunan DSP ${row.player_name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">Tidak dibawa</SelectItem>
                        <SelectItem value="STARTER">Starter</SelectItem>
                        <SelectItem value="SUBSTITUTE">Cadangan</SelectItem>
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="px-3 py-2">
                    <Select
                      value={selected?.position ?? row.position}
                      disabled={!selected || locked}
                      onValueChange={(value) => setDraft((current) => current.map((item) => item.player_id === row.player_id ? { ...item, position: value as DraftRow["position"] } : item))}
                    >
                      <SelectTrigger className="h-9 w-36" aria-label={`Posisi DSP ${row.player_name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["GK", "ANKER", "FLANK", "PIVOT", "ALL_ROUND"].map((position) => (
                          <SelectItem
                            key={position}
                            value={position}
                            disabled={position === "GK" && row.position !== "GK" && !canApproveEmergencyGoalkeeper}
                          >
                            {position === "GK" ? "GK · Kiper laga" : position}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Kapten ${row.player_name}`}
                      checked={selected?.is_captain ?? false}
                      disabled={!selected || locked}
                      onChange={(event) => setDraft((current) => current.map((item) => ({ ...item, is_captain: item.player_id === row.player_id ? event.target.checked : item.is_captain })))}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!locked && <div className="flex justify-end"><Button type="button" disabled={save.isPending || requestPending || !changeStatus.data} onClick={() => { if (!validation.is_valid) { toast.error(validation.errors.join(" ")); return; } save.mutate({ teamId, players: draft }, { onSuccess: (result) => { const response = result as { pending_approval?: boolean } | null; toast.success(response && response.pending_approval ? "Permintaan perubahan DSP dikirim. Menunggu persetujuan petugas." : "DSP berhasil dikirim"); }, onError: (error) => toast.error(error instanceof Error ? error.message : "DSP gagal dikirim") }); }}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{requestPending ? "Menunggu Persetujuan" : approvalRequired ? "Ajukan Perubahan DSP" : "Kirim DSP"}</Button></div>}
    </div>
  );
}
