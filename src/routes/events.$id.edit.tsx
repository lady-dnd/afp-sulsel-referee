import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useState, useEffect } from "react";
import { useNavigate, useParams } from "@/lib/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DocumentUpload } from "@/components/ui/document-upload";
import { EventPublicInfoFields } from "@/components/events/EventPublicInfoFields";
import { ArrowLeft, CalendarIcon, MapPin, Loader2, Save, FileText, AlertTriangle, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { format, parseISO, startOfDay } from "date-fns";
import { id } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useEvent, useUpdateEvent, useCheckDuplicateEvent, useKabupatenBookedDates } from "@/hooks/useEvents";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { useAuth } from "@/contexts/AuthContext";
import { findRangeConflict, isDateBooked } from "@/lib/eventBooking";
import { useSignedUrl } from "@/hooks/useSignedUrl";
import { getPublicEventFlyerUrl } from "@/hooks/usePublicEvents";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { writeAuditLog } from "@/lib/authAudit";
import { uploadEventFlyer, removeEventFlyer } from "@/lib/eventFlyer";

// Disable dates before today
const today = startOfDay(new Date());

const EventEdit = () => {
  const navigate = useNavigate();
  const { id: eventId } = useParams();
  const { user, isAdminProvinsi } = useAuth();
  const canCreateHistoricalEvent = isAdminProvinsi();
  const { data: event, isLoading } = useEvent(eventId || "");
  const updateEvent = useUpdateEvent();
  const checkDuplicate = useCheckDuplicateEvent();
  const { data: kabupatenKotaList } = useKabupatenKotaList();
  
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [showStepUp, setShowStepUp] = useState(false);
  const [stepUpPassword, setStepUpPassword] = useState("");
  const [showStepUpPassword, setShowStepUpPassword] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    eventName: "",
    location: "",
    description: "",
    category: "",
    kabupatenKotaId: "",
  });
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentPreview, setDocumentPreview] = useState<string | null>(null);
  const [flyerFile, setFlyerFile] = useState<File | null>(null);
  const [publicDescription, setPublicDescription] = useState("");
  const [removeFlyer, setRemoveFlyer] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const isHistoricalEvent = Boolean(event?.start_date && event.start_date < format(today, "yyyy-MM-dd"));
  const { data: bookedRanges = [] } = useKabupatenBookedDates(formData.kabupatenKotaId || null, eventId || null);
  const rangeConflict = findRangeConflict(startDate, endDate, bookedRanges, formData.category);

  // Load event data when available
  useEffect(() => {
    if (event) {
      setFormData({
        eventName: event.name || "",
        location: event.location || "",
        description: event.description || "",
        category: event.category || "",
        kabupatenKotaId: event.kabupaten_kota_id || "",
      });
      if (event.start_date) {
        setStartDate(parseISO(event.start_date));
      }
      if (event.end_date) {
        setEndDate(parseISO(event.end_date));
      }
    }
  }, [event]);

  useEffect(() => {
    setPublicDescription(event?.public_description ?? "");
    setRemoveFlyer(false);
    setFlyerFile(null);
  }, [event?.id, event?.public_description]);

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear duplicate warning when name changes
    if (field === "eventName") {
      setDuplicateWarning(null);
    }
  };

  const handleDocumentChange = (preview: string | null, file: File | null) => {
    setDocumentPreview(preview);
    setDocumentFile(file);
  };

  const isFormValid = Boolean(
    formData.eventName.trim() !== "" &&
    startDate &&
    endDate &&
    (canCreateHistoricalEvent || (startDate >= today && endDate >= today)) &&
    formData.location.trim() !== "" &&
    !rangeConflict
  );

  const handleCheckDuplicate = async () => {
    if (
      !startDate ||
      !formData.eventName.trim() ||
      !formData.location.trim() ||
      !formData.kabupatenKotaId
    ) return true;

    const unchangedDuplicateFields = event
      && event.name === formData.eventName
      && event.location === formData.location
      && event.kabupaten_kota_id === formData.kabupatenKotaId;
    if (unchangedDuplicateFields) return true;

    try {
      const isDuplicate = await checkDuplicate.mutateAsync({
        name: formData.eventName,
        location: formData.location,
        kabupatenKotaId: formData.kabupatenKotaId,
      });

      if (isDuplicate) {
        setDuplicateWarning("Event serupa/duplikat terdeteksi. Event tidak dapat disimpan.");
        return false;
      }

      setDuplicateWarning(null);
      return true;
    } catch {
      return true; // Allow proceeding if check fails
    }
  };

  const handleOpenConfirmation = async () => {
    const isValid = await handleCheckDuplicate();
    if (isValid) {
      if (isHistoricalEvent && user) {
        await writeAuditLog({ action: "HISTORICAL_EVENT_EDIT_OPENED", actorId: user.id, entityId: eventId!, metadata: { result: "opened" } }).catch(() => undefined);
      }
      setShowConfirmation(true);
    }
  };

  const handleSubmit = async () => {
    if (!startDate || !endDate || !user || !eventId) return;

    if (isHistoricalEvent) {
      setShowConfirmation(false);
      setStepUpError(null);
      setShowStepUp(true);
      await writeAuditLog({ action: "HISTORICAL_EVENT_STEP_UP_REQUESTED", actorId: user.id, entityId: eventId, metadata: { result: "requested" } }).catch(() => undefined);
      return;
    }

    await saveEvent();
  };

  const saveEvent = async () => {
    if (!startDate || !endDate || !user || !eventId) return;

    try {
      setIsUploading(true);

      const previousFlyerPath = event?.flyer_path ?? null;
      let uploadedFlyerPath: string | null = null;
      if (flyerFile) uploadedFlyerPath = await uploadEventFlyer(eventId, flyerFile);
      const nextFlyerPath = removeFlyer ? null : uploadedFlyerPath ?? previousFlyerPath;

      try {
        await updateEvent.mutateAsync({
          id: eventId,
          name: formData.eventName,
          start_date: format(startDate, "yyyy-MM-dd"),
          end_date: format(endDate, "yyyy-MM-dd"),
          location: formData.location,
          description: formData.description || null,
          category: formData.category || null,
          kabupaten_kota_id: formData.kabupatenKotaId || null,
          flyer_path: nextFlyerPath,
          public_description: publicDescription.trim().slice(0, 2000) || null,
          ...(isHistoricalEvent ? { historicalAuthorization: { password: stepUpPassword } } : {}),
        });
      } catch (error) {
        if (uploadedFlyerPath) await removeEventFlyer(uploadedFlyerPath).catch(() => undefined);
        throw error;
      }

      if (previousFlyerPath && previousFlyerPath !== nextFlyerPath) {
        await removeEventFlyer(previousFlyerPath).catch(() => toast.error("Event tersimpan, tetapi flyer lama belum terhapus."));
      }
      
      setShowConfirmation(false);
      setShowStepUp(false);
      setStepUpPassword("");
      navigate(`/events/${eventId}`);
    } catch (error) {
      if (isHistoricalEvent) {
        const message = error instanceof Error ? error.message : "Event historical gagal diperbarui.";
        setStepUpError(message);
        await writeAuditLog({ action: message.includes("Password") ? "HISTORICAL_EVENT_STEP_UP_FAILED" : "HISTORICAL_EVENT_EDIT_FAILED", actorId: user.id, entityId: eventId, metadata: { result: "failed" } }).catch(() => undefined);
      }
    } finally {
      setIsUploading(false);
    }
  };

  if (isLoading) {
    return (
      <AppLayout title="Edit Event">
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AppLayout>
    );
  }

  if (!event) {
    return (
      <AppLayout title="Edit Event">
        <div className="p-4 text-center">
          <p className="text-muted-foreground">Event tidak ditemukan</p>
          <Button className="mt-4" onClick={() => navigate("/events")}>
            Kembali ke Daftar Event
          </Button>
        </div>
      </AppLayout>
    );
  }

  // Check edit permission
  const canEdit = isHistoricalEvent
    ? isAdminProvinsi()
    : isAdminProvinsi() || (event.created_by === user?.id && event.status === "DIAJUKAN");

  if (!canEdit) {
    return (
      <AppLayout title="Edit Event">
        <div className="p-4 text-center">
          <p className="text-muted-foreground">{isHistoricalEvent ? "Anda tidak memiliki kewenangan untuk mengedit event yang sudah lewat." : "Anda tidak memiliki akses untuk mengedit event ini"}</p>
          <Button className="mt-4" onClick={() => navigate(`/events/${eventId}`)}>
            Kembali ke Detail Event
          </Button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Edit Event">
      <div className="animate-fade-in">
        {/* Header */}
        <div className="p-4 pb-0">
          <Button variant="ghost" size="sm" className="-ml-2" onClick={() => navigate(`/events/${eventId}`)}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            Kembali
          </Button>
        </div>

        <main className="p-4 pb-24 max-w-lg mx-auto space-y-4">
          {isHistoricalEvent && (
            <Alert>
              <ShieldCheck className="h-4 w-4" />
              <AlertDescription><strong>HISTORICAL EVENT</strong> - Edit event yang sudah lewat memerlukan konfirmasi password Admin Provinsi.</AlertDescription>
            </Alert>
          )}
          {/* Duplicate Warning */}
          {duplicateWarning && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{duplicateWarning}</AlertDescription>
            </Alert>
          )}

          {/* Event Name */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Nama Event</CardTitle>
              <CardDescription>
                Nama lengkap event futsal
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="eventName">Nama Event *</Label>
                <Input
                  id="eventName"
                  placeholder="Contoh: Piala Walikota Futsal 2025"
                  value={formData.eventName}
                  onChange={(e) => handleInputChange("eventName", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">Kategori</Label>
                <Select value={formData.category} onValueChange={(v) => handleInputChange("category", v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih kategori" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="liga">Liga</SelectItem>
                    <SelectItem value="turnamen">Turnamen</SelectItem>
                    <SelectItem value="pelajar">Antar Pelajar</SelectItem>
                    <SelectItem value="sekolah">Antar Sekolah</SelectItem>
                    <SelectItem value="mahasiswa">Antar Mahasiswa</SelectItem>
                    <SelectItem value="instansi">Antar Instansi</SelectItem>
                    <SelectItem value="umum">Umum</SelectItem>
                    <SelectItem value="lainnya">Lainnya</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Date & Location */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Jadwal & Lokasi</CardTitle>
              <CardDescription>
                Tanggal pelaksanaan dan lokasi event
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Tanggal Mulai *</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !startDate && "text-muted-foreground"
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {startDate ? (
                          format(startDate, "d MMM yyyy", { locale: id })
                        ) : (
                          <span>Pilih</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={startDate}
                        onSelect={(date) => {
                          setStartDate(date);
                          setDuplicateWarning(null);
                          // Auto-adjust end date if it's before start date
                          if (date && endDate && endDate < date) {
                            setEndDate(date);
                          }
                        }}
                        disabled={(date) =>
                          (!canCreateHistoricalEvent && date < today) ||
                          Boolean(isDateBooked(date, bookedRanges, formData.category))
                        }
                        classNames={{
                          disabled:
                            "[&>button]:cursor-not-allowed [&>button]:bg-muted/50 [&>button]:text-muted-foreground/60",
                        }}
                        initialFocus
                        className="pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-2">
                  <Label>Tanggal Selesai *</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !endDate && "text-muted-foreground"
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {endDate ? (
                          format(endDate, "d MMM yyyy", { locale: id })
                        ) : (
                          <span>Pilih</span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={endDate}
                        onSelect={setEndDate}
                        disabled={(date) =>
                          (!canCreateHistoricalEvent && date < today) ||
                          (startDate ? date < startDate : false) ||
                          Boolean(isDateBooked(date, bookedRanges, formData.category))
                        }
                        classNames={{
                          disabled:
                            "[&>button]:cursor-not-allowed [&>button]:bg-muted/50 [&>button]:text-muted-foreground/60",
                        }}
                        initialFocus
                        className="pointer-events-auto"
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              {rangeConflict && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    Tanggal bentrok dengan event &ldquo;{rangeConflict.event_name}&rdquo; ({rangeConflict.start_date} s/d {rangeConflict.end_date}) di wilayah yang sama.
                  </AlertDescription>
                </Alert>
              )}
              
              {startDate && endDate && startDate.getTime() !== endDate.getTime() && (
                <p className="text-xs text-muted-foreground bg-muted/50 p-2 rounded">
                  Durasi event: {Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1} hari
                </p>
              )}

              <div className="space-y-2">
                <Label htmlFor="location">Lokasi *</Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="location"
                    className="pl-10"
                    placeholder="Contoh: GOR Sudiang, Makassar"
                    value={formData.location}
                    onChange={(e) => handleInputChange("location", e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Kabupaten/Kota</Label>
                <Select value={formData.kabupatenKotaId} onValueChange={(v) => handleInputChange("kabupatenKotaId", v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih kabupaten/kota" />
                  </SelectTrigger>
                  <SelectContent>
                    {kabupatenKotaList?.map((kk) => (
                      <SelectItem key={kk.id} value={kk.id}>{kk.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Description */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Deskripsi</CardTitle>
              <CardDescription>
                Informasi tambahan tentang event (opsional)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label htmlFor="description">Deskripsi Event</Label>
                <Textarea
                  id="description"
                  placeholder="Jelaskan detail event, jumlah tim, format pertandingan, dll."
                  value={formData.description}
                  onChange={(e) => handleInputChange("description", e.target.value)}
                  rows={5}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Flyer &amp; Deskripsi Publik</CardTitle>
              <CardDescription>Informasi yang ditampilkan pada halaman turnamen publik.</CardDescription>
            </CardHeader>
            <CardContent>
              <EventPublicInfoFields
                description={publicDescription}
                onDescriptionChange={setPublicDescription}
                file={flyerFile}
                onFileChange={(file) => { setFlyerFile(file); if (file) setRemoveFlyer(false); }}
                currentFlyerUrl={getPublicEventFlyerUrl(event)}
                removeCurrentFlyer={removeFlyer}
                onRemoveCurrentFlyer={() => setRemoveFlyer(true)}
                onRestoreCurrentFlyer={() => setRemoveFlyer(false)}
              />
            </CardContent>
          </Card>

        </main>

        {/* Fixed Bottom Button */}
        <div className="fixed bottom-0 left-0 right-0 p-4 bg-background border-t border-border">
          <div className="max-w-lg mx-auto">
            <Button
              className="w-full h-12 text-base"
              onClick={handleOpenConfirmation}
              disabled={!isFormValid || checkDuplicate.isPending}
            >
              {checkDuplicate.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Memeriksa...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Simpan Perubahan
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Confirmation Dialog */}
        <Dialog open={showConfirmation} onOpenChange={setShowConfirmation}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Konfirmasi Perubahan</DialogTitle>
              <DialogDescription>
                Pastikan data event sudah benar sebelum menyimpan
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-4">
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Nama Event</span>
                <span className="text-sm font-medium">{formData.eventName}</span>
              </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Tanggal Mulai</span>
              <span className="text-sm font-medium">
                {startDate && format(startDate, "d MMMM yyyy", { locale: id })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Tanggal Selesai</span>
              <span className="text-sm font-medium">
                {endDate && format(endDate, "d MMMM yyyy", { locale: id })}
              </span>
            </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Lokasi</span>
                <span className="text-sm font-medium">{formData.location}</span>
              </div>
              {formData.category && (
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Kategori</span>
                  <span className="text-sm font-medium">{formData.category}</span>
                </div>
              )}
            </div>
            <DialogFooter className="flex-col sm:flex-row gap-2">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => setShowConfirmation(false)}
                disabled={isUploading || updateEvent.isPending}
              >
                Batal
              </Button>
              <Button
                className="w-full sm:w-auto"
                onClick={handleSubmit}
                disabled={isUploading || updateEvent.isPending}
              >
                {isUploading || updateEvent.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  "Konfirmasi & Simpan"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={showStepUp} onOpenChange={(open) => { if (!updateEvent.isPending) { setShowStepUp(open); if (!open) setStepUpPassword(""); } }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Konfirmasi Keamanan</DialogTitle>
              <DialogDescription>Event ini sudah lewat. Untuk mengedit event historical, silakan konfirmasi password akun Anda.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-4">
              <Label htmlFor="historical-step-up-password">Password</Label>
              <div className="relative">
                <Input id="historical-step-up-password" type={showStepUpPassword ? "text" : "password"} value={stepUpPassword} onChange={(inputEvent) => { setStepUpPassword(inputEvent.target.value); setStepUpError(null); }} autoComplete="current-password" disabled={updateEvent.isPending} />
                <Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2" onClick={() => setShowStepUpPassword((visible) => !visible)} aria-label={showStepUpPassword ? "Sembunyikan password" : "Tampilkan password"}>
                  {showStepUpPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              {stepUpError && <p className="text-sm text-destructive">{stepUpError}</p>}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowStepUp(false); setStepUpPassword(""); }} disabled={updateEvent.isPending}>Batal</Button>
              <Button onClick={() => void saveEvent()} disabled={!stepUpPassword || updateEvent.isPending}>{updateEvent.isPending ? "Memverifikasi..." : "Konfirmasi & Simpan"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
};

export const Route = createFileRoute("/events/$id/edit")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Edit Event \u2014 AFP Sulsel" },
      { name: "description", content: "Edit Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Edit Event \u2014 AFP Sulsel" },
      { property: "og:description", content: "Edit Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia"]} requireProfileComplete>
      <EventEdit />
    </ProtectedRoute>
  ),
});
