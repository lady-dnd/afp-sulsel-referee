import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function ObserverDashboard() {
  return (
    <AppLayout>
      <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div><h1 className="text-2xl font-bold">Dashboard Pemantau</h1><p className="mt-1 text-sm text-muted-foreground">Pemantauan teknis, bakat, pengawasan pertandingan, dan laporan resmi.</p></div>
        <Card>
          <CardHeader><CardTitle>Agenda & Laga</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">Data penugasan belum tersedia pada dashboard ini.</p>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border p-3"><dt className="text-xs text-muted-foreground">Ringkasan penugasan event</dt><dd className="mt-1 text-sm font-medium">Belum dapat ditampilkan</dd></div>
              <div className="rounded-md border p-3"><dt className="text-xs text-muted-foreground">Kesiapan laporan</dt><dd className="mt-1 text-sm font-medium">Belum dapat dinilai tanpa data penugasan</dd></div>
            </dl>
          </CardContent>
        </Card>
      </main>
    </AppLayout>
  );
}

export const Route = createFileRoute("/observer-dashboard")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Dashboard Pemantau - AFP Sulsel" },
    { name: "description", content: "Portal pemantauan teknis, bakat, dan pengawasan pertandingan AFP Sulsel." },
    { property: "og:title", content: "Dashboard Pemantau - AFP Sulsel" },
    { property: "og:description", content: "Kelola penugasan, observasi pemain, dan laporan pertandingan." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ]}),
  component: () => <ProtectedRoute requireRole="pemantau" requireProfileComplete><ObserverDashboard /></ProtectedRoute>,
});
