import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useOrganizationMatchDetail } from "@/hooks/useOrganizationMatches";

function ResultPage() {
  const { id: eventId, matchId } = Route.useParams();
  const detail = useOrganizationMatchDetail(matchId);
  const data = detail.data as { match?: Record<string, unknown>; event?: { name?: string }; teams?: { team_a?: string; team_b?: string }; lineups?: { team_a?: unknown[]; team_b?: unknown[] }; incidents?: unknown[]; referee?: string } | undefined;
  if (detail.isLoading) return <AppLayout title="Detail Pertandingan"><div className="flex min-h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div></AppLayout>;
  if (detail.isError || !data) return <AppLayout title="Detail Pertandingan"><Card className="m-6"><CardContent className="p-5 text-sm text-destructive">Detail laga tidak dapat dimuat atau Anda tidak berwenang melihatnya.</CardContent></Card></AppLayout>;
  const match = data.match ?? {};
  return <AppLayout title="Detail Pertandingan"><div className="mx-auto max-w-5xl space-y-4 p-4 pb-10 sm:p-6"><Button variant="ghost" size="sm" asChild><a href={`/events/${eventId}/standings?tab=schedule`}><ArrowLeft className="mr-2 h-4 w-4" />Kembali</a></Button>
    <Card><CardContent className="p-5"><p className="text-sm text-muted-foreground">{data.event?.name} · {String(match.stage_round ?? "Pertandingan")}</p><div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center"><p className="font-semibold">{data.teams?.team_a}</p><p className="text-2xl font-bold">{String(match.score_a)} : {String(match.score_b)}<br/><span className="text-xs font-normal text-muted-foreground">Babak 1 {String(match.first_half_a)} : {String(match.first_half_b)}</span></p><p className="font-semibold">{data.teams?.team_b}</p></div>{Boolean(match.penalty_shootout) && <p className="mt-2 text-center text-xs text-muted-foreground">Termasuk adu penalti</p>}<p className="mt-3 text-center text-sm">Wasit: {data.referee}</p></CardContent></Card>
    <div className="grid gap-4 md:grid-cols-2">{([["team_a", data.teams?.team_a, data.lineups?.team_a], ["team_b", data.teams?.team_b, data.lineups?.team_b]] as const).map(([key,name,lineup]) => <Card key={key}><CardContent className="p-4"><h2 className="mb-3 font-semibold">{name}</h2>{(lineup ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Susunan belum tersedia.</p> : <div className="divide-y">{(lineup ?? []).map((row: unknown, index) => { const player = row as { jersey_number?: number; player_name?: string; lineup_role?: string; position?: string; is_captain?: boolean }; return <div key={index} className="flex justify-between gap-2 py-2 text-sm"><span>#{player.jersey_number} {player.player_name}{player.is_captain ? " (C)" : ""}</span><span className="text-muted-foreground">{player.position} · {player.lineup_role === "STARTER" ? "Starter" : "Cadangan"}</span></div>; })}</div>}</CardContent></Card>)}</div>
  </div></AppLayout>;
}

export const Route = createFileRoute("/events/$id/matches/$matchId_/result")({ ssr: false, head: () => createContentRouteHead("Hasil Pertandingan - AFP Sulsel", "Tinjau hasil dan catatan resmi pertandingan futsal."), component: () => <ProtectedRoute requireRole={["manajer_klub", "official_sekolah"]}><ResultPage /></ProtectedRoute> });
