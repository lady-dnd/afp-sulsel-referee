import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useCreateAffiliationInvitation, useAffiliationRequests, useRespondAffiliationRequest } from "@/hooks/useAffiliationRequests";
import { toast } from "sonner";

interface AffiliationInvitationPanelProps {
  entityType: "club" | "school";
  entityId: string;
}

export function AffiliationInvitationPanel({ entityType, entityId }: AffiliationInvitationPanelProps) {
  const [subjectType, setSubjectType] = useState<"player" | "coach">("player");
  const [subjectUserId, setSubjectUserId] = useState("");
  const [note, setNote] = useState("");
  const createInvitation = useCreateAffiliationInvitation();
  const respondRequest = useRespondAffiliationRequest();
  const requests = useAffiliationRequests();

  const subjects = useQuery({
    queryKey: ["affiliation-subjects", subjectType],
    queryFn: async () => {
      const requestedRole = subjectType === "player" ? "pemain" : "pelatih";
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, requested_role, registration_status")
        .eq("requested_role", requestedRole)
        .eq("registration_status", "approved")
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const submitInvitation = async () => {
    if (!subjectUserId) return toast.error("Pilih pelatih atau pemain yang akan diundang.");
    try {
      await createInvitation.mutateAsync({
        subjectType,
        subjectUserId,
        organizationType: entityType,
        organizationId: entityId,
        note,
      });
      toast.success("Undangan afiliasi dikirim.");
      setNote("");
      setSubjectUserId("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Undangan afiliasi gagal dikirim.");
    }
  };

  const relevantRequests = requests.data?.filter((request) =>
    request.organization_type === entityType
      && (entityType === "club" ? request.club_id === entityId : request.school_id === entityId)
  ) ?? [];

  return (
    <Card>
      <CardHeader><CardTitle>Undang Pelatih atau Pemain</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="space-y-2">
            <Label>Jenis akun</Label>
            <Select value={subjectType} onValueChange={(value) => { setSubjectType(value as "player" | "coach"); setSubjectUserId(""); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="player">Pemain</SelectItem><SelectItem value="coach">Pelatih</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Akun terverifikasi</Label>
            <Select value={subjectUserId} onValueChange={setSubjectUserId}>
              <SelectTrigger><SelectValue placeholder="Pilih akun" /></SelectTrigger>
              <SelectContent>{subjects.data?.map((subject) => <SelectItem key={subject.id} value={subject.id}>{subject.full_name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Catatan undangan</Label>
            <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Opsional" />
          </div>
        </div>
        <Button onClick={() => void submitInvitation()} disabled={createInvitation.isPending}>Kirim Undangan</Button>

        {relevantRequests.length > 0 && (
          <div className="space-y-2 border-t pt-4">
            {relevantRequests.map((request) => (
              <div key={request.id} className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="font-medium">Permintaan {request.subject_type === "player" ? "pemain" : "pelatih"}</p><p className="text-xs text-muted-foreground">Status: {request.status} · {request.initiated_by === "subject" ? "Diajukan akun" : "Diundang organisasi"}</p></div>
                {request.status === "pending" && request.initiated_by === "subject" && (
                  <div className="flex gap-2"><Button size="sm" onClick={() => void respondRequest.mutateAsync({ requestId: request.id, decision: "accepted" }).catch((error) => toast.error(error.message))}>Terima</Button><Button size="sm" variant="outline" onClick={() => void respondRequest.mutateAsync({ requestId: request.id, decision: "rejected" }).catch((error) => toast.error(error.message))}>Tolak</Button></div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
