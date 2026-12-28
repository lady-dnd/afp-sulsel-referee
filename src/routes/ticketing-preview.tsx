import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Check, CircleDollarSign, QrCode, Ticket, Users } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useNavigate } from "@/lib/navigation";

const plannedFeatures = [
  {
    icon: Ticket,
    title: "Kategori Tiket",
    description: "Atur jenis tiket, kuota, harga, dan jadwal penjualan untuk setiap turnamen.",
  },
  {
    icon: CircleDollarSign,
    title: "Pembayaran & E-Ticket QR",
    description: "Pantau pembayaran serta terbitkan tiket digital dengan QR unik untuk peserta.",
  },
  {
    icon: QrCode,
    title: "Gate Check-In",
    description: "Validasi kehadiran peserta melalui pemindaian QR di pintu masuk venue.",
  },
  {
    icon: Users,
    title: "Laporan Penjualan",
    description: "Lihat rekap penjualan, pendapatan, tiket terpakai, dan sisa kuota secara ringkas.",
  },
];

function TicketingPreview() {
  const navigate = useNavigate();

  return (
    <AppLayout title="Tiketing">
      <main className="mx-auto max-w-5xl space-y-5 p-4 pb-10 sm:p-6">
        <Button variant="outline" onClick={() => navigate(-1)} className="min-h-11">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Kembali
        </Button>

        <Card>
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-xl">
                  <Ticket className="h-5 w-5 text-primary" />
                  Tiketing &amp; Gate Check-In
                </CardTitle>
                <p className="mt-2 text-sm text-muted-foreground">
                  Pratinjau modul penjualan tiket dan kontrol akses peserta turnamen.
                </p>
              </div>
              <Badge variant="secondary">Dalam Pengembangan</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              {plannedFeatures.map((feature) => {
                const Icon = feature.icon;
                return (
                  <Card key={feature.title} className="border-border/80">
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10">
                          <Icon className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="font-semibold">{feature.title}</p>
                          <p className="mt-1 text-sm text-muted-foreground">{feature.description}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              Modul ini masih disiapkan. Belum ada pembelian tiket, pemrosesan pembayaran, atau pemindaian gate yang aktif.
            </div>
          </CardContent>
        </Card>
      </main>
    </AppLayout>
  );
}

export const Route = createFileRoute("/ticketing-preview")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Tiketing - AFP Sulsel" },
      { name: "description", content: "Pratinjau fitur tiketing dan gate check-in turnamen." },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["panitia", "admin_provinsi", "admin_kab_kota"]} requireProfileComplete>
      <TicketingPreview />
    </ProtectedRoute>
  ),
});
