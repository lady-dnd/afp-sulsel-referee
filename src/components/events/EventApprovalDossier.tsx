import { useState } from "react";
import { format, differenceInCalendarDays } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { CalendarDays, MapPin, Building2, Mail, MessageCircle, ExternalLink, UserRound, FileText, ShieldCheck, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSearchEventOrganizers, useUpdateEvent } from "@/hooks/useEvents";
import type { Event, EventApplicantContact, EventApproval } from "@/hooks/useEvents";
import { useAddRegionalAdvisoryNote, type IssuedDocument } from "@/hooks/useEventApprovalActions";
import type { EventCategory } from "@/hooks/useEventCategories";
import type { BookedDateRange } from "@/lib/eventBooking";
import { findRangeConflict } from "@/lib/eventBooking";
import type { AppRole } from "@/repositories/auth/auth-types";
import { checkRecommendationDrift } from "@/lib/eventRecommendationDrift";
import { canReissueRecommendation } from "@/lib/eventPermissions";
import { calculateEffectiveCardFine } from "@/lib/cardFine";
import { supabase } from "@/integrations/supabase/client";

interface EventApprovalDossierProps {
  event: Event;
  contact: EventApplicantContact | null;
  categories: EventCategory[] | undefined;
  approvals: EventApproval[] | undefined;
  bookedRanges: BookedDateRange[];
  kabupatenKotaList: { id: string; name: string }[] | undefined;
  onApproveClick: () => void;
  onRejectClick: () => void;
  isApproving: boolean;
  isRejecting: boolean;
  canApprove: boolean;
  canReject: boolean;
  role: AppRole | null;
  authorityWarning?: string | null;
  recommendationDocument?: IssuedDocument | null;
  onReissueClick?: () => void;
  isReissuing?: boolean;
  canAddRegionalAdvisory?: boolean;
  canManageOrganizer?: boolean;
}

function formatRupiah(value: number | null | undefined): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value ?? 0);
}

function ScopeBadge({ scope }: { scope: Event["tournament_scope"] }) {
  if (scope === "PROVINSI") return <Badge className="border-primary/30 bg-primary/10 text-primary">Tingkat Provinsi Se-Sulsel</Badge>;
  if (scope === "LINTAS_WILAYAH") return <Badge className="border-info/30 bg-info/10 text-info">Lintas Wilayah Terbuka</Badge>;
  if (scope === "NASIONAL_OPEN") return <Badge className="border-primary/30 bg-primary/10 text-primary">Nasional Terbuka</Badge>;
  return <Badge variant="outline">Lokal Kabupaten</Badge>;
}

export function EventApprovalDossier({
  event,
  contact,
  categories,
  approvals,
  bookedRanges,
  kabupatenKotaList,
  onApproveClick,
  onRejectClick,
  isApproving,
  isRejecting,
  canApprove,
  canReject,
  role,
  authorityWarning,
  recommendationDocument,
  onReissueClick,
  isReissuing = false,
  canAddRegionalAdvisory = false,
  canManageOrganizer = false,
}: EventApprovalDossierProps) {
  const startDate = event.start_date ? new Date(`${event.start_date}T00:00:00`) : undefined;
  const endDate = event.end_date ? new Date(`${event.end_date}T00:00:00`) : startDate;
  const conflict = findRangeConflict(
    startDate,
    endDate,
    bookedRanges.filter((range) => range.event_id !== event.id),
    event.category,
  );
  const duration = startDate && endDate ? Math.max(1, differenceInCalendarDays(endDate, startDate) + 1) : 0;
  const invitedNames = event.allowed_regency_ids?.map((id) =>
    kabupatenKotaList?.find((region) => region.id === id)?.name,
  ).filter((name): name is string => Boolean(name));
  const scope = event.tournament_scope ?? "LOKAL_KABUPATEN";
  const isProvincialAuthority = scope !== "LOKAL_KABUPATEN";
  const whatsappNumber = contact?.applicant_phone?.replace(/[^0-9]/g, "") ?? "";
  const whatsappUrl = whatsappNumber
    ? `https://wa.me/${whatsappNumber.startsWith("62") ? whatsappNumber : `62${whatsappNumber.replace(/^0/, "")}`}`
    : null;
  const [organizerDialogOpen, setOrganizerDialogOpen] = useState(false);
  const [organizerSearch, setOrganizerSearch] = useState("");
  const [selectedOrganizerId, setSelectedOrganizerId] = useState(event.organizer_user_id ?? "");
  const [advisoryDialogOpen, setAdvisoryDialogOpen] = useState(false);
  const [advisoryNote, setAdvisoryNote] = useState("");
  const organizers = useSearchEventOrganizers(organizerSearch, organizerDialogOpen && canManageOrganizer);
  const updateEvent = useUpdateEvent();
  const addAdvisoryNote = useAddRegionalAdvisoryNote();
  const recommendationDrift = recommendationDocument?.status === "issued"
    ? checkRecommendationDrift({
      name: event.name,
      start_date: event.start_date ?? event.date,
      end_date: event.end_date ?? event.start_date ?? event.date,
      location: event.location,
    }, recommendationDocument.snapshot)
    : { isDrifted: false, reasons: [] };
  const proposalUrl = event.document_path
    ? supabase.storage.from("documents").getPublicUrl(event.document_path).data.publicUrl
    : null;

  return (
    <>
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto max-w-5xl space-y-5 p-4 lg:p-8 break-words">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <Badge variant={event.status === "DITOLAK" ? "destructive" : event.status === "DISETUJUI" ? "default" : "secondary"} className="mb-2">
                    {event.status}
                  </Badge>
                  <CardTitle className="text-2xl">{event.name}</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Diajukan {event.created_at ? format(new Date(event.created_at), "d MMMM yyyy, HH:mm", { locale: localeId }) : "-"}
                  </p>
                </div>
                <div className="flex flex-col items-start gap-2 sm:items-end">
                  <ScopeBadge scope={scope} />
                  <Badge variant="outline">{isProvincialAuthority ? "Wewenang Penuh AFP Sulsel" : "Otoritas AFK / AFP Sulsel"}</Badge>
                </div>
              </div>
            </CardHeader>
          </Card>

          {conflict ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-destructive" role="alert">
              <p className="font-semibold">Peringatan Bentrok Jadwal!</p>
              <p className="text-sm">Tanggal bertabrakan dengan turnamen &ldquo;{conflict.event_name}&rdquo; ({conflict.start_date} s/d {conflict.end_date}) di wilayah ini.</p>
            </div>
          ) : (
            <div className="rounded-md border border-success/30 bg-success/10 p-4 text-success" role="status">
              <p className="font-semibold">Jadwal Aman.</p>
              <p className="text-sm">Tidak ditemukan bentrok agenda turnamen resmi lain di wilayah ini.</p>
            </div>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-5 w-5 text-primary" />Narahubung &amp; Penyelenggara</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div><p className="text-muted-foreground">Lembaga / Organisasi</p><p className="font-medium">{event.applicant_organization || "-"}</p></div>
                <div><p className="text-muted-foreground">Nomor Surat Permohonan</p><p className="font-medium">{event.request_letter_number || "-"}</p></div>
                <div><p className="text-muted-foreground">Nama PIC Pemohon</p><p className="font-medium">{event.applicant_name || "-"}</p></div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><div className="min-w-0 break-all"><p className="text-muted-foreground">Nomor WhatsApp</p><p>{contact?.applicant_phone || "-"}</p></div>{whatsappUrl && <Button size="sm" variant="outline" asChild><a href={whatsappUrl} target="_blank" rel="noreferrer"><MessageCircle className="mr-2 h-4 w-4" />WhatsApp</a></Button>}</div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><div className="min-w-0 break-all"><p className="text-muted-foreground">Email</p><p>{contact?.applicant_email || "-"}</p></div>{contact?.applicant_email && <Button size="sm" variant="outline" asChild><a href={`mailto:${contact.applicant_email}`}><Mail className="mr-2 h-4 w-4" />Email</a></Button>}</div>
                <Separator />
                <div><p className="text-muted-foreground">Akun Pembuat Sistem</p><p className="font-medium">{event.creator?.full_name || "-"}</p></div>
                <div>
                  <p className="text-muted-foreground">Akun Penyelenggara Resmi</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <p className="font-medium">{event.organizer?.full_name || "Belum ditautkan"}</p>
                    {event.organizer?.full_name
                      ? <Badge variant="outline" className="border-success/30 bg-success/10 text-success">Terhubung</Badge>
                      : <Badge variant="destructive">Belum ditautkan</Badge>}
                  </div>
                  {canManageOrganizer && (
                    <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setOrganizerDialogOpen(true)}>
                      Tautkan / Ubah Penyelenggara
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarDays className="h-5 w-5 text-primary" />Waktu, Lokasi &amp; Cakupan</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div><p className="text-muted-foreground">Rentang Tanggal</p><p className="font-medium">{startDate ? format(startDate, "d MMMM yyyy", { locale: localeId }) : "-"} s/d {endDate ? format(endDate, "d MMMM yyyy", { locale: localeId }) : "-"}</p><p className="text-xs text-muted-foreground">{duration} hari kegiatan</p></div>
                <div><p className="text-muted-foreground">Lokasi / Venue</p><p className="flex items-center gap-2 font-medium"><MapPin className="h-4 w-4" />{event.location || "-"}</p></div>
                <div><p className="text-muted-foreground">Kabupaten/Kota Tuan Rumah</p><p className="font-medium">{event.kabupaten_kota?.name || "-"}</p></div>
                {scope === "LINTAS_WILAYAH" && <div><p className="text-muted-foreground">Wilayah Terundang</p><p className="font-medium">{invitedNames?.length ? invitedNames.join(", ") : "Semua wilayah terundang belum ditetapkan"}</p></div>}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Scale className="h-5 w-5 text-primary" />Regulasi Teknis &amp; Denda Disiplin</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Denda Kartu Kuning</p><p className="font-semibold">{formatRupiah(event.yellow_card_fine)}</p></div>
              <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Denda Kartu Merah</p><p className="font-semibold">{formatRupiah(event.red_card_fine)}</p></div>
              {categories?.length ? (
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  *Nominal dasar turnamen. Pertandingan mengikuti besaran denda spesifik sesuai kategori masing-masing.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Kategori Pertandingan</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {categories?.length ? categories.map((category) => (
                <div key={category.id} className="rounded-md border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{category.name}</p><Badge variant="outline">{category.gender}</Badge></div>
                  <div className="mt-2 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                    <p>Jenis: {category.category_type}</p><p>Kuota tim: {category.max_teams}</p>
                    <p>Pemain: {category.min_players}-{category.max_players}</p><p>Ofisial: maksimal {category.max_officials}</p>
                    <p>Usia lahir: {category.min_birth_date || "tanpa batas"} s/d {category.max_birth_date || "tanpa batas"}</p>
                    <p className="font-medium text-foreground">Biaya: {formatRupiah(category.registration_fee)}</p>
                    <p className="font-medium text-foreground">
                      Denda Kartu: {formatRupiah(calculateEffectiveCardFine("yellow_card", category.yellow_card_fine, event.yellow_card_fine))} (Kuning) / {formatRupiah(calculateEffectiveCardFine("red_card", category.red_card_fine, event.red_card_fine))} (Merah)
                    </p>
                  </div>
                </div>
              )) : <p className="text-sm text-muted-foreground">Belum ada kategori pertandingan yang ditetapkan.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><FileText className="h-5 w-5 text-primary" />Proposal &amp; Regulasi Turnamen</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              {proposalUrl
                ? <Badge className="border-success/30 bg-success/10 text-success">Terlampir</Badge>
                : <Badge variant="secondary">Tidak dilampirkan</Badge>}
              {proposalUrl && <Button variant="outline" asChild><a href={proposalUrl} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Buka / Unduh Proposal</a></Button>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-5 w-5 text-primary" />Legalitas &amp; E-Rekomendasi</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="text-muted-foreground">Persetujuan event ini akan langsung menerbitkan Surat Rekomendasi Resmi ber-QR Code SHA-256 dan mendisposisikan notifikasi WhatsApp/Email ke PIC pemohon.</p>
              {recommendationDrift.isDrifted && (
                <Alert className="border-orange-400/60 bg-orange-50 text-orange-950 dark:bg-orange-950/30 dark:text-orange-100">
                  <AlertTitle>Data turnamen telah diperbarui sejak Surat Rekomendasi diterbitkan.</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc space-y-1 pl-4">
                      {recommendationDrift.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
              {recommendationDocument && canReissueRecommendation(role) && onReissueClick && (
                <Button type="button" variant="outline" disabled={isReissuing} onClick={onReissueClick}>
                  <FileText className="mr-2 h-4 w-4" />
                  {isReissuing ? "Menerbitkan Ulang..." : "Terbitkan Ulang Surat Rekomendasi"}
                </Button>
              )}
              <Separator />
              <div>
                <p className="mb-2 font-medium">Riwayat Catatan Review</p>
                {approvals?.length ? <div className="space-y-2">{approvals.map((approval) => (
                  <div key={approval.id} className="rounded-md border p-3"><p className="text-xs text-muted-foreground">{approval.approver?.full_name || "Reviewer"} · {format(new Date(approval.created_at), "d MMMM yyyy, HH:mm", { locale: localeId })}</p><p className="mt-1">{approval.notes || "Tidak ada catatan."}</p></div>
                ))}</div> : <p className="text-muted-foreground">Belum ada catatan review terdahulu.</p>}
              </div>
            </CardContent>
          </Card>
        </div>
      </ScrollArea>

      <Dialog open={organizerDialogOpen} onOpenChange={setOrganizerDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tautkan / Ubah Penyelenggara</DialogTitle>
            <DialogDescription>Pilih akun panitia aktif yang menjadi penyelenggara resmi event ini.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="organizer-search">Cari Panitia</Label>
              <input
                id="organizer-search"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={organizerSearch}
                onChange={(change) => setOrganizerSearch(change.target.value)}
                placeholder="Nama atau email panitia"
              />
            </div>
            <div className="space-y-2">
              <Label>Akunn Panitia</Label>
              <Select value={selectedOrganizerId} onValueChange={setSelectedOrganizerId}>
                <SelectTrigger><SelectValue placeholder="Pilih panitia terdaftar" /></SelectTrigger>
                <SelectContent>
                  {(organizers.data ?? []).map((organizer) => (
                    <SelectItem key={organizer.id} value={organizer.id}>{organizer.full_name}{organizer.email ? ` · ${organizer.email}` : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOrganizerDialogOpen(false)}>Batal</Button>
            <Button
              type="button"
              disabled={!selectedOrganizerId || updateEvent.isPending}
              onClick={async () => {
                await updateEvent.mutateAsync({ id: event.id, organizer_user_id: selectedOrganizerId });
                setOrganizerDialogOpen(false);
              }}
            >
              {updateEvent.isPending ? "Menyimpan..." : "Simpan Penautan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={advisoryDialogOpen} onOpenChange={setAdvisoryDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Beri Catatan Masukan Wilayah</DialogTitle>
            <DialogDescription>Catatan ini menjadi masukan regional dan tidak mengubah status pengajuan.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="regional-advisory-note">Evaluasi lapangan *</Label>
            <Textarea
              id="regional-advisory-note"
              value={advisoryNote}
              onChange={(change) => setAdvisoryNote(change.target.value)}
              placeholder="Contoh: kesiapan gedung, lapangan, atau koordinasi wilayah..."
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAdvisoryDialogOpen(false)}>Batal</Button>
            <Button
              type="button"
              disabled={advisoryNote.trim().length < 5 || addAdvisoryNote.isPending}
              onClick={async () => {
                await addAdvisoryNote.mutateAsync({ eventId: event.id, note: advisoryNote.trim() });
                setAdvisoryDialogOpen(false);
                setAdvisoryNote("");
              }}
            >
              {addAdvisoryNote.isPending ? "Menyimpan..." : "Simpan Catatan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="shrink-0 border-t border-border bg-background p-3">
        <div className="mx-auto max-w-5xl space-y-3">
          {authorityWarning && (
            <Alert variant="warning">
              <AlertTitle>⚠️ Kewenangan persetujuan</AlertTitle>
              <AlertDescription>{authorityWarning}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-3">
            {!canApprove && role === "admin_kab_kota" && canAddRegionalAdvisory && (
              <Button type="button" variant="outline" className="min-h-12 flex-1 whitespace-normal text-sm" onClick={() => setAdvisoryDialogOpen(true)}>
                Beri Catatan Masukan Wilayah
              </Button>
            )}
            <Button variant="destructive" className="min-h-12 min-w-0 flex-1 whitespace-normal text-sm" onClick={onRejectClick} disabled={!canReject || isRejecting}>{isRejecting ? "Menolak..." : "Tolak Pengajuan"}</Button>
            <Button className="min-h-12 min-w-0 flex-1 whitespace-normal text-sm" onClick={onApproveClick} disabled={!canApprove || isApproving}>{isApproving ? "Memproses..." : "Setujui Pengajuan"}</Button>
          </div>
        </div>
      </div>
    </>
  );
}
