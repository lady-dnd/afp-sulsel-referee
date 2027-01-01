import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useState, useEffect, useRef } from "react";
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
import { DateInput } from "@/components/ui/date-input";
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
<<<<<<< Updated upstream
import { useOwnIncompleteCleanup } from "@/hooks/useProfile";
import { IncompleteCleanupWarning } from "@/components/dashboard/IncompleteCleanupWarning";
=======
>>>>>>> Stashed changes
import { useQueryClient } from "@tanstack/react-query";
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
const coachLicenseOptions = ["Nasional", "AFC Level 1", "AFC Level 2", "AFC Level 3"];
const registrationRoles = ["wasit", "panitia", "manajer_klub", "official_sekolah", "pelatih", "pemantau", "pemain"] as const;

function isRegistrationRole(value: unknown): value is (typeof registrationRoles)[number] {
  return typeof value === "string" && registrationRoles.includes(value as (typeof registrationRoles)[number]);
}

function isDataUrl(value: string | null | undefined): value is string {
  return value?.startsWith("data:") ?? false;
}

async function dataUrlToFile(dataUrl: string, filename: string): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], filename, { type: blob.type || "image/jpeg" });
}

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
  coachLicenseLevel: string;
  coachLicenseNumber: string;
  coachNik: string;
  observerExperience: string;
  playerNik: string;
  birthPlace: string;
  primaryPosition: string;
}

function ProfileComplete() {
  const navigate = useNavigate();
  const { user, role, requestedRole, refreshProfile, isAdmin, isProfileComplete, registrationStatus } = useAuth();
  const { data: profile, isLoading: profileLoading } = useProfile();
  const cleanup = useOwnIncompleteCleanup();
  const { data: kabupatenKotaList = [] } = useKabupatenKotaList();
  const updateProfile = useUpdateProfile();
  const queryClient = useQueryClient();
  const { data: dossier } = useRegistrationDossier(user?.id);

  const metadataRequestedRole = user?.user_metadata?.requested_role;
  const activeRole = requestedRole ?? (isRegistrationRole(metadataRequestedRole) ? metadataRequestedRole : role);
  const isWasit = activeRole === "wasit";
  const totalSteps = 5;
  const initializedDraftUserId = useRef<string | null>(null);
  const initializedDossierUserId = useRef<string | null>(null);
  const [uploadingFields, setUploadingFields] = useState<Set<string>>(new Set());
  
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [draftPaths, setDraftPaths] = useState<{ profile: string | null; license: string | null; ktp: string | null; roleDocument: string | null }>({
    profile: null,
    license: null,
    ktp: null,
    roleDocument: null,
  });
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
    coachLicenseLevel: "",
    coachLicenseNumber: "",
    coachNik: "",
    observerExperience: "",
    playerNik: "",
    birthPlace: "",
    primaryPosition: "",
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
  const { data: signedRoleDocument } = useSignedUrl(
    isDataUrl(formData.roleDocument) ? null : formData.roleDocument,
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
      case "pelatih":
        return "/coach-dashboard";
      case "pemantau":
        return "/observer-dashboard";
      case "pemain":
        return "/player-dashboard";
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

  // Initialize form data from profile and restore the local resume draft.
  useEffect(() => {
    if (!profile || profileLoading || !user) return;
    if (initializedDraftUserId.current === user.id) return;
    initializedDraftUserId.current = user.id;

    let draft: Record<string, unknown> | null = null;
    try {
      const stored = window.localStorage.getItem(`afp-registration-draft-${user.id}`);
      draft = stored ? JSON.parse(stored) as Record<string, unknown> : null;
    } catch {
      draft = null;
    }

    const savedStep = typeof draft?.step === "number" ? draft.step : 1;
    setStep(Math.max(1, Math.min(savedStep, 5)));
    if (draft?.draftPaths && typeof draft.draftPaths === "object") {
      const savedPaths = draft.draftPaths as Record<string, unknown>;
      setDraftPaths({
        profile: typeof savedPaths.profile === "string" ? savedPaths.profile : null,
        license: typeof savedPaths.license === "string" ? savedPaths.license : null,
        ktp: typeof savedPaths.ktp === "string" ? savedPaths.ktp : null,
        roleDocument: typeof savedPaths.roleDocument === "string" ? savedPaths.roleDocument : null,
      });
    }
    setFormData((current) => ({
      ...current,
      profilePhoto: typeof draft?.profilePhoto === "string" && !draft.profilePhoto.startsWith("data:") ? draft.profilePhoto : profile.profile_photo_url || null,
      profilePhotoFile: null,
      fullName: typeof draft?.fullName === "string" ? draft.fullName : profile.full_name || "",
      birthDate: typeof draft?.birthDate === "string" ? new Date(draft.birthDate) : profile.birth_date ? new Date(profile.birth_date) : undefined,
      afk: typeof draft?.afk === "string" ? draft.afk : profile.kabupaten_kota_id || profile.kabupaten_kota?.id || "",
      occupation: typeof draft?.occupation === "string" ? draft.occupation : profile.occupation || "",
      licenseLevel: typeof draft?.licenseLevel === "string" ? draft.licenseLevel : profile.license_level || "",
      licenseExpiry: typeof draft?.licenseExpiry === "string" ? new Date(draft.licenseExpiry) : profile.license_expiry ? new Date(profile.license_expiry) : undefined,
      licensePhoto: typeof draft?.licensePhoto === "string" && !draft.licensePhoto.startsWith("data:") ? draft.licensePhoto : profile.license_photo_url || null,
      licensePhotoFile: null,
      organizationName: typeof draft?.organizationName === "string" ? draft.organizationName : "",
      organizationNpsn: typeof draft?.organizationNpsn === "string" ? draft.organizationNpsn : "",
      ktpPhoto: typeof draft?.ktpPhoto === "string" && !draft.ktpPhoto.startsWith("data:") ? draft.ktpPhoto : profile.ktp_photo_url || null,
      ktpPhotoFile: null,
      roleDocument: typeof draft?.roleDocument === "string" && !draft.roleDocument.startsWith("data:") ? draft.roleDocument : null,
      roleDocumentFile: null,
      coachLicenseLevel: typeof draft?.coachLicenseLevel === "string" ? draft.coachLicenseLevel : "",
      coachLicenseNumber: typeof draft?.coachLicenseNumber === "string" ? draft.coachLicenseNumber : "",
      coachNik: typeof draft?.coachNik === "string" ? draft.coachNik : "",
      observerExperience: typeof draft?.observerExperience === "string" ? draft.observerExperience : "",
      playerNik: typeof draft?.playerNik === "string" ? draft.playerNik : "",
      birthPlace: typeof draft?.birthPlace === "string" ? draft.birthPlace : "",
      primaryPosition: typeof draft?.primaryPosition === "string" ? draft.primaryPosition : "",
    }));
  }, [profile, profileLoading, user]);

  useEffect(() => {
    if (!user || profileLoading) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(`afp-registration-draft-${user.id}`, JSON.stringify({
          step,
          profilePhoto: isDataUrl(formData.profilePhoto) ? null : formData.profilePhoto,
          fullName: formData.fullName,
          birthDate: formData.birthDate?.toISOString() ?? null,
          afk: formData.afk,
          occupation: formData.occupation,
          licenseLevel: formData.licenseLevel,
          licenseExpiry: formData.licenseExpiry?.toISOString() ?? null,
          licensePhoto: isDataUrl(formData.licensePhoto) ? null : formData.licensePhoto,
          organizationName: formData.organizationName,
          organizationNpsn: formData.organizationNpsn,
          ktpPhoto: isDataUrl(formData.ktpPhoto) ? null : formData.ktpPhoto,
          roleDocument: isDataUrl(formData.roleDocument) ? null : formData.roleDocument,
          coachLicenseLevel: formData.coachLicenseLevel,
          coachLicenseNumber: formData.coachLicenseNumber,
          coachNik: formData.coachNik,
          observerExperience: formData.observerExperience,
          playerNik: formData.playerNik,
          birthPlace: formData.birthPlace,
          primaryPosition: formData.primaryPosition,
          draftPaths,
        }));
      } catch {
        // Storage can be unavailable in private/restricted browser modes.
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [formData, draftPaths, step, user, profileLoading]);

  useEffect(() => {
    if (!user || !dossier) return;
    if (initializedDossierUserId.current === user.id) return;
    initializedDossierUserId.current = user.id;

    const payload = dossier.profile?.payload as Record<string, unknown> | undefined;
    if (!payload) {
      return;
    }
    setFormData((current) => ({
      ...current,
      fullName: typeof payload.full_name === "string" ? payload.full_name : current.fullName,
      birthDate: typeof payload.birth_date === "string" ? new Date(payload.birth_date) : current.birthDate,
      afk: typeof payload.kabupaten_kota_id === "string" ? payload.kabupaten_kota_id : current.afk,
      occupation: typeof payload.occupation === "string" ? payload.occupation : current.occupation,
      licenseLevel: typeof payload.license_level === "string" ? payload.license_level : current.licenseLevel,
      licenseExpiry: typeof payload.license_expiry === "string" ? new Date(payload.license_expiry) : current.licenseExpiry,
      organizationName: typeof payload.organization_name === "string" ? payload.organization_name : current.organizationName,
      organizationNpsn: typeof payload.organization_npsn === "string" ? payload.organization_npsn : current.organizationNpsn,
      coachLicenseLevel: typeof payload.coach_license_level === "string" ? payload.coach_license_level : current.coachLicenseLevel,
      coachLicenseNumber: typeof payload.coach_license_number === "string" ? payload.coach_license_number : current.coachLicenseNumber,
      coachNik: typeof payload.nik === "string" ? payload.nik : current.coachNik,
      observerExperience: typeof payload.observer_experience === "string" ? payload.observer_experience : current.observerExperience,
      playerNik: typeof payload.nik === "string" ? payload.nik : current.playerNik,
      birthPlace: typeof payload.birth_place === "string" ? payload.birth_place : current.birthPlace,
      primaryPosition: typeof payload.primary_position === "string" ? payload.primary_position : current.primaryPosition,
    }));
    if (typeof payload.step === "number") {
      setStep(Math.max(1, Math.min(payload.step, 5)));
    }

    const ktpDocument = dossier?.documents.find((document) => document.document_type === "ktp");
    const licenseDocument = dossier?.documents.find((document) => document.document_type === "license");
    if (ktpDocument?.file_path) {
      setDraftPaths((current) => ({ ...current, ktp: ktpDocument.file_path }));
      setFormData((current) => current.ktpPhotoFile ? current : {
        ...current,
        ktpPhoto: current.ktpPhoto && !isDataUrl(current.ktpPhoto) ? current.ktpPhoto : ktpDocument.file_path,
        ktpPhotoFile: null,
      });
    }
    if (licenseDocument?.file_path) {
      setDraftPaths((current) => ({ ...current, license: licenseDocument.file_path }));
      setFormData((current) => current.licensePhotoFile ? current : {
        ...current,
        licensePhoto: current.licensePhoto && !isDataUrl(current.licensePhoto) ? current.licensePhoto : licenseDocument.file_path,
        licensePhotoFile: null,
      });
    }

    const roleDocumentTypes = activeRole === "panitia"
      ? ["organizer_assignment"]
      : activeRole === "manajer_klub"
        ? ["club_assignment"]
        : activeRole === "official_sekolah"
          ? ["school_assignment"]
          : activeRole === "pelatih"
            ? ["coach_license", "coach_recommendation"]
            : activeRole === "pemantau"
              ? ["observer_assignment"]
              : activeRole === "pemain"
                ? ["player_identity", "birth_certificate", "ktp"]
                : [];
    const roleDocument = dossier.documents.find((document) => roleDocumentTypes.includes(document.document_type));
    if (roleDocument?.file_path) {
      setDraftPaths((current) => ({ ...current, roleDocument: roleDocument.file_path }));
      setFormData((current) => current.roleDocumentFile ? current : {
        ...current,
        roleDocument: current.roleDocument && !isDataUrl(current.roleDocument) ? current.roleDocument : roleDocument.file_path,
        roleDocumentFile: null,
      });
    }
  }, [dossier, activeRole, user]);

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

    if (!file || !user) {
      if (!file) {
        setDraftPaths((current) => ({
          ...current,
          [field === "roleDocument" ? "roleDocument" : field === "profilePhoto" ? "profile" : field === "licensePhoto" ? "license" : "ktp"]: null,
        }));
      }
      return;
    }

    setUploadingFields((current) => new Set(current).add(field));
    void (async () => {
      try {
        const bucket = field === "profilePhoto" ? "avatars" : "account-registration-documents";
        const type = field === "profilePhoto"
          ? "profile"
          : field === "licensePhoto"
            ? "license"
            : field === "ktpPhoto"
              ? "ktp"
              : "role-document";
        const uploadedPath = await uploadProfileImage(user.id, file, bucket, type);
        const pathKey = field === "roleDocument" ? "roleDocument" : field === "profilePhoto" ? "profile" : field === "licensePhoto" ? "license" : "ktp";
        setDraftPaths((current) => ({ ...current, [pathKey]: uploadedPath }));
        setFormData((current) => ({ ...current, [field]: uploadedPath, [fileField]: null }));

        if (field !== "profilePhoto") {
          const documentType = field === "licensePhoto"
            ? "license"
            : field === "ktpPhoto"
              ? "ktp"
              : activeRole === "panitia"
                ? "organizer_assignment"
                : activeRole === "manajer_klub"
                  ? "club_assignment"
                  : activeRole === "official_sekolah"
                    ? "school_assignment"
                    : activeRole === "pelatih"
                      ? "coach_recommendation"
                      : activeRole === "pemantau"
                        ? "observer_assignment"
                        : activeRole === "pemain"
                          ? "player_identity"
                          : "school_assignment";
          const registrationRpc = supabase as unknown as {
            rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ error: { message?: string } | null }>;
          };
          const { error } = await registrationRpc.rpc("upsert_registration_document", {
            p_document_type: documentType,
            p_file_path: uploadedPath,
            p_file_name: file.name,
            p_mime_type: file.type,
            p_file_size: file.size,
          });
          if (error) throw error;
        }
        await queryClient.invalidateQueries({ queryKey: ["registration-dossier", user.id] });
        toast.success("Dokumen berhasil diunggah dan disimpan sebagai draft.");
      } catch (error) {
        const pathKey = field === "roleDocument" ? "roleDocument" : field === "profilePhoto" ? "profile" : field === "licensePhoto" ? "license" : "ktp";
        setDraftPaths((current) => ({ ...current, [pathKey]: null }));
        setFormData((current) => ({ ...current, [field]: null, [fileField]: null }));
        toast.error(error instanceof Error ? error.message : "Gagal mengunggah dokumen.");
      } finally {
        setUploadingFields((current) => {
          const next = new Set(current);
          next.delete(field);
          return next;
        });
      }
    })();
  };

  const requiresProfilePhoto = isWasit || activeRole === "pelatih" || activeRole === "pemantau" || activeRole === "pemain";
  const isStep1Valid =
    formData.fullName.trim() !== "" &&
    formData.birthDate !== undefined &&
    (!requiresProfilePhoto || formData.profilePhoto !== null || formData.profilePhotoFile !== null);

  const isStep2Valid = () => formData.afk !== "";

  const isStep3Valid = () => {
    if (activeRole === "wasit" || activeRole === "pelatih" || activeRole === "pemantau" || activeRole === "pemain") return true;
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

    if (activeRole === "pelatih") {
      return hasKtp && /^\d{16}$/.test(formData.coachNik) && (
        Boolean(formData.coachLicenseLevel || formData.coachLicenseNumber)
        || formData.roleDocument !== null
        || formData.roleDocumentFile !== null
      );
    }
    if (activeRole === "pemantau") {
      return hasKtp && (Boolean(formData.observerExperience.trim()) || formData.roleDocument !== null || formData.roleDocumentFile !== null);
    }
    if (activeRole === "pemain") {
      return hasKtp && Boolean(formData.birthPlace.trim()) && Boolean(formData.primaryPosition);
    }
    if (activeRole === "panitia" || activeRole === "manajer_klub" || activeRole === "official_sekolah") {
      return hasKtp && (formData.roleDocument !== null || formData.roleDocumentFile !== null);
    }

    return hasKtp;
  };

  const saveDraft = async (nextStep?: number) => {
    if (!user) return;
    const registrationRpc = supabase as unknown as {
      rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
    };
    await registrationRpc.rpc("save_registration_onboarding_payload", {
      p_payload: {
        step: nextStep ?? step,
        full_name: formData.fullName || null,
        birth_date: formData.birthDate ? format(formData.birthDate, "yyyy-MM-dd") : null,
        kabupaten_kota_id: formData.afk || null,
        occupation: formData.occupation || null,
        license_level: formData.licenseLevel || null,
        license_expiry: formData.licenseExpiry ? format(formData.licenseExpiry, "yyyy-MM-dd") : null,
        organization_name: formData.organizationName || null,
        organization_npsn: formData.organizationNpsn || null,
        coach_license_level: formData.coachLicenseLevel || null,
        coach_license_number: formData.coachLicenseNumber || null,
        nik: activeRole === "pelatih" ? formData.coachNik || null : formData.playerNik || null,
        observer_experience: formData.observerExperience || null,
        birth_place: formData.birthPlace || null,
        primary_position: formData.primaryPosition || null,
      },
    });
  };

  const handleNext = () => {
    let nextStep: number | null = null;
    if (step === 1 && isStep1Valid) nextStep = 2;
    else if (step === 2 && isStep2Valid()) nextStep = 3;
    else if (step === 3 && isStep3Valid()) nextStep = 4;
    else if (step === 4 && isStep4Valid()) nextStep = 5;
    if (nextStep === null) return;
    setStep(nextStep);
    void saveDraft(nextStep);
  };

  const handleBack = () => {
    if (step > 1) setStep((current) => current - 1);
  };


  const handleSubmit = async () => {
    if (uploadingFields.size > 0) {
      toast.warning("Tunggu unggahan dokumen selesai sebelum mengirim pendaftaran.");
      return;
    }
    if (!isStep2Valid() || !user) return;
    if (!isRegistrationRole(activeRole)) {
      toast.error("Peran pendaftaran tidak ditemukan. Silakan hubungi Admin Provinsi.");
      return;
    }

    setIsLoading(true);
    
    try {
      let profilePhotoUrl = draftPaths.profile ?? formData.profilePhoto;
      let licensePhotoUrl = draftPaths.license ?? formData.licensePhoto;
      let ktpPhotoUrl = draftPaths.ktp ?? formData.ktpPhoto;

      // Upload profile photo if new file selected
      if (formData.profilePhotoFile) {
        profilePhotoUrl = await uploadProfileImage(
          user.id,
          formData.profilePhotoFile,
          "avatars",
          "profile"
        );
      } else if (isDataUrl(profilePhotoUrl)) {
        profilePhotoUrl = await uploadProfileImage(
          user.id,
          await dataUrlToFile(profilePhotoUrl, "profile-photo"),
          "avatars",
          "profile",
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
      } else if (isWasit && isDataUrl(licensePhotoUrl)) {
        licensePhotoUrl = await uploadProfileImage(
          user.id,
          await dataUrlToFile(licensePhotoUrl, "license"),
          "account-registration-documents",
          "license",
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
      } else if (isDataUrl(ktpPhotoUrl)) {
        ktpPhotoUrl = await uploadProfileImage(
          user.id,
          await dataUrlToFile(ktpPhotoUrl, "ktp"),
          "account-registration-documents",
          "ktp",
        );
      }

      // Build update object
      const updateData: any = {
        requested_role: activeRole,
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
          step,
          full_name: formData.fullName || null,
          birth_date: formData.birthDate ? format(formData.birthDate, "yyyy-MM-dd") : null,
          kabupaten_kota_id: formData.afk || null,
          occupation: formData.occupation || null,
          license_level: formData.licenseLevel || null,
          license_expiry: formData.licenseExpiry ? format(formData.licenseExpiry, "yyyy-MM-dd") : null,
          organization_name: formData.organizationName || null,
          organization_npsn: formData.organizationNpsn || null,
          coach_license_level: formData.coachLicenseLevel || null,
          coach_license_number: formData.coachLicenseNumber || null,
          nik: activeRole === "pelatih" ? formData.coachNik || null : formData.playerNik || null,
          observer_experience: formData.observerExperience || null,
          birth_place: formData.birthPlace || null,
          primary_position: formData.primaryPosition || null,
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

      const roleDocumentFile = formData.roleDocumentFile ?? (
        isDataUrl(formData.roleDocument)
          ? await dataUrlToFile(formData.roleDocument, "role-document")
          : null
      );
      if (roleDocumentFile) {
        const roleDocumentType = activeRole === "panitia"
          ? "organizer_assignment"
          : activeRole === "manajer_klub"
            ? "club_assignment"
            : activeRole === "official_sekolah"
              ? "school_assignment"
              : activeRole === "pelatih"
                ? "coach_recommendation"
                : activeRole === "pemantau"
                  ? "observer_assignment"
                  : activeRole === "pemain"
                    ? "player_identity"
                      : null;
        if (roleDocumentType) {
          const roleDocumentUrl = draftPaths.roleDocument ?? await uploadProfileImage(
            user.id,
            roleDocumentFile,
            "account-registration-documents",
            "role-document",
          );
          documentRows.push({
            user_id: user.id,
            document_type: roleDocumentType,
            file_path: roleDocumentUrl,
            file_name: roleDocumentFile.name,
            mime_type: roleDocumentFile.type,
            file_size: roleDocumentFile.size,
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

      await refreshProfile({ silent: true });
      window.localStorage.removeItem(`afp-registration-draft-${user.id}`);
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
          COACH_CREDENTIAL: "Unggah lisensi/rekomendasi kepelatihan",
          OBSERVER_ASSIGNMENT: "Unggah surat tugas atau isi pengalaman pemantauan",
          PRIMARY_POSITION: "Pilih posisi utama pemain",
          BIRTH_PLACE: "Isi tempat lahir pemain",
          PLAYER_IDENTITY_DOCUMENT: "Unggah dokumen identitas pemain",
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
      case "pelatih":
        return "Pelatih Futsal";
      case "pemantau":
        return "Pemantau & Pengawas Pertandingan";
      case "pemain":
        return "Pemain Futsal";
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

        {!cleanup.data?.isProfileComplete && cleanup.data?.cleanupAfter && (
          <div className="mx-auto mt-4 max-w-xl text-left">
            <IncompleteCleanupWarning cleanupAfter={cleanup.data.cleanupAfter} destination="/profile/complete" />
          </div>
        )}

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
                disabled={!isStep1Valid || uploadingFields.size > 0}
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
              <div className="flex gap-3"><Button variant="outline" className="flex-1 h-12" onClick={handleBack}><ChevronLeft className="mr-2 h-5 w-5" />Kembali</Button><Button className="flex-1 h-12" onClick={handleNext} disabled={!isStep2Valid() || uploadingFields.size > 0}>{uploadingFields.size > 0 ? "Mengunggah..." : <>Lanjutkan<ChevronRight className="ml-2 h-5 w-5" /></>}</Button></div>
            </div>
          ) : step === 3 ? (
            <div className="space-y-5">
              <h2 className="text-base font-semibold text-center">Data Organisasi</h2>
              {activeRole === "wasit" ? (
                <p className="text-sm text-muted-foreground text-center">Wasit tidak memerlukan data organisasi tambahan.</p>
              ) : activeRole === "pelatih" || activeRole === "pemain" ? (
                <p className="text-sm text-muted-foreground text-center">
                  Penautan klub atau sekolah dilakukan dari workspace setelah akun aktif.
                </p>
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
              <div className="flex gap-3"><Button variant="outline" className="flex-1 h-12" onClick={handleBack}><ChevronLeft className="mr-2 h-5 w-5" />Kembali</Button><Button className="flex-1 h-12" onClick={handleNext} disabled={!isStep3Valid() || uploadingFields.size > 0}>{uploadingFields.size > 0 ? "Mengunggah..." : <>Lanjutkan<ChevronRight className="ml-2 h-5 w-5" /></>}</Button></div>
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
                  <DateInput value={formData.licenseExpiry ? format(formData.licenseExpiry, "yyyy-MM-dd") : ""} onChange={(value) => updateFormData("licenseExpiry", value ? new Date(`${value}T00:00:00`) : undefined)} className="h-12" />
                </div>
              )}

              {activeRole === "pelatih" && (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="coach-license-level">Lisensi Kepelatihan</Label>
                    <Select value={formData.coachLicenseLevel} onValueChange={(value) => updateFormData("coachLicenseLevel", value)}>
                      <SelectTrigger id="coach-license-level" className="h-12">
                        <SelectValue placeholder="Pilih lisensi" />
                      </SelectTrigger>
                      <SelectContent>
                        {formData.coachLicenseLevel && !coachLicenseOptions.includes(formData.coachLicenseLevel) && (
                          <SelectItem value={formData.coachLicenseLevel}>
                            Tersimpan: {formData.coachLicenseLevel}
                          </SelectItem>
                        )}
                        {coachLicenseOptions.map((license) => (
                          <SelectItem key={license} value={license}>{license}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2"><Label>Nomor Lisensi Kepelatihan</Label><Input value={formData.coachLicenseNumber} onChange={(event) => updateFormData("coachLicenseNumber", event.target.value)} placeholder="Nomor lisensi" className="h-12" /></div>
                  <div className="space-y-2"><Label>NIK Pelatih <span className="text-destructive">*</span></Label><Input value={formData.coachNik} onChange={(event) => updateFormData("coachNik", event.target.value)} inputMode="numeric" maxLength={16} placeholder="16 digit NIK" className="h-12" /></div>
                </div>
              )}

              {activeRole === "pemantau" && (
                <div className="space-y-2">
                  <Label>Pengalaman Pemantauan</Label>
                  <Input value={formData.observerExperience} onChange={(event) => updateFormData("observerExperience", event.target.value)} placeholder="Ringkasan pengalaman atau penugasan" className="h-12" />
                </div>
              )}

              {activeRole === "pemain" && (
                <div className="space-y-3">
                  <div className="space-y-2"><Label>NIK Pemain</Label><Input value={formData.playerNik} onChange={(event) => updateFormData("playerNik", event.target.value)} inputMode="numeric" maxLength={16} placeholder="16 digit NIK" className="h-12" /></div>
                  <div className="space-y-2"><Label>Tempat Lahir <span className="text-destructive">*</span></Label><Input value={formData.birthPlace} onChange={(event) => updateFormData("birthPlace", event.target.value)} placeholder="Kota/kabupaten lahir" className="h-12" /></div>
                  <div className="space-y-2"><Label>Posisi Utama <span className="text-destructive">*</span></Label><Select value={formData.primaryPosition} onValueChange={(value) => updateFormData("primaryPosition", value)}><SelectTrigger className="h-12"><SelectValue placeholder="Pilih posisi" /></SelectTrigger><SelectContent><SelectItem value="anchor">Anchor</SelectItem><SelectItem value="flank">Flank</SelectItem><SelectItem value="pivot">Pivot</SelectItem><SelectItem value="goalkeeper">Kiper</SelectItem></SelectContent></Select></div>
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
                  value={isDataUrl(formData.roleDocument) ? formData.roleDocument : signedRoleDocument || formData.roleDocument || undefined}
                  onChange={(val, file) => handleImageChange("roleDocument", "roleDocumentFile", val, file)}
                />
              )}
              {activeRole === "manajer_klub" && (
                <ImageUpload
                  label="Surat Penugasan Klub / Dokumen Legal Klub *"
                  value={isDataUrl(formData.roleDocument) ? formData.roleDocument : signedRoleDocument || formData.roleDocument || undefined}
                  onChange={(val, file) => handleImageChange("roleDocument", "roleDocumentFile", val, file)}
                />
              )}
              {activeRole === "pelatih" && (
                <ImageUpload
                  label="Lisensi atau Surat Rekomendasi Kepelatihan"
                  value={isDataUrl(formData.roleDocument) ? formData.roleDocument : signedRoleDocument || formData.roleDocument || undefined}
                  onChange={(val, file) => handleImageChange("roleDocument", "roleDocumentFile", val, file)}
                />
              )}
              {activeRole === "pemantau" && (
                <ImageUpload
                  label="Surat Tugas / Rekomendasi Pemantauan"
                  value={isDataUrl(formData.roleDocument) ? formData.roleDocument : signedRoleDocument || formData.roleDocument || undefined}
                  onChange={(val, file) => handleImageChange("roleDocument", "roleDocumentFile", val, file)}
                />
              )}
              {activeRole === "pemain" && (
                <ImageUpload
                  label="Dokumen Identitas / Akta Kelahiran"
                  value={isDataUrl(formData.roleDocument) ? formData.roleDocument : signedRoleDocument || formData.roleDocument || undefined}
                  onChange={(val, file) => handleImageChange("roleDocument", "roleDocumentFile", val, file)}
                />
              )}
              {activeRole === "official_sekolah" && (
                <ImageUpload
                  label="Surat Tugas Sekolah / Dokumen Pembina *"
                  value={isDataUrl(formData.roleDocument) ? formData.roleDocument : signedRoleDocument || formData.roleDocument || undefined}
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
                  disabled={!isStep4Valid() || uploadingFields.size > 0}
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
              <div className="flex gap-3"><Button variant="outline" className="flex-1 h-12" onClick={handleBack}><ChevronLeft className="mr-2 h-5 w-5" />Kembali</Button><Button className="flex-1 h-12" onClick={handleSubmit} disabled={isLoading || uploadingFields.size > 0}>{isLoading ? <><Loader2 className="mr-2 h-5 w-5 animate-spin" />Mengirim...</> : uploadingFields.size > 0 ? "Mengunggah..." : "Kirim untuk Persetujuan"}</Button></div>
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
