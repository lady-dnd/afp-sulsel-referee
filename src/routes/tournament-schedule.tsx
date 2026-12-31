import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EventMatchesTab } from "@/components/events/EventMatchesTab";
import { useAuth } from "@/contexts/AuthContext";
import { useEvents } from "@/hooks/useEvents";
import { useSearchParams } from "@/lib/navigation";

function TournamentSchedulePage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: events = [], isLoading } = useEvents();
  const myEvents = events.filter((event) =>
    event.organizer_user_id === user?.id || event.created_by === user?.id
  );
  const requestedEventId = searchParams.get("eventId") || "";
  const selectedEvent = myEvents.find((event) => event.id === requestedEventId)
    ?? myEvents.find((event) => event.status === "DISETUJUI")
    ?? myEvents[0];

  const selectEvent = (eventId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("eventId", eventId);
    setSearchParams(next, { replace: true });
  };

  return (
    <AppLayout title="Jadwal & Lembar Laga" eyebrow="Operasional pertandingan" description="Kelola jadwal, wasit, dan lembar pertandingan.">
      <div className="mx-auto max-w-6xl space-y-5 p-4 pb-10 sm:p-6">
        <Card>
          <CardHeader><CardTitle>Pilih Turnamen</CardTitle></CardHeader>
          <CardContent>
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Memuat turnamen...</p>
            ) : myEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada turnamen yang dikelola akun ini.</p>
            ) : (
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={selectedEvent?.id || ""}
                onChange={(event) => selectEvent(event.target.value)}
              >
                {myEvents.map((event) => (
                  <option key={event.id} value={event.id}>{event.name}</option>
                ))}
              </select>
            )}
          </CardContent>
        </Card>

        {selectedEvent && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle>Jadwal &amp; Lembar Laga</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">{selectedEvent.name}</p>
                </div>
                <Badge variant={selectedEvent.status === "DISETUJUI" ? "default" : "secondary"}>
                  {selectedEvent.status === "DISETUJUI" ? "Turnamen Aktif" : selectedEvent.status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <EventMatchesTab
                eventId={selectedEvent.id}
                eventDate={selectedEvent.start_date}
                canManageSchedule
                canAssignOfficials
              />
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/tournament-schedule")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Jadwal & Lembar Laga - AFP Sulsel" },
    { name: "description", content: "Kelola jadwal kickoff, lapangan, perangkat, dan lembar laga turnamen." },
  ] }),
  component: () => (
    <ProtectedRoute requireRole="panitia" requireProfileComplete>
      <TournamentSchedulePage />
    </ProtectedRoute>
  ),
});
