import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/navigation";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { useRefereeLeaderboard } from "@/hooks/useRefereeAssessments";
import { formatLicenseLevel } from "@/lib/formatters";

function RefereePerformanceLeaderboard() {
  const [regionId, setRegionId] = useState("");
  const [licenseLevel, setLicenseLevel] = useState("");
  const [seasonYear, setSeasonYear] = useState("");
  const regions = useKabupatenKotaList();
  const leaderboard = useRefereeLeaderboard(regionId, licenseLevel);
  const years = useMemo(
    () =>
      [...new Set((leaderboard.data ?? []).map((row) => row.season_year))].sort((a, b) => b - a),
    [leaderboard.data],
  );
  const rows = (leaderboard.data ?? []).filter(
    (row) => !seasonYear || String(row.season_year) === seasonYear,
  );

  return (
    <AppLayout title="Referee Performance Leaderboard">
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Pembinaan & penugasan
            </p>
            <h1 className="mt-1 text-2xl font-bold">Referee Performance Leaderboard</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Peringkat berdasarkan rata-rata evaluasi teknis yang telah diterbitkan.
            </p>
          </div>
          <Button asChild>
            <Link to="/referee-assessments/new">Buat evaluasi</Link>
          </Button>
        </div>

        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">Filter peringkat</CardTitle>
            <CardDescription>
              Data berisi penilaian terbit, dikelompokkan menurut wilayah event dan musim.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <Select
              value={regionId}
              onValueChange={(value) => setRegionId(value === "all" ? "" : value)}
            >
              <SelectTrigger aria-label="Filter kabupaten/kota">
                <SelectValue placeholder="Semua wilayah" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua wilayah</SelectItem>
                {regions.data?.map((region) => (
                  <SelectItem key={region.id} value={region.id}>
                    {region.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={licenseLevel}
              onValueChange={(value) => setLicenseLevel(value === "all" ? "" : value)}
            >
              <SelectTrigger aria-label="Filter lisensi">
                <SelectValue placeholder="Semua lisensi" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua lisensi</SelectItem>
                <SelectItem value="level_1">Level 1</SelectItem>
                <SelectItem value="level_2">Level 2</SelectItem>
                <SelectItem value="level_3">Level 3</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={seasonYear}
              onValueChange={(value) => setSeasonYear(value === "all" ? "" : value)}
            >
              <SelectTrigger aria-label="Filter musim">
                <SelectValue placeholder="Semua musim" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua musim</SelectItem>
                {years.map((year) => (
                  <SelectItem key={year} value={String(year)}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-none">
          <CardContent className="p-0">
            {leaderboard.isError ? (
              <p className="p-8 text-center text-sm text-destructive" role="alert">
                Peringkat gagal dimuat. Pastikan role evaluator atau Admin Provinsi aktif.
              </p>
            ) : leaderboard.isLoading ? (
              <p className="p-8 text-center text-sm text-muted-foreground">Memuat peringkat...</p>
            ) : rows.length === 0 ? (
              <p className="p-10 text-center text-sm text-muted-foreground">
                Belum ada penilaian terbit untuk filter ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-16">Peringkat</TableHead>
                      <TableHead>Wasit</TableHead>
                      <TableHead>Wilayah</TableHead>
                      <TableHead>Lisensi</TableHead>
                      <TableHead>Musim</TableHead>
                      <TableHead className="text-right">Penilaian</TableHead>
                      <TableHead className="text-right">Rata-rata</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={`${row.referee_id}-${row.region_id}-${row.season_year}`}>
                        <TableCell className="font-semibold tabular-nums">#{row.rank}</TableCell>
                        <TableCell className="font-medium">{row.full_name}</TableCell>
                        <TableCell>{row.region_name ?? "-"}</TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {formatLicenseLevel(row.license_level) || "Belum diatur"}
                          </Badge>
                        </TableCell>
                        <TableCell>{row.season_year}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.assessment_count}
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {Number(row.avg_final_score).toFixed(2)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/admin/referee-performance")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Peringkat Kinerja Wasit — AFP Sulsel" },
    { name: "description", content: "Peringkat evaluasi teknis wasit AFP Sulsel menurut wilayah dan musim." },
    { property: "og:title", content: "Peringkat Kinerja Wasit — AFP Sulsel" },
    { property: "og:description", content: "Peringkat evaluasi teknis wasit AFP Sulsel menurut wilayah dan musim." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => (
    <ProtectedRoute requireRole={["evaluator", "admin_provinsi"]} requireProfileComplete>
      <RefereePerformanceLeaderboard />
    </ProtectedRoute>
  ),
});
