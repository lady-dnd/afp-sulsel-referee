import { createFileRoute } from "@tanstack/react-router";
import { UsersRound } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { KeabsahanVerificationTable } from "@/components/player/KeabsahanVerificationTable";
import { PlayerRegistrationForm } from "@/components/player/PlayerRegistrationForm";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";

function PlayersPage() {
  const { role } = useAuth();
  const { schoolId, clubId } = Route.useSearch();
  const canVerify = role === "admin_provinsi" || role === "admin_kab_kota";
  const organizationManager = role === "manajer_klub" || role === "official_sekolah";

  return (
    <AppLayout title="Pemain Futsal">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 lg:py-7">
        <header className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <UsersRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Identitas & Keabsahan Pemain</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Kelola pendaftaran, dokumen, dan paspor digital pemain grassroots.
            </p>
          </div>
        </header>
        {organizationManager ? (
          <PlayerRegistrationForm prefill={{ schoolId, clubId }} />
        ) : canVerify ? (
          <Tabs defaultValue="review" className="space-y-4">
            <TabsList className="grid h-auto w-full max-w-md grid-cols-2">
              <TabsTrigger value="review">Verifikasi</TabsTrigger>
              <TabsTrigger value="register">Daftarkan pemain</TabsTrigger>
            </TabsList>
            <TabsContent value="review">
              <KeabsahanVerificationTable />
            </TabsContent>
            <TabsContent value="register">
              <PlayerRegistrationForm prefill={{ schoolId, clubId }} />
            </TabsContent>
          </Tabs>
        ) : (
          <PlayerRegistrationForm />
        )}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/players/")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    schoolId: typeof search.schoolId === "string" ? search.schoolId : undefined,
    clubId: typeof search.clubId === "string" ? search.clubId : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Pemain Futsal - AFP Sulsel" },
      {
        name: "description",
        content: "Daftarkan pemain dan kelola verifikasi identitas AFP Sulsel.",
      },
      { property: "og:title", content: "Pemain Futsal - AFP Sulsel" },
      { property: "og:description", content: "Pendaftaran dan verifikasi pemain grassroots." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: () => (
    <ProtectedRoute
      requireRole={["admin_provinsi", "admin_kab_kota", "panitia", "manajer_klub", "official_sekolah"]}
      requireProfileComplete
    >
      <PlayersPage />
    </ProtectedRoute>
  ),
});
