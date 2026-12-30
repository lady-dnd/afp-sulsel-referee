import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useState, useEffect } from "react";
import { useNavigate } from "@/lib/navigation";
import { ChevronLeft, ChevronRight, Loader2, LoaderCircle, Search, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { ImageUpload } from "@/components/ui/image-upload";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { CalendarIcon } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile, useUpdateProfile, uploadProfileImage } from "@/hooks/useProfile";
import { toast } from "sonner";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { supabase } from "@/integrations/supabase/client";
import { useSignedUrl } from "@/hooks/useSignedUrl";
import { useRegistrationDossier } from "@/hooks/useRegistrations";
import {
  findUniqueSchoolByNpsn,
  getSchoolRegistrationFields,
  isSchoolInSulsel,
  searchSchoolsSulsel,
  verifySchoolIdentity,
  type KemdikbudSchoolItem,
} from "@/lib/npsnService";

const licenseOptions = [
  { value: "level_3", label: "Level 3", description: "Lisensi Dasar" },
  { value: "level_2", label: "Level 2", description: "Lisensi Menengah" },
  { value: "level_1", label: "Level 1", description: "Lisensi Tertinggi" },
];

interface FormData {
  profilePhoto: string | null;
  profilePhotoFile: File | null;
  fullName: string;
  birthDate: Date | undefined;
  afk: string;
  occupation: string;
  licenseLevel: string;
  licenseExpiry: Date | undefined;
  licensePhoto: string | null;
  licensePhotoFile: File | null;
  organizationName: string;
  organizationNpsn: string;
  ktpPhoto: string | null;
  ktpPhotoFile: File | null;
  roleDocument: string | null;
  roleDocumentFile: File | null;
}

function ProfileComplete() {
  const navigate = useNavigate();
  const { user, role, requestedRole, refreshProfile, isAdmin, isProfileComplete, registrationStatus } = useAuth();
  const { data: profile, isLoading: profileLoading } = useProfile();
  const { data: kabupatenKotaList = [] } = useKabupatenKotaList();
  const updateProfile = useUpdateProfile();
  const { data: dossier } = useRegistrationDossier(user?.id);

  const activeRole = requestedRole ?? role;
  const isWasit = activeRole === "wasit";
  const totalSteps = 5;
  
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState<FormData>({
    profilePhoto: null,
    profilePhotoFile: null,
    fullName: "",
    birthDate: undefined,
    afk: "",
    occupation: "",
    licenseLevel: "",
    licenseExpiry: undefined,
    licensePhoto: null,
    licensePhotoFile: null,
    organizationName: "",
    organizationNpsn: "",
    ktpPhoto: null,
    ktpPhotoFile: null,
    roleDocument: null,
    roleDocumentFile: null,
  });
  const [schoolSearch, setSchoolSearch] = useState("");
  const [schoolResults, setSchoolResults] = useState<KemdikbudSchoolItem[]>([]);
  const [isSearchingSchools, setIsSearchingSchools] = useState(false);
  const [selectedSchool, setSelectedSchool] = useState<KemdikbudSchoolItem | null>(null);

  const { data: signedLicensePhoto } = useSignedUrl(
    formData.licensePhoto,
    "account-registration-documents",
  );
  const { data: signedKtpPhoto } = useSignedUrl(
    formData.ktpPhoto,
    "account-registration-documents",
  );

  const getRedirectPath = () => {
    if (isAdmin()) {
      return "/dashboard";
    }
    switch (role) {
      case "wasit":
        return "/referee";
      case "evaluator":
        return "/evaluations";
      case "panitia":
        return "/events";
      case "manajer_klub":
        return "/club-dashboard";
      case "official_sekolah":
        return "/school-dashboard";
      default:
        return "/";
    }
  };

  // Completed profile data does not mean account approval is complete.
  useEffect(() => {
    if (!profileLoading && isProfileComplete && registrationStatus === "approved") {
      navigate(getRedirectPath(), { replace: true });
    }
  }, [isProfileComplete, registrationStatus, profileLoading, navigate, role]);

  // Initialize form data from profile when loaded
  useEffect(() => {
    if (profile) {
      setFormData({
        profilePhoto: profile.profile_photo_url || null,
        profilePhotoFile: null,
        fullName: profile.full_name || "",
        birthDate: profile.birth_date ? new Date(profile.birth_date) : undefined,
        afk: profile.kabupaten_kota_id || profile.kabupaten_kota?.id || "",
        occupation: profile.occupation || "",
        licenseLevel: profile.license_level || "",
        licenseExpiry: profile.license_expiry ? new Date(profile.license_expiry) : undefined,
        licensePhoto: profile.license_photo_url || null,
        licensePhotoFile: null,
        organizationName: "",
        organizationNpsn: "",
        ktpPhoto: profile.ktp_photo_url || null,
        ktpPhotoFile: null,
        roleDocument: null,
        roleDocumentFile: null,
      });
    }
  }, [profile]);

  useEffect(() => {
    const payload = dossier?.profile?.payload as Record<string, unknown> | undefined;
    if (!payload) return;
    if (typeof payload.organization_name === "string") {
      setFormData((current) => ({ ...current, organizationName: payload.organization_name as string }));
    }
    if (typeof payload.organization_npsn === "string") {
      setFormData((current) => ({ ...current, organizationNpsn: payload.organization_npsn as string }));
    }
  }, [dossier]);

  useEffect(() => {
    if (activeRole !== "official_sekolah") return;
    const query = schoolSearch.trim();
    if (query.length < 3 && !/^\d{8}$/.test(query)) {
      setSchoolResults((current) => current.length === 0 ? current : []);
      setIsSearchingSchools((current) => current ? false : current);
      return;
    }

    const controller = new AbortController();
    setIsSearchingSchools(true);
    void searchSchoolsSulsel(query, controller.signal)
      .then((results) => {
        const exactSchool = findUniqueSchoolByNpsn(query, results);
        if (exactSchool) {
          selectSchool(exactSchool);
          return;
        }
        setSchoolResults(results);
      })
      .catch(() => setSchoolResults([]))
      .finally(() => setIsSearchingSchools(false));
    return () => controller.abort();
  }, [schoolSearch, activeRole]);

  const selectSchool = (school: KemdikbudSchoolItem) => {
    const fields = getSchoolRegistrationFields(school, kabupatenKotaList);
    if (!isSchoolInSulsel(school, kabupatenKotaList) || !fields.regionId) {
      toast.error("Sekolah tidak cocok dengan wilayah AFK Sulsel.");
      return;
    }
    setSelectedSchool(school);
    setFormData((current) => ({
      ...current,
      organizationName: fields.name,
      organizationNpsn: fields.npsn,
      afk: fields.regionId,
    }));
    setSchoolSearch("");
    setSchoolResults([]);
  };

  const updateFormData = (field: keyof FormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleImageChange = (
    field: "profilePhoto" | "licensePhoto" | "ktpPhoto" | "roleDocument",
    fileField: "profilePhotoFile" | "licensePhotoFile" | "ktpPhotoFile" | "roleDocumentFile",
    value: string | undefined,
    file?: File
  ) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value || null,
      [fileField]: file || null,
    }));
  };

  const isStep1Valid =
    formData.fullName.trim() !== "" &&
    formData.birthDate !== undefined &&
    (!isWasit || formData.profilePhoto !== null || formData.profilePhotoFile !== null);

  const isStep2Valid = () => formData.afk !== "";

  const isStep3Valid = () => {
    if (activeRole === "wasit") return true;
    if (activeRole === "official_sekolah") {
      return Boolean(
        selectedSchool
        && verifySchoolIdentity(selectedSchool, formData.organizationName, formData.organizationNpsn)
      );
    }
    return formData.organizationName.trim() !== "";
  };

  const isStep4Valid = () => {
    const hasKtp = formData.ktpPhoto !== null || formData.ktpPhotoFile !== null;
    
    if (isWasit) {
      const hasLicense = formData.licenseLevel !== "" &&
        formData.licenseExpiry !== undefined &&
        (formData.licensePhoto !== null || formData.licensePhotoFile !== null);
        return hasLicense && hasKtp;
    }

    if (activeRole === "panitia" || activeRole === "manajer_klub" || activeRole === "official_sekolah") {
      return hasKtp && (formData.roleDocument !== null || formData.roleDocumentFile !== null);
    }

    return hasKtp;
  };

  const saveDraft = async () => {
    if (!user) return;
    const registrationRpc = supabase as unknown as {
      rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
    };
    await registrationRpc.rpc("save_registration_onboarding_payload", {
      p_payload: {
        organization_name: formData.organizationName || null,
        organization_npsn: formData.organizationNpsn || null,
        occupation: formData.occupation || null,
      },
    });
  };

  const handleNext = () => {
    void saveDraft();
    if (step === 1 && isStep1Valid) setStep(2);
    else if (step === 2 && isStep2Valid()) setStep(3);
    else if (step === 3 && isStep3Valid()) setStep(4);
    else if (step === 4 && isStep4Valid()) setStep(5);
  };

  const handleBack = () => {
    if (step > 1) setStep((current) => current - 1);
  };


  const handleSubmit = async () => {
    if (!isStep2Valid() || !user) return;

    setIsLoading(true);
    
    try {
      let profilePhotoUrl = formData.profilePhoto;
      let licensePhotoUrl = formData.licensePhoto;
      let ktpPhotoUrl = formData.ktpPhoto;

      // Upload profile photo if new file selected
      if (formData.profilePhotoFile) {
        profilePhotoUrl = await uploadProfileImage(
          user.id,
          formData.profilePhotoFile,
          "avatars",
          "profile"
        );
      }

      // Upload license photo if new file selected (only for wasit)
      if (isWasit && formData.licensePhotoFile) {
        licensePhotoUrl = await uploadProfileImage(
          user.id,
          formData.licensePhotoFile,
          "account-registration-documents",
          "license"
        );
      }

      // Upload KTP photo if new file selected
      if (formData.ktpPhotoFile) {
        ktpPhotoUrl = await uploadProfileImage(
          user.id,
          formData.ktpPhotoFile,
          "account-registration-documents",
          "ktp"
        );
      }

      // Build update object
      const updateData: any = {
        full_name: formData.fullName,
        birth_date: formData.birthDate ? format(formData.birthDate, "yyyy-MM-dd") : null,
        kabupaten_kota_id: formData.afk,
        occupation: formData.occupation || null,
        profile_photo_url: profilePhotoUrl,
        ktp_photo_url: ktpPhotoUrl,
        is_profile_complete: true,
      };

      // Add license fields only for wasit
      if (isWasit) {
        updateData.license_level = formData.licenseLevel;
        updateData.license_expiry = formData.licenseExpiry ? format(formData.licenseExpiry, "yyyy-MM-dd") : null;
        updateData.license_photo_url = licensePhotoUrl;
      }

      // Update profile
      await updateProfile.mutateAsync(updateData);

      const payloadRpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
      };
      const { error: payloadError } = await payloadRpc.rpc("save_registration_onboarding_payload", {
        p_payload: {
          organization_name: formData.organizationName || null,
          organization_npsn: formData.organizationNpsn || null,
          occupation: formData.occupation || null,
        },
      });
      if (payloadError) throw payloadError;

      const documentRows: Array<{
        user_id: string;
        document_type: string;
        file_path: string;
        file_name: string;
        mime_type: string;
        file_size: number;
        status: "pending";
      }> = [];

      if (ktpPhotoUrl) {
        documentRows.push({
          user_id: user.id,
          document_type: "ktp",
          file_path: ktpPhotoUrl,
          file_name: formData.ktpPhotoFile?.name ?? "ktp",
          mime_type: formData.ktpPhotoFile?.type ?? "image/jpeg",
          file_size: formData.ktpPhotoFile?.size ?? 0,
          status: "pending",
        });
      }
      if (isWasit && licensePhotoUrl) {
        documentRows.push({
          user_id: user.id,
          document_type: "license",
          file_path: licensePhotoUrl,
          file_name: formData.licensePhotoFile?.name ?? "license",
          mime_type: formData.licensePhotoFile?.type ?? "image/jpeg",
          file_size: formData.licensePhotoFile?.size ?? 0,
          status: "pending",
        });
      }

      if (formData.roleDocumentFile) {
        const roleDocumentType = activeRole === "panitia"
          ? "organizer_assignment"
          : activeRole === "manajer_klub"
            ? "club_assignment"
            : activeRole === "official_sekolah"
              ? "school_assignment"
              : null;
        if (roleDocumentType) {
          const roleDocumentUrl = await uploadProfileImage(
            user.id,
            formData.roleDocumentFile,
            "account-registration-documents",
            "role-document",
          );
          documentRows.push({
            user_id: user.id,
            document_type: roleDocumentType,
            file_path: roleDocumentUrl,
            file_name: formData.roleDocumentFile.name,
            mime_type: formData.roleDocumentFile.type,
            file_size: formData.roleDocumentFile.size,
            status: "pending",
          });
        }
      }

      if (documentRows.length > 0) {
        for (const documentRow of documentRows) {
          const registrationRpc = supabase as unknown as {
            rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
          };
          const { error: documentError } = await registrationRpc.rpc("upsert_registration_document", {
            p_document_type: documentRow.document_type,
            p_file_path: documentRow.file_path,
            p_file_name: documentRow.file_name,
            p_mime_type: documentRow.mime_type,
            p_file_size: documentRow.file_size,
          });
          if (documentError) throw documentError;
        }
      }

      const registrationRpc = supabase as unknown as {
        rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
      };
      const { error: submitError } = await registrationRpc.rpc("submit_registration_review");
      if (submitError) throw submitError;

      await refreshProfile();
      toast.success("Profil dan dokumen dikirim untuk review Admin Provinsi!");
      navigate("/pending-approval", { replace: true });
    } catch (error: any) {
      const message = String(error?.message || error || "Terjadi kesalahan saat mengirim pendaftaran");
      if (message.includes("INCOMPLETE_REGISTRATION:")) {
        const labels: Record<string, string> = {
          PROFILE_DATA: "Lengkapi nama, tanggal lahir, wilayah, dan profil",
          PROFILE_PHOTO: "Unggah foto profil",
          KTP: "Unggah foto KTP",
          LICENSE_LEVEL: "Pilih tingkat lisensi",
          LICENSE_EXPIRY: "Isi tanggal kadaluarsa lisensi",
          LICENSE_DOCUMENT: "Unggah dokumen lisensi",
          ORGANIZER_NAME: "Isi nama penyelenggara",
          ORGANIZER_ASSIGNMENT: "Unggah surat tugas/pengangkatan",
          CLUB_NAME: "Isi nama klub",
          CLUB_ASSIGNMENT: "Unggah surat tugas klub",
          SCHOOL_NAME: "Pilih profil sekolah",
          NPSN: "Isi NPSN sekolah 8 digit",
          SCHOOL_ASSIGNMENT: "Unggah surat tugas sekolah",
          REQUESTED_ROLE: "Pilih peran pendaftaran",
        };
        const missing = message.split("INCOMPLETE_REGISTRATION:")[1]?.split(",") || [];
        const details = missing.map((code) => labels[code.trim()] || code.trim()).filter(Boolean);
        toast.error(details.length > 0 ? `Belum lengkap: ${details.join("; ")}` : "Pendaftaran belum lengkap");
      } else if (message.includes("SCHOOL_ALREADY_REGISTERED")) {
        toast.error("Sekolah ini sudah terdaftar pada aplikasi dan memiliki official sekolah aktif.");
      } else if (message.includes("SCHOOL_REGISTRATION_ALREADY_PENDING")) {
        toast.error("Sekolah ini sudah memiliki pendaftaran yang sedang menunggu persetujuan.");
      } else if (message.includes("SCHOOL_NAME_NPSN_MISMATCH")) {
        toast.error("Nama sekolah tidak cocok dengan NPSN hasil pencarian resmi.");
      } else {
        toast.error("Gagal menyimpan profil: " + message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const getRoleLabel = () => {
    switch (activeRole) {
      case "wasit":
        return "Wasit";
      case "admin_provinsi":
        return "Admin Provinsi";
      case "admin_kab_kota":
        return "Admin Kab/Kota";
      case "panitia":
        return "Panitia";
      case "evaluator":
        return "Evaluator";
      case "manajer_klub":
        return "Manajer Klub";
      case "official_sekolah":
        return "Official / Pembina Sekolah";
      default:
        return "User";
    }
  };

  if (profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="bg-gradient-to-br from-primary to-accent px-6 pt-8 pb-12 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-foreground/20 rounded-2xl mb-3 backdrop-blur-sm border border-primary-foreground/10">
          <div className="text-center">
            <span className="text-xl font-black text-primary-foreground tracking-tight">
              FF
            </span>
            <span className="block text-[8px] font-semibold text-primary-foreground/80 -mt-1">
              SULSEL
            </span>
          </div>
        </div>

        <h1 className="text-lg font-bold text-primary-foreground mb-1">
          Lengkapi Profil Anda
        </h1>
        <p className="text-sm text-primary-foreground/80">
          {getRoleLabel()} - Langkah {step} dari {totalSteps}
        </p>

        {/* Progress Indicator */}
        <div className="flex items-center justify-center gap-2 mt-4">
          <div
            className={cn(
              "w-3 h-3 rounded-full transition-all",
              step >= 1 ? "bg-primary-foreground" : "bg-primary-foreground/30"
            )}
          />
          <div className="w-8 h-0.5 bg-primary-foreground/30">
            <div
              className={cn(
                "h-full bg-primary-foreground transition-all",
                step >= 2 ? "w-full" : "w-0"
              )}
            />
          </div>
          <div
            className={cn(
              "w-3 h-3 rounded-full transition-all",
              step >= 2 ? "bg-primary-foreground" : "bg-primary-foreground/30"
            )}
          />
        </div>
      </div>

      {/* Form Card */}
      <div className="flex-1 px-4 -mt-6 pb-6">
        <div className="bg-card rounded-2xl shadow-lg border border-border p-5 animate-fade-in">
          {step === 1 ? (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-center mb-4">
                Data Pribadi
              </h2>

              {/* Profile Photo */}
              <div className="flex justify-center">
                <ImageUpload
                  variant="avatar"
                  value={formData.profilePhoto || undefined}
                  onChange={(val, file) => handleImageChange("profilePhoto", "profilePhotoFile", val, file)}
                  label="Foto Profil"
                />
              </div>

              {/* Full Name */}
              <div className="space-y-2">
                <Label htmlFor="fullName" className="text-sm font-medium">
                  Nama Lengkap <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="fullName"
                  type="text"
                  placeholder="Masukkan nama lengkap"
                  value={formData.fullName}
                  onChange={(e) => updateFormData("fullName", e.target.value)}
                  className="h-12"
                />
              </div>

              {/* Birth Date */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  Tanggal Lahir <span className="text-destructive">*</span>
                </Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-full h-12 justify-start text-left font-normal",
                        !formData.birthDate && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {formData.birthDate ? (
                        format(formData.birthDate, "dd MMMM yyyy", {
                          locale: id,
                        })
                      ) : (
                        <span>Pilih tanggal</span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={formData.birthDate}
                      onSelect={(date) => updateFormData("birthDate", date)}
                      initialFocus
                      captionLayout="dropdown"
                      startMonth={new Date(1960, 0)}
                      endMonth={new Date(2010, 11)}
                      className="pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* AFK Origin */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  AFK / Kabupaten-Kota <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formData.afk}
                  onValueChange={(val) => updateFormData("afk", val)}
                >
                  <SelectTrigger className="h-12">
                    <SelectValue placeholder="Pilih AFK Kab/Kota" />
                  </SelectTrigger>
                  <SelectContent>
                    {kabupatenKotaList.map((region) => (
                      <SelectItem key={region.id} value={region.id}>
                        AFK {region.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Occupation */}
              <div className="space-y-2">
                <Label htmlFor="occupation" className="text-sm font-medium">
                  Pekerjaan
                </Label>
                <Input
                  id="occupation"
                  type="text"
                  placeholder="Masukkan pekerjaan"
                  value={formData.occupation}
                  onChange={(e) => updateFormData("occupation", e.target.value)}
                  className="h-12"
                />
              </div>

              {/* Next Button */}
              <Button
                className="w-full h-12 text-base font-semibold mt-4"
                onClick={handleNext}
                disabled={!isStep1Valid}
              >
                Lanjutkan
                <ChevronRight className="ml-2 h-5 w-5" />
              </Button>
            </div>
          ) : step === 2 ? (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-center">Wilayah dan Peran</h2>
              <div className="rounded-lg border p-4">
                <p className="text-xs text-muted-foreground">Peran pendaftaran</p>
                <p className="mt-1 font-medium">{getRoleLabel()}</p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="text-xs text-muted-foreground">Wilayah yang dipilih</p>
                <p className="mt-1 font-medium">{kabupatenKotaList.find((region) => region.id === formData.afk)?.name || "Belum dipilih"}</p>
              </div>
              <div className="flex gap-3"><Button variant="outline" className="flex-1 h-12" onClick={handleBack}><ChevronLeft className="mr-2 h-5 w-5" />Kembali</Button><Button className="flex-1 h-12" onClick={handleNext} disabled={!isStep2Valid()}>Lanjutkan<ChevronRight className="ml-2 h-5 w-5" /></Button></div>
            </div>
          ) : step === 3 ? (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-center">Data Organisasi</h2>
              {activeRole === "wasit" ? (
                <p className="text-sm text-muted-foreground text-center">Wasit tidak memerlukan data organisasi tambahan.</p>
              ) : activeRole === "official_sekolah" ? (
                <>
                  <div className="space-y-2">
                    <Label>Cari Sekolah dengan NPSN atau Nama *</Label>
                    <div className="relative">
                      <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        className="pl-9 pr-10"
                        value={schoolSearch}
                        onChange={(event) => {
                          setSchoolSearch(event.target.value);
                          setSelectedSchool(null);
                        }}
                        placeholder="Ketik NPSN 8 digit atau nama sekolah"
                      />
                      {isSearchingSchools && <LoaderCircle className="absolute right-3 top-3 h-4 w-4 animate-spin" />}
                    </div>
                    {schoolResults.length > 0 && (
                      <div className="max-h-56 overflow-y-auto rounded-md border">
                        {schoolResults.map((school) => (
                          <button
                            type="button"
                            key={school.npsn}
                            onClick={() => selectSchool(school)}
                            className="flex w-full flex-col gap-1 border-b p-3 text-left last:border-0 hover:bg-muted"
                          >
                            <span className="font-medium">{school.nama}</span>
                            <span className="text-xs text-muted-foreground">NPSN {school.npsn} · {school.kabupaten_kota || "Wilayah tidak tersedia"}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2"><Label>Nama Sekolah *</Label><Input value={formData.organizationName} readOnly placeholder="Pilih sekolah dari hasil pencarian resmi" className="h-12" /></div>
                    <div className="space-y-2"><Label>NPSN *</Label><Input value={formData.organizationNpsn} readOnly inputMode="numeric" maxLength={8} placeholder="Pilih sekolah dari hasil pencarian resmi" className="h-12" /></div>
                  </div>
                  <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Wilayah sekolah</p><p className="mt-1 font-medium">{kabupatenKotaList.find((region) => region.id === formData.afk)?.name || "Belum dipilih"}</p></div>
                </>
              ) : (
                <>
                  <div className="space-y-2"><Label>Nama {activeRole === "panitia" ? "Penyelenggara" : "Klub"} *</Label><Input value={formData.organizationName} onChange={(e) => updateFormData("organizationName", e.target.value)} placeholder="Nama organisasi" className="h-12" /></div>
                </>
              )}
              <div className="flex gap-3"><Button variant="outline" className="flex-1 h-12" onClick={handleBack}><ChevronLeft className="mr-2 h-5 w-5" />Kembali</Button><Button className="flex-1 h-12" onClick={handleNext} disabled={!isStep3Valid()}>Lanjutkan<ChevronRight className="ml-2 h-5 w-5" /></Button></div>
            </div>
          ) : step === 4 ? (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-center mb-4">
                {isWasit ? "Data Lisensi & Dokumen" : "Dokumen Pendukung"}
              </h2>

              {/* License Level - Only for Wasit */}
              {isWasit && (
                <div className="space-y-3">
                  <Label className="text-sm font-medium">
                    Level Lisensi <span className="text-destructive">*</span>
                  </Label>
                  <RadioGroup
                    value={formData.licenseLevel}
                    onValueChange={(val) => updateFormData("licenseLevel", val)}
                    className="space-y-2"
                  >
                    {licenseOptions.map((option) => (
                      <div
                        key={option.value}
                        className={cn(
                          "flex items-center space-x-3 rounded-lg border p-4 cursor-pointer transition-all",
                          formData.licenseLevel === option.value
                            ? "border-primary bg-primary/5"
                            : "border-border"
                        )}
                        onClick={() => updateFormData("licenseLevel", option.value)}
                      >
                        <RadioGroupItem value={option.value} id={option.value} />
                        <div className="flex-1">
                          <Label
                            htmlFor={option.value}
                            className="text-sm font-medium cursor-pointer"
                          >
                            {option.label}
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            {option.description}
                          </p>
                        </div>
                        {formData.licenseLevel === option.value && (
                          <Check className="h-5 w-5 text-primary" />
                        )}
                      </div>
                    ))}
                  </RadioGroup>
                </div>
              )}

              {isWasit && (
                <div className="space-y-2">
                  <Label>Tanggal Kadaluarsa Lisensi *</Label>
                  <Input type="date" value={formData.licenseExpiry ? format(formData.licenseExpiry, "yyyy-MM-dd") : ""} onChange={(e) => updateFormData("licenseExpiry", e.target.value ? new Date(`${e.target.value}T00:00:00`) : undefined)} className="h-12" />
                </div>
              )}

              {/* License Photo - Only for Wasit */}
              {isWasit && (
                <ImageUpload
                  label="Foto Lisensi *"
                  value={signedLicensePhoto || formData.licensePhoto || undefined}
                  onChange={(val, file) => handleImageChange("licensePhoto", "licensePhotoFile", val, file)}
                />
              )}

              {/* KTP Photo - For all roles */}
              <ImageUpload
                label="Foto KTP *"
                value={signedKtpPhoto || formData.ktpPhoto || undefined}
                onChange={(val, file) => handleImageChange("ktpPhoto", "ktpPhotoFile", val, file)}
              />

              {activeRole === "panitia" && (
                <ImageUpload
                  label="Surat Penugasan / Dokumen Penyelenggara *"
                  value={formData.roleDocument || undefined}
                  onChange={(val, file) => handleImageChange("roleDocument", "roleDocumentFile", val, file)}
                />
              )}
              {activeRole === "manajer_klub" && (
                <ImageUpload
                  label="Surat Penugasan Klub / Dokumen Legal Klub *"
                  value={formData.roleDocument || undefined}
                  onChange={(val, file) => handleImageChange("roleDocument", "roleDocumentFile", val, file)}
                />
              )}
              {activeRole === "official_sekolah" && (
                <ImageUpload
                  label="Surat Tugas Sekolah / Dokumen Pembina *"
                  value={formData.roleDocument || undefined}
                  onChange={(val, file) => handleImageChange("roleDocument", "roleDocumentFile", val, file)}
                />
              )}

              {/* Action Buttons */}
              <div className="flex gap-3 mt-4">
                <Button
                  variant="outline"
                  className="flex-1 h-12"
                  onClick={handleBack}
                >
                  <ChevronLeft className="mr-2 h-5 w-5" />
                  Kembali
                </Button>
                <Button
                  className="flex-1 h-12 text-base font-semibold"
                  onClick={handleNext}
                  disabled={!isStep4Valid()}
                >
                  Lanjutkan
                  <ChevronRight className="ml-2 h-5 w-5" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-center">Review Ringkasan</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Nama</p><p className="mt-1 font-medium">{formData.fullName}</p></div>
                <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Peran</p><p className="mt-1 font-medium">{getRoleLabel()}</p></div>
                <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Wilayah</p><p className="mt-1 font-medium">{kabupatenKotaList.find((region) => region.id === formData.afk)?.name || "-"}</p></div>
                {activeRole !== "wasit" && <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Organisasi</p><p className="mt-1 font-medium">{formData.organizationName}</p>{activeRole === "official_sekolah" && <p className="text-xs text-muted-foreground">NPSN: {formData.organizationNpsn}</p>}</div>}
              </div>
              <div className="flex gap-3"><Button variant="outline" className="flex-1 h-12" onClick={handleBack}><ChevronLeft className="mr-2 h-5 w-5" />Kembali</Button><Button className="flex-1 h-12" onClick={handleSubmit} disabled={isLoading}>{isLoading ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />Mengirim...</> : "Kirim untuk Persetujuan"}</Button></div>
            </div>
          )}
        </div>

        {/* Footer Note */}
        <p className="text-xs text-muted-foreground text-center mt-4 px-4">
          Data Anda akan diverifikasi oleh Admin sebelum dapat mengakses fitur lengkap
        </p>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/profile/complete")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Lengkapi Profil \u2014 AFP Sulsel" },
      { name: "description", content: "Lengkapi Profil \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Lengkapi Profil \u2014 AFP Sulsel" },
      { property: "og:description", content: "Lengkapi Profil \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: () => (
    <ProtectedRoute>
      <ProfileComplete />
    </ProtectedRoute>
  ),
});
