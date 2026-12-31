import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useVerifiedClubs, useVerifiedSchools } from "@/hooks/useOrganizations";
import { useAffiliationRequests, useCreateAffiliationRequest, useRespondAffiliationRequest } from "@/hooks/useAffiliationRequests";
import { useProfile } from "@/hooks/useProfile";
import { toast } from "sonner";

function CoachDashboard() {
  const { kabupatenKotaId } = useAuth();
  const profile = useProfile();
  const clubs = useVerifiedClubs(kabupatenKotaId || undefined);
  const schools = useVerifiedSchools(kabupatenKotaId || undefined);
  const requests = useAffiliationRequests();
  const createRequest = useCreateAffiliationRequest();
  const respondRequest = useRespondAffiliationRequest();
  const [organizationType, setOrganizationType] = useState<"club" | "school">("club");
  const [organizationId, setOrganizationId] = useState("");
  const [note, setNote] = useState("");

  const organizations = organizationType === "club" ? clubs.data ?? [] : schools.data ?? [];
  const coachLicense = profile.data?.license_level || "Belum diatur";

  const submitRequest = async () => {
    if (!organizationId) return toast.error("Pilih klub atau sekolah terverifikasi.");
    try {
      await createRequest.mutateAsync({ subjectType: "coach", organizationType, organizationId, note });
      toast.success("Permintaan afiliasi dikirim.");
      setNote("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Permintaan afiliasi gagal dikirim.");
    }
  };

  return (
    <AppLayout>
      <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div><h1 className="text-2xl font-bold">Dashboard Pelatih</h1><p className="mt-1 text-sm text-muted-foreground">Afiliasi organisasi, lisensi, skuad, jadwal, dan hasil laga.</p></div>

        <Card>
          <CardHeader><CardTitle>Afiliasi Aktif & Lisensi</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border p-3 text-sm"><span className="text-muted-foreground">Lisensi kepelatihan:</span> <span className="ml-1 font-medium">{coachLicense}</span></div>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="space-y-2"><Label>Jenis organisasi</Label><Select value={organizationType} onValueChange={(value) => { setOrganizationType(value as "club" | "school"); setOrganizationId(""); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="club">Klub</SelectItem><SelectItem value="school">Sekolah</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label>{organizationType === "club" ? "Klub" : "Sekolah"}</Label><Select value={organizationId} onValueChange={setOrganizationId}><SelectTrigger><SelectValue placeholder="Pilih organisasi terverifikasi" /></SelectTrigger><SelectContent>{organizations.map((organization) => <SelectItem key={organization.id} value={organization.id}>{organization.name}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label>Catatan</Label><Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Opsional" className="min-h-10" /></div>
            </div>
            <Button onClick={() => void submitRequest()} disabled={createRequest.isPending}>Ajukan Afiliasi</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Permintaan & Undangan</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {requests.isLoading && <p className="text-sm text-muted-foreground">Memuat data afiliasi...</p>}
            {!requests.isLoading && (requests.data?.length ?? 0) === 0 && <p className="text-sm text-muted-foreground">Belum ada permintaan atau undangan afiliasi.</p>}
            {requests.data?.map((request) => (
              <div key={request.id} className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="font-medium">Afiliasi {request.organization_type === "club" ? "klub" : "sekolah"}</p><p className="text-xs text-muted-foreground">Status: {request.status} · Dari: {request.initiated_by === "subject" ? "Pelatih" : "Organisasi"}</p></div>
                {request.status === "pending" && request.initiated_by === "organization" && (
                  <div className="flex gap-2"><Button size="sm" onClick={() => void respondRequest.mutateAsync({ requestId: request.id, decision: "accepted" }).catch((error) => toast.error(error.message))}>Terima</Button><Button size="sm" variant="outline" onClick={() => void respondRequest.mutateAsync({ requestId: request.id, decision: "rejected" }).catch((error) => toast.error(error.message))}>Tolak</Button></div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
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
