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
import { DateTimeInput } from "@/components/ui/date-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ResponsiveDataTable, type ResponsiveDataTableColumn } from "@/components/ui/responsive-data-table";
import { Plus, Upload, Check, Send, Eye, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createUuidV4 } from "@/lib/uuid";
import { getBannerFormError } from "@/lib/banner-validation";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import {
  type AppBanner,
  type BannerCategory,
  useAdminBanners,
  useReviewBanner,
  useSaveBanner,
  useDeleteBanner,
  useSetBannerDeliveryStatus,
  useSubmitBanner,
  getBannerImageSignedUrl,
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

const targetRoles = [
  { value: "wasit", label: "Wasit" },
  { value: "evaluator", label: "Evaluator" },
  { value: "panitia", label: "Panitia" },
  { value: "manajer_klub", label: "Manajer klub" },
  { value: "official_sekolah", label: "Pengurus sekolah" },
  { value: "admin_kab_kota", label: "Admin kabupaten/kota" },
  { value: "admin_provinsi", label: "Admin provinsi" },
  { value: "super_admin", label: "Super admin" },
];

const createEmptyForm = () => ({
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

const toDateTimeLocal = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function AdminBanners() {
  const { user, role, isAdminProvinsi } = useAuth();
  const banners = useAdminBanners();
  const saveBanner = useSaveBanner();
  const submitBanner = useSubmitBanner();
  const reviewBanner = useReviewBanner();
  const deleteBanner = useDeleteBanner();
  const setBannerStatus = useSetBannerDeliveryStatus();
  const regions = useKabupatenKotaList();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<AppBanner | null>(null);
  const [previewImages, setPreviewImages] = useState<{ bannerId: string; desktop: string | null; mobile: string | null } | null>(null);
  const [editingBanner, setEditingBanner] = useState<AppBanner | null>(null);
  const [rejectingBanner, setRejectingBanner] = useState<AppBanner | null>(null);
  const [deletingBanner, setDeletingBanner] = useState<AppBanner | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [desktopFile, setDesktopFile] = useState<File | null>(null);
  const [mobileFile, setMobileFile] = useState<File | null>(null);
  const [existingDesktopPath, setExistingDesktopPath] = useState<string | null>(null);
  const [existingMobilePath, setExistingMobilePath] = useState<string | null>(null);
  const [form, setForm] = useState(createEmptyForm);

  const canPublishDirect = role === "super_admin" || isAdminProvinsi();

  const toggle = (values: string[], value: string) =>
    values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

  const createBanner = async (submitForReview: boolean) => {
    if (!user) return;
    const validationError = getBannerFormError(form, [desktopFile, mobileFile]);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    try {
      const bannerId = editingBanner?.id ?? createUuidV4();
      let desktopImagePath: string | null = null;
      let mobileImagePath: string | null = null;
      if (desktopFile) desktopImagePath = await uploadBannerImage(user.id, bannerId, "desktop", desktopFile);
      if (mobileFile) mobileImagePath = await uploadBannerImage(user.id, bannerId, "mobile", mobileFile);

      const directPublish = !editingBanner && canPublishDirect && submitForReview;
      const value = {
        title: form.title,
        summary: form.summary,
        category: form.category,
        placements: form.placements,
        desktop_image_path: desktopFile ? desktopImagePath : existingDesktopPath,
        mobile_image_path: mobileFile ? mobileImagePath : existingMobilePath,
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
      };
      const saved = await saveBanner.mutateAsync({
        ...(editingBanner ? { id: editingBanner.id } : { insertId: bannerId }),
        userId: user.id,
        value,
      });

      if (!editingBanner && submitForReview && saved?.id) {
        await submitBanner.mutateAsync(saved.id);
        if (directPublish) await reviewBanner.mutateAsync({ bannerId: saved.id, decision: "approved" });
      }
      toast.success(editingBanner ? "Perubahan konten disimpan" : directPublish ? "Banner aktif dan sudah diterbitkan" : submitForReview ? "Banner diajukan untuk persetujuan" : "Banner disimpan sebagai draf");
      setOpen(false);
      setEditingBanner(null);
      setDesktopFile(null);
      setMobileFile(null);
      setExistingDesktopPath(null);
      setExistingMobilePath(null);
      setForm(createEmptyForm());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan banner");
    }
  };

  const columns: ResponsiveDataTableColumn<AppBanner>[] = [
    { key: "title", label: "Konten", className: "min-w-56", render: (row) => <div><p className="font-medium">{row.title}</p><p className="mt-1 text-xs text-muted-foreground">{categories.find((item) => item.value === row.category)?.label}</p></div> },
    { key: "status", label: "Status", render: (row) => <div className="space-y-1"><Badge variant={row.approval_status === "approved" ? "default" : row.approval_status === "pending" ? "secondary" : "outline"}>{row.approval_status}</Badge><p className="text-xs text-muted-foreground">{row.status}</p>{row.review_notes && <p className="max-w-52 text-xs text-destructive">{row.review_notes}</p>}</div> },
    { key: "placement", label: "Lokasi", render: (row) => <span className="text-sm">{row.placements.map((item) => placements.find((slot) => slot.value === item)?.label || item).join(", ")}</span> },
    { key: "metrics", label: "Tayang/Klik/Tutup", render: (row) => <span className="text-sm">{row.impressions}/{row.clicks}/{row.dismissals}</span> },
  ];

  const openPreview = async (row: AppBanner) => {
    setPreview(row);
    setPreviewImages(null);
    const [desktop, mobile] = await Promise.all([
      getBannerImageSignedUrl(row.desktop_image_path),
      getBannerImageSignedUrl(row.mobile_image_path),
    ]);
    setPreviewImages({ bannerId: row.id, desktop, mobile });
  };

  const startEditing = (row: AppBanner) => {
    setEditingBanner(row);
    setForm({
      title: row.title,
      summary: row.summary ?? "",
      category: row.category,
      placements: row.placements,
      cta_label: row.cta_label ?? "",
      cta_url: row.cta_url ?? "",
      target_all: row.target_all,
      target_roles: row.target_roles,
      target_regions: row.target_regions,
      start_at: toDateTimeLocal(row.start_at),
      end_at: toDateTimeLocal(row.end_at),
      priority: row.priority,
      is_popup: row.is_popup,
      popup_frequency_hours: row.popup_frequency_hours,
      is_sponsor: row.is_sponsor,
      sponsor_label: row.sponsor_label ?? "",
    });
    setExistingDesktopPath(row.desktop_image_path);
    setExistingMobilePath(row.mobile_image_path);
    setDesktopFile(null);
    setMobileFile(null);
    setOpen(true);
  };

  const renderActions = (row: AppBanner) => (
    <div className="flex flex-wrap justify-end gap-1">
      <Button size="sm" variant="outline" onClick={() => void openPreview(row)}><Eye className="mr-1 h-4 w-4" />Pratinjau</Button>
      {(row.owner_id === user?.id || canPublishDirect) && <Button size="sm" variant="outline" onClick={() => startEditing(row)}>Edit</Button>}
      {(row.owner_id === user?.id || canPublishDirect) && <Button size="sm" variant="destructive" onClick={() => setDeletingBanner(row)}><Trash2 className="mr-1 h-4 w-4" />Hapus</Button>}
      {canPublishDirect && row.approval_status === "pending" && <>
        <Button size="sm" onClick={() => reviewBanner.mutate({ bannerId: row.id, decision: "approved" }, { onSuccess: () => toast.success("Banner disetujui"), onError: (error) => toast.error(error.message) })}>Setujui</Button>
        <Button size="sm" variant="destructive" onClick={() => { setRejectingBanner(row); setReviewNotes(""); }}>Tolak</Button>
      </>}
      {canPublishDirect && row.approval_status === "approved" && (
        <Button size="sm" variant="outline" onClick={() => setBannerStatus.mutate({ bannerId: row.id, status: row.status === "active" ? "paused" : "active" }, { onSuccess: () => toast.success(row.status === "active" ? "Banner dijeda" : "Banner diaktifkan"), onError: (error) => toast.error(error.message) })}>
          {row.status === "active" ? "Jeda" : row.status === "archived" ? "Pulihkan" : "Aktifkan"}
        </Button>
      )}
      {canPublishDirect && row.approval_status === "approved" && row.status !== "archived" && (
        <Button size="sm" variant="outline" onClick={() => setBannerStatus.mutate({ bannerId: row.id, status: "archived" }, { onSuccess: () => toast.success("Banner diarsipkan"), onError: (error) => toast.error(error.message) })}>Arsipkan</Button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Banner &amp; Pengumuman</h1>
          <p className="mt-1 text-sm text-muted-foreground">Kelola flyer, sponsor, pengumuman, dan jadwal tayang.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button className="min-h-10" onClick={() => { setEditingBanner(null); setForm(createEmptyForm()); setExistingDesktopPath(null); setExistingMobilePath(null); setDesktopFile(null); setMobileFile(null); }}><Plus className="mr-2 h-4 w-4" />Tambah Konten</Button></DialogTrigger>
          <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
            <DialogHeader><DialogTitle>{editingBanner ? "Edit Konten" : "Konten Banner"}</DialogTitle></DialogHeader>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-3">
                <label className="block space-y-1.5 text-sm font-medium">Judul <span className="text-destructive">*</span><Input maxLength={120} placeholder="Contoh: Pendaftaran turnamen dibuka" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Judul utama yang tampil pada banner, maksimal 120 karakter.</span></label>
                <label className="block space-y-1.5 text-sm font-medium">Ringkasan<Textarea maxLength={500} placeholder="Jelaskan informasi penting dalam 1–2 kalimat" value={form.summary} onChange={(event) => setForm((current) => ({ ...current, summary: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Keterangan singkat di bawah judul, maksimal 500 karakter. Boleh dikosongkan.</span></label>
                <label className="block space-y-1.5 text-sm font-medium">Kategori<select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value as BannerCategory }))}>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><span className="block text-xs font-normal text-muted-foreground">Pilih jenis konten agar label banner sesuai dengan isinya.</span></label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1.5 text-sm font-medium">Mulai tayang<DateTimeInput value={form.start_at} onChange={(value) => setForm((current) => ({ ...current, start_at: value }))} /><span className="block text-xs font-normal text-muted-foreground">Waktu paling awal banner terlihat, mengikuti zona waktu perangkat. Kosongkan untuk mulai segera.</span></label>
                  <label className="block space-y-1.5 text-sm font-medium">Selesai tayang<DateTimeInput value={form.end_at} onChange={(value) => setForm((current) => ({ ...current, end_at: value }))} /><span className="block text-xs font-normal text-muted-foreground">Waktu akhir harus setelah waktu mulai. Kosongkan agar tidak kedaluwarsa otomatis.</span></label>
                </div>
                <label className="block space-y-1.5 text-sm font-medium">Prioritas<Input type="number" min="0" step="1" placeholder="100" value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value === "" ? Number.NaN : Number(event.target.value) }))} /><span className="block text-xs font-normal text-muted-foreground">Bilangan 0 atau lebih; angka lebih besar ditampilkan lebih dahulu.</span></label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1.5 text-sm font-medium">Teks tombol<Input maxLength={40} placeholder="Contoh: Lihat detail" value={form.cta_label} onChange={(event) => setForm((current) => ({ ...current, cta_label: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Label tombol ajakan, maksimal 40 karakter. Kosongkan bersama tautan jika tidak perlu tombol.</span></label>
                  <label className="block space-y-1.5 text-sm font-medium">Tautan tombol<Input placeholder="https://... atau /events" value={form.cta_url} onChange={(event) => setForm((current) => ({ ...current, cta_url: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Gunakan URL HTTPS atau path internal yang diawali /. Jangan masukkan data rahasia.</span></label>
                </div>
                {form.category === "sponsorship" && <label className="block space-y-1.5 text-sm font-medium">Nama sponsor <span className="text-destructive">*</span><Input maxLength={100} placeholder="Nama organisasi atau sponsor" value={form.sponsor_label} onChange={(event) => setForm((current) => ({ ...current, sponsor_label: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Nama yang akan ditampilkan bersama label sponsor, maksimal 100 karakter.</span></label>}
                <div className="space-y-1">
                  <label className="flex min-h-10 items-center gap-2 text-sm"><Checkbox checked={form.is_popup} onCheckedChange={(checked) => setForm((current) => ({ ...current, is_popup: checked === true }))} />Tampilkan sebagai pop-up pengumuman</label>
                  <p className="pl-6 text-xs text-muted-foreground">Pop-up tampil terpisah dari carousel dan pengunjung dapat menutupnya.</p>
                </div>
                {form.is_popup && <label className="block space-y-1.5 text-sm font-medium">Jeda pop-up (jam)<Input type="number" min="1" step="1" value={form.popup_frequency_hours} onChange={(event) => setForm((current) => ({ ...current, popup_frequency_hours: event.target.value === "" ? Number.NaN : Number(event.target.value) }))} /><span className="block text-xs font-normal text-muted-foreground">Berapa jam sebelum pengumuman ini boleh muncul lagi setelah ditutup.</span></label>}
              </div>
              <div className="space-y-4">
                <Card><CardHeader><CardTitle className="text-sm">Lokasi Tayang</CardTitle><p className="text-xs text-muted-foreground">Pilih satu atau lebih halaman tempat banner akan muncul.</p></CardHeader><CardContent className="space-y-2">{placements.map((item) => <label key={item.value} className="flex min-h-9 items-center gap-2 text-sm"><Checkbox checked={form.placements.includes(item.value)} onCheckedChange={() => setForm((current) => ({ ...current, placements: toggle(current.placements, item.value) }))} />{item.label}</label>)}</CardContent></Card>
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
                    <p className="pl-6 text-xs text-muted-foreground">Konten ditampilkan ke semua pengunjung, termasuk yang belum masuk.</p>
                    {!form.target_all && (
                      <>
                        <p className="text-xs font-medium">Peran</p>
                        <p className="text-xs text-muted-foreground">Pilih peran yang boleh melihat. Jika tidak memilih peran, semua peran dapat melihat.</p>
                        {targetRoles.map((item) => (
                          <label key={item.value} className="flex min-h-8 items-center gap-2 text-sm">
                            <Checkbox
                              checked={form.target_roles.includes(item.value)}
                              onCheckedChange={() => setForm((current) => ({ ...current, target_roles: toggle(current.target_roles, item.value) }))}
                            />
                            {item.label}
                          </label>
                        ))}
                        <p className="pt-2 text-xs font-medium">Wilayah</p>
                        <p className="text-xs text-muted-foreground">Pilih wilayah untuk membatasi tayangan. Jika kosong, semua wilayah dapat melihat.</p>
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
                          {regions.isLoading && <p className="text-xs text-muted-foreground">Memuat daftar wilayah...</p>}
                          {regions.isError && <p className="text-xs text-destructive">Daftar wilayah gagal dimuat. Coba lagi sebelum menentukan audiens wilayah.</p>}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground"><Upload className="mb-2 h-5 w-5" /><span className="font-medium text-foreground">Gambar desktop</span><span className="mt-1">JPG, PNG, WebP · maks. 10 MB</span><span className="mt-1 max-w-full truncate">{desktopFile?.name ?? "Opsional · lanskap, mis. 16:9"}</span><input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDesktopFile(event.target.files?.[0] ?? null)} /></label>
                  <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground"><Upload className="mb-2 h-5 w-5" /><span className="font-medium text-foreground">Gambar ponsel</span><span className="mt-1">JPG, PNG, WebP · maks. 10 MB</span><span className="mt-1 max-w-full truncate">{mobileFile?.name ?? "Opsional · potret, mis. 4:5"}</span><input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setMobileFile(event.target.files?.[0] ?? null)} /></label>
                </div>
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {editingBanner ? <Button variant="outline" disabled={saveBanner.isPending} onClick={() => void createBanner(false)}>Simpan Perubahan</Button> : <>
                <Button variant="outline" disabled={saveBanner.isPending} onClick={() => void createBanner(false)}>Simpan Draf</Button>
                <Button disabled={saveBanner.isPending || submitBanner.isPending || reviewBanner.isPending} onClick={() => void createBanner(true)}>{canPublishDirect ? <Check className="mr-2 h-4 w-4" /> : <Send className="mr-2 h-4 w-4" />}{canPublishDirect ? "Tayang Langsung" : "Ajukan Penerbitan"}</Button>
              </>}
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
          <Card className="shadow-none"><CardContent className="space-y-2 p-4"><p className="font-semibold">{row.title}</p><Badge variant="outline">{row.approval_status}</Badge><p className="text-sm text-muted-foreground">{row.status} · {row.impressions} tayang · {row.clicks} klik · {row.dismissals} tutup</p>{row.review_notes && <p className="text-sm text-destructive">Catatan: {row.review_notes}</p>}{renderActions(row)}</CardContent></Card>
        )}
        rowActions={renderActions}
      />

      <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>Pratinjau Banner</DialogTitle></DialogHeader>{preview && <div className="grid gap-4 sm:grid-cols-2"><div>{previewImages?.bannerId === preview.id && previewImages.desktop ? <img src={previewImages.desktop} alt={preview.title} className="w-full rounded-md border object-contain" /> : <p className="text-sm text-muted-foreground">Gambar desktop belum tersedia.</p>}</div><div>{previewImages?.bannerId === preview.id && previewImages.mobile ? <img src={previewImages.mobile} alt={`${preview.title} versi ponsel`} className="mx-auto max-h-72 rounded-md border object-contain" /> : <p className="text-sm text-muted-foreground">Gambar ponsel belum tersedia.</p>}</div></div>}</DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deletingBanner)} onOpenChange={(isOpen) => { if (!isOpen) setDeletingBanner(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus banner atau pengumuman?</AlertDialogTitle>
            <AlertDialogDescription>
              Tindakan ini menghapus konten dan gambar secara permanen dan tidak dapat dibatalkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteBanner.isPending}
              onClick={() => {
                if (!deletingBanner) return;
                deleteBanner.mutate({ bannerId: deletingBanner.id, desktopImagePath: deletingBanner.desktop_image_path, mobileImagePath: deletingBanner.mobile_image_path }, {
                  onSuccess: () => { setDeletingBanner(null); toast.success("Banner atau pengumuman dihapus"); },
                  onError: (error) => toast.error(error.message),
                });
              }}
            >Hapus</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(rejectingBanner)} onOpenChange={(isOpen) => { if (!isOpen) setRejectingBanner(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Tolak pengajuan</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Berikan alasan agar pembuat konten tahu apa yang perlu diperbaiki.</p>
          <Textarea maxLength={1000} value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} placeholder="Catatan untuk pembuat konten" />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectingBanner(null)}>Batal</Button>
            <Button variant="destructive" disabled={!reviewNotes.trim() || reviewBanner.isPending} onClick={() => {
              if (!rejectingBanner) return;
              reviewBanner.mutate({ bannerId: rejectingBanner.id, decision: "rejected", notes: reviewNotes.trim() }, {
                onSuccess: () => { setRejectingBanner(null); toast.success("Pengajuan ditolak"); },
                onError: (error) => toast.error(error.message),
              });
            }}>Tolak pengajuan</Button>
          </div>
        </DialogContent>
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
