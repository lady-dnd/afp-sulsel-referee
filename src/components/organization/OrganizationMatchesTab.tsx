import { useMemo, useState } from "react";
import { CalendarDays, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOrganizationMatches, type OrganizationMatchRow } from "@/hooks/useOrganizationMatches";
import { getMatchOutcome } from "@/lib/matchResult";

export function OrganizationMatchesTab({ entityType, entityId }: { entityType: "club" | "school"; entityId?: string }) {
  const matches = useOrganizationMatches(entityType, entityId);
  const [search, setSearch] = useState("");
  const [tournament, setTournament] = useState("all");
  const [outcome, setOutcome] = useState("all");

  const rows = matches.data ?? [];
  const tournaments = useMemo(() => [...new Set(rows.map((row) => row.event_name))], [rows]);
  const upcoming = rows.filter((row) => row.status !== "completed").filter((row) =>
    `${row.event_name} ${row.category_name ?? ""} ${row.opponent_name}`.toLowerCase().includes(search.toLowerCase())
    && (tournament === "all" || row.event_name === tournament));
  const results = rows.filter((row) => row.status === "completed").filter((row) => {
    const textMatch = `${row.event_name} ${row.category_name ?? ""} ${row.opponent_name}`.toLowerCase().includes(search.toLowerCase());
    if (!textMatch || (tournament !== "all" && row.event_name !== tournament)) return false;
    return outcome === "all" || getMatchOutcome(row.score_for, row.score_against).toLowerCase() === outcome;
  });

  const summary = results.reduce((value, row) => {
    value.played += 1;
    value.goalsFor += row.score_for;
    value.goalsAgainst += row.score_against;
    const result = getMatchOutcome(row.score_for, row.score_against);
    if (result === "WIN") value.won += 1;
    if (result === "DRAW") value.drawn += 1;
    if (result === "LOSS") value.lost += 1;
    return value;
  }, { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0 });

  const renderUpcoming = (row: OrganizationMatchRow) => (
    <Card key={row.id} className="sm:hidden">
      <CardContent className="space-y-2 p-4">
        <p className="text-xs text-muted-foreground">{row.match_date} · {row.kickoff_time}</p>
        <p className="font-medium">vs {row.opponent_name}</p>
        <p className="text-xs text-muted-foreground">{row.event_name} · {row.category_name ?? "Kategori"} · {row.stage_round ?? "Pertandingan"}</p>
        <div className="flex justify-between gap-2 pt-1">
          <span className="text-xs">DSP: {row.dsp_status === "submitted" ? "Sudah dikirim" : "Belum dikirim"}</span>
          <Button size="sm" asChild><a href={`/events/${row.event_id}/matches/${row.id}/dsp`}>{row.dsp_status === "submitted" ? "Lihat DSP" : "Susun DSP"}</a></Button>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari lawan atau turnamen" /></div>
        <Select value={tournament} onValueChange={setTournament}><SelectTrigger className="w-full sm:w-52"><SelectValue placeholder="Turnamen" /></SelectTrigger><SelectContent><SelectItem value="all">Semua turnamen</SelectItem>{tournaments.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
        <Select value={outcome} onValueChange={setOutcome}><SelectTrigger className="w-full sm:w-36"><SelectValue placeholder="Hasil" /></SelectTrigger><SelectContent><SelectItem value="all">Semua hasil</SelectItem><SelectItem value="win">Menang</SelectItem><SelectItem value="draw">Seri</SelectItem><SelectItem value="loss">Kalah</SelectItem></SelectContent></Select>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Akan Datang</h2>
        {matches.isLoading ? <p className="text-sm text-muted-foreground">Memuat jadwal...</p> : upcoming.length === 0 ? <Card><CardContent className="p-5 text-sm text-muted-foreground">Belum ada pertandingan mendatang.</CardContent></Card> : <>{upcoming.map(renderUpcoming)}<div className="hidden overflow-x-auto sm:block"><table className="w-full text-sm"><thead className="border-b text-left text-muted-foreground"><tr><th className="p-3">Tanggal</th><th className="p-3">Lawan</th><th className="p-3">Turnamen & Kategori</th><th className="p-3">DSP</th><th className="p-3">Aksi</th></tr></thead><tbody>{upcoming.map((row) => <tr key={row.id} className="border-b"><td className="p-3">{row.match_date}<br/><span className="text-xs text-muted-foreground">{row.kickoff_time} · {row.court_name ?? "Lapangan belum ditentukan"}</span></td><td className="p-3 font-medium">{row.opponent_name}</td><td className="p-3">{row.event_name}<br/><span className="text-xs text-muted-foreground">{row.category_name ?? "Kategori"} · {row.stage_round ?? "Pertandingan"}</span></td><td className="p-3">{row.dsp_status === "submitted" ? "Sudah dikirim" : "Belum dikirim"}</td><td className="p-3"><Button size="sm" asChild><a href={`/events/${row.event_id}/matches/${row.id}/dsp`}>{row.dsp_status === "submitted" ? "Lihat DSP" : "Susun DSP"}</a></Button></td></tr>)}</tbody></table></div></>}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Hasil</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{[["Main",summary.played],["Menang",summary.won],["Seri",summary.drawn],["Kalah",summary.lost],["GM",summary.goalsFor],["GK",summary.goalsAgainst]].map(([label,value]) => <div key={label} className="border p-3 text-center"><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold">{value}</p></div>)}</div>
        {results.length === 0 ? <Card><CardContent className="p-5 text-sm text-muted-foreground">Belum ada hasil pertandingan.</CardContent></Card> : <><div className="divide-y sm:hidden">{results.map((row) => <Card key={row.id} className="rounded-none border-x-0"><CardContent className="p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-xs text-muted-foreground">{row.match_date} · {row.category_name ?? row.event_name}</p><p className="mt-1 font-medium">vs {row.opponent_name}</p></div><div className="text-right"><p className="font-bold">{row.score_for} : {row.score_against}</p><p className="text-xs">{getMatchOutcome(row.score_for,row.score_against) === "WIN" ? "Menang" : getMatchOutcome(row.score_for,row.score_against) === "DRAW" ? "Seri" : "Kalah"}</p></div></div><div className="mt-2 flex justify-end"><Button size="sm" variant="outline" asChild><a href={`/events/${row.event_id}/matches/${row.id}/result`}>Lihat Detail</a></Button></div></CardContent></Card>)}</div><div className="hidden overflow-x-auto sm:block"><table className="w-full text-sm"><thead className="border-b text-left text-muted-foreground"><tr><th className="p-3">Tanggal</th><th className="p-3">Turnamen & Kategori</th><th className="p-3">Babak</th><th className="p-3">Lawan</th><th className="p-3">Skor</th><th className="p-3">Hasil</th><th className="p-3">Aksi</th></tr></thead><tbody>{results.map((row) => <tr key={row.id} className="border-b"><td className="p-3">{row.match_date}</td><td className="p-3">{row.event_name}<br/><span className="text-xs text-muted-foreground">{row.category_name ?? "-"}</span></td><td className="p-3">{row.stage_round ?? "-"}</td><td className="p-3">{row.opponent_name}</td><td className="p-3 font-semibold">{row.score_for} : {row.score_against}{row.penalty_shootout ? " (adu penalti)" : ""}</td><td className="p-3">{getMatchOutcome(row.score_for,row.score_against) === "WIN" ? "Menang" : getMatchOutcome(row.score_for,row.score_against) === "DRAW" ? "Seri" : "Kalah"}</td><td className="p-3"><Button size="sm" variant="outline" asChild><a href={`/events/${row.event_id}/matches/${row.id}/result`}>Lihat Detail</a></Button></td></tr>)}</tbody></table></div></>}
      </section>
    </div>
  );
}
