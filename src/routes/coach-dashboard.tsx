import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function CoachDashboard() {
  return (
    <AppLayout>
      <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div><h1 className="text-2xl font-bold">Dashboard Pelatih</h1><p className="mt-1 text-sm text-muted-foreground">Afiliasi organisasi, lisensi, skuad, jadwal, dan hasil laga.</p></div>
        <Card><CardHeader><CardTitle>Afiliasi Aktif</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">Belum ada klub atau sekolah terverifikasi. Penautan organisasi aktif pada Slice 3.</CardContent></Card>
      </main>
    </AppLayout>
  );
}

export const Route = createFileRoute("/coach-dashboard")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Dashboard Pelatih - AFP Sulsel" },
    { name: "description", content: "Portal pelatih futsal, lisensi, skuad, jadwal, dan hasil laga." },
    { property: "og:title", content: "Dashboard Pelatih - AFP Sulsel" },
    { property: "og:description", content: "Kelola afiliasi dan aktivitas pelatih futsal." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ]}),
  component: () => <ProtectedRoute requireRole="pelatih" requireProfileComplete><CoachDashboard /></ProtectedRoute>,
});
