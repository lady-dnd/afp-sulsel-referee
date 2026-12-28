import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useMyManagedEntities } from "@/hooks/useOrganizations";
import { useOrganizationSquad } from "@/hooks/useOrganizationSquad";
import {
  useCreateTournamentRegistrationCandidate,
  useSubmitTournamentEntry,
  useTournamentCategories,
  useTournamentRegistrationEntities,
  useTournamentRegistrationRoster,
  type TournamentCategory,
} from "@/hooks/useTournamentTeams";
import {
  useOrganizationCompetitionDetail,
  useOrganizerTournamentRegistrationContext,
} from "@/hooks/useOrganizationCompetitions";
import { DocumentUpload } from "@/components/ui/document-upload";
import { JerseyNumberField, RosterJerseySummary } from "@/components/tournament/RosterJerseyControls";
import { supabase } from "@/integrations/supabase/client";
import { useOrganizationOfficials } from "@/hooks/useOrganizationOfficials";
import {
  coachLicenseLevels,
  hasUniqueRequiredOfficials,
  calculateTournamentDepositAmount,
  getJerseyNumberIssues,
  isPlayerWithinBirthCutoff,
  validateFutsalRoster,
  type RegistrationOfficial,
  type RegistrationRosterEntry,
  type TournamentOfficialRole,
  type FutsalPosition,
} from "@/lib/tournamentRegistration";

interface OfficialForm {
  fullName: string;
  phone: string;
  idCardNumber: string;
  licenseType: string;
  licenseNumber: string;
}

const officialRoleLabels: Record<TournamentOfficialRole, string> = {
  HEAD_COACH: "Pelatih Kepala",
  ASSISTANT_COACH: "Asisten Pelatih",
  TEAM_MANAGER: "Manajer Tim",
  MEDIC: "Tenaga Medis",
  KITMAN: "Kitman",
};

const positions: FutsalPosition[] = ["GK", "ANKER", "FLANK", "PIVOT", "ALL_ROUND"];

function emptyOfficial(): OfficialForm {
  return { fullName: "", phone: "", idCardNumber: "", licenseType: "", licenseNumber: "" };
}

function RegisterTeam() {
  const { id: eventId } = Route.useParams();
  const { user, profile, role } = useAuth();
  const organizerRegistration = role === "panitia";
  const backDashboardPath = role === "panitia"
    ? "/organizer-dashboard"
    : role === "official_sekolah"
    ? "/school-dashboard"
    : role === "manajer_klub"
      ? "/club-dashboard"
      : "/events";
  const backDashboardLabel = role === "panitia"
    ? "Dashboard Penyelenggara"
    : role === "official_sekolah"
    ? "Dashboard Sekolah"
    : role === "manajer_klub"
      ? "Dashboard Klub"
      : "Daftar Event";
  const categories = useTournamentCategories(eventId, organizerRegistration);
  const managedEntities = useMyManagedEntities();
  const organizationEvent = useOrganizationCompetitionDetail({
    userId: user?.id,
    entityType: role === "official_sekolah" ? "school" : role === "manajer_klub" ? "club" : undefined,
    entityId: managedEntities.data?.find((entity) =>
      role === "official_sekolah" ? entity.entity_type === "school" : entity.entity_type === "club"
    )?.entity_id,
    eventId,
  });
  const organizerEvent = useOrganizerTournamentRegistrationContext({
    userId: user?.id,
    eventId,
    enabled: organizerRegistration,
  });
  const event = organizerRegistration ? organizerEvent : organizationEvent;
  const submitEntry = useSubmitTournamentEntry();
  const createCandidate = useCreateTournamentRegistrationCandidate();

  const [step, setStep] = useState(1);
  const [categoryId, setCategoryId] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [clubId, setClubId] = useState("");
  const [organizationSearch, setOrganizationSearch] = useState("");
  const [playerSearch, setPlayerSearch] = useState("");
  const [teamName, setTeamName] = useState("");
  const [managerName, setManagerName] = useState(organizerRegistration ? "" : profile?.full_name ?? "");
  const [managerPhone, setManagerPhone] = useState("");
  const [primaryColor, setPrimaryColor] = useState("Merah");
  const [secondaryColor, setSecondaryColor] = useState("Putih");
  const [selected, setSelected] = useState<Record<string, RegistrationRosterEntry>>({});
  const [officials, setOfficials] = useState<Record<TournamentOfficialRole, OfficialForm>>({
    HEAD_COACH: emptyOfficial(),
    ASSISTANT_COACH: emptyOfficial(),
    TEAM_MANAGER: emptyOfficial(),
    MEDIC: emptyOfficial(),
    KITMAN: emptyOfficial(),
  });
  const [enabledOptionalOfficials, setEnabledOptionalOfficials] = useState<TournamentOfficialRole[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<Record<string, unknown> | null>(null);
  const [permitPreview, setPermitPreview] = useState<string | null>(null);
  const [permitFile, setPermitFile] = useState<File | null>(null);

  const category: TournamentCategory | undefined = categories.data?.find((item) => item.id === categoryId);
  const isSchoolCategory = category?.category_type === "SEKOLAH_SD" || category?.category_type === "SEKOLAH_SMP" || category?.category_type === "SEKOLAH_SMA" || category?.category_type === "MAHASISWA";
  const isClubCategory = category?.category_type === "AKADEMI_USIA_DINI" || category?.category_type === "KLUB_UMUM";
  const isAfkCategory = category?.category_type === "KEJURDA_AFK";
  const paidCategoryMissingDeadline = Boolean(category && category.registration_fee > 0 && !category.registration_deadline);
  const availableCategories = (categories.data ?? []).filter((item) =>
    (organizerRegistration || item.slots_remaining > 0)
      && (!organizerRegistration || item.category_type !== "KEJURDA_AFK"),
  );
  const organizerEntities = useTournamentRegistrationEntities(
    eventId,
    categoryId,
    organizationSearch,
    organizerRegistration,
  );
  const availableEntities = organizerRegistration ? organizerEntities.data ?? [] : managedEntities.data ?? [];
  const schoolOptions = availableEntities
    .filter((entity) => entity.entity_type === "school" && entity.is_verified)
    .map((entity) => ({ id: entity.entity_id, name: entity.name, kabupaten_kota_id: entity.kabupaten_kota_id }));
  const clubOptions = availableEntities
    .filter((entity) => entity.entity_type === "club" && entity.is_verified)
    .map((entity) => ({ id: entity.entity_id, name: entity.name, kabupaten_kota_id: entity.kabupaten_kota_id }));
  const organizationType = isSchoolCategory ? "school" : isClubCategory ? "club" : undefined;
  const organizationId = isSchoolCategory ? schoolId || undefined : isClubCategory ? clubId || undefined : undefined;
  const organizationOfficials = useOrganizationOfficials(organizationType ?? "school", organizationId);
  const squad = useOrganizationSquad(isSchoolCategory ? "school" : isClubCategory ? "club" : isAfkCategory ? "region" : undefined,
    isSchoolCategory ? schoolId || undefined : isClubCategory ? clubId || undefined : isAfkCategory ? profile?.kabupaten_kota_id ?? undefined : undefined);
  const organizerRoster = useTournamentRegistrationRoster(
    eventId,
    categoryId,
    isSchoolCategory ? "school" : isClubCategory ? "club" : undefined,
    isSchoolCategory ? schoolId : clubId,
    playerSearch,
    false,
  );
  const registrationPlayers = organizerRegistration
    ? (organizerRoster.data ?? []).map((player) => ({
        id: player.id,
        full_name: player.full_name,
        date_of_birth: null,
        primary_position: player.primary_position,
        age_eligible: player.age_eligible,
      }))
    : (squad.data ?? []).map((player) => ({
        id: player.id,
        full_name: player.full_name,
        date_of_birth: player.date_of_birth,
        primary_position: player.primary_position,
        age_eligible: category
          ? isPlayerWithinBirthCutoff(player.date_of_birth, category.min_birth_date, category.max_birth_date)
          : true,
      }));
  const registrationRosterLoading = organizerRegistration ? organizerRoster.isLoading : squad.isLoading;
  const roster = useMemo(() => Object.values(selected), [selected]);
  const composition = useMemo(() => validateFutsalRoster(roster, category?.min_players ?? 10, category?.max_players ?? 14), [roster, category]);
  const jerseyNumberIssues = getJerseyNumberIssues(roster);
  const optionalRoles = ["ASSISTANT_COACH", "MEDIC", "KITMAN"] as const;
  const selectedSchool = schoolOptions.find((school) => school.id === schoolId);
  const selectedClub = clubOptions.find((club) => club.id === clubId);
  const selectedEntityRegionId = isSchoolCategory
    ? selectedSchool?.kabupaten_kota_id
    : isClubCategory
      ? selectedClub?.kabupaten_kota_id
      : undefined;
  const isGuestCrossRegion = Boolean(
    event.data?.tournament_scope !== "LOKAL_KABUPATEN" &&
    selectedEntityRegionId &&
    event.data?.kabupaten_kota_id &&
    selectedEntityRegionId !== event.data.kabupaten_kota_id
  );
  const isLocalRegistrationBlocked = Boolean(
    event.data?.tournament_scope === "LOKAL_KABUPATEN" &&
    selectedEntityRegionId &&
    event.data.kabupaten_kota_id &&
    selectedEntityRegionId !== event.data.kabupaten_kota_id
  );

  useEffect(() => {
    if (isSchoolCategory && schoolOptions.length === 1 && !schoolId) setSchoolId(schoolOptions[0].id);
  }, [isSchoolCategory, schoolOptions, schoolId]);

  useEffect(() => {
    if (isClubCategory && clubOptions.length === 1 && !clubId) setClubId(clubOptions[0].id);
  }, [isClubCategory, clubOptions, clubId]);

  useEffect(() => {
    setSelected({});
  }, [schoolId, clubId, categoryId]);

  useEffect(() => {
    setOfficials((current) => ({
      ...current,
      TEAM_MANAGER: { ...current.TEAM_MANAGER, fullName: managerName, phone: managerPhone },
    }));
  }, [managerName, managerPhone]);

  const togglePlayer = (playerId: string, checked: boolean) => {
    setSelected((current) => {
      const next = { ...current };
      if (checked) next[playerId] = { playerId, jerseyNumber: 0, position: "ALL_ROUND", isCaptain: false };
      else delete next[playerId];
      return next;
    });
  };

  const selectOrganizationOfficial = (role: TournamentOfficialRole, officialId: string) => {
    const official = organizationOfficials.data?.find((item) => item.id === officialId);
    if (!official) return;
    setOfficials((current) => ({
      ...current,
      [role]: {
        fullName: official.full_name,
        phone: official.phone,
        idCardNumber: official.nik,
        licenseType: official.license_type ?? "",
        licenseNumber: official.license_number ?? "",
      },
    }));
  };

  const updateOfficial = (role: TournamentOfficialRole, field: keyof OfficialForm, value: string) => {
    setOfficials((current) => ({ ...current, [role]: { ...current[role], [field]: value } }));
  };

  const buildOfficials = (): RegistrationOfficial[] => {
    const selectedRoles: TournamentOfficialRole[] = ["HEAD_COACH", "TEAM_MANAGER", ...enabledOptionalOfficials];
    return selectedRoles.map((officialRole) => ({
      role: officialRole,
      fullName: officials[officialRole].fullName.trim(),
      phone: officials[officialRole].phone.trim(),
      idCardNumber: officials[officialRole].idCardNumber.trim() || undefined,
      licenseType: officials[officialRole].licenseType.trim() || undefined,
      licenseNumber: officials[officialRole].licenseNumber.trim() || undefined,
    }));
  };

  const validateStep = (targetStep: number): boolean => {
    if (targetStep === 2) {
      if (!user || !category || !teamName.trim()
        || (!organizerRegistration && (!managerName.trim() || !managerPhone.trim()))) {
        toast.error("Lengkapi kategori, identitas tim, dan kontak manajer.");
        return false;
      }
      if (isSchoolCategory && !schoolId) {
        toast.error(organizerRegistration ? "Pilih sekolah peserta yang akan didaftarkan." : "Pilih sekolah resmi yang Anda kelola.");
        return false;
      }
      if (isLocalRegistrationBlocked) {
        toast.error("Kompetisi ini terbatas untuk sekolah lokal kabupaten tuan rumah.");
        return false;
      }
      if (!organizerRegistration && isGuestCrossRegion && !permitFile) {
        toast.error("Lampirkan Surat Dispensasi / Rekomendasi Kepala Sekolah untuk kontingen tamu.");
        return false;
      }
      if (isClubCategory && !clubId) {
        toast.error(organizerRegistration ? "Pilih klub peserta yang akan didaftarkan." : "Pilih klub resmi yang Anda kelola.");
        return false;
      }
    }
    if (targetStep === 3 && composition.errors.length) {
      toast.error(composition.errors[0]);
      return false;
    }
    if (targetStep === 4) {
      const submittedOfficials = buildOfficials();
      if (!hasUniqueRequiredOfficials(submittedOfficials)
        || submittedOfficials.some((official) => !official.fullName || !official.phone)
        || !officials.HEAD_COACH.idCardNumber.trim()
        || !officials.HEAD_COACH.licenseType.trim()
        || (officials.HEAD_COACH.licenseType !== "Belum Berlisensi"
          && !officials.HEAD_COACH.licenseNumber.trim())) {
        toast.error("Lengkapi data wajib Pelatih Kepala berlisensi dan Manajer Tim.");
        return false;
      }
      if (category && submittedOfficials.length > category.max_officials) {
        toast.error(`Kategori ini mengizinkan maksimal ${category.max_officials} ofisial.`);
        return false;
      }
    }
    return true;
  };

  const submit = async () => {
    if (organizerRegistration) {
      if (!user || !category || !teamName.trim()
        || (isSchoolCategory && !schoolId)
        || (isClubCategory && !clubId)) {
        toast.error("Pilih kategori dan organisasi, lalu isi nama calon tim.");
        return;
      }
      if (isLocalRegistrationBlocked) {
        toast.error("Kompetisi ini terbatas untuk organisasi lokal kabupaten tuan rumah.");
        return;
      }
      if (paidCategoryMissingDeadline) {
        toast.error("Kategori berbayar belum memiliki batas akhir pendaftaran. Minta panitia event melengkapinya.");
        return;
      }
      try {
        const result = await createCandidate.mutateAsync({
          eventId,
          categoryId: category.id,
          schoolId: isSchoolCategory ? schoolId : null,
          clubId: isClubCategory ? clubId : null,
          teamName: teamName.trim(),
        });
        setSubmissionResult(result);
        toast.success("Calon tim dikirim ke dashboard organisasi. Slot baru dipakai setelah dikonfirmasi.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Calon tim tidak dapat dibuat.");
      }
      return;
    }

    if (!validateStep(2) || !validateStep(3) || !validateStep(4) || !acknowledged || !category) {
      if (!acknowledged) toast.error("Setujui pernyataan keabsahan data sebelum mengirim.");
      return;
    }
    if (isLocalRegistrationBlocked) {
      toast.error("Kompetisi ini terbatas untuk sekolah lokal kabupaten tuan rumah.");
      return;
    }
    try {
      let crossRegionPermitUrl: string | null = null;
      if (isGuestCrossRegion) {
        if (!permitFile) {
          toast.error("Lampirkan Surat Dispensasi / Rekomendasi Kepala Sekolah untuk kontingen tamu.");
          return;
        }
        const fileExt = permitFile.name.split(".").pop() ?? "pdf";
        const filePath = `${user?.id}/cross-region-permits/${eventId}/${Date.now()}.${fileExt}`;
        const { error: uploadError } = await supabase.storage.from("documents").upload(filePath, permitFile);
        if (uploadError) throw new Error("Gagal mengunggah surat dispensasi: " + uploadError.message);
        crossRegionPermitUrl = filePath;
      }

      const result = await submitEntry.mutateAsync({
        eventId,
        categoryId: category.id,
        schoolId: isSchoolCategory ? schoolId : null,
        clubId: isClubCategory ? clubId : null,
        afkRegencyId: category.category_type === "KEJURDA_AFK" ? profile?.kabupaten_kota_id ?? null : null,
        teamName: teamName.trim(),
        managerName: managerName.trim(),
        managerPhone: managerPhone.trim(),
        officialColorPrimary: primaryColor,
        officialColorSecondary: secondaryColor,
        roster,
        officials: buildOfficials(),
        crossRegionPermitUrl,
      });
      setSubmissionResult(result);
      toast.success("Pendaftaran tim dan roster berhasil dikirim secara atomik.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pendaftaran tim tidak dapat diproses.");
    }
  };

  const stepTitles = organizerRegistration
    ? ["Calon Tim"]
    : ["Identitas Tim", "Susunan Pemain", "Ofisial Tim", "Review & Kirim"];
  const finalStep = organizerRegistration ? 1 : 4;
  const isSubmitting = submitEntry.isPending || createCandidate.isPending;

  if (event.isLoading || (!organizerRegistration && managedEntities.isLoading)) {
    return (
      <AppLayout title="Pendaftaran Tim">
        <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" /> Memuat detail kompetisi...
        </div>
      </AppLayout>
    );
  }

  if (event.isError) {
    return (
      <AppLayout title="Pendaftaran Tim">
        <div role="alert" className="m-4 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <p>Detail kompetisi tidak dapat dimuat.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void event.refetch()}>
            Coba lagi
          </Button>
        </div>
      </AppLayout>
    );
  }

  if (!event.data) {
    return (
      <AppLayout title="Pendaftaran Tim">
        <div className="m-4 rounded-md border p-4 text-sm text-muted-foreground">
          Kompetisi tidak tersedia untuk akun dan organisasi ini.
        </div>
      </AppLayout>
    );
  }

  if (event.data.status === "SELESAI") {
    return (
      <AppLayout title="Pendaftaran Tim">
        <div role="alert" className="m-4 rounded-md border p-4 text-sm">
          Kompetisi sudah selesai dan tidak menerima pendaftaran baru.
        </div>
      </AppLayout>
    );
  }

  if (event.data.region_eligibility !== "ELIGIBLE") {
    return (
      <AppLayout title="Pendaftaran Tim">
        <div role="alert" className="m-4 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          {event.data.region_eligibility_reason}
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout title="Pendaftaran Tim">
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex items-center gap-3">
          <Link to={backDashboardPath}>
            <Button variant="ghost" size="sm">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {backDashboardLabel}
            </Button>
          </Link>
          <Link to={`/events/${eventId}`}>
            <Button variant="ghost" size="icon" aria-label="Kembali"><ArrowLeft className="h-5 w-5" /></Button>
          </Link>
          <div>
            <h1 className="text-2xl font-semibold">Pendaftaran Tim</h1>
            <p className="text-sm text-muted-foreground">
              {organizerRegistration ? "Calon peserta turnamen" : "Pendaftaran resmi turnamen"} · Langkah {step} dari {finalStep}
            </p>
          </div>
        </div>

        {organizerRegistration && (
          <p className="max-w-3xl text-sm text-muted-foreground">
            Pilih sekolah atau klub peserta terverifikasi. Kepemilikan tim dan roster tetap ditautkan ke akun manager organisasi.
          </p>
        )}

        <nav className={`grid gap-2 ${organizerRegistration ? "grid-cols-1 max-w-xs" : "grid-cols-2 md:grid-cols-4"}`} aria-label="Tahap pendaftaran">
          {stepTitles.map((title, index) => (
            <div key={title} aria-current={step === index + 1 ? "step" : undefined}
              className={`border-b-2 px-2 py-3 text-sm ${step === index + 1 ? "border-primary font-semibold" : "border-muted text-muted-foreground"}`}>
              <span className="mr-2">0{index + 1}</span>{title}
            </div>
          ))}
        </nav>

        {step === 1 && <Card>
          <CardHeader><CardTitle>Identitas Tim dan Kategori</CardTitle></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label>Kategori Turnamen</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger><SelectValue placeholder="Pilih kategori dengan slot tersedia" /></SelectTrigger>
                <SelectContent>{availableCategories.map((item) => (
                  <SelectItem key={item.id} value={item.id}>{item.name} · sisa {item.slots_remaining} slot</SelectItem>
                ))}</SelectContent>
              </Select>
            </div>
            {category && <p className="text-sm text-muted-foreground md:col-span-2">
              Kuota pemain {category.min_players}-{category.max_players} · maksimal {category.max_teams} tim
              {organizerRegistration && <> · slot terkonfirmasi {category.total_registered_teams ?? 0}/{category.max_teams} · tersisa {category.slots_remaining ?? 0}</>}
              {" · batas "}{category.registration_deadline ? new Date(category.registration_deadline).toLocaleString("id-ID") : "tidak ditetapkan"}
              {organizerRegistration && category.registration_fee > 0 && <>
                {" · biaya "}{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(category.registration_fee)}
                {" · DP 50% "}{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(calculateTournamentDepositAmount(category.registration_fee))}
              </>}
            </p>}
            {organizerRegistration && paidCategoryMissingDeadline && <p role="alert" className="text-sm text-destructive md:col-span-2">Kategori berbayar belum dapat menerima calon peserta karena batas akhir pendaftaran belum ditetapkan.</p>}
            {organizerRegistration && (isSchoolCategory || isClubCategory) && <div className="space-y-2 md:col-span-2"><Label htmlFor="participant-organization-search">Cari organisasi peserta terverifikasi</Label><Input id="participant-organization-search" value={organizationSearch} onChange={(event) => setOrganizationSearch(event.target.value)} placeholder="Nama sekolah atau klub" /></div>}
            {isSchoolCategory && <div className="space-y-2 md:col-span-2"><Label>{organizerRegistration ? "Sekolah peserta" : "Sekolah resmi yang dikelola"}</Label><Select value={schoolId} onValueChange={setSchoolId}><SelectTrigger><SelectValue placeholder="Pilih sekolah" /></SelectTrigger><SelectContent>{schoolOptions.map((school) => <SelectItem key={school.id} value={school.id}>{school.name}</SelectItem>)}</SelectContent></Select>{organizerRegistration && organizerEntities.isLoading && <p className="text-xs text-muted-foreground">Memuat organisasi terverifikasi...</p>}</div>}
            {isClubCategory && <div className="space-y-2 md:col-span-2"><Label>{organizerRegistration ? "Klub peserta" : "Klub resmi yang dikelola"}</Label><Select value={clubId} onValueChange={setClubId}><SelectTrigger><SelectValue placeholder="Pilih klub" /></SelectTrigger><SelectContent>{clubOptions.map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select>{organizerRegistration && organizerEntities.isLoading && <p className="text-xs text-muted-foreground">Memuat organisasi terverifikasi...</p>}</div>}
            {organizerRegistration && category?.category_type === "KEJURDA_AFK" && <p className="text-sm text-muted-foreground md:col-span-2">Pendaftaran kontingen AFK tetap dilakukan oleh admin wilayah yang berwenang.</p>}
            {organizerRegistration && organizerEntities.isError && (isSchoolCategory || isClubCategory) && <p className="text-sm text-destructive md:col-span-2" role="alert">Daftar organisasi peserta gagal dimuat. Coba ulangi setelah detail event tersedia.</p>}
            {organizerRegistration && !organizerEntities.isLoading && !organizerEntities.isError && (isSchoolCategory || isClubCategory) && organizerEntities.data?.length === 0 && <p className="text-sm text-muted-foreground md:col-span-2">Tidak ada organisasi terverifikasi yang cocok dengan kategori dan cakupan wilayah event ini.</p>}
            {isLocalRegistrationBlocked && (
              <div className="md:col-span-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
                Kompetisi ini terbatas untuk sekolah lokal kabupaten tuan rumah. Sekolah dari luar daerah tidak dapat mendaftar.
              </div>
            )}
            {!organizerRegistration && isGuestCrossRegion && (
              <div className="md:col-span-2 space-y-2">
                <Label>Surat Dispensasi / Rekomendasi Kepala Sekolah (Wajib untuk Kontingen Tamu Luar Daerah)</Label>
                <DocumentUpload
                  value={permitPreview}
                  file={permitFile}
                  onChange={(preview, file) => { setPermitPreview(preview); setPermitFile(file); }}
                  required
                />
              </div>
            )}
            <div className="space-y-2"><Label>Nama Tim</Label><Input value={teamName} onChange={(event) => setTeamName(event.target.value)} /></div>
            {!organizerRegistration && <>
              <div className="space-y-2"><Label>Nama Manajer</Label><Input value={managerName} onChange={(event) => setManagerName(event.target.value)} /></div>
              <div className="space-y-2"><Label>Telepon Manajer</Label><Input value={managerPhone} onChange={(event) => setManagerPhone(event.target.value)} /></div>
              <div className="space-y-2"><Label>Warna Jersey Utama</Label><Input value={primaryColor} onChange={(event) => setPrimaryColor(event.target.value)} /></div>
              <div className="space-y-2"><Label>Warna Jersey Cadangan</Label><Input value={secondaryColor} onChange={(event) => setSecondaryColor(event.target.value)} /></div>
            </>}
          </CardContent>
        </Card>}

        {!organizerRegistration && step === 2 && <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Susunan Pemain Futsal</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {organizerRegistration && (schoolId || clubId) && <div className="space-y-2"><Label htmlFor="participant-player-search">Cari pemain terverifikasi berafiliasi</Label><Input id="participant-player-search" value={playerSearch} onChange={(event) => setPlayerSearch(event.target.value)} placeholder="Nama pemain" /></div>}
            <div className="flex flex-wrap justify-between gap-2 border-b pb-3 text-sm">
              <span>{composition.total} / {Math.min(category?.max_players ?? 14, 14)} Pemain Terpilih</span>
              <span>{composition.goalkeepers} Kiper · Wajib minimal 2</span>
            </div>
            {composition.errors.map((error) => <p key={error} className="text-sm text-destructive">{error}</p>)}
            {!schoolId && !clubId && <p className="text-sm text-muted-foreground">Pilih kategori dan entitas resmi pada langkah pertama untuk memuat skuad terafiliasi.</p>}
            {registrationPlayers.map((player) => {
              const isSelected = Boolean(selected[player.id]);
              const selection = selected[player.id];
              const ageEligible = organizerRegistration
                ? player.age_eligible
                : category ? isPlayerWithinBirthCutoff(player.date_of_birth ?? "", category.min_birth_date, category.max_birth_date) : true;
              return <div key={player.id} className="grid items-center gap-3 border-b py-3 md:grid-cols-[auto_minmax(0,1fr)_110px_140px_auto]">
                <Checkbox checked={isSelected} disabled={!ageEligible} onCheckedChange={(checked) => togglePlayer(player.id, checked === true)} aria-label={`Pilih ${player.full_name}`} />
                <div>
                  <p className="font-medium">{player.full_name}</p>
                  <p className="text-sm text-muted-foreground">{organizerRegistration ? "Usia memenuhi kategori" : `${player.date_of_birth} · `}{player.primary_position ?? "Posisi belum diisi"}</p>
                  <p className={`text-xs ${ageEligible ? "text-success" : "text-destructive"}`}>{ageEligible ? "Memenuhi cut-off usia" : "Di luar cut-off usia"} · Identitas terverifikasi</p>
                </div>
                {isSelected && selection && <>
                    <JerseyNumberField
                      playerName={player.full_name}
                      value={selection.jerseyNumber}
                      disabled={false}
                      issue={jerseyNumberIssues.get(player.id)}
                      onChange={(jerseyNumber) => setSelected((current) => ({ ...current, [player.id]: { ...selection, jerseyNumber } }))}
                    />
                  <Select value={selection.position} onValueChange={(position: FutsalPosition) => setSelected((current) => ({ ...current, [player.id]: { ...selection, position } }))}>
                    <SelectTrigger aria-label={`Posisi ${player.full_name}`}><SelectValue /></SelectTrigger>
                    <SelectContent>{positions.map((position) => <SelectItem key={position} value={position}>{position}</SelectItem>)}</SelectContent>
                  </Select>
                  <label className="flex items-center gap-2 text-sm"><Checkbox checked={selection.isCaptain} onCheckedChange={(checked) => setSelected((current) => Object.fromEntries(Object.entries(current).map(([id, entry]) => [id, { ...entry, isCaptain: id === player.id ? checked === true : false }])))} />Kapten</label>
                </>}
              </div>;
            })}
            {registrationRosterLoading && <p className="text-sm text-muted-foreground">Memuat roster terverifikasi...</p>}
            {!registrationRosterLoading && registrationPlayers.length === 0 && <p className="text-sm text-muted-foreground">Belum ada pemain verified dengan afiliasi aktif dan cut-off usia yang sesuai.</p>}
            {organizerRegistration && organizerRoster.isError && <p className="text-sm text-destructive" role="alert">Roster peserta tidak dapat dimuat. Pastikan organisasi terverifikasi dan memiliki afiliasi pemain aktif.</p>}
          </CardContent>
        </Card>}

        {!organizerRegistration && step === 3 && <Card>
          <CardHeader><CardTitle>Ofisial Tim dan Lisensi</CardTitle></CardHeader>
          <CardContent className="space-y-6">
            {(["HEAD_COACH", "TEAM_MANAGER"] as const).map((officialRole) => <section key={officialRole} className="space-y-3 border-b pb-5">
              <h2 className="font-medium">{officialRoleLabels[officialRole]} <span className="text-destructive">*</span></h2>
              <div className="space-y-3">
                <Select
                  onValueChange={(officialId) => selectOrganizationOfficial(officialRole, officialId)}
                >
                  <SelectTrigger aria-label={officialRoleLabels[officialRole]}>
                    <SelectValue placeholder={`Pilih ${officialRoleLabels[officialRole]} dari daftar organisasi`} />
                  </SelectTrigger>
                  <SelectContent>
                    {(organizationOfficials.data ?? []).filter((official) =>
                      official.is_active && official.roles.includes(officialRole)
                    ).map((official) => (
                      <SelectItem key={official.id} value={official.id}>
                        {official.full_name} · NIK {official.nik.replace(/\d(?=\d{4})/g, "*")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {officials[officialRole].fullName && (
                  <p className="text-sm text-muted-foreground">
                    {officials[officialRole].fullName} · {officials[officialRole].phone}
                    {officialRole === "HEAD_COACH" && officials.HEAD_COACH.licenseType
                      ? ` · ${officials.HEAD_COACH.licenseType}${officials.HEAD_COACH.licenseNumber ? ` · ${officials.HEAD_COACH.licenseNumber}` : ""}`
                      : ""}
                  </p>
                )}
              </div>
            </section>)}
            <section className="space-y-3">
              <h2 className="font-medium">Ofisial Tambahan</h2>
              {optionalRoles.map((officialRole) => {
                const enabled = enabledOptionalOfficials.includes(officialRole);
                return <div key={officialRole} className="space-y-3 border-b pb-4">
                  <label className="flex items-center gap-2 text-sm"><Checkbox checked={enabled} onCheckedChange={(checked) => setEnabledOptionalOfficials((current) => checked === true ? [...current, officialRole] : current.filter((entry) => entry !== officialRole))} />{officialRoleLabels[officialRole]}</label>
                  {enabled && <div className="space-y-3">
                    <Select onValueChange={(officialId) => selectOrganizationOfficial(officialRole, officialId)}>
                      <SelectTrigger aria-label={officialRoleLabels[officialRole]}>
                        <SelectValue placeholder={`Pilih ${officialRoleLabels[officialRole]} dari daftar organisasi`} />
                      </SelectTrigger>
                      <SelectContent>
                        {(organizationOfficials.data ?? []).filter((official) =>
                          official.is_active && official.roles.includes(officialRole)
                        ).map((official) => (
                          <SelectItem key={official.id} value={official.id}>
                            {official.full_name} · NIK {official.nik.replace(/\d(?=\d{4})/g, "*")}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {officials[officialRole].fullName && (
                      <p className="text-sm text-muted-foreground">{officials[officialRole].fullName} · {officials[officialRole].phone}</p>
                    )}
                  </div>}
                </div>;
              })}
              <p className="text-xs text-muted-foreground">Total: {2 + enabledOptionalOfficials.length} / {category?.max_officials ?? 4} ofisial kategori.</p>
            </section>
          </CardContent>
        </Card>}

        {!organizerRegistration && step === 4 && <Card>
          <CardHeader><CardTitle>Review Regulasi dan Konfirmasi</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <dl className="grid gap-3 border-b pb-4 text-sm md:grid-cols-2">
              <div><dt className="text-muted-foreground">Tim</dt><dd className="font-medium">{teamName || "Belum diisi"}</dd></div>
              <div><dt className="text-muted-foreground">Kategori</dt><dd className="font-medium">{category?.name ?? "Belum dipilih"}</dd></div>
              <div><dt className="text-muted-foreground">Jumlah pemain</dt><dd>{composition.total} pemain · {composition.goalkeepers} kiper · {roster.filter((item) => item.isCaptain).length} kapten</dd></div>
              <div><dt className="text-muted-foreground">Ofisial</dt><dd>{2 + enabledOptionalOfficials.length} orang</dd></div>
              <div><dt className="text-muted-foreground">Warna jersey</dt><dd>{primaryColor} / {secondaryColor}</dd></div>
              <div><dt className="text-muted-foreground">Biaya pendaftaran</dt><dd className="font-medium">{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(category?.registration_fee ?? 0)}</dd></div>
            </dl>
            <RosterJerseySummary roster={roster.map((player) => ({
              ...player,
              fullName: registrationPlayers.find((candidate) => candidate.id === player.playerId)?.full_name ?? "Pemain",
            }))} />
            <div className="border-l-2 border-muted pl-3 text-sm text-muted-foreground">Rekening tujuan panitia belum tersedia pada konfigurasi kategori. Silakan konfirmasi kanal pembayaran resmi kepada panitia sebelum melakukan transfer.</div>
            <label className="flex items-start gap-3 text-sm"><Checkbox checked={acknowledged} onCheckedChange={(checked) => setAcknowledged(checked === true)} /><span>Saya menyatakan data tim, pemain, afiliasi, dan lisensi ofisial benar serta sesuai regulasi turnamen dan FFI.</span></label>
          </CardContent>
        </Card>}

        {submissionResult && <Card><CardContent className="flex items-start gap-3 pt-6"><BadgeCheck className="h-6 w-6 text-success" /><div><p className="font-medium">Pendaftaran tersimpan</p><p className="text-sm text-muted-foreground">ID tim: {String(submissionResult.team_id ?? "-")} · Status: {String(submissionResult.status ?? "SUBMITTED")}</p></div></CardContent></Card>}

        <div className="flex justify-between gap-3">
          <Button variant="outline" onClick={() => setStep((current) => Math.max(1, current - 1))} disabled={step === 1 || submitEntry.isPending}><ArrowLeft className="mr-2 h-4 w-4" />Kembali</Button>
          {step < finalStep ? <Button onClick={() => { if (validateStep(step + 1)) setStep((current) => current + 1); }} disabled={isLocalRegistrationBlocked || paidCategoryMissingDeadline}>Lanjut</Button> : <Button onClick={() => void submit()} disabled={isSubmitting || Boolean(submissionResult) || isLocalRegistrationBlocked || paidCategoryMissingDeadline || (!organizerRegistration && isGuestCrossRegion && !permitFile)}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {organizerRegistration ? "Kirim Calon Tim" : "Kirim Pendaftaran Resmi"}
          </Button>}
        </div>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/register-team")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Pendaftaran Tim - AFP Sulsel" },
      { name: "description", content: "Pendaftaran dan skrining otomatis roster tim turnamen AFP Sulsel." },
      { property: "og:title", content: "Pendaftaran Tim - AFP Sulsel" },
      { property: "og:description", content: "Pilih asal tim, susun roster, dan jalankan skrining afiliasi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia", "manajer_klub", "official_sekolah"]} requireProfileComplete>
      <RegisterTeam />
    </ProtectedRoute>
  ),
});
