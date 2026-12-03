import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@/lib/navigation";
import { Building2, CalendarDays, CheckCircle2, Clock3, Phone, Send, Sparkles, LayoutDashboard, Trophy } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type SubmittedEvent = {
  id: string;
  status: string;
  start_date: string | null;
  end_date: string | null;
  applicant_organization: string | null;
  applicant_phone: string | null;
};

export function PanitiaProfileView() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [organization, setOrganization] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const {
    data: events = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["profile-submitted-events", user?.id],
    queryFn: async (): Promise<SubmittedEvent[]> => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("events")
        .select("id, status, start_date, end_date, applicant_organization, applicant_phone")
        .eq("created_by", user.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as SubmittedEvent[];
    },
    enabled: Boolean(user?.id),
  });
  const latestEvent = events[0];
  useEffect(() => {
    setOrganization(latestEvent?.applicant_organization ?? "");
    setContactPhone(latestEvent?.applicant_phone ?? "");
  }, [latestEvent?.id, latestEvent?.applicant_organization, latestEvent?.applicant_phone]);
  const updateApplicant = useMutation({
    mutationFn: async () => {
      if (!user || !latestEvent) throw new Error("Belum ada pengajuan event untuk diperbarui.");
      const { error } = await supabase
        .from("events")
        .update({
          applicant_organization: organization.trim() || null,
          applicant_phone: contactPhone.trim() || null,
        })
        .eq("id", latestEvent.id)
        .eq("created_by", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["profile-submitted-events", user?.id] });
      toast.success("Data penyelenggara berhasil diperbarui.");
    },
    onError: () => toast.error("Data penyelenggara gagal diperbarui."),
  });
  const counts = events.reduce<Record<string, number>>((result, event) => {
    let status = event.status.toUpperCase();
    const today = new Date().toISOString().slice(0, 10);
    if (
      status === "DISETUJUI" &&
      event.start_date &&
      event.end_date &&
      event.start_date <= today &&
      event.end_date >= today
    ) {
      status = "BERLANGSUNG";
    }
    result[status] = (result[status] ?? 0) + 1;
    return result;
  }, {});

  return (
    <div className="space-y-5">
      <Card className="border-primary/20 bg-primary/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Trophy className="h-5 w-5 text-primary" />Pusat Kendali Turnamen</CardTitle>
          <CardDescription>Hub operasional untuk setiap turnamen yang Anda kelola.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {["Kategori & Kuota", "Screening Pemain", "Studio Undian", "Jadwal & Match Sheet", "Klasemen & Disiplin Kartu", "E-Sertifikat"].map((module) => (
              <div key={module} className="rounded-md border border-border bg-card p-3 text-sm font-medium">{module}</div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link to="/organizer-dashboard"><LayoutDashboard className="mr-2 h-4 w-4" />Dashboard Penyelenggara</Link></Button>
            <Button variant="outline" asChild><Link to="/tournament-control-center"><Trophy className="mr-2 h-4 w-4" />Pusat Kendali</Link></Button>
            <Button variant="outline" asChild><Link to="/events/submit"><Send className="mr-2 h-4 w-4" />Ajukan Turnamen Baru</Link></Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Data penyelenggara</CardTitle>
          <CardDescription>
            Nama instansi dan kontak PIC pada pengajuan event terbaru.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {latestEvent ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="organizer-name">Instansi/komunitas</Label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="organizer-name"
                      className="pl-9"
                      value={organization}
                      onChange={(event) => setOrganization(event.target.value)}
                      maxLength={160}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="organizer-phone">WhatsApp PIC event</Label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="organizer-phone"
                      className="pl-9"
                      value={contactPhone}
                      onChange={(event) => setContactPhone(event.target.value)}
                      maxLength={24}
                      inputMode="tel"
                    />
                  </div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Perubahan berlaku untuk pengajuan event terbaru milik akun ini.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => updateApplicant.mutate()}
                disabled={updateApplicant.isPending}
              >
                Simpan data penyelenggara
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Belum ada pengajuan event. Data organisasi dan PIC dapat diisi saat mengajukan event
              baru.
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Riwayat pengajuan</CardTitle>
          <CardDescription>Event yang diajukan menggunakan akun ini.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : isError ? (
            <p className="text-sm text-destructive" role="alert">
              Riwayat event gagal dimuat.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Diajukan", counts.DIAJUKAN ?? 0, Clock3],
                ["Disetujui", counts.DISETUJUI ?? 0, CheckCircle2],
                ["Berlangsung", counts.BERLANGSUNG ?? 0, Sparkles],
                ["Selesai", counts.SELESAI ?? 0, CalendarDays],
              ].map(([label, count, Icon]) => {
                const StatusIcon = Icon as typeof Clock3;
                return (
                  <div key={label as string} className="rounded-md border border-border p-4">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <StatusIcon className="h-4 w-4 text-primary" />
                      {label as string}
                    </div>
                    <p className="mt-2 text-2xl font-semibold">{count as number}</p>
                  </div>
                );
              })}
              <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
                Total pengajuan: {events.length}
              </p>
            </div>
          )}
          <Button className="mt-4" asChild>
            <Link to="/events/submit">
              <Send className="mr-2 h-4 w-4" />
              Ajukan Event Baru
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
