import { useMemo, useState } from "react";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Download, Loader2, Plus, ShieldCheck } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  FITNESS_TEST_TYPES,
  LICENSE_LEVELS,
  useCreateRefereeFitnessTest,
  useCreateRefereeLicense,
  useRefereeLogbook,
  useUpdateRefereeLicense,
  type RefereeFitnessTestType,
  type RefereeLicenseLevel,
  type RefereeLicenseRow,
} from "@/hooks/useRefereeLogbook";
import {
  getFitnessDaysRemaining,
  getFitnessTestStatus,
  getOverallRefereeLicenseStatus,
  type FitnessTestStatus,
  type RefereeLicenseStatus,
} from "@/lib/refereeEligibility";
import { formatLicenseLevel } from "@/lib/formatters";

interface RefereeLogbookProps {
  refereeId: string;
  refereeName?: string;
  regionId?: string | null;
}

interface LicenseFormState {
  licenseLevel: RefereeLicenseLevel;
  certificateNumber: string;
  issuedDate: string;
  certificateFileUrl: string;
}

interface FitnessFormState {
  testDate: string;
  testType: RefereeFitnessTestType;
  levelAchieved: string;
  distanceMeters: string;
  status: "passed" | "failed";
  notes: string;
}

const EMPTY_FITNESS_TESTS: Array<{
  id: string;
  test_date: string;
  test_type: RefereeFitnessTestType;
  level_achieved: number;
  distance_meters: number | null;
  status: "passed" | "failed";
  notes: string | null;
}> = [];

const today = () => new Date().toISOString().slice(0, 10);

const fitnessStatusPresentation: Record<
  FitnessTestStatus,
  { label: string; status: "success" | "warning" | "error" | "neutral" }
> = {
  passed: { label: "Fisik Prima (Lulus)", status: "success" },
  stale: { label: "Tes Fisik Kedaluwarsa (> 1 Thn)", status: "warning" },
  failed: { label: "Tes Fisik Tidak Lulus", status: "error" },
  missing: { label: "Belum Ada Tes Fisik", status: "neutral" },
};

function licenseStatus(isActive: boolean): RefereeLicenseStatus {
  return isActive ? "active" : "inactive";
}

async function downloadPassportPdf(
  refereeName: string,
  licenses: RefereeLicenseRow[],
  tests: Array<{ test_date: string; test_type: string; level_achieved: number; status: string }>,
  legacyLicense?: { level: string; isActive: boolean } | null,
) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const boldFont = await document.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [595, 842];
  let page = document.addPage(pageSize);
  let cursorY = 790;

  const drawLine = (text: string, bold = false, size = 11) => {
    if (cursorY < 48) {
      page = document.addPage(pageSize);
      cursorY = 790;
    }
    page.drawText(text.slice(0, 105), {
      x: 48,
      y: cursorY,
      size,
      font: bold ? boldFont : font,
      color: rgb(0.12, 0.18, 0.24),
    });
    cursorY -= size + 10;
  };

  drawLine("AFP SULSEL | REFEREE DIGITAL PASSPORT", true, 16);
  drawLine(`Nama: ${refereeName}`, true, 13);
  drawLine(`Diterbitkan: ${today()}`);
  cursorY -= 10;
  drawLine("RIWAYAT LISENSI", true, 12);
  if (licenses.length === 0 && legacyLicense) {
    drawLine(
      `${formatLicenseLevel(legacyLicense.level) || legacyLicense.level} | Status: ${licenseStatus(legacyLicense.isActive) === "active" ? "Aktif (Seumur Hidup)" : "Nonaktif"}`,
    );
    drawLine("Masa berlaku: Seumur hidup | Data profil lama");
  } else if (licenses.length === 0) {
    drawLine("Belum ada data lisensi terverifikasi.");
  }
  for (const license of licenses) {
    const status = licenseStatus(license.is_active);
    drawLine(
      `${license.license_level} | Status: ${status === "active" ? "Aktif (Seumur Hidup)" : "Nonaktif"}`,
    );
    drawLine(
      `Nomor: ${license.certificate_number || "-"} | Terbit: ${license.issued_date || "-"} | Masa berlaku: Seumur hidup`,
    );
  }
  cursorY -= 10;
  drawLine("TES KEBUGARAN", true, 12);
  if (tests.length === 0) drawLine("Belum ada hasil tes fisik.");
  for (const test of tests) {
    drawLine(
      `${test.test_date} | ${test.test_type} | Nilai: ${test.level_achieved} | ${test.status.toUpperCase()}`,
    );
  }

  const bytes = await document.save();
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
  const objectUrl = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = objectUrl;
  link.download = `paspor-wasit-${refereeName.trim().replace(/\s+/g, "-").toLowerCase() || "referee"}.pdf`;
  link.click();
  URL.revokeObjectURL(objectUrl);
}

export function RefereeLogbook({ refereeId, refereeName, regionId }: RefereeLogbookProps) {
  const { role, kabupatenKotaId, isAdminProvinsi } = useAuth();
  const logbook = useRefereeLogbook(refereeId);
  const createLicense = useCreateRefereeLicense();
  const updateLicense = useUpdateRefereeLicense();
  const createFitnessTest = useCreateRefereeFitnessTest();
  const [selectedTestType, setSelectedTestType] = useState<RefereeFitnessTestType | "all">("all");
  const [licenseForm, setLicenseForm] = useState<LicenseFormState>({
    licenseLevel: LICENSE_LEVELS[0],
    certificateNumber: "",
    issuedDate: "",
    certificateFileUrl: "",
  });
  const [fitnessForm, setFitnessForm] = useState<FitnessFormState>({
    testDate: today(),
    testType: FITNESS_TEST_TYPES[0],
    levelAchieved: "",
    distanceMeters: "",
    status: "passed",
    notes: "",
  });

  const canManage = Boolean(
    isAdminProvinsi() || (role === "admin_kab_kota" && regionId && regionId === kabupatenKotaId),
  );
  const licenses = logbook.data?.licenses ?? [];
  const tests = logbook.data?.fitnessTests ?? EMPTY_FITNESS_TESTS;
  const legacyProfile = logbook.data?.legacyProfile;
  const legacyLicense =
    licenses.length === 0 && legacyProfile?.license_level
      ? {
          is_active: legacyProfile.is_active === true,
        }
      : null;
  const fitnessStatus = getFitnessTestStatus(tests, today());
  const fitnessDaysRemaining = getFitnessDaysRemaining(tests, today());
  const chartTests = useMemo(
    () => tests.filter((test) => selectedTestType === "all" || test.test_type === selectedTestType),
    [tests, selectedTestType],
  );
  const currentName = refereeName || legacyProfile?.full_name || "Wasit";

  const submitLicense = async () => {
    if (!licenseForm.issuedDate) {
      toast.error("Tanggal terbit lisensi wajib diisi.");
      return;
    }
    try {
      await createLicense.mutateAsync({
        userId: refereeId,
        ...licenseForm,
      });
      setLicenseForm({
        ...licenseForm,
        certificateNumber: "",
        issuedDate: "",
        certificateFileUrl: "",
      });
      toast.success("Lisensi berhasil diverifikasi dan dicatat.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan lisensi.");
    }
  };

  const submitFitnessTest = async () => {
    const distanceMeters = fitnessForm.distanceMeters ? Number(fitnessForm.distanceMeters) : null;
    if (
      !fitnessForm.testDate ||
      fitnessForm.testDate > today() ||
      !fitnessForm.levelAchieved ||
      Number(fitnessForm.levelAchieved) < 0 ||
      (distanceMeters !== null && (!Number.isInteger(distanceMeters) || distanceMeters < 0))
    ) {
      toast.error("Tanggal dan nilai tes fisik wajib diisi.");
      return;
    }
    try {
      await createFitnessTest.mutateAsync({
        userId: refereeId,
        testDate: fitnessForm.testDate,
        testType: fitnessForm.testType,
        levelAchieved: Number(fitnessForm.levelAchieved),
        distanceMeters,
        status: fitnessForm.status,
        notes: fitnessForm.notes,
      });
      setFitnessForm({ ...fitnessForm, levelAchieved: "", distanceMeters: "", notes: "" });
      toast.success("Hasil tes fisik berhasil dicatat.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan hasil tes.");
    }
  };

  const downloadPassport = async () => {
    try {
      const legacyPassport = legacyProfile?.license_level
        ? {
            level: legacyProfile.license_level ?? "",
            isActive: legacyProfile.is_active === true,
          }
        : null;
      await downloadPassportPdf(currentName, licenses, tests, legacyPassport);
    } catch (error) {
      console.error("Digital referee passport generation failed:", error);
      toast.error("Paspor digital gagal dibuat.");
    }
  };

  if (logbook.isLoading) {
    return (
      <Card className="border-border/80 shadow-none">
        <CardContent className="flex min-h-40 items-center justify-center">
          <Loader2
            className="h-5 w-5 animate-spin text-muted-foreground"
            aria-label="Memuat logbook"
          />
        </CardContent>
      </Card>
    );
  }

  if (logbook.isError) {
    return (
      <Card className="border-destructive/30 shadow-none">
        <CardContent className="p-5 text-sm text-destructive" role="alert">
          Logbook belum dapat dimuat. Pastikan draft database 0015 sudah diterapkan dan hak Data API
          aktif.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/80 shadow-none">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Data sertifikasi
          </p>
          <CardTitle className="mt-1 text-xl">Buku Catatan Lisensi & Tes Fisik</CardTitle>
          <CardDescription>Riwayat sertifikasi dan hasil kebugaran wasit.</CardDescription>
        </div>
        <Button variant="outline" onClick={() => void downloadPassport()}>
          <Download className="mr-2 h-4 w-4" />
          Unduh Paspor Digital
        </Button>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="lisensi">
          <TabsList className="grid h-10 w-full max-w-md grid-cols-2">
            <TabsTrigger value="lisensi">Lisensi</TabsTrigger>
            <TabsTrigger value="kebugaran">Tes fisik</TabsTrigger>
          </TabsList>

          <TabsContent value="lisensi" className="mt-4 space-y-4">
            {legacyLicense && (
              <div className="rounded-md border border-dashed p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {formatLicenseLevel(legacyProfile?.license_level) ||
                        legacyProfile?.license_level ||
                        "Lisensi profil lama"}
                    </p>
                    <p className="text-sm text-muted-foreground">Data lisensi lama dari profil</p>
                  </div>
                  <LicenseStatusBadge status={licenseStatus(legacyLicense.is_active)} />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Masa berlaku: Seumur hidup
                </p>
              </div>
            )}
            {licenses.length === 0 && !legacyLicense ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Belum ada lisensi tercatat.
              </p>
            ) : (
              <div className="space-y-2">
                {licenses.map((license) => (
                  <article
                    key={license.id}
                    className="flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{license.license_level}</h3>
                        <LicenseStatusBadge status={licenseStatus(license.is_active)} />
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        No. sertifikat {license.certificate_number || "-"} · terbit {license.issued_date || "-"} · masa berlaku seumur hidup
                      </p>
                      {license.certificate_file_url && (
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          Sertifikat tersimpan
                        </p>
                      )}
                    </div>
                    {canManage && (
                      <Button
                        size="sm"
                        variant={license.is_active ? "outline" : "default"}
                        disabled={updateLicense.isPending}
                        onClick={() =>
                          updateLicense.mutate({
                            id: license.id,
                            userId: refereeId,
                            isActive: !license.is_active,
                          })
                        }
                      >
                        <ShieldCheck className="mr-2 h-4 w-4" />
                        {license.is_active ? "Nonaktifkan" : "Aktifkan & verifikasi"}
                      </Button>
                    )}
                  </article>
                ))}
              </div>
            )}

            {canManage && (
              <Card className="rounded-md border-dashed shadow-none">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Catat / verifikasi lisensi</CardTitle>
                  <CardDescription>
                    Lisensi diverifikasi oleh admin dan berlaku permanen selama statusnya aktif.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2 sm:col-span-2">
                    <Label>Level lisensi</Label>
                    <Select
                      value={licenseForm.licenseLevel}
                      onValueChange={(value: RefereeLicenseLevel) =>
                        setLicenseForm({ ...licenseForm, licenseLevel: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LICENSE_LEVELS.map((level) => (
                          <SelectItem key={level} value={level}>
                            {level}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Nomor sertifikat</Label>
                    <Input
                      value={licenseForm.certificateNumber}
                      onChange={(event) =>
                        setLicenseForm({ ...licenseForm, certificateNumber: event.target.value })
                      }
                      maxLength={100}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Path / URL berkas sertifikat</Label>
                    <Input
                      value={licenseForm.certificateFileUrl}
                      onChange={(event) =>
                        setLicenseForm({ ...licenseForm, certificateFileUrl: event.target.value })
                      }
                      maxLength={1000}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Tanggal terbit</Label>
                    <Input
                      type="date"
                      max={today()}
                      value={licenseForm.issuedDate}
                      onChange={(event) =>
                        setLicenseForm({ ...licenseForm, issuedDate: event.target.value })
                      }
                    />
                  </div>
                  <Button
                    className="sm:col-span-2 sm:justify-self-start"
                    onClick={() => void submitLicense()}
                    disabled={createLicense.isPending}
                  >
                    {createLicense.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="mr-2 h-4 w-4" />
                    )}
                    Simpan lisensi
                  </Button>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="kebugaran" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-4">
              <div>
                <p className="text-sm font-medium">Kelayakan tes fisik tahunan</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {fitnessStatus === "passed" && fitnessDaysRemaining !== null
                    ? `${fitnessDaysRemaining} hari tersisa dari masa berlaku 365 hari.`
                    : fitnessStatus === "stale"
                      ? "Masa berlaku tes telah lewat; tes ulang diperlukan."
                      : fitnessStatus === "failed"
                        ? "Tes terbaru tidak lulus; lakukan tes ulang."
                        : "Belum ada hasil tes fisik tercatat."}
                </p>
              </div>
              <StatusBadge status={fitnessStatusPresentation[fitnessStatus].status}>
                {fitnessStatusPresentation[fitnessStatus].label}
              </StatusBadge>
            </div>
            {tests.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Belum ada hasil tes fisik.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-medium">Tren level tes</p>
                  <Select
                    value={selectedTestType}
                    onValueChange={(value: RefereeFitnessTestType | "all") =>
                      setSelectedTestType(value)
                    }
                  >
                    <SelectTrigger className="w-full sm:w-64">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Semua tipe tes</SelectItem>
                      {FITNESS_TEST_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="h-[240px] min-w-0" aria-label="Grafik riwayat tes fisik">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartTests} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="test_date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip labelFormatter={(value) => `Tanggal: ${value}`} />
                      <Line
                        type="monotone"
                        dataKey="level_achieved"
                        name="Level / nilai"
                        stroke="hsl(var(--primary))"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="border-b text-xs text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Tanggal</th>
                        <th className="py-2 pr-3">Tes</th>
                        <th className="py-2 pr-3">Level</th>
                        <th className="py-2 pr-3">Jarak</th>
                        <th className="py-2">Hasil</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...tests].reverse().map((test) => (
                        <tr key={test.id} className="border-b last:border-0">
                          <td className="py-3 pr-3">{test.test_date}</td>
                          <td className="py-3 pr-3">{test.test_type}</td>
                          <td className="py-3 pr-3 tabular-nums">{test.level_achieved}</td>
                          <td className="py-3 pr-3 tabular-nums">{test.distance_meters ?? "-"}</td>
                          <td className="py-3">
                            <Badge variant={test.status === "passed" ? "secondary" : "destructive"}>
                              {test.status === "passed" ? "Lulus" : "Tidak lulus"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {canManage && (
              <Card className="rounded-md border-dashed shadow-none">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Catat hasil tes fisik</CardTitle>
                  <CardDescription>
                    Hasil tes bersifat append-only agar riwayat penilaian tetap utuh.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Tanggal tes</Label>
                    <Input
                      type="date"
                      max={today()}
                      value={fitnessForm.testDate}
                      onChange={(event) =>
                        setFitnessForm({ ...fitnessForm, testDate: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Jenis tes</Label>
                    <Select
                      value={fitnessForm.testType}
                      onValueChange={(value: RefereeFitnessTestType) =>
                        setFitnessForm({ ...fitnessForm, testType: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FITNESS_TEST_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Level / nilai</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={fitnessForm.levelAchieved}
                      onChange={(event) =>
                        setFitnessForm({ ...fitnessForm, levelAchieved: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Jarak (meter, opsional)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={fitnessForm.distanceMeters}
                      onChange={(event) =>
                        setFitnessForm({ ...fitnessForm, distanceMeters: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Hasil</Label>
                    <Select
                      value={fitnessForm.status}
                      onValueChange={(value: "passed" | "failed") =>
                        setFitnessForm({ ...fitnessForm, status: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="passed">Lulus</SelectItem>
                        <SelectItem value="failed">Tidak lulus</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label>Catatan</Label>
                    <Textarea
                      rows={2}
                      maxLength={2000}
                      value={fitnessForm.notes}
                      onChange={(event) =>
                        setFitnessForm({ ...fitnessForm, notes: event.target.value })
                      }
                    />
                  </div>
                  <Button
                    className="sm:col-span-2 sm:justify-self-start"
                    onClick={() => void submitFitnessTest()}
                    disabled={createFitnessTest.isPending}
                  >
                    {createFitnessTest.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="mr-2 h-4 w-4" />
                    )}
                    Simpan hasil tes
                  </Button>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

function LicenseStatusBadge({ status }: { status: RefereeLicenseStatus }) {
  return (
    <StatusBadge status={status === "active" ? "success" : status === "inactive" ? "neutral" : "warning"}>
      {status === "active"
        ? "Aktif (Seumur Hidup)"
        : status === "inactive"
          ? "Nonaktif"
          : "Belum terverifikasi"}
    </StatusBadge>
  );
}
