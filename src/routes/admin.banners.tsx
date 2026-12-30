import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ResponsiveDataTable, type ResponsiveDataTableColumn } from "@/components/ui/responsive-data-table";
import { Plus, Upload, Check, Send, Eye } from "lucide-react";
import { toast } from "sonner";
import { createUuidV4 } from "@/lib/uuid";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import {
  type AppBanner,
  type BannerCategory,
  useAdminBanners,
  useReviewBanner,
  useSaveBanner,
  useSubmitBanner,
  uploadBannerImage,
} from "@/hooks/useAppBanners";

const placements = [
  { value: "home", label: "Beranda Publik" },
  { value: "dashboard", label: "Atas Dasbor" },
  { value: "events", label: "Halaman Turnamen" },
  { value: "learning", label: "Halaman Belajar" },
];

const categories: Array<{ value: BannerCategory; label: string }> = [
  { value: "flyer_turnamen", label: "Flyer Turnamen" },
  { value: "course_cpd", label: "Info Kursus / CPD" },
  { value: "sponsorship", label: "Iklan Sponsorship" },
  { value: "official", label: "Pengumuman Resmi" },
  { value: "general", label: "Informasi Umum / Promo" },
];

function AdminBanners() {
  const { user, role, isAdminProvinsi } = useAuth();
  const banners = useAdminBanners();
  const saveBanner = useSaveBanner();
  const submitBanner = useSubmitBanner();
  const reviewBanner = useReviewBanner();
  const regions = useKabupatenKotaList();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<AppBanner | null>(null);
  const [desktopFile, setDesktopFile] = useState<File | null>(null);
  const [mobileFile, setMobileFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    title: "",
    summary: "",
    category: "official" as BannerCategory,
    placements: ["home"] as string[],
    cta_label: "",
    cta_url: "",
    target_all: true,
    target_roles: [] as string[],
    target_regions: [] as string[],
    start_at: "",
    end_at: "",
    priority: 100,
    is_popup: false,
    popup_frequency_hours: 24,
    is_sponsor: false,
    sponsor_label: "",
  });

  const canPublishDirect = role === "super_admin" || isAdminProvinsi();

  const toggle = (values: string[], value: string) =>
    values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

  const createBanner = async (submitForReview: boolean) => {
    if (!user) return;
    if (!form.title.trim()) {
      toast.error("Judul banner wajib diisi");
      return;
    }
    if (form.placements.length === 0) {
      toast.error("Pilih minimal satu lokasi tayang");
      return;
    }

    try {
      const bannerId = createUuidV4();
      let desktopImagePath: string | null = null;
      let mobileImagePath: string | null = null;
      if (desktopFile) desktopImagePath = await uploadBannerImage(user.id, bannerId, "desktop", desktopFile);
      if (mobileFile) mobileImagePath = await uploadBannerImage(user.id, bannerId, "mobile", mobileFile);

      const directPublish = canPublishDirect && submitForReview;
      const saved = await saveBanner.mutateAsync({
        insertId: bannerId,
        userId: user.id,
        value: {
          title: form.title,
          summary: form.summary,
          category: form.category,
          status: directPublish ? "active" : submitForReview ? "scheduled" : "draft",
          approval_status: directPublish ? "approved" : submitForReview ? "pending" : "draft",
          placements: form.placements,
          desktop_image_path: desktopImagePath,
          mobile_image_path: mobileImagePath,
          cta_label: form.cta_label,
          cta_url: form.cta_url,
          target_all: form.target_all,
          target_roles: form.target_roles,
          target_regions: form.target_regions,
          start_at: form.start_at ? new Date(form.start_at).toISOString() : null,
          end_at: form.end_at ? new Date(form.end_at).toISOString() : null,
          priority: form.priority,
          is_popup: form.is_popup,
          popup_frequency_hours: form.popup_frequency_hours,
          is_sponsor: form.category === "sponsorship",
          sponsor_label: form.sponsor_label,
        },
      });

      if (submitForReview && !directPublish && saved?.id) await submitBanner.mutateAsync(saved.id);
      toast.success(directPublish ? "Banner aktif dan sudah diterbitkan" : submitForReview ? "Banner diajukan untuk persetujuan" : "Banner disimpan sebagai draf");
      setOpen(false);
      setDesktopFile(null);
      setMobileFile(null);
    } catch (error: any) {
      toast.error(error?.message || "Gagal menyimpan banner");
    }
  };

  const columns: ResponsiveDataTableColumn<AppBanner>[] = [
    { key: "title", label: "Konten", className: "min-w-56", render: (row) => <div><p className="font-medium">{row.title}</p><p className="mt-1 text-xs text-muted-foreground">{categories.find((item) => item.value === row.category)?.label}</p></div> },
    { key: "status", label: "Status", render: (row) => <div className="space-y-1"><Badge variant={row.approval_status === "approved" ? "default" : row.approval_status === "pending" ? "secondary" : "outline"}>{row.approval_status}</Badge><p className="text-xs text-muted-foreground">{row.status}</p></div> },
    { key: "placement", label: "Lokasi", render: (row) => <span className="text-sm">{row.placements.map((item) => placements.find((slot) => slot.value === item)?.label || item).join(", ")}</span> },
    { key: "metrics", label: "Tayang/Klik/Tutup", render: (row) => <span className="text-sm">{row.impressions}/{row.clicks}/{row.dismissals}</span> },
  ];

  const previewUrl = (row: AppBanner, variant: "desktop" | "mobile") =>
    variant === "mobile" && row.mobile_image_path
      ? `/api/public/banner-media/${row.id}/mobile`
      : row.desktop_image_path ? `/api/public/banner-media/${row.id}/desktop` : null;

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Banner &amp; Pengumuman</h1>
          <p className="mt-1 text-sm text-muted-foreground">Kelola flyer, sponsor, pengumuman, dan jadwal tayang.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button className="min-h-10"><Plus className="mr-2 h-4 w-4" />Tambah Konten</Button></DialogTrigger>
          <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
            <DialogHeader><DialogTitle>Konten Banner</DialogTitle></DialogHeader>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-3">
                <Input placeholder="Judul" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} />
                <Textarea placeholder="Ringkasan singkat" value={form.summary} onChange={(event) => setForm((current) => ({ ...current, summary: event.target.value }))} />
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value as BannerCategory }))}>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
                <div className="grid grid-cols-2 gap-2"><Input type="datetime-local" value={form.start_at} onChange={(event) => setForm((current) => ({ ...current, start_at: event.target.value }))} /><Input type="datetime-local" value={form.end_at} onChange={(event) => setForm((current) => ({ ...current, end_at: event.target.value }))} /></div>
                <Input type="number" min="0" placeholder="Prioritas" value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: Number(event.target.value) }))} />
                <div className="grid grid-cols-2 gap-2"><Input placeholder="Teks tombol" value={form.cta_label} onChange={(event) => setForm((current) => ({ ...current, cta_label: event.target.value }))} /><Input placeholder="https://..." value={form.cta_url} onChange={(event) => setForm((current) => ({ ...current, cta_url: event.target.value }))} /></div>
                {form.category === "sponsorship" && <Input placeholder="Nama sponsor" value={form.sponsor_label} onChange={(event) => setForm((current) => ({ ...current, sponsor_label: event.target.value }))} />}
                <label className="flex min-h-10 items-center gap-2 text-sm"><Checkbox checked={form.is_popup} onCheckedChange={(checked) => setForm((current) => ({ ...current, is_popup: checked === true }))} />Muncul sebagai pop-up pengumuman</label>
                {form.is_popup && <Input type="number" min="1" value={form.popup_frequency_hours} onChange={(event) => setForm((current) => ({ ...current, popup_frequency_hours: Number(event.target.value) }))} />}
              </div>
              <div className="space-y-4">
                <Card><CardHeader><CardTitle className="text-sm">Lokasi Tayang</CardTitle></CardHeader><CardContent className="space-y-2">{placements.map((item) => <label key={item.value} className="flex min-h-9 items-center gap-2 text-sm"><Checkbox checked={form.placements.includes(item.value)} onCheckedChange={() => setForm((current) => ({ ...current, placements: toggle(current.placements, item.value) }))} />{item.label}</label>)}</CardContent></Card>
                <Card>
                  <CardHeader><CardTitle className="text-sm">Audiens</CardTitle></CardHeader>
                  <CardContent className="space-y-2">
                    <label className="flex min-h-9 items-center gap-2 text-sm">
                      <Checkbox
                        checked={form.target_all}
                        onCheckedChange={(checked) => setForm((current) => ({ ...current, target_all: checked === true }))}
                      />
                      Semua (publik dan pengguna)
                    </label>
                    {!form.target_all && (
                      <>
                        <p className="text-xs text-muted-foreground">Peran</p>
                        {["wasit", "evaluator", "panitia", "manajer_klub", "official_sekolah", "admin_kab_kota", "admin_provinsi", "super_admin"].map((item) => (
                          <label key={item} className="flex min-h-8 items-center gap-2 text-sm">
                            <Checkbox
                              checked={form.target_roles.includes(item)}
                              onCheckedChange={() => setForm((current) => ({ ...current, target_roles: toggle(current.target_roles, item) }))}
                            />
                            {item}
                          </label>
                        ))}
                        <p className="pt-2 text-xs text-muted-foreground">Wilayah (kosong = seluruh wilayah)</p>
                        <div className="max-h-32 space-y-1 overflow-y-auto">
                          {(regions.data ?? []).map((region) => (
                            <label key={region.id} className="flex min-h-8 items-center gap-2 text-sm">
                              <Checkbox
                                checked={form.target_regions.includes(region.id)}
                                onCheckedChange={() => setForm((current) => ({ ...current, target_regions: toggle(current.target_regions, region.id) }))}
                              />
                              {region.name}
                            </label>
                          ))}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground"><Upload className="mb-2 h-5 w-5" /><span>Gambar desktop</span><input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDesktopFile(event.target.files?.[0] ?? null)} /></label>
                  <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground"><Upload className="mb-2 h-5 w-5" /><span>Gambar ponsel</span><input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setMobileFile(event.target.files?.[0] ?? null)} /></label>
                </div>
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => void createBanner(false)}>Simpan Draf</Button>
              <Button onClick={() => void createBanner(true)}>{canPublishDirect ? <Check className="mr-2 h-4 w-4" /> : <Send className="mr-2 h-4 w-4" />}{canPublishDirect ? "Tayang Langsung" : "Ajukan Penerbitan"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <ResponsiveDataTable
        ariaLabel="Daftar banner dan pengumuman"
        rows={banners.data ?? []}
        getRowId={(row) => row.id}
        isLoading={banners.isLoading}
        isError={banners.isError}
        emptyMessage="Belum ada banner atau pengumuman."
        columns={columns}
        renderMobileCard={(row) => (
          <Card className="shadow-none"><CardContent className="space-y-2 p-4"><p className="font-semibold">{row.title}</p><Badge variant="outline">{row.approval_status}</Badge><p className="text-sm text-muted-foreground">{row.status} · {row.impressions} tayang · {row.clicks} klik · {row.dismissals} tutup</p></CardContent></Card>
        )}
        rowActions={(row) => (
          <div className="flex justify-end gap-1">
            <Button size="sm" variant="outline" onClick={() => setPreview(row)}><Eye className="mr-1 h-4 w-4" />Pratinjau</Button>
            {canPublishDirect && row.approval_status !== "approved" && <Button size="sm" onClick={() => reviewBanner.mutate({ bannerId: row.id, decision: "approved" }, { onSuccess: () => toast.success("Banner disetujui") })}>Setujui</Button>}
          </div>
        )}
      />

      <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>Pratinjau Banner</DialogTitle></DialogHeader>{preview && <div className="grid gap-4 sm:grid-cols-2"><div>{previewUrl(preview, "desktop") && <img src={previewUrl(preview, "desktop")!} alt={preview.title} className="w-full rounded-md border object-contain" />}</div><div>{previewUrl(preview, "mobile") && <img src={previewUrl(preview, "mobile")!} alt={`${preview.title} versi ponsel`} className="mx-auto max-h-72 rounded-md border object-contain" />}</div></div>}</DialogContent>
      </Dialog>
    </div>
  );
}

export const Route = createFileRoute("/admin/banners")({
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole={["super_admin", "admin_provinsi", "admin_kab_kota", "panitia"]} requireProfileComplete>
      <AppLayout><AdminBanners /></AppLayout>
    </ProtectedRoute>
  ),
});
