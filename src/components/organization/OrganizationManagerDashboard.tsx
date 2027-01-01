import { useEffect, useEffectEvent, useMemo, useState } from "react";
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  CreditCard,
  GraduationCap,
  LoaderCircle,
  Search,
  ShieldCheck,
  X,
  UsersRound,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { BannerCarousel } from "@/components/banners/BannerCarousel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { OrganizationMatchesTab } from "@/components/organization/OrganizationMatchesTab";
import { AffiliationInvitationPanel } from "@/components/organization/AffiliationInvitationPanel";
import { supabase } from "@/integrations/supabase/client";
import type { PlayerRow } from "@/integrations/supabase/playerTypes";
import { useOrganizationCompetitions } from "@/hooks/useOrganizationCompetitions";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { useUpdateOrganizationProfile } from "@/hooks/useOrganizationProfile";
import { useOrganizationSquad } from "@/hooks/useOrganizationSquad";
import {
  createPlayerPhotoSignedUrl,
  useSubmitPlayerIdentityCorrection,
  useUpdatePlayerProfile,
  usePlayerMutations,
  useSubmitPlayerMutation,
  useReviewPlayerMutation,
  useMarkPlayerGraduated,
} from "@/hooks/usePlayers";
import { useOrganizationTeams } from "@/hooks/useOrganizationTeams";
import {
  useOrganizationOfficials,
  useUpsertOrganizationOfficial,
} from "@/hooks/useOrganizationOfficials";
import {
  useMyTournamentRegistrationCandidates,
  useMyTournamentRegistrationTeams,
  useRespondToTournamentRegistrationCandidate,
  type TournamentRegistrationCandidate,
} from "@/hooks/useTournamentTeams";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";
import {
  useOrganizationVerificationHistory,
  useRegisterClub,
  useRegisterSchool,
  useResubmitOrganizationVerification,
  type OrganizationVerificationHistoryItem,
} from "@/hooks/useOrganizations";
import { useSignedUrl } from "@/hooks/useSignedUrl";
import {
  detectSchoolTier,
  findUniqueSchoolByNpsn,
  getSchoolRegistrationFields,
  isSchoolInSulsel,
  searchSchoolsSulsel,
  type KemdikbudSchoolItem,
} from "@/lib/npsnService";
import { coachLicenseLevels, type TournamentOfficialRole } from "@/lib/tournamentRegistration";
import { useNavigate } from "@/lib/navigation";
import { toast } from "sonner";

interface OrganizationManagerDashboardProps {
  entityType: "club" | "school";
}

interface OrganizationResubmissionDraft {
  name: string;
  identifier: string;
  kabupatenKotaId: string;
  address: string;
  phone: string;
  email: string;
}

function OrganizationPlayerPhoto({ player }: { player: PlayerRow }) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (player.photo_url) {
      void createPlayerPhotoSignedUrl(player.photo_url)
        .then((url) => {
          if (active) setPhotoUrl(url);
        })
        .catch(() => {
          if (active) setPhotoUrl(null);
        });
    } else {
      setPhotoUrl(null);
    }
    return () => {
      active = false;
    };
  }, [player.barcode_value, player.photo_url, player.verification_status]);

  return (
    <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
      {photoUrl ? (
        <img
          src={photoUrl}
          alt={`Foto ${player.full_name}`}
          className="h-full w-full object-cover"
          onError={() => setPhotoUrl(null)}
        />
      ) : (
        <UsersRound className="h-5 w-5 text-muted-foreground" />
      )}
    </span>
  );
}

function OrganizationVerificationHistoryTimeline({
  items,
  isLoading,
  isError,
}: {
  items: OrganizationVerificationHistoryItem[];
  isLoading: boolean;
  isError: boolean;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">Riwayat Verifikasi</h3>
      {isLoading && <p className="text-sm text-muted-foreground">Memuat riwayat...</p>}
      {isError && <p role="alert" className="text-sm text-destructive">Riwayat verifikasi tidak dapat dimuat.</p>}
      <ol className="space-y-3">
        {items.map((item) => {
          const reason = item.new_data?.verification_notes ?? item.old_data?.verification_notes;
          const action = item.action === "organization_verification_rejected"
            ? "Ditolak"
            : item.action === "organization_verification_approved"
              ? "Disetujui"
              : item.action === "organization_verification_resubmitted"
                ? "Diajukan ulang"
                : item.action === "organization_verification_requeued"
                  ? "Dikembalikan ke antrean oleh admin"
                  : item.action === "organization_verification_submitted"
                    ? "Didaftarkan"
                    : item.action === "organization_verification_snapshot"
                      ? "Status saat histori dimulai"
                      : "Status verifikasi diperbarui";
          return (
            <li key={item.id} className="border-l-2 border-border pl-3 text-sm">
              <p className="font-medium">{action}</p>
              <p className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString("id-ID")}</p>
              {typeof reason === "string" && reason && <p className="mt-1">Catatan: {reason}</p>}
            </li>
          );
        })}
      </ol>
      {!isLoading && !isError && !items.length && (
        <p className="text-sm text-muted-foreground">Belum ada riwayat verifikasi.</p>
      )}
    </div>
  );
}

export function OrganizationManagerDashboard({ entityType }: OrganizationManagerDashboardProps) {
  const navigate = useNavigate();
  const { user, profile, role, kabupatenKotaId } = useAuth();
  const summary = useMyOrganizationSummary(entityType);
  const { data: regions = [] } = useKabupatenKotaList();
  const entity = summary.data?.entity_type === entityType ? summary.data : null;
  const otherEntity = summary.data && summary.data.entity_type !== entityType ? summary.data : null;
  const verificationHistory = useOrganizationVerificationHistory(entityType, entity?.entity_id);
  const verificationDocument = useSignedUrl(entity?.verification_document_path ?? null, "organization-verification");
  const squad = useOrganizationSquad(entityType, entity?.entity_id, true);
  const teams = useOrganizationTeams(entityType, entity?.entity_id);
  const organizationOfficials = useOrganizationOfficials(entityType, entity?.entity_id);
  const upsertOfficial = useUpsertOrganizationOfficial();
  const tournamentCandidates = useMyTournamentRegistrationCandidates(entityType, entity?.entity_id);
  const tournamentTeams = useMyTournamentRegistrationTeams(entityType, entity?.entity_id);
  const respondToCandidate = useRespondToTournamentRegistrationCandidate();
  const [tournamentScope, setTournamentScope] = useState<"eligible" | "local" | "cross_region">("eligible");
  const competitions = useOrganizationCompetitions({
    userId: user?.id,
    entityType,
    entityId: entity?.entity_id,
    regionId: entity?.kabupaten_kota_id ?? kabupatenKotaId,
  });
  const visibleEvents = useMemo(() => {
    return (competitions.data ?? []).filter((event) => {
      const scope = event.tournament_scope ?? "LOKAL_KABUPATEN";
      if (tournamentScope === "local") return scope === "LOKAL_KABUPATEN";
      if (tournamentScope === "cross_region") {
        return ["LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"].includes(scope);
      }
      return true;
    });
  }, [competitions.data, tournamentScope]);
  const registerSchool = useRegisterSchool();
  const registerClub = useRegisterClub();
  const resubmitOrganization = useResubmitOrganizationVerification();
  const updateProfile = useUpdateOrganizationProfile();
  const isSchool = entityType === "school";
  const isAdmin = role === "admin_provinsi" || role === "admin_kab_kota";
  const canRegister = role === (isSchool ? "official_sekolah" : "manajer_klub");

  const [schoolSearch, setSchoolSearch] = useState("");
  const [schoolResults, setSchoolResults] = useState<KemdikbudSchoolItem[]>([]);
  const [isSearchingSchools, setIsSearchingSchools] = useState(false);
  const [schoolSearchError, setSchoolSearchError] = useState(false);
  const [selectedSchoolFromApi, setSelectedSchoolFromApi] = useState<KemdikbudSchoolItem | null>(null);
  const [schoolName, setSchoolName] = useState("");
  const [npsn, setNpsn] = useState("");
  const [schoolTier, setSchoolTier] = useState("");
  const [clubName, setClubName] = useState("");
  const [clubCode, setClubCode] = useState("");
  const [regionId, setRegionId] = useState(kabupatenKotaId ?? "");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [resubmissionDraft, setResubmissionDraft] = useState<OrganizationResubmissionDraft | null>(null);
  const [resubmissionFile, setResubmissionFile] = useState<File | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileAddress, setProfileAddress] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profileLogoUrl, setProfileLogoUrl] = useState("");
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerRow | null>(null);
  const [selectedEditPlayer, setSelectedEditPlayer] = useState<PlayerRow | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});
  const [selectedCorrectionPlayer, setSelectedCorrectionPlayer] = useState<PlayerRow | null>(null);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionDraft, setCorrectionDraft] = useState<Record<string, string>>({});
  const [squadStatus, setSquadStatus] = useState<"all" | "verified" | "pending" | "rejected">("all");
  const [squadSearch, setSquadSearch] = useState("");
  const [tournamentSearch, setTournamentSearch] = useState("");
  const [tournamentStatus, setTournamentStatus] = useState<"all" | "upcoming" | "ongoing" | "finished">("all");
  const updatePlayer = useUpdatePlayerProfile();
  const submitIdentityCorrection = useSubmitPlayerIdentityCorrection();
  const mutations = usePlayerMutations(Boolean(entity?.entity_id));
  const submitMutation = useSubmitPlayerMutation();
  const reviewMutation = useReviewPlayerMutation();
  const markGraduated = useMarkPlayerGraduated();
  const [mutationPlayer, setMutationPlayer] = useState<PlayerRow | null>(null);
  const [mutationType, setMutationType] = useState<"transfer" | "loan" | "school_move" | "graduated">("transfer");
  const [mutationTargetId, setMutationTargetId] = useState("");
  const [mutationTargetName, setMutationTargetName] = useState("");
  const [mutationLoanEnd, setMutationLoanEnd] = useState("");
  const [mutationReason, setMutationReason] = useState("");
  const [candidateToConfirm, setCandidateToConfirm] = useState<TournamentRegistrationCandidate | null>(null);
  const [candidatePermitFile, setCandidatePermitFile] = useState<File | null>(null);
  const [confirmManagerName, setConfirmManagerName] = useState(profile?.full_name ?? "");
  const [confirmManagerPhone, setConfirmManagerPhone] = useState("");
  const [officialNik, setOfficialNik] = useState("");
  const [officialName, setOfficialName] = useState("");
  const [officialPhone, setOfficialPhone] = useState("");
  const [officialRole, setOfficialRole] = useState<TournamentOfficialRole>("HEAD_COACH");
  const [officialLicenseType, setOfficialLicenseType] = useState("");
  const [officialLicenseNumber, setOfficialLicenseNumber] = useState("");

  const selectSchool = (school: KemdikbudSchoolItem) => {
    const fields = getSchoolRegistrationFields(school, regions);
    if (!isSchoolInSulsel(school, regions) || !fields.regionId) {
      toast.error("Lokasi sekolah dari data referensi belum cocok dengan wilayah AFK Sulsel.");
      return;
    }
    setSelectedSchoolFromApi(school);
    setSchoolName(fields.name);
    setNpsn(fields.npsn);
    setSchoolTier(fields.tier);
    setRegionId(fields.regionId);
    setAddress(fields.address);
    setSchoolSearch("");
    setSchoolResults([]);
    setIsSearchingSchools(false);
    setSchoolSearchError(false);
    toast.info("Data referensi sekolah dimuat. NPSN, nama, dan wilayah dikunci untuk menjaga kecocokan data.");
  };

  const handleSchoolSearchResults = useEffectEvent(
    (query: string, results: KemdikbudSchoolItem[]) => {
      const exactSchool = findUniqueSchoolByNpsn(query, results);
      if (
        exactSchool
        && isSchoolInSulsel(exactSchool, regions)
        && getSchoolRegistrationFields(exactSchool, regions).regionId
      ) {
        selectSchool(exactSchool);
        return;
      }
      setSchoolResults(results);
      setIsSearchingSchools(false);
      setSchoolSearchError(false);
    },
  );

  useEffect(() => {
    const query = schoolSearch.trim();
    if (!isSchool || summary.data || (query.length < 3 && !/^\d{8}$/.test(query))) {
      setSchoolResults([]);
      setIsSearchingSchools(false);
      setSchoolSearchError(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => {
      setIsSearchingSchools(true);
      void searchSchoolsSulsel(query, controller.signal).then((results) => {
        if (active) handleSchoolSearchResults(query, results);
      }).catch(() => {
        if (!active) return;
        setSchoolResults([]);
        setIsSearchingSchools(false);
        setSchoolSearchError(true);
      });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
    // Effect Events are intentionally omitted from the dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSchool, schoolSearch, summary.data]);

  const saveOrganizationOfficial = async () => {
    if (!entity?.entity_id) {
      toast.error(`Daftarkan ${isSchool ? "sekolah" : "klub"} terlebih dahulu.`);
      return;
    }
    if (!/^\d{16}$/.test(officialNik)) {
      toast.error("NIK harus terdiri dari 16 digit.");
      return;
    }
    if (!officialName.trim() || !officialPhone.trim()) {
      toast.error("Nama lengkap dan nomor telepon ofisial wajib diisi.");
      return;
    }
    if (
      officialRole === "HEAD_COACH"
      && (!officialLicenseType
        || (officialLicenseType !== "Belum Berlisensi" && !officialLicenseNumber.trim()))
    ) {
      toast.error("Lengkapi jenis dan nomor lisensi Pelatih Kepala.");
      return;
    }

    try {
      await upsertOfficial.mutateAsync({
        entityType,
        entityId: entity.entity_id,
        nik: officialNik,
        fullName: officialName,
        phone: officialPhone,
        roles: [officialRole],
        licenseType: officialRole === "HEAD_COACH" ? officialLicenseType : undefined,
        licenseNumber:
          officialRole === "HEAD_COACH" && officialLicenseType !== "Belum Berlisensi"
            ? officialLicenseNumber
            : undefined,
      });
      setOfficialNik("");
      setOfficialName("");
      setOfficialPhone("");
      setOfficialRole("HEAD_COACH");
      setOfficialLicenseType("");
      setOfficialLicenseNumber("");
      toast.success("Data ofisial organisasi disimpan.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Data ofisial tidak dapat disimpan.");
    }
  };

  const registerEntity = async () => {
    if (summary.isLoading || summary.isError || summary.data) {
      toast.error(
        "Status entitas belum dapat dipastikan atau akun sudah terhubung dengan entitas.",
      );
      return;
    }
    if (!regionId || !address.trim() || !phone.trim() || !email.trim()) {
      toast.error("Lengkapi wilayah, alamat, telepon, dan email.");
      return;
    }

    try {
      if (isSchool) {
        if (!schoolName.trim() || !/^\d{8}$/.test(npsn) || !schoolTier) {
          toast.error("Lengkapi nama, NPSN 8 digit, dan jenjang sekolah.");
          return;
        }
        await registerSchool.mutateAsync({
          name: schoolName.trim(),
          npsn,
          kabupaten_kota_id: regionId,
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
        });
      } else {
        const normalizedCode = clubCode.trim().toUpperCase();
        if (!clubName.trim() || !/^[A-Z0-9][A-Z0-9-]{2,49}$/.test(normalizedCode)) {
          toast.error("Lengkapi nama dan kode klub 3-50 karakter.");
          return;
        }
        await registerClub.mutateAsync({
          name: clubName.trim(),
          code: normalizedCode,
          kabupaten_kota_id: regionId,
          address: address.trim(),
          phone: phone.trim(),
          email: email.trim(),
        });
      }
      toast.success(
        `${isSchool ? "Sekolah" : "Klub"} berhasil didaftarkan dan menunggu verifikasi.`,
      );
      setSchoolName("");
      setNpsn("");
      setSchoolTier("");
      setClubName("");
      setClubCode("");
      setAddress("");
      setPhone("");
      setEmail("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pendaftaran entitas gagal.");
    }
  };

  const openProfile = () => {
    if (!entity) return;
    setProfileAddress(entity.address ?? "");
    setProfilePhone(entity.phone ?? "");
    setProfileEmail(entity.email ?? "");
    setProfileLogoUrl(entity.logo_url ?? "");
    setProfileOpen(true);
  };

  const saveProfile = async () => {
    if (!entity) return;
    try {
      await updateProfile.mutateAsync({
        entityType,
        entityId: entity.entity_id,
        address: profileAddress,
        phone: profilePhone,
        email: profileEmail,
        logoUrl: profileLogoUrl,
      });
      setProfileOpen(false);
      toast.success("Profil entitas berhasil diperbarui.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Profil gagal diperbarui.");
    }
  };

  const beginOrganizationResubmission = () => {
    if (!entity) return;
    setResubmissionDraft({
      name: entity.name,
      identifier: isSchool ? entity.npsn ?? "" : entity.code ?? "",
      kabupatenKotaId: entity.kabupaten_kota_id,
      address: entity.address ?? "",
      phone: entity.phone ?? "",
      email: entity.email ?? "",
    });
    setResubmissionFile(null);
  };

  const submitOrganizationResubmission = async () => {
    if (!entity || !user?.id || !resubmissionDraft) return;
    const identifier = resubmissionDraft.identifier.trim().toUpperCase();
    if (
      !resubmissionDraft.name.trim()
      || !resubmissionDraft.kabupatenKotaId
      || !resubmissionDraft.address.trim()
      || !resubmissionDraft.phone.trim()
      || !resubmissionDraft.email.trim()
      || (isSchool ? !/^\d{8}$/.test(identifier) : !/^[A-Z0-9][A-Z0-9-]{2,49}$/.test(identifier))
    ) {
      toast.error(isSchool
        ? "Lengkapi nama, NPSN 8 digit, wilayah, alamat, telepon, dan email."
        : "Lengkapi nama, kode klub, wilayah, alamat, telepon, dan email.");
      return;
    }

    let uploadedPath: string | null = null;
    try {
      if (resubmissionFile) {
        const mimeTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
        if (!mimeTypes.includes(resubmissionFile.type) || resubmissionFile.size > 5 * 1024 * 1024) {
          toast.error("Berkas harus berupa PDF atau gambar maksimal 5 MB.");
          return;
        }
        const extension = resubmissionFile.type === "application/pdf"
          ? "pdf"
          : resubmissionFile.type === "image/png"
            ? "png"
            : resubmissionFile.type === "image/webp"
              ? "webp"
              : "jpg";
        uploadedPath = `${user.id}/organization-verification/${entityType}/${entity.entity_id}/${crypto.randomUUID()}.${extension}`;
        const { error } = await supabase.storage.from("organization-verification").upload(uploadedPath, resubmissionFile, {
          contentType: resubmissionFile.type,
          upsert: false,
        });
        if (error) throw new Error(error.message);
      }

      await resubmitOrganization.mutateAsync({
        entityType,
        entityId: entity.entity_id,
        name: resubmissionDraft.name.trim(),
        identifier,
        kabupatenKotaId: resubmissionDraft.kabupatenKotaId,
        address: resubmissionDraft.address.trim(),
        phone: resubmissionDraft.phone.trim(),
        email: resubmissionDraft.email.trim(),
        verificationDocumentPath: uploadedPath ?? undefined,
      });
      setResubmissionDraft(null);
      setResubmissionFile(null);
      toast.success("Perbaikan dikirim. Profil kembali menunggu verifikasi.");
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage.from("organization-verification").remove([uploadedPath]);
      }
      toast.error(error instanceof Error ? error.message : "Pengajuan ulang gagal dikirim.");
    }
  };

  const openCandidateConfirmation = (candidate: TournamentRegistrationCandidate) => {
    setCandidateToConfirm(candidate);
    setCandidatePermitFile(null);
    setConfirmManagerName(profile?.full_name ?? "");
    setConfirmManagerPhone(entity?.phone ?? "");
  };

  const confirmCandidate = async () => {
    if (!candidateToConfirm || !confirmManagerName.trim() || !confirmManagerPhone.trim()) {
      toast.error("Lengkapi nama dan telepon manajer organisasi untuk mengonfirmasi tim.");
      return;
    }
    try {
      let crossRegionPermitPath: string | null = null;
      if (candidateToConfirm.requires_cross_region_letter) {
        if (!candidatePermitFile) {
          toast.error("Unggah Surat Dispensasi / Rekomendasi Kepala Sekolah untuk menerima undangan ini.");
          return;
        }
        const allowedMimeTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
        if (!allowedMimeTypes.includes(candidatePermitFile.type) || candidatePermitFile.size > 5 * 1024 * 1024) {
          toast.error("Surat harus berupa PDF atau gambar maksimal 5 MB.");
          return;
        }
        const extension = candidatePermitFile.name.split(".").pop()?.toLowerCase() || "pdf";
        crossRegionPermitPath = `${user?.id}/cross-region-permits/${candidateToConfirm.event_id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("documents").upload(crossRegionPermitPath, candidatePermitFile, {
          contentType: candidatePermitFile.type,
          upsert: false,
        });
        if (uploadError) throw new Error(uploadError.message);
      }
      const result = await respondToCandidate.mutateAsync({
        candidateId: candidateToConfirm.candidate_id,
        accept: true,
        managerName: confirmManagerName.trim(),
        managerPhone: confirmManagerPhone.trim(),
        crossRegionPermitUrl: crossRegionPermitPath,
      });
      const teamId = typeof result.team_id === "string" ? result.team_id : "";
      const eventId = candidateToConfirm.event_id;
      setCandidateToConfirm(null);
      toast.success("Tim dikonfirmasi dan slot turnamen berhasil diamankan.");
      if (teamId) navigate(`/events/${eventId}/team/${teamId}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Konfirmasi tim gagal. Kuota mungkin sudah berubah.");
    }
  };

  const declineCandidate = async (candidate: TournamentRegistrationCandidate) => {
    try {
      await respondToCandidate.mutateAsync({ candidateId: candidate.candidate_id, accept: false });
      toast.success("Undangan calon tim ditolak.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Undangan tidak dapat ditolak.");
    }
  };

  const isRegistering = registerSchool.isPending || registerClub.isPending;
  const title = isSchool ? "Dashboard Sekolah" : "Dashboard Klub";
  const legalTitle = isSchool ? "Profil & Legalitas Sekolah" : "Legalitas & Berkas Klub";

  return (
    <AppLayout
      title={title}
      eyebrow={isSchool ? "Manajemen sekolah" : "Manajemen klub"}
      description={isSchool ? "Kelola siswa-atlet, ofisial, dan turnamen sekolah." : "Kelola skuad, ofisial, dan turnamen klub."}
    >
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        {summary.isError && (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
          >
            Profil organisasi gagal dimuat. Pendaftaran dikunci sampai status dapat dipastikan.
          </div>
        )}
        {summary.isLoading && (
          <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Memuat profil organisasi...
          </div>
        )}

        <BannerCarousel
          placement="dashboard"
          regionId={profile?.kabupaten_kota_id ?? kabupatenKotaId ?? undefined}
          role={role ?? undefined}
        />

        {entity?.is_verified && entity.entity_id && (
          <AffiliationInvitationPanel entityType={entityType} entityId={entity.entity_id} />
        )}

        {otherEntity && (
          <Card>
            <CardHeader>
              <CardTitle>Entitas akun sudah terdaftar</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm">
                Akun ini sudah terhubung dengan{" "}
                {otherEntity.entity_type === "school" ? "sekolah" : "klub"} {otherEntity.name}. Satu
                akun tidak dapat mendaftarkan entitas tambahan.
              </p>
              <Button
                variant="outline"
                onClick={() => navigate(otherEntity.entity_type === "school" ? "/school-dashboard" : "/club-dashboard")}
              >
                Buka organisasi saya
              </Button>
            </CardContent>
          </Card>
        )}

        {!summary.isLoading && !summary.isError && !summary.data && canRegister && (
          <Card>
            <CardHeader>
              <CardTitle>
                {isSchool
                  ? "Daftarkan Profil Resmi Sekolah Anda"
                  : "Daftarkan Profil Resmi Klub Futsal Anda"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {isSchool && (
                <div className="space-y-2">
                  <Label htmlFor="dashboard-school-search">
                    Cari sekolah dengan NPSN atau nama
                  </Label>
                  <div className="relative">
                    <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="dashboard-school-search"
                      className="pl-9 pr-10"
                      value={schoolSearch}
                      onChange={(event) => {
                        setSchoolSearch(event.target.value);
                        setSelectedSchoolFromApi(null);
                        setSchoolResults([]);
                        setSchoolSearchError(false);
                      }}
                      placeholder="Ketik 8 digit NPSN atau nama sekolah..."
                      aria-controls="dashboard-school-results"
                    />
                    {isSearchingSchools && (
                      <LoaderCircle className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" />
                    )}
                  </div>
                  {schoolSearchError && (
                    <p role="alert" className="text-sm text-destructive">
                      Layanan data sekolah sedang tidak tersedia. Input manual tetap dapat diajukan, tetapi wajib diverifikasi oleh admin.
                    </p>
                  )}
                  {(schoolResults.length > 0 ||
                    (schoolSearch.trim().length >= 3 && !isSearchingSchools)) && (
                    <div
                      id="dashboard-school-results"
                      role="listbox"
                      className="max-h-56 overflow-y-auto rounded-md border border-border bg-background"
                    >
                      {schoolResults.length ? (
                        schoolResults.map((school) => (
                          <button
                            key={school.npsn}
                            type="button"
                            role="option"
                            aria-selected="false"
                            onClick={() => selectSchool(school)}
                            className="flex w-full flex-col gap-1 border-b border-border p-3 text-left last:border-0 hover:bg-muted"
                          >
                            <span className="font-medium">{school.nama}</span>
                            <span className="text-xs text-muted-foreground">
                              NPSN {school.npsn} · {school.bentuk || "Jenjang tidak tersedia"} ·{" "}
                              {school.kabupaten_kota ?? "Wilayah tidak tersedia"}
                            </span>
                          </button>
                        ))
                      ) : (
                        <p className="p-3 text-sm text-muted-foreground">
                          {schoolSearchError
                            ? "Pencarian referensi gagal. Input manual akan tetap menunggu verifikasi admin."
                            : "NPSN atau nama tidak ditemukan. Input manual akan tetap menunggu verifikasi admin."}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              <fieldset
                disabled={
                  summary.isLoading || summary.isError || Boolean(summary.data) || isRegistering
                }
                className="grid gap-4 md:grid-cols-2"
              >
                {isSchool ? (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="dashboard-school-npsn">NPSN resmi</Label>
                      <Input
                        id="dashboard-school-npsn"
                        inputMode="numeric"
                        maxLength={8}
                        value={npsn}
                        disabled={Boolean(selectedSchoolFromApi)}
                        onChange={(event) => setNpsn(event.target.value.replace(/\D/g, ""))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="dashboard-school-name">Nama sekolah</Label>
                      <Input
                        id="dashboard-school-name"
                        value={schoolName}
                        disabled={Boolean(selectedSchoolFromApi)}
                        onChange={(event) => setSchoolName(event.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Jenjang</Label>
                      <Select value={schoolTier} onValueChange={setSchoolTier}>
                        <SelectTrigger>
                          <SelectValue placeholder="Pilih jenjang" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="SD">SD</SelectItem>
                          <SelectItem value="SMP">SMP</SelectItem>
                          <SelectItem value="SMA">SMA</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="dashboard-club-name">Nama klub</Label>
                      <Input
                        id="dashboard-club-name"
                        value={clubName}
                        onChange={(event) => setClubName(event.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="dashboard-club-code">Kode singkatan unik</Label>
                      <Input
                        id="dashboard-club-code"
                        value={clubCode}
                        onChange={(event) => setClubCode(event.target.value.toUpperCase())}
                        placeholder="MKS-FC"
                      />
                    </div>
                  </>
                )}
                <div className="space-y-2">
                  <Label>Wilayah AFK</Label>
                  <Select value={regionId} onValueChange={setRegionId} disabled={Boolean(selectedSchoolFromApi)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Pilih kabupaten/kota" />
                    </SelectTrigger>
                    <SelectContent>
                      {regions.map((region) => (
                        <SelectItem key={region.id} value={region.id}>
                          {region.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="dashboard-entity-address">Alamat</Label>
                  <Input
                    id="dashboard-entity-address"
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="dashboard-entity-phone">Telepon</Label>
                  <Input
                    id="dashboard-entity-phone"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="dashboard-entity-email">Email</Label>
                  <Input
                    id="dashboard-entity-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div className="md:col-span-2 flex justify-end">
                  <Button
                    onClick={() => void registerEntity()}
                    disabled={
                      summary.isLoading || summary.isError || Boolean(summary.data) || isRegistering
                    }
                  >
                    {isRegistering
                      ? "Mendaftarkan..."
                      : isSchool
                        ? "Daftarkan Sekolah Sekarang"
                        : "Daftarkan Klub Resmi"}
                  </Button>
                </div>
              </fieldset>
            </CardContent>
          </Card>
        )}

        {!summary.isLoading && !summary.isError && !summary.data && !canRegister && (
          <Card>
            <CardHeader>
              <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Belum ada profil {isSchool ? "sekolah" : "klub"} yang terhubung ke akun ini.
              </p>
              <Button variant="outline" onClick={() => navigate(isSchool ? "/schools" : "/clubs")}>
                Buka direktori {isSchool ? "sekolah" : "klub"}
              </Button>
            </CardContent>
          </Card>
        )}

        {entity && (
          <>
            <Card>
              <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                  {entity.logo_url ? (
                    <img
                      src={entity.logo_url}
                      alt={entity.name}
                      className="h-full w-full object-cover"
                    />
                  ) : isSchool ? (
                    <GraduationCap className="h-8 w-8 text-primary" />
                  ) : (
                    <Building2 className="h-8 w-8 text-primary" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="text-xl font-semibold">{entity.name}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {isSchool
                      ? `NPSN Kemdikbud: ${entity.npsn ?? "belum tersedia"}`
                      : `Kode Klub: ${entity.code ?? "belum tersedia"}`}{" "}
                    · {entity.region_name ?? "Wilayah AFK belum diatur"}
                  </p>
                  {isSchool && (
                    <p className="text-sm text-muted-foreground">
                      Jenjang terdeteksi: {detectSchoolTier(entity.name) ?? "Belum tersedia"}
                    </p>
                  )}
                  {entity.verification_status === "verified" ? (
                    <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-emerald-700 dark:text-emerald-300">
                      <ShieldCheck className="h-5 w-5 shrink-0" />
                      <div>
                        <p className="text-xs font-bold tracking-wider uppercase">
                          {isSchool ? "TERVERIFIKASI RESMI" : "KLUB ANGGOTA RESMI"}
                        </p>
                        <p className="text-[10px] font-medium">AFK / AFP SULAWESI SELATAN</p>
                      </div>
                    </div>
                  ) : (
                    <Badge
                      variant={entity.verification_status === "rejected" ? "destructive" : "secondary"}
                      className={entity.verification_status === "pending" ? "mt-2 border border-amber-500/40 bg-amber-400/20 text-amber-900 dark:text-amber-200" : "mt-2"}
                    >
                      {entity.verification_status === "rejected" ? "Ditolak, perlu perbaikan" : "Menunggu Verifikasi AFK/AFP"}
                    </Badge>
                  )}
                  <p className="mt-2 text-sm text-muted-foreground">
                    {entity.verification_status === "verified"
                      ? "Legalitas aktif. Pendaftaran tim tersedia untuk kompetisi yang dibuka."
                      : entity.verification_status === "rejected"
                        ? "Perbaiki data sesuai catatan verifikasi, lalu kirim ulang untuk ditinjau."
                        : "Dokumen sedang ditinjau. Pendaftaran tim aktif setelah entitas terverifikasi."}
                  </p>
                  {entity.verification_status === "pending" && entity.verification_notes && (
                    <p className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-sm text-amber-800 dark:text-amber-200">
                      Catatan verifikasi: {entity.verification_notes}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="rounded-md border border-border p-3">
                    <p className="text-2xl font-semibold">{entity.total_players}</p>
                    <p className="text-xs text-muted-foreground">Pemain Binaan</p>
                  </div>
                  <div className="rounded-md border border-border p-3">
                    <p className="text-2xl font-semibold">{entity.verified_players}</p>
                    <p className="text-xs text-muted-foreground">Pemain Sah</p>
                  </div>
                  <div className="col-span-2 rounded-md border border-border p-3">
                    <p className="text-2xl font-semibold">
                      {tournamentTeams.data?.filter((team) => team.registration_state === "CONFIRMED").length ?? teams.data?.length ?? 0}
                    </p>
                    <p className="text-xs text-muted-foreground">Tim Turnamen</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {entity.verification_status === "rejected" && (
              <Card>
                <CardHeader>
                  <CardTitle>Perbaiki Pendaftaran</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3">
                    <p className="font-medium">Alasan penolakan</p>
                    <p className="mt-1 text-sm">{entity.verification_notes || "Admin belum menambahkan alasan. Hubungi admin wilayah sebelum mengirim ulang."}</p>
                    {verificationDocument.data && (
                      <a className="mt-2 inline-block text-sm underline" href={verificationDocument.data} target="_blank" rel="noreferrer">
                        Lihat dokumen yang diajukan
                      </a>
                    )}
                    {verificationDocument.isError && <p role="alert" className="mt-2 text-sm">Dokumen tidak dapat dibuka saat ini.</p>}
                  </div>

                  {!resubmissionDraft ? (
                    <Button onClick={beginOrganizationResubmission}>Perbaiki dan Ajukan Ulang</Button>
                  ) : (
                    <fieldset disabled={resubmitOrganization.isPending} className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="resubmit-organization-name">{isSchool ? "Nama sekolah" : "Nama klub"}</Label>
                        <Input id="resubmit-organization-name" value={resubmissionDraft.name} onChange={(event) => setResubmissionDraft((current) => current ? { ...current, name: event.target.value } : current)} maxLength={150} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="resubmit-organization-identifier">{isSchool ? "NPSN" : "Kode klub"}</Label>
                        <Input id="resubmit-organization-identifier" value={resubmissionDraft.identifier} onChange={(event) => setResubmissionDraft((current) => current ? { ...current, identifier: isSchool ? event.target.value.replace(/\D/g, "").slice(0, 8) : event.target.value.toUpperCase() } : current)} maxLength={isSchool ? 8 : 50} />
                      </div>
                      <div className="space-y-2">
                        <Label>Wilayah AFK</Label>
                        <Select value={resubmissionDraft.kabupatenKotaId} onValueChange={(kabupatenKotaId) => setResubmissionDraft((current) => current ? { ...current, kabupatenKotaId } : current)}>
                          <SelectTrigger><SelectValue placeholder="Pilih kabupaten/kota" /></SelectTrigger>
                          <SelectContent>{regions.map((region) => <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="resubmit-organization-address">Alamat</Label>
                        <Input id="resubmit-organization-address" value={resubmissionDraft.address} onChange={(event) => setResubmissionDraft((current) => current ? { ...current, address: event.target.value } : current)} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="resubmit-organization-phone">Telepon</Label>
                        <Input id="resubmit-organization-phone" value={resubmissionDraft.phone} onChange={(event) => setResubmissionDraft((current) => current ? { ...current, phone: event.target.value } : current)} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="resubmit-organization-email">Email</Label>
                        <Input id="resubmit-organization-email" type="email" value={resubmissionDraft.email} onChange={(event) => setResubmissionDraft((current) => current ? { ...current, email: event.target.value } : current)} />
                      </div>
                      <div className="space-y-2 md:col-span-2">
                        <Label htmlFor="resubmit-organization-document">Dokumen pendukung (opsional)</Label>
                        <Input id="resubmit-organization-document" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(event) => setResubmissionFile(event.target.files?.[0] ?? null)} />
                        <p className="text-xs text-muted-foreground">PDF atau gambar, maksimal 5 MB.</p>
                      </div>
                      <div className="flex flex-wrap gap-2 md:col-span-2">
                        <Button type="button" onClick={() => void submitOrganizationResubmission()} disabled={resubmitOrganization.isPending}>
                          {resubmitOrganization.isPending ? "Mengirim..." : "Kirim Ulang untuk Verifikasi"}
                        </Button>
                        <Button type="button" variant="outline" onClick={() => { setResubmissionDraft(null); setResubmissionFile(null); }}>Batal</Button>
                      </div>
                    </fieldset>
                  )}

                </CardContent>
              </Card>
            )}

            {entity.verification_status !== "rejected" && (
              <Card>
                <CardContent className="pt-5">
                  <OrganizationVerificationHistoryTimeline
                    items={verificationHistory.data ?? []}
                    isLoading={verificationHistory.isLoading}
                    isError={verificationHistory.isError}
                  />
                </CardContent>
              </Card>
            )}

            <Tabs defaultValue="squad">
              <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-5">
                <TabsTrigger value="squad">
                  {isSchool ? "Siswa-Atlet Binaan" : "Skuad Pemain Klub"}
                </TabsTrigger>
                <TabsTrigger value="tournaments">
                  {isSchool ? "Turnamen Pelajar" : "Turnamen & Liga Klub"}
                </TabsTrigger>
                <TabsTrigger value="matches">Pertandingan</TabsTrigger>
                <TabsTrigger value="officials">Ofisial Tim</TabsTrigger>
                <TabsTrigger value="legal">
                  {isSchool ? "Profil Sekolah" : "Legalitas & Berkas"}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="squad" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="default">Terverifikasi {(squad.data ?? []).filter((player) => player.verification_status === "verified").length}</Badge>
                    <Badge variant="secondary">Menunggu {(squad.data ?? []).filter((player) => player.verification_status === "pending").length}</Badge>
                    <Badge variant="destructive">Ditolak {(squad.data ?? []).filter((player) => player.verification_status === "rejected").length}</Badge>
                  </div>
                  <Button
                    onClick={() =>
                      navigate(`/players?${isSchool ? "schoolId" : "clubId"}=${entity.entity_id}`)
                    }
                  >
                    <UsersRound className="mr-2 h-4 w-4" />
                    {isSchool ? "Tambah Siswa Binaan" : "Tambah Pemain Binaan"}
                  </Button>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <div className="relative max-w-md flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={squadSearch} onChange={(event) => setSquadSearch(event.target.value)} placeholder="Cari nama, ID pemain, NIK, atau NISN" /></div>
                  <Select value={squadStatus} onValueChange={(value) => setSquadStatus(value as typeof squadStatus)}><SelectTrigger className="w-full sm:w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Semua status</SelectItem><SelectItem value="verified">Terverifikasi</SelectItem><SelectItem value="pending">Menunggu</SelectItem><SelectItem value="rejected">Ditolak</SelectItem></SelectContent></Select>
                </div>
                <Card>
                  <CardContent className="overflow-x-auto p-0">
                    <table className="w-full min-w-[940px] text-sm"><thead className="border-b text-left text-muted-foreground"><tr><th className="p-3">Foto</th><th className="p-3">Nama</th><th className="p-3">ID / NIK / NISN</th><th className="p-3">Posisi</th><th className="p-3">Status</th><th className="p-3">Aksi</th></tr></thead><tbody>
                      {(squad.data ?? [])
                        .filter((player) => {
                          const needle = squadSearch.trim().toLowerCase();
                          const matchesSearch = !needle || [player.full_name, player.player_id_number, player.nik, player.nisn].filter(Boolean).some((value) => String(value).toLowerCase().includes(needle));
                          const matchesStatus = squadStatus === "all" || (squadStatus === "verified" ? player.is_verified : player.verification_status === squadStatus);
                          return matchesSearch && matchesStatus;
                        })
                        .map((player) => (
                        <tr key={player.id} className="border-b last:border-0"><td className="p-3"><OrganizationPlayerPhoto player={player} /></td><td className="p-3 font-medium">{player.full_name}</td><td className="p-3">{player.player_id_number}<p className="text-xs text-muted-foreground">NIK {player.nik} · NISN {player.nisn ?? "-"}</p></td><td className="p-3">{player.primary_position ?? "-"}</td><td className="p-3"><Badge variant={player.is_verified ? "default" : player.verification_status === "rejected" ? "destructive" : "secondary"}>{player.is_verified ? "Terverifikasi" : player.verification_status === "rejected" ? "Ditolak" : "Menunggu"}</Badge></td><td className="p-3"><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => setSelectedPlayer(player)}>Lihat Detail</Button><Button size="sm" variant="outline" onClick={() => { setSelectedEditPlayer(player); setEditDraft({ nickname: player.nickname ?? "", height_cm: player.height_cm?.toString() ?? "", weight_kg: player.weight_kg?.toString() ?? "", dominant_foot: player.dominant_foot ?? "", primary_position: player.primary_position ?? "", nik: player.nik, full_name: player.full_name, birth_place: player.birth_place, date_of_birth: player.date_of_birth }); }}>Edit</Button><Button size="sm" variant="secondary" onClick={() => { setMutationPlayer(player); setMutationType(isSchool ? "school_move" : "transfer"); setMutationTargetId(""); setMutationTargetName(""); setMutationLoanEnd(""); setMutationReason(""); }}>Mutasi / Status</Button></div></td></tr>
                      ))}
                    </tbody></table>
                      {squad.isLoading && (
                        <p className="p-6 text-sm text-muted-foreground">Memuat daftar pemain binaan...</p>
                      )}
                      {squad.isError && (
                        <p role="alert" className="p-6 text-sm text-destructive">Daftar pemain binaan tidak dapat dimuat.</p>
                      )}
                      {!squad.isLoading && !squad.isError && !squad.data?.length && (
                        <p className="p-6 text-sm text-muted-foreground">
                          Belum ada pemain binaan terdaftar.
                        </p>
                      )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle>Pengajuan Mutasi Masuk &amp; Keluar</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    {(mutations.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Belum ada pengajuan mutasi.</p>}
                    {(mutations.data ?? []).map((item) => (
                      <div key={item.id} className="flex flex-col gap-3 border-b pb-3 last:border-0 sm:flex-row sm:items-center sm:justify-between">
                        <div><p className="font-medium">{item.mutation_type === "transfer" ? "Transfer" : item.mutation_type === "loan" ? "Peminjaman" : item.mutation_type === "school_move" ? "Pindah Sekolah" : "Tamat / Lulus"}</p><p className="text-xs text-muted-foreground">Pemain {item.player_id} · {item.status === "pending" ? "Menunggu persetujuan" : item.status}</p>{item.loan_end_date && <p className="text-xs text-muted-foreground">Berakhir: {new Date(item.loan_end_date).toLocaleDateString("id-ID")}</p>}</div>
                        {item.status === "pending" && <div className="flex gap-2"><Button size="sm" disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ requestId: item.id, status: "approved" }, { onSuccess: () => toast.success("Mutasi disetujui."), onError: (error) => toast.error(error instanceof Error ? error.message : "Mutasi gagal disetujui.") })}>Setujui</Button><Button size="sm" variant="outline" disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ requestId: item.id, status: "rejected" }, { onSuccess: () => toast.success("Mutasi ditolak."), onError: (error) => toast.error(error instanceof Error ? error.message : "Mutasi gagal ditolak.") })}>Tolak</Button></div>}
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="matches" className="space-y-4">
                <OrganizationMatchesTab entityType={entityType} entityId={entity.entity_id} />
              </TabsContent>
              <TabsContent value="officials" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Daftar Ofisial {isSchool ? "Sekolah" : "Klub"}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="official-nik">NIK</Label>
                        <Input
                          id="official-nik"
                          value={officialNik}
                          inputMode="numeric"
                          maxLength={16}
                          onChange={(event) => setOfficialNik(event.target.value.replace(/\D/g, "").slice(0, 16))}
                          placeholder="16 digit NIK"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="official-name">Nama Lengkap</Label>
                        <Input id="official-name" value={officialName} onChange={(event) => setOfficialName(event.target.value)} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="official-phone">No. Telepon</Label>
                        <Input id="official-phone" value={officialPhone} onChange={(event) => setOfficialPhone(event.target.value)} />
                      </div>
                      <div className="space-y-2">
                        <Label>Jabatan</Label>
                        <Select value={officialRole} onValueChange={(value) => setOfficialRole(value as TournamentOfficialRole)}>
                          <SelectTrigger aria-label="Jabatan ofisial"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="HEAD_COACH">Pelatih Kepala</SelectItem>
                            <SelectItem value="ASSISTANT_COACH">Asisten Pelatih</SelectItem>
                            <SelectItem value="TEAM_MANAGER">Manajer Tim</SelectItem>
                            <SelectItem value="MEDIC">Medis</SelectItem>
                            <SelectItem value="KITMAN">Kitman</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {officialRole === "HEAD_COACH" && (
                        <>
                          <div className="space-y-2">
                            <Label>Jenis Lisensi Pelatih</Label>
                            <Select
                              value={officialLicenseType}
                              onValueChange={(value) => {
                                setOfficialLicenseType(value);
                                if (value === "Belum Berlisensi") setOfficialLicenseNumber("");
                              }}
                            >
                              <SelectTrigger aria-label="Jenis lisensi pelatih"><SelectValue placeholder="Pilih lisensi" /></SelectTrigger>
                              <SelectContent>
                                {coachLicenseLevels.map((level) => (
                                  <SelectItem key={level.value} value={level.value}>{level.value}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          {officialLicenseType !== "Belum Berlisensi" && (
                            <div className="space-y-2">
                              <Label>No. Lisensi</Label>
                              <Input value={officialLicenseNumber} onChange={(event) => setOfficialLicenseNumber(event.target.value)} />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    <div className="flex justify-end">
                      <Button onClick={() => void saveOrganizationOfficial()} disabled={upsertOfficial.isPending}>
                        {upsertOfficial.isPending && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
                        Simpan Ofisial
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Ofisial Tersimpan</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {organizationOfficials.isLoading && <p className="text-sm text-muted-foreground">Memuat daftar ofisial...</p>}
                    {organizationOfficials.isError && <p role="alert" className="text-sm text-destructive">Daftar ofisial tidak dapat dimuat.</p>}
                    <div className="divide-y divide-border">
                      {(organizationOfficials.data ?? []).map((official) => (
                        <div key={official.id} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto]">
                          <div>
                            <p className="font-medium">{official.full_name}</p>
                            <p className="text-sm text-muted-foreground">
                              NIK {official.nik.replace(/\d(?=\d{4})/g, "*")} · {official.phone}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {(official.roles ?? []).map((role) => ({
                                HEAD_COACH: "Pelatih Kepala",
                                ASSISTANT_COACH: "Asisten Pelatih",
                                TEAM_MANAGER: "Manajer Tim",
                                MEDIC: "Medis",
                                KITMAN: "Kitman",
                              })[role]).join(", ")}
                            </p>
                          </div>
                          <Badge variant={official.is_active ? "default" : "secondary"}>{official.is_active ? "Aktif" : "Tidak aktif"}</Badge>
                        </div>
                      ))}
                      {!organizationOfficials.isLoading && !organizationOfficials.data?.length && (
                        <p className="py-4 text-sm text-muted-foreground">Belum ada ofisial tersimpan.</p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="tournaments" className="space-y-4">
                {!entity.is_verified && (
                  <div
                    role="status"
                    className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
                  >
                    Pendaftaran tim terkunci hingga profil {isSchool ? "sekolah" : "klub"}{" "}
                    terverifikasi.
                  </div>
                )}
                <section className="space-y-3">
                  <h2 className="font-semibold">Calon peserta dari penyelenggara</h2>
                  {tournamentCandidates.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <LoaderCircle className="h-4 w-4 animate-spin" /> Memuat undangan calon tim...
                    </div>
                  )}
                  {tournamentCandidates.isError && (
                    <div role="alert" className="border border-destructive/40 bg-destructive/10 p-3 text-sm">
                      Undangan calon tim tidak dapat dimuat.
                    </div>
                  )}
                  {(tournamentCandidates.data ?? []).map((candidate) => {
                    const deadlinePassed = Boolean(candidate.registration_deadline
                      && new Date(candidate.registration_deadline).getTime() < Date.now());
                    const canConfirm = candidate.slots_remaining > 0 && !deadlinePassed;
                    return (
                      <Card key={candidate.candidate_id}>
                        <CardContent className="space-y-3 pt-5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium">{candidate.team_name}</p>
                              <p className="text-sm text-muted-foreground">{candidate.event_name} · {candidate.category_name}</p>
                              <p className="text-sm text-muted-foreground">
                                {candidate.event_date ? new Date(candidate.event_date).toLocaleDateString("id-ID") : "Jadwal belum ditentukan"}
                                {candidate.location ? ` · ${candidate.location}` : ""}
                              </p>
                            </div>
                            <Badge variant={canConfirm ? "secondary" : "destructive"}>
                              {deadlinePassed ? "Pendaftaran ditutup" : `${candidate.slots_remaining} slot tersisa`}
                            </Badge>
                          </div>
                          <dl className="grid gap-2 border-y py-3 text-sm sm:grid-cols-2">
                            <div><dt className="text-muted-foreground">Kuota kategori</dt><dd>{candidate.registered_teams} / {candidate.max_teams} tim terkonfirmasi</dd></div>
                            <div><dt className="text-muted-foreground">Biaya pendaftaran</dt><dd>{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(candidate.registration_fee)}</dd></div>
                            <div><dt className="text-muted-foreground">DP 50%</dt><dd className="font-medium">{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(candidate.deposit_amount_due)}</dd></div>
                            <div><dt className="text-muted-foreground">Tenggat DP</dt><dd>{candidate.registration_deadline ? new Date(candidate.registration_deadline).toLocaleString("id-ID") : "Tidak ditetapkan"}</dd></div>
                          </dl>
                          <p className="text-xs text-muted-foreground">Konfirmasi akan mengambil satu slot. Kuota diperiksa ulang saat Anda mengonfirmasi.</p>
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" onClick={() => openCandidateConfirmation(candidate)} disabled={!canConfirm || respondToCandidate.isPending}>
                              <BadgeCheck className="mr-2 h-4 w-4" /> Konfirmasi dan ambil slot
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => void declineCandidate(candidate)} disabled={respondToCandidate.isPending}>
                              <X className="mr-2 h-4 w-4" /> Tolak undangan
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                  {!tournamentCandidates.isLoading && !tournamentCandidates.isError && !tournamentCandidates.data?.length && (
                    <p className="text-sm text-muted-foreground">Belum ada calon tim yang menunggu konfirmasi.</p>
                  )}
                </section>

                <section className="space-y-3">
                  <h2 className="font-semibold">Pendaftaran turnamen organisasi saya</h2>
                  {tournamentTeams.isLoading && <p className="text-sm text-muted-foreground">Memuat pendaftaran tim...</p>}
                  {tournamentTeams.isError && <p role="alert" className="text-sm text-destructive">Pendaftaran turnamen organisasi tidak dapat dimuat.</p>}
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="relative max-w-md flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={tournamentSearch} onChange={(event) => setTournamentSearch(event.target.value)} placeholder="Cari turnamen, kategori, atau tim" /></div>
                    <Select value={tournamentStatus} onValueChange={(value) => setTournamentStatus(value as typeof tournamentStatus)}><SelectTrigger className="w-full sm:w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Semua status</SelectItem><SelectItem value="upcoming">Akan Datang</SelectItem><SelectItem value="ongoing">Sedang Berlangsung</SelectItem><SelectItem value="finished">Selesai</SelectItem></SelectContent></Select>
                  </div>
                  <Card><CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[1050px] text-sm">
                    <thead className="border-b text-left text-muted-foreground"><tr><th className="p-3">Turnamen &amp; Kategori</th><th className="p-3">Nama Tim</th><th className="p-3">Jadwal</th><th className="p-3">Grup / Status Turnamen</th><th className="p-3">Pendaftaran &amp; DP</th><th className="p-3">Jumlah Pemain</th><th className="p-3">Aksi</th></tr></thead><tbody>
                  {(tournamentTeams.data ?? []).filter((team) => {
                    const needle = tournamentSearch.trim().toLowerCase();
                    const matchesSearch = !needle || [team.event_name, team.category_name, team.team_name].some((value) => value.toLowerCase().includes(needle));
                    const start = team.start_date ? new Date(`${team.start_date}T00:00:00`) : null;
                    const end = team.end_date ? new Date(`${team.end_date}T23:59:59`) : start;
                    const now = new Date();
                    const status = !start ? "all" : now < start ? "upcoming" : end && now <= end ? "ongoing" : "finished";
                    return matchesSearch && (tournamentStatus === "all" || tournamentStatus === status);
                  }).map((team) => (
                    <tr key={team.team_id} className="border-b last:border-0">
                      <td className="p-3"><p className="font-medium">{team.event_name}</p><p className="text-xs text-muted-foreground">{team.category_name}</p></td>
                      <td className="p-3 font-medium">{team.team_name}</td>
                      <td className="p-3">{team.start_date ? new Date(team.start_date).toLocaleDateString("id-ID") : team.event_date} - {team.end_date ? new Date(team.end_date).toLocaleDateString("id-ID") : "-"}</td>
                      <td className="p-3">{team.group_name ?? "Belum ada grup"}<p className="text-xs text-muted-foreground">{team.event_status}</p>{team.screening_notes && <p className="mt-1 max-w-xs whitespace-normal text-xs text-muted-foreground">Catatan screening: {team.screening_notes}</p>}</td>
                      <td className="p-3"><Badge variant={team.registration_state === "WITHDRAWN" || team.team_status === "REJECTED" ? "destructive" : "secondary"}>{team.registration_state === "WITHDRAWN" ? "Mundur · slot dilepas" : team.is_approved ? "Disetujui" : team.team_status}</Badge><p className="mt-1 text-xs text-muted-foreground">DP {team.deposit_status.replaceAll("_", " ")}{team.deposit_amount_due > 0 ? ` · ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(team.deposit_amount_due)}` : ""}</p></td>
                      <td className="p-3">{team.roster_count}</td>
                      <td className="p-3"><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={team.registration_state !== "CONFIRMED"} onClick={() => navigate(`/events/${team.event_id}/team/${team.team_id}`)}>{team.team_status === "OFFICIALLY_APPROVED" ? "Lihat Roster" : "Susun Roster"}</Button>{team.registration_state === "CONFIRMED" && team.team_status === "OFFICIALLY_APPROVED" && <><Button size="sm" variant="outline" onClick={() => navigate(`/events/${team.event_id}/standings?tab=schedule`)}>Jadwal &amp; Klasemen</Button><Button size="sm" variant="ghost" onClick={() => navigate(`/events/${team.event_id}/standings?tab=bracket`)}>Bagan</Button></>}</div></td>
                    </tr>
                  ))}
                    </tbody></table>
                  {!tournamentTeams.isLoading && !(tournamentTeams.data ?? []).length && <p className="p-6 text-sm text-muted-foreground">Belum ada pendaftaran tim aktif untuk organisasi ini.</p>}
                  </CardContent></Card>
                  {!tournamentTeams.isLoading && !tournamentTeams.data?.length && (
                    <p className="text-sm text-muted-foreground">Belum ada pendaftaran tim aktif untuk organisasi ini.</p>
                  )}
                </section>

                {false && (
                <section className="space-y-3">
                  <h2 className="font-semibold">
                    {isSchool ? "Kompetisi untuk Sekolah Saya" : "Kompetisi untuk Klub Saya"}
                  </h2>
                  <div className="max-w-sm space-y-2">
                    <Label htmlFor="tournament-scope">Cakupan kompetisi</Label>
                    <Select
                      value={tournamentScope}
                      onValueChange={(value) => setTournamentScope(value as "eligible" | "local" | "cross_region")}
                    >
                      <SelectTrigger id="tournament-scope">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="eligible">Semua kompetisi terbuka untuk organisasi saya</SelectItem>
                        <SelectItem value="local">Kompetisi lokal kabupaten</SelectItem>
                        <SelectItem value="cross_region">Kompetisi lintas wilayah &amp; provinsi</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {competitions.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <LoaderCircle className="h-4 w-4 animate-spin" /> Memuat kompetisi...
                    </div>
                  )}
                  {competitions.isError && (
                    <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
                      <p>Kompetisi tidak dapat dimuat.</p>
                      <Button variant="outline" size="sm" className="mt-3" onClick={() => void competitions.refetch()}>
                        Coba lagi
                      </Button>
                    </div>
                  )}
                  {!competitions.isLoading && !competitions.isError && visibleEvents.map((event) => {
                    const scope = event.tournament_scope ?? "LOKAL_KABUPATEN";
                    const openCategory = event.categories.find((category) => category.is_registration_open);
                    const registrationBlocked = !entity?.is_verified
                      || event.region_eligibility !== "ELIGIBLE"
                      || !openCategory
                      || event.status === "SELESAI";
                    return (
                    <Card key={event.id}>
                      <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium">{event.name}</p>
                            {scope === "PROVINSI" && <Badge className="border-primary/30 bg-primary/10 text-primary">Level Provinsi Se-Sulsel</Badge>}
                            {scope === "LINTAS_WILAYAH" && <Badge className="border-success/30 bg-success/10 text-success">Terbuka Lintas Wilayah</Badge>}
                            {scope === "LOKAL_KABUPATEN" && <Badge variant="secondary">Lokal kabupaten</Badge>}
                            {scope === "NASIONAL_OPEN" && <Badge variant="secondary">Nasional terbuka</Badge>}
                          </div>
                          {event.region_eligibility === "UNKNOWN" && (
                            <p className="mt-2 text-sm text-amber-700">Kelayakan belum dapat dinilai. Lengkapi wilayah organisasi sebelum pendaftaran.</p>
                          )}
                          {event.region_eligibility === "NOT_ELIGIBLE" && (
                            <p className="mt-2 text-sm text-destructive">{event.region_eligibility_reason}</p>
                          )}
                          {isSchool && event.requires_cross_region_letter && (
                            <p className="mt-1 text-sm text-primary">Kontingen tamu sekolah diwajibkan melampirkan Surat Dispensasi / Rekomendasi Kepala Sekolah.</p>
                          )}
                          <p className="text-sm text-muted-foreground">
                            {event.category ??
                              (isSchool ? "Kompetisi pelajar" : "Kompetisi futsal")}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Wilayah {event.kabupaten_kota_name ?? "belum ditentukan"} · {" "}
                            {event.location ?? "Venue belum ditentukan"}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Pelaksanaan:{" "}
                            {formatEventDateRange(event.start_date ?? event.date, event.end_date)}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                          <Button
                            disabled={registrationBlocked || !canRegister}
                            title={event.region_eligibility_reason}
                            onClick={() => navigate(`/events/${event.id}/register-team`)}
                          >
                            <CalendarDays className="mr-2 h-4 w-4" />
                            Daftarkan Tim
                          </Button>
                          {!entity?.is_verified && (
                            <p className="max-w-64 text-xs text-muted-foreground">Aktif setelah entitas terverifikasi.</p>
                          )}
                          {entity?.is_verified && event.region_eligibility !== "ELIGIBLE" && (
                            <p className="max-w-64 text-xs text-muted-foreground">{event.region_eligibility_reason}</p>
                          )}
                          {entity?.is_verified && event.region_eligibility === "ELIGIBLE" && !openCategory && (
                            <p className="max-w-64 text-xs text-muted-foreground">Tidak ada kategori pendaftaran yang terbuka saat ini.</p>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                    );
                  })}
                  {!competitions.isLoading && !competitions.isError && !visibleEvents.length && (
                    <p className="text-sm text-muted-foreground">
                      Tidak ada kompetisi terbuka untuk filter ini.
                    </p>
                  )}
                </section>
                )}
              </TabsContent>
              <TabsContent value="legal">
                <Card>
                  <CardHeader>
                    <CardTitle>{legalTitle}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {entity.address ?? "Alamat belum diisi"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Telepon: {entity.phone ?? "-"} · Email: {entity.email ?? "-"}
                    </p>
                    {!isSchool && entity.legal_doc_url && (
                      <a
                        className="text-sm text-primary underline"
                        href={entity.legal_doc_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Buka berkas legalitas klub
                      </a>
                    )}
                    {isSchool && (
                      <p className="text-sm text-muted-foreground">
                        Dokumen sekolah ditinjau oleh Admin AFK/AFP.
                      </p>
                    )}
                    <Button variant="outline" onClick={openProfile}>
                      Perbarui Profil
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        )}

        <Dialog open={Boolean(selectedEditPlayer)} onOpenChange={(open) => { if (!open) setSelectedEditPlayer(null); }}>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Data Pemain</DialogTitle>
              <DialogDescription>
                {selectedEditPlayer?.is_verified
                  ? "Identitas inti terkunci. Data non-identitas dapat diperbarui."
                  : "Pemain belum terverifikasi. Identitas inti masih dapat dikoreksi langsung."}
              </DialogDescription>
            </DialogHeader>
            {selectedEditPlayer && (
              <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
                event.preventDefault();
                updatePlayer.mutate({
                  playerId: selectedEditPlayer.id,
                  player: selectedEditPlayer,
                  identityFields: {
                    nik: editDraft.nik ?? "",
                    full_name: editDraft.full_name ?? "",
                    birth_place: editDraft.birth_place ?? "",
                    date_of_birth: editDraft.date_of_birth ?? "",
                  },
                  profileFields: {
                    nickname: editDraft.nickname?.trim() || null,
                    height_cm: editDraft.height_cm ? Number(editDraft.height_cm) : null,
                    weight_kg: editDraft.weight_kg ? Number(editDraft.weight_kg) : null,
                    dominant_foot: (editDraft.dominant_foot || null) as "left" | "right" | "both" | null,
                    primary_position: (editDraft.primary_position || null) as "anchor" | "flank" | "pivot" | "goalkeeper" | null,
                  },
                }, {
                  onSuccess: () => { toast.success("Data pemain diperbarui."); setSelectedEditPlayer(null); },
                  onError: (error) => toast.error(error instanceof Error ? error.message : "Data pemain gagal diperbarui."),
                });
              }}>
                {selectedEditPlayer.is_verified ? (
                  <>
                    <div><Label>Nama Lengkap</Label><Input value={selectedEditPlayer.full_name} disabled /></div>
                    <div><Label>NIK</Label><Input value={selectedEditPlayer.nik} disabled /></div>
                    <div><Label>Tempat Lahir</Label><Input value={selectedEditPlayer.birth_place} disabled /></div>
                    <div><Label>Tanggal Lahir</Label><Input value={selectedEditPlayer.date_of_birth} disabled /></div>
                  </>
                ) : (
                  <>
                    <div><Label>NIK</Label><Input value={editDraft.nik ?? ""} onChange={(event) => setEditDraft((draft) => ({ ...draft, nik: event.target.value }))} /></div>
                    <div><Label>Nama Lengkap</Label><Input value={editDraft.full_name ?? ""} onChange={(event) => setEditDraft((draft) => ({ ...draft, full_name: event.target.value }))} /></div>
                    <div><Label>Tempat Lahir</Label><Input value={editDraft.birth_place ?? ""} onChange={(event) => setEditDraft((draft) => ({ ...draft, birth_place: event.target.value }))} /></div>
                    <div><Label>Tanggal Lahir</Label><DateInput value={editDraft.date_of_birth} max={new Date().toISOString().slice(0, 10)} onChange={(date_of_birth) => setEditDraft((draft) => ({ ...draft, date_of_birth }))} /></div>
                  </>
                )}
                <div><Label>Nama Panggilan</Label><Input value={editDraft.nickname ?? ""} onChange={(event) => setEditDraft((draft) => ({ ...draft, nickname: event.target.value }))} /></div>
                <div><Label>Tinggi (cm)</Label><Input type="number" value={editDraft.height_cm ?? ""} onChange={(event) => setEditDraft((draft) => ({ ...draft, height_cm: event.target.value }))} /></div>
                <div><Label>Berat (kg)</Label><Input type="number" value={editDraft.weight_kg ?? ""} onChange={(event) => setEditDraft((draft) => ({ ...draft, weight_kg: event.target.value }))} /></div>
                <div><Label>Kaki Dominan</Label><Select value={editDraft.dominant_foot ?? "none"} onValueChange={(value) => setEditDraft((draft) => ({ ...draft, dominant_foot: value === "none" ? "" : value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Belum dipilih</SelectItem><SelectItem value="left">Kiri</SelectItem><SelectItem value="right">Kanan</SelectItem><SelectItem value="both">Keduanya</SelectItem></SelectContent></Select></div>
                <div><Label>Posisi Utama</Label><Select value={editDraft.primary_position ?? "none"} onValueChange={(value) => setEditDraft((draft) => ({ ...draft, primary_position: value === "none" ? "" : value }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Belum dipilih</SelectItem><SelectItem value="anchor">Anchor</SelectItem><SelectItem value="flank">Flank</SelectItem><SelectItem value="pivot">Pivot</SelectItem><SelectItem value="goalkeeper">Kiper</SelectItem></SelectContent></Select></div>
                <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => setSelectedEditPlayer(null)}>Batal</Button><Button type="submit" disabled={updatePlayer.isPending}>{updatePlayer.isPending ? "Menyimpan..." : "Simpan"}</Button></div>
              </form>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(selectedCorrectionPlayer)} onOpenChange={(open) => { if (!open) setSelectedCorrectionPlayer(null); }}>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Ajukan Koreksi Identitas</DialogTitle><DialogDescription>Pengajuan akan ditinjau oleh Admin Provinsi.</DialogDescription></DialogHeader>
            {selectedCorrectionPlayer && (
              <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
                event.preventDefault();
                if (!entity?.entity_id) return;
                submitIdentityCorrection.mutate({ playerId: selectedCorrectionPlayer.id, entityType, entityId: entity.entity_id, reason: correctionReason, proposedValues: correctionDraft }, {
                  onSuccess: () => { toast.success("Pengajuan koreksi dikirim."); setSelectedCorrectionPlayer(null); },
                  onError: (error) => toast.error(error instanceof Error ? error.message : "Pengajuan koreksi gagal dikirim."),
                });
              }}>
                <div><Label>NIK</Label><Input value={correctionDraft.nik ?? ""} onChange={(event) => setCorrectionDraft((draft) => ({ ...draft, nik: event.target.value }))} /></div>
                <div><Label>Nama Lengkap</Label><Input value={correctionDraft.full_name ?? ""} onChange={(event) => setCorrectionDraft((draft) => ({ ...draft, full_name: event.target.value }))} /></div>
                <div><Label>Tempat Lahir</Label><Input value={correctionDraft.birth_place ?? ""} onChange={(event) => setCorrectionDraft((draft) => ({ ...draft, birth_place: event.target.value }))} /></div>
                <div><Label>Tanggal Lahir</Label><DateInput value={correctionDraft.date_of_birth} max={new Date().toISOString().slice(0, 10)} onChange={(date_of_birth) => setCorrectionDraft((draft) => ({ ...draft, date_of_birth }))} /></div>
                <div className="sm:col-span-2"><Label>Alasan koreksi</Label><Input value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} required /></div>
                <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => setSelectedCorrectionPlayer(null)}>Batal</Button><Button type="submit" disabled={submitIdentityCorrection.isPending}>{submitIdentityCorrection.isPending ? "Mengirim..." : "Ajukan Perubahan"}</Button></div>
              </form>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(mutationPlayer)} onOpenChange={(open) => { if (!open) setMutationPlayer(null); }}>
          <DialogContent>
            <DialogHeader><DialogTitle>{isSchool ? "Mutasi / Status Sekolah" : "Mutasi / Status Klub"}</DialogTitle><DialogDescription>Pengajuan menunggu persetujuan tujuan atau Admin Provinsi.</DialogDescription></DialogHeader>
            {mutationPlayer && (
              <form className="space-y-3" onSubmit={(event) => {
                event.preventDefault();
                if (mutationType === "graduated") {
                  if (!entity?.entity_id) return;
                  markGraduated.mutate({ playerId: mutationPlayer.id, schoolId: entity.entity_id, reason: mutationReason }, { onSuccess: () => { toast.success("Status akademik ditandai tamat."); setMutationPlayer(null); }, onError: (error) => toast.error(error instanceof Error ? error.message : "Status tamat gagal diproses.") });
                  return;
                }
                submitMutation.mutate({
                  playerId: mutationPlayer.id,
                  mutationType,
                  sourceClubId: isSchool ? null : entity?.entity_id,
                  targetClubId: isSchool ? null : (mutationTargetId || null),
                  sourceSchoolId: isSchool ? entity?.entity_id : null,
                  targetSchoolId: isSchool && mutationTargetId ? mutationTargetId : null,
                  targetSchoolName: isSchool ? mutationTargetName : null,
                  loanEndDate: mutationType === "loan" ? mutationLoanEnd : null,
                  reason: mutationReason,
                }, { onSuccess: () => { toast.success("Pengajuan mutasi dikirim."); setMutationPlayer(null); }, onError: (error) => toast.error(error instanceof Error ? error.message : "Pengajuan mutasi gagal dikirim.") });
              }}>
                <div><Label>Jenis Mutasi</Label><Select value={mutationType} onValueChange={(value) => setMutationType(value as typeof mutationType)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{isSchool ? <><SelectItem value="school_move">Pindah Sekolah</SelectItem><SelectItem value="graduated">Tamat / Lulus</SelectItem></> : <><SelectItem value="transfer">Transfer</SelectItem><SelectItem value="loan">Peminjaman</SelectItem></>}</SelectContent></Select></div>
                {mutationType !== "graduated" && (isSchool ? <><div><Label>ID Sekolah Tujuan (jika terdaftar)</Label><Input value={mutationTargetId} onChange={(event) => setMutationTargetId(event.target.value)} /></div><div><Label>Nama Sekolah Tujuan</Label><Input value={mutationTargetName} onChange={(event) => setMutationTargetName(event.target.value)} /></div></> : <div><Label>ID Klub Tujuan</Label><Input value={mutationTargetId} onChange={(event) => setMutationTargetId(event.target.value)} required /></div>)}
                {mutationType === "loan" && <div><Label>Tanggal Akhir Pinjaman</Label><DateInput value={mutationLoanEnd} onChange={setMutationLoanEnd} required /></div>}
                <div><Label>Alasan / Catatan</Label><Input value={mutationReason} onChange={(event) => setMutationReason(event.target.value)} /></div>
                <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setMutationPlayer(null)}>Batal</Button><Button type="submit" disabled={submitMutation.isPending || markGraduated.isPending}>{mutationType === "graduated" ? "Tandai Tamat" : "Ajukan Mutasi"}</Button></div>
              </form>
            )}
          </DialogContent>
        </Dialog>

        <Dialog
          open={Boolean(selectedPlayer)}
          onOpenChange={(open) => {
            if (!open) setSelectedPlayer(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Rincian Pemain Binaan</DialogTitle>
              <DialogDescription>Identitas dan status keabsahan pemain.</DialogDescription>
            </DialogHeader>
            {selectedPlayer && (
              <div className="space-y-3">
                <OrganizationPlayerPhoto player={selectedPlayer} />
                <p className="font-medium">{selectedPlayer.full_name}</p>
                <p className="text-sm text-muted-foreground">
                  ID pemain: {selectedPlayer.player_id_number}
                </p>
                <p className="text-sm text-muted-foreground">NISN: {selectedPlayer.nisn ?? "-"}</p>
                <p className="text-sm text-muted-foreground">
                  Posisi: {selectedPlayer.primary_position ?? "Belum diisi"}
                </p>
                <Badge
                  variant={
                    selectedPlayer.is_verified
                      ? "default"
                      : selectedPlayer.verification_status === "rejected"
                        ? "destructive"
                        : "secondary"
                  }
                >
                  {selectedPlayer.is_verified
                    ? "Terverifikasi"
                    : selectedPlayer.verification_status === "rejected"
                      ? "Ditolak"
                      : "Menunggu verifikasi"}
                </Badge>
                {selectedPlayer.date_of_birth && (
                  <p className="text-sm text-muted-foreground">
                    Tanggal lahir: {new Date(selectedPlayer.date_of_birth).toLocaleDateString("id-ID")}
                  </p>
                )}
                {selectedPlayer.rejection_reason && (
                  <p className="text-sm text-destructive">
                    Catatan: {selectedPlayer.rejection_reason}
                  </p>
                )}
                <Button variant="outline" size="sm" onClick={() => navigate("/players/id-card")}>
                  Buka ID Card Pemain
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={Boolean(candidateToConfirm)} onOpenChange={(open) => { if (!open) setCandidateToConfirm(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Konfirmasi calon tim</DialogTitle>
              <DialogDescription>
                Konfirmasi mengambil satu slot kategori. Nama tim, roster, dan data ofisial dapat dilengkapi setelah tim dibuat.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {candidateToConfirm && <div className="border-y py-3 text-sm">
                <p className="font-medium">{candidateToConfirm.event_name} · {candidateToConfirm.category_name}</p>
                <p className="mt-1 text-muted-foreground">Sisa kuota saat halaman dimuat: {candidateToConfirm.slots_remaining} dari {candidateToConfirm.max_teams} slot.</p>
                <p className="mt-1">DP 50%: <strong>{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(candidateToConfirm.deposit_amount_due)}</strong></p>
                <p className="text-muted-foreground">Tenggat: {candidateToConfirm.registration_deadline ? new Date(candidateToConfirm.registration_deadline).toLocaleString("id-ID") : "Tidak ditetapkan"}</p>
                {candidateToConfirm.requires_cross_region_letter && <div className="mt-3 space-y-2">
                  <Label htmlFor="candidate-cross-region-letter">Surat rekomendasi sekolah (wajib)</Label>
                  <Input id="candidate-cross-region-letter" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(event) => setCandidatePermitFile(event.target.files?.[0] ?? null)} />
                </div>}
              </div>}
              <div className="space-y-2"><Label htmlFor="candidate-manager-name">Nama manajer</Label><Input id="candidate-manager-name" value={confirmManagerName} onChange={(event) => setConfirmManagerName(event.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="candidate-manager-phone">Telepon manajer</Label><Input id="candidate-manager-phone" value={confirmManagerPhone} onChange={(event) => setConfirmManagerPhone(event.target.value)} /></div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setCandidateToConfirm(null)}>Batal</Button>
                <Button onClick={() => void confirmCandidate()} disabled={respondToCandidate.isPending || !confirmManagerName.trim() || !confirmManagerPhone.trim() || Boolean(candidateToConfirm?.requires_cross_region_letter && !candidatePermitFile)}>
                  {respondToCandidate.isPending && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
                  Konfirmasi dan ambil slot
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Perbarui Profil</DialogTitle>
              <DialogDescription>
                Perbarui kontak dan logo. Verifikasi tetap dikelola Admin AFK/AFP.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="manager-profile-address">Alamat</Label>
                <Input
                  id="manager-profile-address"
                  value={profileAddress}
                  onChange={(event) => setProfileAddress(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="manager-profile-phone">Telepon</Label>
                <Input
                  id="manager-profile-phone"
                  value={profilePhone}
                  onChange={(event) => setProfilePhone(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="manager-profile-email">Email</Label>
                <Input
                  id="manager-profile-email"
                  type="email"
                  value={profileEmail}
                  onChange={(event) => setProfileEmail(event.target.value)}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="manager-profile-logo">URL logo</Label>
                <Input
                  id="manager-profile-logo"
                  value={profileLogoUrl}
                  onChange={(event) => setProfileLogoUrl(event.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => void saveProfile()} disabled={updateProfile.isPending}>
                {updateProfile.isPending ? "Menyimpan..." : "Simpan Profil"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}

function formatEventDateRange(startDate: string | null, endDate: string | null): string {
  if (!startDate) return "Tanggal belum ditentukan";
  const formatDate = (date: string) => {
    const dateOnly = date.slice(0, 10);
    return new Date(`${dateOnly}T00:00:00`).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };
  const start = formatDate(startDate);
  return endDate && endDate.slice(0, 10) !== startDate.slice(0, 10)
    ? `${start} - ${formatDate(endDate)}`
    : start;
}
