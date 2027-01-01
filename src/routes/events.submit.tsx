import { invokeServerTask } from "@/lib/server-tasks";
import { getEmailNotificationFeedback } from "@/lib/eventNotification";
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useState, useEffect, useDeferredValue } from "react";
import { useNavigate } from "@/lib/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { StatusBadge } from "@/components/ui/status-badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DocumentUpload } from "@/components/ui/document-upload";
import { EventPublicInfoFields } from "@/components/events/EventPublicInfoFields";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeft, CalendarIcon, Check, ChevronsUpDown, MapPin, Trophy, CheckCircle2, FileText } from "lucide-react";
import { format, startOfDay } from "date-fns";
import { id } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useCreateEvent, useUpdateEvent, useKabupatenBookedDates, useSearchEventOrganizers } from "@/hooks/useEvents";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { useProfile } from "@/hooks/useProfile";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { getInitialEventStatusForRole } from "@/lib/eventPermissions";
import { uploadEventFlyer, removeEventFlyer, validateEventFlyer } from "@/lib/eventFlyer";
import { findRangeConflict, isDateBooked } from "@/lib/eventBooking";
import { toast } from "sonner";

// Disable dates before today
const today = startOfDay(new Date());

const EventSubmission = () => {
  const navigate = useNavigate();
  const { user, role, kabupatenKotaId, isAdmin, isAdminProvinsi } = useAuth();
  const { data: profile } = useProfile();
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();
  const { data: kabupatenKotaList } = useKabupatenKotaList();
  
  const [currentStep, setCurrentStep] = useState(1);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [tournamentScope, setTournamentScope] = useState<"LOKAL_KABUPATEN" | "LINTAS_WILAYAH" | "PROVINSI">("LOKAL_KABUPATEN");
  const [allowedRegencyIds, setAllowedRegencyIds] = useState<string[]>([]);
  const [isDraftHydrated, setIsDraftHydrated] = useState(false);
  const draftStorageKey = user ? `event_draft_${user.id}` : null;
  const tempDocumentStorageKey = user ? `event_draft_temp_doc_${user.id}` : null;

  const [formData, setFormData] = useState({
    eventName: "",
    location: "",
    description: "",
    category: "",
    kabupatenKotaId: kabupatenKotaId || "",
    applicantName: "",
    applicantPhone: "",
    applicantEmail: "",
    applicantOrganization: "",
    requestLetterNumber: "",
    organizerUserId: "",
  });

  const isAdminKabKota = role === "admin_kab_kota";
  const isProvinceAdmin = isAdminProvinsi();
  const initialEventStatus = getInitialEventStatusForRole(role);
  const isDirectApproved = initialEventStatus === "DISETUJUI";

  useEffect(() => {
    if (kabupatenKotaId && (isAdminKabKota || !formData.kabupatenKotaId)) {
      setFormData((prev) => ({ ...prev, kabupatenKotaId }));
    }
  }, [kabupatenKotaId, isAdminKabKota]);

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      applicantName: prev.applicantName || profile?.full_name || "",
      applicantEmail: prev.applicantEmail || user?.email || "",
      applicantOrganization: prev.applicantOrganization || "",
      applicantPhone: prev.applicantPhone || "",
    }));
  }, [profile?.full_name, user?.email]);

  const [startDate, setStartDate] = useState<Date | undefined>();
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [flyerFile, setFlyerFile] = useState<File | null>(null);
  const [publicDescription, setPublicDescription] = useState("");
  const [documentPreview, setDocumentPreview] = useState<string | null>(null);
  const [tempDocumentPath, setTempDocumentPath] = useState<string | null>(null);
  const [organizerSearch, setOrganizerSearch] = useState("");
  const [organizerPickerOpen, setOrganizerPickerOpen] = useState(false);
  const deferredOrganizerSearch = useDeferredValue(organizerSearch);
  const eventOrganizers = useSearchEventOrganizers(deferredOrganizerSearch, isProvinceAdmin);

  const totalSteps = 3;
  const canCreateHistoricalEvent = isAdminProvinsi();
  const isHistoricalEvent = Boolean(startDate && startDate < today);
  const { data: bookedRanges = [] } = useKabupatenBookedDates(formData.kabupatenKotaId || null);
  const rangeConflict = findRangeConflict(startDate, endDate, bookedRanges, formData.category);

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleDocumentChange = (preview: string | null, file: File | null) => {
    setDocumentPreview(preview);
    setDocumentFile(file);
    if (file && user) {
      uploadTempDocument(file);
    }
  };

  const uploadTempDocument = async (file: File) => {
    try {
      setIsUploading(true);
      const fileExt = file.name.split(".").pop();
      const fileName = `temp/${user?.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("documents")
        .upload(fileName, file);

      if (uploadError) {
        console.error("Temp upload error:", uploadError);
        toast.error("Gagal menyimpan dokumen sementara: " + uploadError.message);
        return;
      }

      setTempDocumentPath(fileName);
      if (tempDocumentStorageKey) localStorage.setItem(tempDocumentStorageKey, fileName);

      const { data } = supabase.storage.from("documents").getPublicUrl(fileName);
      setDocumentPreview(data?.publicUrl ?? null);
    } catch (err) {
      console.error("Failed to upload temp document:", err);
    } finally {
      setIsUploading(false);
    }
  };

  const saveDraftNow = () => {
    try {
      if (draftStorageKey) localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          formData,
          startDate: startDate?.toISOString(),
          endDate: endDate?.toISOString(),
          currentStep,
          tournamentScope,
          allowedRegencyIds,
        })
      );
    } catch (err) {
      console.warn("Failed to save draft immediately", err);
    }

    if (tempDocumentPath) {
      try {
        if (tempDocumentStorageKey) localStorage.setItem(tempDocumentStorageKey, tempDocumentPath);
      } catch (err) {
        console.warn("Failed to save temp doc path", err);
      }
    }
  };

  const isStep1Valid = formData.eventName.trim() !== "";
  const isStep2Valid = Boolean(
    startDate &&
    endDate &&
    (canCreateHistoricalEvent || (startDate >= today && endDate >= today)) &&
    formData.location.trim() !== "" &&
    Boolean(formData.kabupatenKotaId) &&
    !rangeConflict
  );
  const normalizedApplicantPhone = formData.applicantPhone.replace(/[\s-]/g, "");
  const isValidApplicantPhone = /^(?:08|628)\d{8,11}$/.test(normalizedApplicantPhone);
  const isValidApplicantEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.applicantEmail.trim());
  const isStep3Valid = Boolean(
    (!isProvinceAdmin || formData.organizerUserId) &&
    formData.applicantName.trim() &&
    isValidApplicantPhone &&
    isValidApplicantEmail &&
    formData.applicantOrganization.trim() &&
    formData.requestLetterNumber.trim()
  );

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return isStep1Valid;
      case 2:
        return isStep2Valid;
      case 3:
        return isStep3Valid;
      default:
        return false;
    }
  };

  const handleNext = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(currentStep + 1);
    } else {
      setShowConfirmation(true);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    } else {
      navigate(-1);
    }
  };

  const handleSubmit = async () => {
    if (!formData.requestLetterNumber.trim()) {
      toast.error("Nomor surat permohonan wajib diisi");
      return;
    }
    if (!startDate || !endDate || !user || !isStep3Valid) return;
    if (flyerFile) {
      const flyerValidationError = validateEventFlyer(flyerFile);
      if (flyerValidationError) {
        toast.error(flyerValidationError);
        return;
      }
    }

    try {
      setIsUploading(true);
      let documentPath: string | undefined;

      // Prefer temp upload (already saved) to avoid re-upload on submit
      if (tempDocumentPath) {
        documentPath = tempDocumentPath;
      } else if (documentFile) {
        const fileExt = documentFile.name.split(".").pop();
        const fileName = `${user.id}/${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from("documents")
          .upload(fileName, documentFile);

        if (uploadError) {
          console.error("Upload error:", uploadError);
          toast.error("Gagal mengupload dokumen: " + uploadError.message);
          setIsUploading(false);
          return;
        }

        documentPath = fileName;
      }

      // Create event
      const effectiveOrganizerUserId = isProvinceAdmin ? formData.organizerUserId || null : user.id;
      const eventData = await createEvent.mutateAsync({
        name: formData.eventName,
        start_date: format(startDate, "yyyy-MM-dd"),
        end_date: format(endDate, "yyyy-MM-dd"),
        location: formData.location,
        description: formData.description || undefined,
        category: formData.category || undefined,
        kabupaten_kota_id: formData.kabupatenKotaId || undefined,
        created_by: user.id,
        organizer_user_id: effectiveOrganizerUserId,
        status: initialEventStatus,
        applicant_name: formData.applicantName.trim(),
        applicant_phone: normalizedApplicantPhone,
        applicant_email: formData.applicantEmail.trim(),
        applicant_organization: formData.applicantOrganization.trim(),
        request_letter_number: formData.requestLetterNumber.trim(),
        tournament_scope: tournamentScope,
        allowed_regency_ids: tournamentScope === "LINTAS_WILAYAH" ? allowedRegencyIds : null,
        document_path: documentPath || null,
      });

      if (eventData && (flyerFile || publicDescription.trim())) {
        let uploadedFlyerPath: string | null = null;
        try {
          if (flyerFile) uploadedFlyerPath = await uploadEventFlyer(eventData.id, flyerFile);
          await updateEvent.mutateAsync({
            id: eventData.id,
            flyer_path: uploadedFlyerPath,
            public_description: publicDescription.trim().slice(0, 2000) || null,
          });
        } catch {
          if (uploadedFlyerPath) await removeEventFlyer(uploadedFlyerPath).catch(() => undefined);
          toast.error("Event tersimpan, tetapi flyer atau deskripsi publik belum tersimpan.");
        }
      }

      // Send email notification for event submission
      if (eventData) {
        try {
          const { data: notifyResult, error: notifyError } = await invokeServerTask<{
            success?: boolean;
            emailSent?: boolean;
            warning?: string;
          }>(
            "send-event-notification",
            {
              body: { 
                eventId: eventData.id,
                type: "submission",
                documentPath: documentPath || null,
              },
            }
          );

          if (notifyError) {
            console.error("Notification dispatch error:", notifyError);
          } else if (getEmailNotificationFeedback(notifyResult, null) === "sent") {
            toast.success("Notifikasi email berhasil dikirim ke pengurus asosiasi.");
          } else if (getEmailNotificationFeedback(notifyResult, null) === "skipped") {
            console.info("Email notification skipped:", notifyResult?.warning);
          } else if (getEmailNotificationFeedback(notifyResult, null) === "none") {
            console.info("Email notification was not confirmed as sent.");
          }
        } catch (err) {
          console.error("Failed to send notification:", err);
        }
      }

      setShowConfirmation(false);
      if (draftStorageKey) localStorage.removeItem(draftStorageKey);
      if (tempDocumentStorageKey) localStorage.removeItem(tempDocumentStorageKey);
      localStorage.removeItem("eventDraft");
      localStorage.removeItem("eventDraftTempDoc");
      setIsSubmitted(true);
    } catch (_error) {
      // Error handled by mutation
    } finally {
      setIsUploading(false);
    }
  };

  // Persist draft (basic) to localStorage so progress isn't lost on mobile picker reload
  useEffect(() => {
    if (!isDraftHydrated || !draftStorageKey) return;
    try {
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          formData,
          startDate: startDate?.toISOString(),
          endDate: endDate?.toISOString(),
          currentStep,
          tournamentScope,
          allowedRegencyIds,
        })
      );
    } catch (err) {
      // ignore quota errors
      console.warn("Failed to persist event draft", err);
    }
  }, [draftStorageKey, formData, startDate, endDate, currentStep, tournamentScope, allowedRegencyIds, isDraftHydrated]);

  // Restore draft on mount
  useEffect(() => {
    if (!draftStorageKey) return;
    setIsDraftHydrated(false);
    const stored = localStorage.getItem(draftStorageKey);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (parsed.formData) setFormData((current) => ({ ...current, ...parsed.formData }));
        if (parsed.startDate) setStartDate(new Date(parsed.startDate));
        if (parsed.endDate) setEndDate(new Date(parsed.endDate));
        if (parsed.currentStep) setCurrentStep(parsed.currentStep);
        if (parsed.tournamentScope) setTournamentScope(parsed.tournamentScope);
        if (Array.isArray(parsed.allowedRegencyIds)) setAllowedRegencyIds(parsed.allowedRegencyIds);
      } catch (err) {
        console.warn("Failed to restore event draft", err);
      }
    }

    const tempDoc = tempDocumentStorageKey
      ? localStorage.getItem(tempDocumentStorageKey)
      : localStorage.getItem("eventDraftTempDoc");
    if (tempDoc) {
      setTempDocumentPath(tempDoc);
    }
    setIsDraftHydrated(true);
  }, [draftStorageKey, tempDocumentStorageKey]);

  // Fetch preview when user is available (storage public url may depend on auth)
  useEffect(() => {
    if (user && tempDocumentPath && !documentPreview) {
      try {
        const { data } = supabase.storage.from("documents").getPublicUrl(tempDocumentPath);
        setDocumentPreview(data?.publicUrl ?? null);
      } catch (err) {
        console.warn("Failed to fetch temp document preview", err);
      }
    }
  }, [user, tempDocumentPath, documentPreview]);

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="pt-8 pb-8">
            <div className="w-16 h-16 bg-success/15 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="h-8 w-8 text-success" />
            </div>
            <h2 className="text-xl font-bold mb-2">
              {isDirectApproved ? "Event Berhasil Dibuat!" : "Event Berhasil Diajukan!"}
            </h2>
            <p className="text-muted-foreground mb-4">
              {isDirectApproved
                ? "Event dibuat oleh Admin Provinsi dan langsung disetujui sehingga siap ditugaskan wasit."
                : "Pengajuan event Anda sedang ditinjau oleh Admin Provinsi atau Admin Kab/Kota terkait."}
              {documentFile && " Email notifikasi telah dikirim ke asosiasi."}
            </p>
            <div className="flex items-center justify-center gap-2 mb-6">
              <span className="text-sm text-muted-foreground">Status:</span>
              <StatusBadge status={isDirectApproved ? "success" : "warning"}>
                {isDirectApproved ? "Disetujui" : "Diajukan"}
              </StatusBadge>
            </div>
            <div className="bg-muted/50 rounded-lg p-4 text-left mb-6">
              <h3 className="font-semibold mb-2">{formData.eventName}</h3>
              <p className="text-sm text-muted-foreground">
                {startDate && endDate && (
                  startDate.getTime() === endDate.getTime()
                    ? format(startDate, "d MMMM yyyy", { locale: id })
                    : `${format(startDate, "d MMMM yyyy", { locale: id })} - ${format(endDate, "d MMMM yyyy", { locale: id })}`
                )}
              </p>
              <p className="text-sm text-muted-foreground">{formData.location}</p>
              {documentFile && (
                <p className="text-sm text-primary mt-2">📎 {documentFile.name}</p>
              )}
            </div>
            <div className="space-y-2">
              <Button className="w-full" onClick={() => navigate("/events")}>
                Lihat Daftar Event
              </Button>
              {isAdmin() ? (
                <Button variant="outline" className="w-full" onClick={() => navigate("/dashboard")}>
                  Kembali ke Dashboard
                </Button>
              ) : (
                <Button variant="outline" className="w-full" onClick={() => navigate("/events/calendar")}>
                  Lihat Kalender Event
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-background border-b border-border">
        <div className="flex items-center gap-3 p-4">
          <Button variant="ghost" size="icon" onClick={handleBack}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-lg font-bold">Ajukan Event</h1>
            <p className="text-xs text-muted-foreground">
              Langkah {currentStep} dari {totalSteps}
            </p>
          </div>
        </div>
        {/* Progress bar */}
        <div className="h-1 bg-muted">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${(currentStep / totalSteps) * 100}%` }}
          />
        </div>
      </header>

      <main className="p-4 pb-24 max-w-lg mx-auto">
        {/* Step 1: Event Name */}
        {currentStep === 1 && (
          <Card>
            <CardHeader>
              <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-2">
                <Trophy className="h-6 w-6 text-primary" />
              </div>
              <CardTitle className="text-lg">Nama Event</CardTitle>
              <CardDescription>
                Masukkan nama lengkap event futsal yang akan diselenggarakan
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
        )}

        {/* Step 2: Date & Location */}
        {currentStep === 2 && (
          <Card>
            <CardHeader>
              <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-2">
                <CalendarIcon className="h-6 w-6 text-primary" />
              </div>
              <CardTitle className="text-lg">Jadwal & Lokasi</CardTitle>
              <CardDescription>
                Tentukan tanggal pelaksanaan dan lokasi event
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
                          // Auto-set end date if not set or if it's before start date
                          if (date && (!endDate || endDate < date)) {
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
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
                  <p className="font-medium">Tanggal Bentrok di Wilayah Ini</p>
                  <p>
                    Rentang tanggal bertabrakan dengan event &ldquo;{rangeConflict.event_name}&rdquo; ({rangeConflict.start_date} s/d {rangeConflict.end_date}). Pilih tanggal lain yang kosong.
                  </p>
                </div>
              )}

              {formData.kabupatenKotaId && !rangeConflict && (
                <p className="text-xs text-muted-foreground">
                  Jadwal dalam kategori yang sama pada Kabupaten/Kota ini akan dinonaktifkan di kalender.
                </p>
              )}
              
              {startDate && endDate && startDate.getTime() !== endDate.getTime() && (
                <p className="text-xs text-muted-foreground bg-muted/50 p-2 rounded">
                  Durasi event: {Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1} hari
                </p>
              )}

              {isHistoricalEvent && canCreateHistoricalEvent && (
                <div className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning" role="status">
                  <p className="font-medium">Historical Event</p>
                  <p>Tanggal event telah berlalu. Event tetap dapat dibuat oleh Admin Provinsi dan akan melalui proses validasi yang berlaku.</p>
                </div>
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
                <Label>Kabupaten/Kota *</Label>
                <Select
                  value={formData.kabupatenKotaId}
                  onValueChange={(v) => handleInputChange("kabupatenKotaId", v)}
                  disabled={isAdminKabKota && Boolean(kabupatenKotaId)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih kabupaten/kota" />
                  </SelectTrigger>
                  <SelectContent>
                    {kabupatenKotaList?.map((kk) => (
                      <SelectItem key={kk.id} value={kk.id}>{kk.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {isAdminKabKota && kabupatenKotaId && (
                  <p className="text-xs text-muted-foreground">
                    Wilayah otomatis disesuaikan dengan Kabupaten/Kota Anda.
                  </p>
                )}
                {isAdminProvinsi() && (
                  <p className="text-xs text-muted-foreground">
                    Admin Provinsi dapat membuat event di seluruh wilayah dan event langsung berstatus Disetujui.
                  </p>
                )}
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label>Skala / Cakupan Turnamen</Label>
                <Select value={tournamentScope} onValueChange={(value) => setTournamentScope(value as typeof tournamentScope)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOKAL_KABUPATEN">Khusus Sekolah/Klub Lokal Kabupaten Setempat</SelectItem>
                    <SelectItem value="LINTAS_WILAYAH">Lintas Wilayah / Terbuka Antar-Kabupaten Terpilih</SelectItem>
                    <SelectItem value="PROVINSI">Terbuka Seluruh Sulawesi Selatan (Tingkat Provinsi)</SelectItem>
                  </SelectContent>
                </Select>
                {tournamentScope !== "LOKAL_KABUPATEN" && (
                  <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm" role="status">
                    Turnamen Lintas Wilayah &amp; Tingkat Provinsi wajib mendapatkan peninjauan dan pengesahan rekomendasi teknis langsung dari Pengurus Asosiasi Futsal Provinsi (AFP) Sulawesi Selatan.
                  </div>
                )}
              </div>

              {tournamentScope === "LINTAS_WILAYAH" && (
                <div className="space-y-2 md:col-span-2">
                  <Label>Wilayah yang Diundang</Label>
                  <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
                    {(kabupatenKotaList ?? []).map((region) => (
                      <label key={region.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={allowedRegencyIds.includes(region.id)}
                          onCheckedChange={(checked) => setAllowedRegencyIds((current) => checked === true
                            ? [...current.filter((id) => id !== region.id), region.id]
                            : current.filter((id) => id !== region.id))}
                        />
                        {region.name}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Step 3: Applicant, Description & Document */}
        {currentStep === 3 && (
          <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Biodata Pemohon / Penanggung Jawab</CardTitle>
              <CardDescription>Data ini digunakan pada surat rekomendasi resmi.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {isProvinceAdmin && (
                <div className="space-y-2 sm:col-span-2">
                  <Label>Akun Panitia Pelaksana *</Label>
                  <Popover open={organizerPickerOpen} onOpenChange={setOrganizerPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-expanded={organizerPickerOpen}
                        className="w-full justify-between font-normal"
                      >
                        <span className="truncate">
                          {formData.organizerUserId
                            ? `${formData.applicantName}${formData.applicantEmail ? ` · ${formData.applicantEmail}` : ""}`
                            : "Pilih akun panitia pelaksana"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
                      <Command shouldFilter={false}>
                        <CommandInput
                          value={organizerSearch}
                          onValueChange={setOrganizerSearch}
                          placeholder="Cari nama atau email panitia..."
                        />
                        <CommandList>
                          {eventOrganizers.isLoading && <div className="py-6 text-center text-sm text-muted-foreground">Mencari akun panitia...</div>}
                          {eventOrganizers.isError && <div role="alert" className="p-3 text-sm text-destructive">Daftar akun panitia gagal dimuat.</div>}
                          {!eventOrganizers.isLoading && !eventOrganizers.isError && eventOrganizers.data?.length === 0 && (
                            <CommandEmpty>Tidak ada akun panitia yang cocok.</CommandEmpty>
                          )}
                          {!!eventOrganizers.data?.length && (
                            <CommandGroup heading="Akun Panitia Aktif">
                              {eventOrganizers.data.map((organizer) => (
                                <CommandItem
                                  key={organizer.id}
                                  value={organizer.id}
                                  onSelect={() => {
                                    setFormData((previous) => ({
                                      ...previous,
                                      organizerUserId: organizer.id,
                                      applicantName: organizer.full_name,
                                      applicantEmail: organizer.email ?? "",
                                      applicantPhone: "",
                                    }));
                                    setOrganizerSearch(organizer.full_name);
                                    setOrganizerPickerOpen(false);
                                  }}
                                >
                                  <Check className={`h-4 w-4 ${formData.organizerUserId === organizer.id ? "opacity-100" : "opacity-0"}`} />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium">{organizer.full_name}</span>
                                    <span className="block truncate text-xs text-muted-foreground">
                                      {organizer.email || "Email belum diisi"}{organizer.kabupaten_kota_name ? ` · ${organizer.kabupaten_kota_name}` : ""}
                                    </span>
                                  </span>
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          )}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <p className="text-xs text-muted-foreground">Akun ini akan menerima notifikasi dan akses ke surat rekomendasi event.</p>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="applicantName">{isProvinceAdmin ? "Nama Panitia Pelaksana *" : "Nama Lengkap Pemohon *"}</Label>
                <Input
                  id="applicantName"
                  autoComplete="name"
                  value={formData.applicantName}
                  onChange={(event) => handleInputChange("applicantName", event.target.value)}
                  readOnly={isProvinceAdmin}
                  placeholder={isProvinceAdmin ? "Pilih akun panitia di atas" : undefined}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="applicantPhone">Nomor WhatsApp Pemohon *</Label>
                <Input
                  id="applicantPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="08... atau 628..."
                  value={formData.applicantPhone}
                  onChange={(event) => handleInputChange("applicantPhone", event.target.value)}
                  aria-invalid={Boolean(formData.applicantPhone && !isValidApplicantPhone)}
                  required
                />
                <p className="text-xs text-muted-foreground">Gunakan format 08... atau 628... tanpa kode negara +.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="applicantEmail">Email Pemohon *</Label>
                <Input
                  id="applicantEmail"
                  type="email"
                  autoComplete="email"
                  value={formData.applicantEmail}
                  onChange={(event) => handleInputChange("applicantEmail", event.target.value)}
                  readOnly={isProvinceAdmin && Boolean(formData.organizerUserId && eventOrganizers.data?.some((organizer) => organizer.id === formData.organizerUserId && organizer.email))}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="requestLetterNumber">Nomor Surat Permohonan *</Label>
                <Input
                  id="requestLetterNumber"
                  value={formData.requestLetterNumber}
                  onChange={(event) => handleInputChange("requestLetterNumber", event.target.value)}
                  placeholder="Contoh: 001/ORG/V/2026"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="applicantOrganization">Nama Organisasi / Lembaga / Klub *</Label>
                <Input
                  id="applicantOrganization"
                  autoComplete="organization"
                  value={formData.applicantOrganization}
                  onChange={(event) => handleInputChange("applicantOrganization", event.target.value)}
                  required
                />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-2">
                <FileText className="h-6 w-6 text-primary" />
              </div>
              <CardTitle className="text-lg">Deskripsi & Dokumen</CardTitle>
              <CardDescription>
                Tambahkan informasi dan surat permohonan (opsional)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="description">Deskripsi Event</Label>
                <Textarea
                  id="description"
                  placeholder="Jelaskan detail event, jumlah tim, format pertandingan, dll."
                  value={formData.description}
                  onChange={(e) => handleInputChange("description", e.target.value)}
                  rows={4}
                />
              </div>

              <EventPublicInfoFields
                description={publicDescription}
                onDescriptionChange={setPublicDescription}
                file={flyerFile}
                onFileChange={setFlyerFile}
              />

              <DocumentUpload
                value={documentPreview}
                file={documentFile}
                onChange={handleDocumentChange}
                onOpen={saveDraftNow}
                label="Surat Permohonan"
                maxSizeMB={5}
              />
              <p className="text-xs text-muted-foreground">
                Upload surat permohonan untuk dikirim ke email asosiasi
              </p>
            </CardContent>
          </Card>
          </div>
        )}
      </main>

      {/* Fixed Bottom Button */}
      <div className="fixed bottom-0 left-0 right-0 p-4 bg-background border-t border-border">
        <div className="max-w-lg mx-auto">
          <Button
            className="w-full h-12 text-base"
            onClick={handleNext}
            disabled={!canProceed()}
          >
            {currentStep === totalSteps ? "Ajukan Event" : "Lanjutkan"}
          </Button>
        </div>
      </div>

      {/* Confirmation Dialog */}
      <Dialog open={showConfirmation} onOpenChange={setShowConfirmation}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Konfirmasi Pengajuan</DialogTitle>
            <DialogDescription>
              Pastikan data event sudah benar sebelum mengajukan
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
            <div className="border-t border-border pt-3">
              <p className="mb-2 text-sm font-semibold">Pemohon / Penanggung Jawab</p>
              <p className="text-sm">{formData.applicantName}</p>
              <p className="text-sm text-muted-foreground">{formData.applicantOrganization}</p>
              <p className="text-sm text-muted-foreground">{formData.applicantPhone} · {formData.applicantEmail}</p>
            </div>
            {formData.category && (
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Kategori</span>
                <span className="text-sm font-medium">{formData.category}</span>
              </div>
            )}
            {documentFile && (
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Dokumen</span>
                <span className="text-sm font-medium text-primary">📎 {documentFile.name}</span>
              </div>
            )}
          </div>
          {documentFile && (
            <p className="text-xs text-muted-foreground bg-muted/50 p-2 rounded">
              Email notifikasi akan dikirim ke asosiasi dengan lampiran dokumen
            </p>
          )}
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setShowConfirmation(false)}
              disabled={isUploading || createEvent.isPending}
            >
              Batal
            </Button>
            <Button
              className="w-full sm:w-auto"
              onClick={handleSubmit}
              disabled={isUploading || createEvent.isPending}
            >
              {isUploading || createEvent.isPending ? "Mengajukan..." : "Konfirmasi & Ajukan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export const Route = createFileRoute("/events/submit")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Ajukan Event \u2014 AFP Sulsel" },
      { name: "description", content: "Ajukan Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Ajukan Event \u2014 AFP Sulsel" },
      { property: "og:description", content: "Ajukan Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia"]} requireProfileComplete>
      <EventSubmission />
    </ProtectedRoute>
  ),
});
