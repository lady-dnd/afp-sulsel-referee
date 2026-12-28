import { useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  usePendingMatchLineupChanges,
  useReviewMatchLineupChange,
  type PendingMatchLineupChange,
} from "@/hooks/useMatchLineupChangeApproval";

function localDateTime(value: string) {
  return new Date(value).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function MatchLineupChangeApprovals({ matchId }: { matchId: string }) {
  const requests = usePendingMatchLineupChanges(matchId, true);
  const review = useReviewMatchLineupChange(matchId);
  const [rejectTarget, setRejectTarget] = useState<PendingMatchLineupChange | null>(null);
  const [reviewNote, setReviewNote] = useState("");

  const decide = (requestId: string, decision: "APPROVE" | "REJECT", note = "") => {
    review.mutate(
      { requestId, decision, note },
      {
        onSuccess: () => {
          toast.success(
            decision === "APPROVE"
              ? "Perubahan DSP disetujui dan diterapkan"
              : "Permintaan perubahan DSP ditolak",
          );
          setRejectTarget(null);
          setReviewNote("");
        },
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Keputusan DSP gagal disimpan"),
      },
    );
  };

  return (
    <section className="space-y-3" aria-labelledby="match-lineup-approval-heading">
      <header>
        <h2 id="match-lineup-approval-heading" className="font-semibold">
          Persetujuan perubahan DSP
        </h2>
        <p className="text-sm text-muted-foreground">
          Perubahan yang diajukan setelah batas T-30 harus ditinjau sebelum kick-off.
        </p>
      </header>
      {requests.isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat permintaan DSP...
        </p>
      ) : requests.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Antrean persetujuan DSP tidak dapat dimuat.
        </p>
      ) : requests.data?.length ? (
        <div className="space-y-3">
          {requests.data.map((request) => (
            <Card key={request.id}>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-medium">{request.team_name}</h3>
                    <p className="text-xs text-muted-foreground">
                      Diajukan {request.requested_by_name ?? "Manajer tim"} ·{" "}
                      {localDateTime(request.requested_at)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={review.isPending}
                      onClick={() => decide(request.id, "APPROVE")}
                    >
                      {review.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="mr-2 h-4 w-4" />
                      )}
                      Setujui &amp; terapkan
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={review.isPending}
                      onClick={() => setRejectTarget(request)}
                    >
                      <X className="mr-2 h-4 w-4" />
                      Tolak
                    </Button>
                  </div>
                </div>
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="bg-muted text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">No.</th>
                        <th className="px-3 py-2">Pemain</th>
                        <th className="px-3 py-2">Peran</th>
                        <th className="px-3 py-2">Posisi</th>
                        <th className="px-3 py-2">Kapten</th>
                      </tr>
                    </thead>
                    <tbody>
                      {request.players.map((player) => (
                        <tr
                          key={`${player.jersey_number}-${player.player_name}`}
                          className="border-t"
                        >
                          <td className="px-3 py-2">#{player.jersey_number}</td>
                          <td className="px-3 py-2">{player.player_name}</td>
                          <td className="px-3 py-2">
                            {player.lineup_role === "STARTER" ? "Starter" : "Cadangan"}
                          </td>
                          <td className="px-3 py-2">{player.position}</td>
                          <td className="px-3 py-2">{player.is_captain ? "Ya" : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <p className="rounded-md border px-3 py-4 text-sm text-muted-foreground">
          Tidak ada permintaan perubahan DSP yang menunggu.
        </p>
      )}

      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRejectTarget(null);
            setReviewNote("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak perubahan DSP</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {rejectTarget?.team_name} · {rejectTarget?.requested_by_name ?? "Manajer tim"}
            </p>
            <Label htmlFor="dsp-rejection-note">Alasan penolakan</Label>
            <Textarea
              id="dsp-rejection-note"
              maxLength={500}
              value={reviewNote}
              onChange={(event) => setReviewNote(event.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!rejectTarget || review.isPending}
              onClick={() => rejectTarget && decide(rejectTarget.id, "REJECT", reviewNote.trim())}
            >
              Tolak permintaan
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
