import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, FileCheck2, Loader2, Upload, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { useMyManagedEntities, useVerifiedSchools } from "@/hooks/useOrganizations";
import { useRegisterPlayer, type PlayerRegistrationInput } from "@/hooks/usePlayers";
import type { PlayerAcademicTier, PlayerDocumentType } from "@/lib/playerIdentity";
import {
  validatePlayerRegistrationStep,
  type RegistrationFormValues,
} from "@/lib/playerRegistrationValidation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const initialValues: RegistrationFormValues = {
  nik: "",
  nisn: "",
  fullName: "",
  nickname: "",
  gender: "",
  birthPlace: "",
  dateOfBirth: "",
  bloodType: "",
  heightCm: "",
  weightKg: "",
  dominantFoot: "",
  primaryPosition: "",
  regionId: "",
  tier: "",
  institutionName: "",
  schoolCode: "",
  studentIdNumber: "",
  yearStart: String(new Date().getFullYear()),
  yearEnd: "",
  academicStatus: "aktif",
  schoolId: "",
  clubId: "",
};

const documentChoices: Array<{ type: PlayerDocumentType; label: string }> = [
  { type: "akta_kelahiran", label: "Akta kelahiran" },
  { type: "kartu_keluarga", label: "Kartu Keluarga (alternatif KIA)" },
  { type: "kia", label: "Kartu Identitas Anak (alternatif KK)" },
  { type: "ijazah_sd", label: "Ijazah SD" },
  { type: "ijazah_smp", label: "Ijazah SMP" },
  { type: "rapor", label: "Rapor terakhir" },
  { type: "ktm", label: "Kartu Tanda Mahasiswa" },
];

export function PlayerRegistrationForm({
  onComplete,
  prefill,
}: {
  onComplete?: (playerId: string) => void;
  prefill?: { schoolId?: string; clubId?: string };
}) {
  const { kabupatenKotaId, role } = useAuth();
  const { data: managedEntities = [] } = useMyManagedEntities();
  const isSchoolMode = role === "official_sekolah";
  const isClubMode = role === "manajer_klub";
  const registrationEntityType = isSchoolMode ? "school" : "club";
  const [values, setValues] = useState<RegistrationFormValues>({
    ...initialValues,
    regionId: kabupatenKotaId ?? "",
    schoolId: prefill?.schoolId ?? "",
    clubId: prefill?.clubId ?? "",
  });
  const registrationEntityId = isSchoolMode
    ? prefill?.schoolId || values.schoolId
    : prefill?.clubId || values.clubId;
  const registrationEntity = managedEntities.find(
    (entity) => entity.entity_type === registrationEntityType && entity.entity_id === registrationEntityId,
  );
  const registrationRegionId = registrationEntity?.kabupaten_kota_id ?? "";
  const { data: regions = [] } = useKabupatenKotaList();
  const { data: schools = [] } = useVerifiedSchools(
    registrationRegionId || kabupatenKotaId || undefined,
  );
  const managedClubs = managedEntities.filter((entity) => entity.entity_type === "club");
  const registerPlayer = useRegisterPlayer();
  const [step, setStep] = useState(1);
  const [photo, setPhoto] = useState<File | null>(null);
  const [documents, setDocuments] = useState<Partial<Record<PlayerDocumentType, File>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  useEffect(() => {
    const sourceId = prefill?.schoolId ?? prefill?.clubId;
    if (!sourceId) return;
    const sourceEntity = managedEntities.find((entity) => entity.entity_id === sourceId);
    setValues((current) => {
      const schoolId = isSchoolMode ? sourceId : current.schoolId;
      const clubId = isClubMode ? sourceId : current.clubId;
      const regionId = sourceEntity?.kabupaten_kota_id ?? current.regionId;
      if (
        current.schoolId === schoolId &&
        current.clubId === clubId &&
        current.regionId === regionId
      ) {
        return current;
      }
      return { ...current, schoolId, clubId, regionId };
    });
  }, [isClubMode, isSchoolMode, managedEntities, prefill?.clubId, prefill?.schoolId]);
  const selectedSchool = schools.find((school) => school.id === values.schoolId);
  const resolvedInstitution = selectedSchool?.name || values.institutionName.trim();
  const hasAcademicDetails = Boolean(
    values.tier ||
    values.schoolId ||
    values.institutionName.trim() ||
    values.schoolCode.trim() ||
    values.studentIdNumber.trim() ||
    values.yearEnd,
  );
  const requiresAcademic = isSchoolMode || !isClubMode;
  const requiresSchoolDocuments = isSchoolMode || !isClubMode;

  const change = <K extends keyof RegistrationFormValues>(
    key: K,
    value: RegistrationFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFormError(null);
  };

  const validateStep = (): boolean => {
    if (!registrationEntityId || !registrationEntity) {
      setFormError("Pendaftaran hanya dapat dilakukan melalui organisasi sekolah atau klub yang Anda kelola.");
      return false;
    }
    const error = validatePlayerRegistrationStep(
      step,
      { ...values, regionId: registrationRegionId },
      photo,
      documents,
      {
        isClubMode,
        isSchoolMode,
        institutionName: resolvedInstitution,
      },
    );
    setFormError(error);
    return error === null;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validateStep()) return;
    if (step < 3) {
      setStep((current) => current + 1);
      return;
    }

    const input: PlayerRegistrationInput = {
      nik: values.nik,
      nisn: values.nisn || undefined,
      registration_entity_type: registrationEntityType,
      registration_entity_id: registrationEntityId,
      full_name: values.fullName,
      nickname: values.nickname || undefined,
      gender: values.gender as "M" | "F",
      birth_place: values.birthPlace,
      date_of_birth: values.dateOfBirth,
      blood_type: values.bloodType || undefined,
      height_cm: values.heightCm ? Number(values.heightCm) : undefined,
      weight_kg: values.weightKg ? Number(values.weightKg) : undefined,
      dominant_foot: values.dominantFoot || undefined,
      primary_position: values.primaryPosition || undefined,
      academic:
        requiresAcademic || hasAcademicDetails
          ? {
              tier: values.tier as PlayerAcademicTier,
              school_id: values.schoolId || undefined,
              institution_name: resolvedInstitution,
              npsn_or_code: selectedSchool?.npsn || values.schoolCode.trim() || undefined,
              student_id_number: values.studentIdNumber || values.nisn || undefined,
              year_start: Number(values.yearStart),
              year_end: values.yearEnd ? Number(values.yearEnd) : undefined,
              status: values.academicStatus,
            }
          : undefined,
      club_id: values.clubId || undefined,
      photo: photo as File,
      documents: documentChoices.flatMap((choice) => {
        const file = documents[choice.type];
        return file ? [{ document_type: choice.type, file }] : [];
      }),
    };

    try {
      const player = await registerPlayer.mutateAsync(input);
      toast.success(`Pemain terdaftar: ${player.player_id_number}`);
      onComplete?.(player.id);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Pendaftaran gagal. Periksa data dan coba lagi.";
      setFormError(message);
      toast.error("Pendaftaran pemain gagal.");
    }
  };

  const stepTitles = [
    "Biodata pemain",
    isClubMode ? "Pendidikan (opsional)" : "Riwayat pendidikan",
    "Dokumen keabsahan",
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle>Pendaftaran pemain</CardTitle>
            <CardDescription className="mt-1">
              {isClubMode
                ? "Lengkapi identitas dan dokumen dasar pemain. Riwayat sekolah bersifat opsional untuk pendaftaran klub."
                : "Data identitas dan dokumen hanya dapat dilihat oleh pengunggah serta verifikator wilayah yang berwenang."}
            </CardDescription>
          </div>
          <span className="shrink-0 rounded-md border border-border px-2.5 py-1 text-xs font-medium">
            Langkah {step} / 3
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-2" aria-label="Tahapan pendaftaran">
          {stepTitles.map((title, index) => (
            <div
              key={title}
              className={`border-t-2 pt-2 text-xs ${index + 1 <= step ? "border-primary font-medium text-foreground" : "border-border text-muted-foreground"}`}
            >
              {title}
            </div>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={handleSubmit}>
          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="player-nik">NIK</Label>
                <Input
                  id="player-nik"
                  value={values.nik}
                  onChange={(event) =>
                    change("nik", event.target.value.replace(/\D/g, "").slice(0, 16))
                  }
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={16}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-nisn">NISN{isSchoolMode ? " *" : ""}</Label>
                <Input
                  id="player-nisn"
                  value={values.nisn}
                  onChange={(event) =>
                    change("nisn", event.target.value.replace(/\D/g, "").slice(0, 10))
                  }
                  inputMode="numeric"
                  maxLength={10}
                  required={isSchoolMode}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="player-full-name">Nama lengkap</Label>
                <Input
                  id="player-full-name"
                  value={values.fullName}
                  onChange={(event) => change("fullName", event.target.value)}
                  maxLength={150}
                  autoComplete="name"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-nickname">Nama panggilan</Label>
                <Input
                  id="player-nickname"
                  value={values.nickname}
                  onChange={(event) => change("nickname", event.target.value)}
                  maxLength={50}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-gender">Jenis kelamin</Label>
                <Select
                  value={values.gender}
                  onValueChange={(value) => change("gender", value as "M" | "F")}
                >
                  <SelectTrigger id="player-gender">
                    <SelectValue placeholder="Pilih" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="M">Laki-laki</SelectItem>
                    <SelectItem value="F">Perempuan</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-birth-place">Tempat lahir</Label>
                <Input
                  id="player-birth-place"
                  value={values.birthPlace}
                  onChange={(event) => change("birthPlace", event.target.value)}
                  maxLength={100}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-date-of-birth">Tanggal lahir</Label>
                <DateInput
                  id="player-date-of-birth"
                  value={values.dateOfBirth}
                  onChange={(value) => change("dateOfBirth", value)}
                  max={new Date().toISOString().slice(0, 10)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Wilayah organisasi</Label>
                <div className="flex min-h-10 items-center rounded-md border border-border px-3 text-sm text-muted-foreground">
                  {regions.find((region) => region.id === registrationRegionId)?.name ??
                    "Ditentukan dari organisasi"}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-blood-type">Golongan darah</Label>
                <Select
                  value={values.bloodType}
                  onValueChange={(value) => change("bloodType", value)}
                >
                  <SelectTrigger id="player-blood-type">
                    <SelectValue placeholder="Pilih (opsional)" />
                  </SelectTrigger>
                  <SelectContent>
                    {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((type) => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-height">Tinggi (cm)</Label>
                <Input
                  id="player-height"
                  type="number"
                  min="50"
                  max="250"
                  value={values.heightCm}
                  onChange={(event) => change("heightCm", event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-weight">Berat (kg)</Label>
                <Input
                  id="player-weight"
                  type="number"
                  min="10"
                  max="200"
                  value={values.weightKg}
                  onChange={(event) => change("weightKg", event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-foot">Kaki dominan</Label>
                <Select
                  value={values.dominantFoot}
                  onValueChange={(value) =>
                    change("dominantFoot", value as RegistrationFormValues["dominantFoot"])
                  }
                >
                  <SelectTrigger id="player-foot">
                    <SelectValue placeholder="Pilih (opsional)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="left">Kiri</SelectItem>
                    <SelectItem value="right">Kanan</SelectItem>
                    <SelectItem value="both">Keduanya</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="player-position">Posisi utama</Label>
                <Select
                  value={values.primaryPosition}
                  onValueChange={(value) =>
                    change("primaryPosition", value as RegistrationFormValues["primaryPosition"])
                  }
                >
                  <SelectTrigger id="player-position">
                    <SelectValue placeholder="Pilih (opsional)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="anchor">Anchor</SelectItem>
                    <SelectItem value="flank">Flank</SelectItem>
                    <SelectItem value="pivot">Pivot</SelectItem>
                    <SelectItem value="goalkeeper">Penjaga gawang</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="player-photo">Foto pemain</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    id="player-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
                    required
                    className="max-w-lg"
                  />
                  <span className="text-xs text-muted-foreground">Maksimal 5 MB</span>
                  {photo && (
                    <span className="flex items-center gap-1 text-xs text-primary">
                      <UserRound className="h-3.5 w-3.5" />
                      {photo.name}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="academic-tier">
                  Jenjang pendidikan{requiresAcademic ? " *" : ""}
                </Label>
                <Select
                  value={values.tier}
                  onValueChange={(value) => change("tier", value as PlayerAcademicTier)}
                >
                  <SelectTrigger id="academic-tier">
                    <SelectValue placeholder={isClubMode ? "Pilih (opsional)" : "Pilih jenjang"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SD">SD</SelectItem>
                    <SelectItem value="SMP">SMP</SelectItem>
                    <SelectItem value="SMA">SMA</SelectItem>
                    <SelectItem value="MAHASISWA">Mahasiswa</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="academic-school">Sekolah Terdaftar{isSchoolMode ? " *" : ""}</Label>
                <Select
                  value={values.schoolId}
                  disabled={Boolean(prefill?.schoolId)}
                  onValueChange={(schoolId) => {
                    const school = schools.find((item) => item.id === schoolId);
                    setValues((current) => ({
                      ...current,
                      schoolId,
                      institutionName: school?.name ?? "",
                      schoolCode: school?.npsn ?? "",
                    }));
                  }}
                >
                  <SelectTrigger id="academic-school">
                    <SelectValue placeholder="Pilih sekolah terverifikasi" />
                  </SelectTrigger>
                  <SelectContent>
                    {schools.map((school) => (
                      <SelectItem key={school.id} value={school.id}>
                        {school.name}
                        {school.npsn ? ` (${school.npsn})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="academic-institution">Nama sekolah / kampus manual</Label>
                <Input
                  id="academic-institution"
                  value={values.institutionName}
                  onChange={(event) => change("institutionName", event.target.value)}
                  disabled={Boolean(selectedSchool)}
                  maxLength={200}
                  required={requiresAcademic && !values.schoolId}
                />
              </div>
              {isClubMode && (
                <div className="space-y-2">
                <Label htmlFor="academic-club">Klub pendaftar *</Label>
                <Select
                  value={values.clubId}
                  onValueChange={(clubId) => {
                    change("clubId", clubId);
                    change("regionId", managedEntities.find((entity) => entity.entity_id === clubId)?.kabupaten_kota_id ?? "");
                  }}
                  disabled={Boolean(prefill?.clubId)}
                >
                  <SelectTrigger id="academic-club">
                    <SelectValue placeholder="Pilih klub yang dikelola" />
                  </SelectTrigger>
                  <SelectContent>
                    {managedClubs.map((club) => (
                      <SelectItem key={club.entity_id} value={club.entity_id}>
                        {club.name}
                        {club.is_verified ? "" : " (Menunggu Verifikasi AFK)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                  </div>
                )}
              <div className="space-y-2">
                <Label htmlFor="academic-code">NPSN / kode perguruan tinggi</Label>
                <Input
                  id="academic-code"
                  value={values.schoolCode}
                  onChange={(event) => change("schoolCode", event.target.value)}
                  disabled={Boolean(selectedSchool)}
                  maxLength={30}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="academic-student-id">NISN / NIM</Label>
                <Input
                  id="academic-student-id"
                  value={values.studentIdNumber}
                  onChange={(event) => change("studentIdNumber", event.target.value)}
                  maxLength={30}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="academic-year-start">Tahun masuk</Label>
                <Input
                  id="academic-year-start"
                  type="number"
                  min="1950"
                  max={new Date().getFullYear()}
                  value={values.yearStart}
                  onChange={(event) => change("yearStart", event.target.value)}
                  required={requiresAcademic || hasAcademicDetails}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="academic-year-end">Tahun lulus / pindah</Label>
                <Input
                  id="academic-year-end"
                  type="number"
                  min="1950"
                  max={new Date().getFullYear() + 10}
                  value={values.yearEnd}
                  onChange={(event) => change("yearEnd", event.target.value)}
                  disabled={values.academicStatus === "aktif"}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="academic-status">Status pendidikan</Label>
                <Select
                  value={values.academicStatus}
                  disabled={isSchoolMode}
                  onValueChange={(value) =>
                    change("academicStatus", value as RegistrationFormValues["academicStatus"])
                  }
                >
                  <SelectTrigger id="academic-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aktif">Aktif</SelectItem>
                    {!isSchoolMode && <SelectItem value="tamat">Tamat</SelectItem>}
                    {!isSchoolMode && <SelectItem value="pindah">Pindah</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <p className="self-end text-xs text-muted-foreground">
                NISN/NIM bersifat privat dan tidak ditampilkan pada paspor publik.
              </p>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Berkas disimpan di bucket privat. Akta kelahiran dan Kartu Keluarga atau KIA wajib
                dilampirkan.{" "}
                {requiresSchoolDocuments && "Rapor atau KTM juga wajib untuk mode sekolah."}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {documentChoices.map((choice) => {
                  const required =
                    choice.type === "akta_kelahiran" ||
                    (requiresSchoolDocuments &&
                      (values.tier === "MAHASISWA"
                        ? choice.type === "ktm"
                        : choice.type === "rapor"));
                  return (
                    <div
                      key={choice.type}
                      className="space-y-2 rounded-md border border-border p-4"
                    >
                      <Label htmlFor={`player-document-${choice.type}`}>
                        {choice.label}
                        {required ? " *" : ""}
                      </Label>
                      <div className="flex items-center gap-2">
                        <Upload className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <Input
                          id={`player-document-${choice.type}`}
                          type="file"
                          accept="application/pdf,image/jpeg,image/png,image/webp"
                          onChange={(event) =>
                            setDocuments((current) => ({
                              ...current,
                              [choice.type]: event.target.files?.[0],
                            }))
                          }
                          required={required}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        PDF, JPG, PNG atau WebP · maksimal 10 MB
                      </p>
                      {documents[choice.type] && (
                        <p className="flex items-center gap-1 text-xs text-primary">
                          <FileCheck2 className="h-3.5 w-3.5" />
                          {documents[choice.type]?.name}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {formError && (
            <p
              className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
              role="alert"
            >
              {formError}
            </p>
          )}
          <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFormError(null);
                setStep((current) => Math.max(1, current - 1));
              }}
              disabled={step === 1 || registerPlayer.isPending}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Kembali
            </Button>
            <Button type="submit" disabled={registerPlayer.isPending}>
              {registerPlayer.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : step === 3 ? (
                <Check className="mr-2 h-4 w-4" />
              ) : null}
              {registerPlayer.isPending ? (
                "Menyimpan..."
              ) : step === 3 ? (
                "Kirim untuk verifikasi"
              ) : (
                <>
                  Lanjut
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
