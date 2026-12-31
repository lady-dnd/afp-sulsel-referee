import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  BadgeCheck,
  ExternalLink,
  GraduationCap,
  IdCard,
  LoaderCircle,
  QrCode,
  UsersRound,
} from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { PlayerCardDigital } from "@/components/player/PlayerCardDigital";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useMyManagedEntities } from "@/hooks/useOrganizations";
import { useOrganizationSquad } from "@/hooks/useOrganizationSquad";
import { usePublicPlayerPassport } from "@/hooks/usePlayers";

function PlayerIdCardsPage() {
  const { role } = useAuth();
  const entityType = role === "official_sekolah" ? "school" : role === "manajer_klub" ? "club" : undefined;
  const managedEntities = useMyManagedEntities();
  const entities = (managedEntities.data ?? []).filter(
    (entity) => entity.entity_type === entityType && entity.is_verified,
  );
  const [selectedEntityId, setSelectedEntityId] = useState("");
  const selectedEntity = entities.find((entity) => entity.entity_id === selectedEntityId) ?? entities[0];
  const squad = useOrganizationSquad(entityType, selectedEntity?.entity_id);
  const [selectedPlayerId, setSelectedPlayerId] = useState("");
  const selectedPlayer = squad.data?.find((player) => player.id === selectedPlayerId) ?? squad.data?.[0];
  const passport = usePublicPlayerPassport(selectedPlayer?.barcode_value ?? "");
  const EntityIcon = entityType === "school" ? GraduationCap : UsersRound;

  useEffect(() => {
    if (selectedPlayerId && squad.data?.some((player) => player.id === selectedPlayerId)) return;
    setSelectedPlayerId(squad.data?.[0]?.id ?? "");
  }, [selectedPlayerId, squad.data]);

  return (
    <AppLayout title="ID Card Pemain">
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 lg:py-7 print:max-w-none print:p-0">
        <header className="flex items-start gap-3 print:hidden">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <IdCard className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">ID Card Pemain</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Kartu digital hanya tersedia untuk pemain yang sudah terverifikasi.
            </p>
          </div>
        </header>

        {managedEntities.isLoading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground print:hidden">
            <LoaderCircle className="h-4 w-4 animate-spin" /> Memuat organisasi...
          </div>
        ) : managedEntities.isError ? (
          <p className="py-8 text-sm text-destructive print:hidden" role="alert">
            Data organisasi tidak dapat dimuat. Coba muat ulang halaman.
          </p>
        ) : entities.length === 0 ? (
          <div className="border-y border-border py-8 text-center print:hidden">
            <EntityIcon className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-3 font-medium">Belum ada organisasi terverifikasi</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Kartu pemain muncul setelah organisasi dan identitas pemain disahkan.
            </p>
          </div>
        ) : (
          <>
            <section className="grid gap-5 md:grid-cols-[minmax(220px,280px)_minmax(0,1fr)] print:block">
              <div className="space-y-4 print:hidden">
                {entities.length > 1 && (
                  <label className="block space-y-2">
                    <span className="text-sm font-medium">Organisasi</span>
                    <select
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={selectedEntity?.entity_id ?? ""}
                      onChange={(event) => setSelectedEntityId(event.target.value)}
                    >
                      {entities.map((entity) => (
                        <option key={entity.entity_id} value={entity.entity_id}>
                          {entity.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">Pemain terverifikasi</h2>
                    <Badge variant="secondary">{squad.data?.length ?? 0}</Badge>
                  </div>
                  <Card>
                    <CardContent className="max-h-[min(60vh,560px)] overflow-y-auto p-1">
                      {squad.isLoading ? (
                        <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                          <LoaderCircle className="h-4 w-4 animate-spin" /> Memuat pemain...
                        </div>
                      ) : squad.isError ? (
                        <p className="p-4 text-sm text-destructive" role="alert">
                          Skuad tidak dapat dimuat. Periksa akses organisasi lalu coba lagi.
                        </p>
                      ) : squad.data?.length ? (
                        <div className="divide-y divide-border">
                          {squad.data.map((player) => (
                            <button
                              key={player.id}
                              type="button"
                              aria-pressed={selectedPlayer?.id === player.id}
                              onClick={() => setSelectedPlayerId(player.id)}
                              className={`flex min-h-14 w-full items-center gap-3 rounded-sm px-3 py-2 text-left transition-colors ${
                                selectedPlayer?.id === player.id
                                  ? "bg-primary/10 text-foreground"
                                  : "hover:bg-muted"
                              }`}
                            >
                              <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">{player.full_name}</span>
                                <span className="block truncate font-mono text-xs text-muted-foreground">
                                  {player.player_id_number}
                                </span>
                              </span>
                              <QrCode className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="p-6 text-center">
                          <UsersRound className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden="true" />
                          <p className="mt-2 text-sm font-medium">Belum ada pemain terverifikasi</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Pemain akan tampil di sini setelah lolos pemeriksaan identitas.
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>

              <section className="min-w-0 space-y-3" aria-label="Kartu pemain terpilih">
                {selectedPlayer && passport.isLoading ? (
                  <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground print:hidden">
                    <LoaderCircle className="h-4 w-4 animate-spin" /> Menyiapkan kartu digital...
                  </div>
                ) : selectedPlayer && passport.data ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                      <div>
                        <h2 className="font-semibold">{selectedPlayer.full_name}</h2>
                        <p className="text-sm text-muted-foreground">{selectedEntity?.name}</p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={`/players/verify/${encodeURIComponent(selectedPlayer.barcode_value)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                          Verifikasi publik
                        </a>
                      </Button>
                    </div>
                    <PlayerCardDigital passport={passport.data} organizationName={selectedEntity?.name} />
                  </>
                ) : selectedPlayer && (passport.isError || !passport.isLoading) ? (
                  <p className="py-8 text-center text-sm text-destructive print:hidden" role="alert">
                    Paspor publik tidak tersedia untuk pemain ini. Pastikan status verifikasinya masih aktif.
                  </p>
                ) : null}
              </section>
            </section>
          </>
        )}
      </main>
    </AppLayout>
  );
}

export const Route = createFileRoute("/players/id-card")({
  ssr: false,
  head: () => ({ meta: [{ title: "ID Card Pemain - AFP Sulsel" }] }),
  component: () => (
    <ProtectedRoute requireRole={["manajer_klub", "official_sekolah"]} requireProfileComplete>
      <PlayerIdCardsPage />
    </ProtectedRoute>
  ),
});