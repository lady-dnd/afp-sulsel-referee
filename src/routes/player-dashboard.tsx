import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function PlayerDashboard() {
  return (
    <AppLayout>
      <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div>
          <h1 className="text-2xl font-bold">Dashboard Pemain</h1>
          <p className="mt-1 text-sm text-muted-foreground">Portal pemain, afiliasi, jadwal, dan karier.</p>
        </div>
        <Card><CardHeader><CardTitle>Klub Aktif</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">Belum ada klub aktif. Penautan 2 arah akan aktif pada Slice 2.</CardContent></Card>
        <Card><CardHeader><CardTitle>Sekolah Aktif</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">Belum ada sekolah aktif. Penautan 2 arah akan aktif pada Slice 2.</CardContent></Card>
      </main>
    </AppLayout>
  );
}

export const Route = createFileRoute("/player-dashboard")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Dashboard Pemain - AFP Sulsel" },
    { name: "description", content: "Portal pemain, afiliasi klub dan sekolah, jadwal, serta karier futsal." },
    { property: "og:title", content: "Dashboard Pemain - AFP Sulsel" },
    { property: "og:description", content: "Kelola status keanggotaan dan aktivitas pemain futsal." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ]}),
  component: () => <ProtectedRoute requireRole="pemain" requireProfileComplete><PlayerDashboard /></ProtectedRoute>,
});
