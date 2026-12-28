import { useEffect, useState } from "react";
import { Copy, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMatchTeamLineup, useSaveMatchTeamLineup } from "@/hooks/useMatchTeamLineup";
import { validateLineupCounts } from "@/lib/matchLineupEligibility";

interface DraftRow {
  roster_id: string;
  player_id: string;
  lineup_role: "STARTER" | "SUBSTITUTE";
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  is_captain: boolean;
}

export function MatchLineupEditor({ matchId, teamId, readOnly = false, canApproveEmergencyGoalkeeper = false, onPrint }: { matchId: string; teamId: string; readOnly?: boolean; canApproveEmergencyGoalkeeper?: boolean; onPrint?: () => void }) {
  const editor = useMatchTeamLineup(matchId, teamId);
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
  const locked = readOnly || editor.data?.match.status === "in_progress" || Boolean(editor.data?.match.status === "completed") || Boolean(editor.data?.match.finalized_at);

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
      {locked && <p className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">DSP sudah terkunci untuk pengubahan oleh klub/sekolah.</p>}
      <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={locked} onClick={copyPrevious}><Copy className="mr-2 h-4 w-4" />Salin DSP laga sebelumnya</Button>{onPrint && <Button type="button" variant="outline" onClick={onPrint}><Printer className="mr-2 h-4 w-4" />Cetak DSP</Button>}</div>
      <div className="space-y-2">
        {roster.map((row) => {
          const selected = draft.find((item) => item.player_id === row.player_id);
          return <Card key={row.roster_id}><CardContent className="p-3"><div className="flex flex-col gap-3 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="font-medium">#{row.jersey_number} {row.player_name}</p><p className={`text-xs ${row.eligible ? "text-muted-foreground" : "text-destructive"}`}>{row.eligible ? "Siap Main" : row.reason}</p></div>
            <Select value={selected?.lineup_role ?? "NONE"} disabled={!row.eligible || locked} onValueChange={(value) => setRole(row, value as "NONE" | "STARTER" | "SUBSTITUTE")}><SelectTrigger className="w-full sm:w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NONE">Tidak dibawa</SelectItem><SelectItem value="STARTER">Starter</SelectItem><SelectItem value="SUBSTITUTE">Cadangan</SelectItem></SelectContent></Select>
            <Select value={selected?.position ?? row.position} disabled={!selected || locked} onValueChange={(value) => setDraft((current) => current.map((item) => item.player_id === row.player_id ? { ...item, position: value as DraftRow["position"] } : item))}><SelectTrigger className="w-full sm:w-36"><SelectValue /></SelectTrigger><SelectContent>{["GK","ANKER","FLANK","PIVOT","ALL_ROUND"].map((position) => <SelectItem key={position} value={position} disabled={position === "GK" && row.position !== "GK" && !canApproveEmergencyGoalkeeper}>{position === "GK" ? "GK · Kiper laga" : position}</SelectItem>)}</SelectContent></Select>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={selected?.is_captain ?? false} disabled={!selected || locked} onChange={(event) => setDraft((current) => current.map((item) => ({ ...item, is_captain: item.player_id === row.player_id ? event.target.checked : item.is_captain })))} />Kapten</label>
          </div></CardContent></Card>;
        })}
      </div>
      {!locked && <div className="flex justify-end"><Button type="button" disabled={save.isPending} onClick={() => { if (!validation.is_valid) { toast.error(validation.errors.join(" ")); return; } save.mutate({ teamId, players: draft }, { onSuccess: () => toast.success("DSP berhasil dikirim"), onError: (error) => toast.error(error instanceof Error ? error.message : "DSP gagal dikirim") }); }}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Kirim DSP</Button></div>}
    </div>
  );
}
