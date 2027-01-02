import { useEffect, useMemo, useRef, useState } from "react";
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
import { usePublicEvents } from "@/hooks/usePublicEvents";
import { BANNER_CATEGORY_PRESETS, BANNER_PLACEMENTS, BANNER_IMAGE_GUIDANCE, type BannerCategoryPreset } from "@/lib/banner-presets";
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
  useActivateBannerDraft,
  getBannerMediaUrl,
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
  { value: "pelatih", label: "Pelatih" },
  { value: "pemantau", label: "Pemantau & Pengawas" },
  { value: "pemain", label: "Pemain" },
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
  event_id: null as string | null,
});

const toDateTimeLocal = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const formatScheduleDate = (value: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

const formatScheduleRange = (startAt: string | null, endAt: string | null) => {
  const start = formatScheduleDate(startAt);
  const end = formatScheduleDate(endAt);
  if (!start && !end) return "Tayang langsung · tanpa batas akhir";
  if (start && end) return `${start} – ${end}`;
  if (start) return `Mulai ${start}`;
  return `Sampai ${end}`;
};

const formatBannerActionError = (error: unknown) => {
  const message = error instanceof Error
    ? error.message
    : typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message ?? "Terjadi kesalahan.")
      : "Terjadi kesalahan.";
  if (message.includes("BANNER_EXPIRED")) return "Jadwal tayang sudah berakhir. Perbarui tanggal selesai sebelum mengaktifkan banner ini.";
  if (message.includes("BANNER_NOT_ACTIVATABLE")) return "Banner ini tidak berada pada status yang bisa diaktifkan langsung.";
  if (message.includes("BANNER_NOT_SUBMITTABLE")) return "Banner hanya bisa diajukan dari status Draf atau Ditolak oleh pembuatnya.";
  if (message.includes("FORBIDDEN_BANNER_ACTIVATE")) return "Anda tidak memiliki izin untuk mengaktifkan draf secara langsung.";
  return message;
};

function AdminBanners() {
  const { user, role, isAdminProvinsi } = useAuth();
  const banners = useAdminBanners();
  const saveBanner = useSaveBanner();
  const submitBanner = useSubmitBanner();
  const activateBannerDraft = useActivateBannerDraft();
  const reviewBanner = useReviewBanner();
  const deleteBanner = useDeleteBanner();
  const setBannerStatus = useSetBannerDeliveryStatus();
  const regions = useKabupatenKotaList();
  const publicEvents = usePublicEvents();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<AppBanner | null>(null);
  const [previewImages, setPreviewImages] = useState<{ bannerId: string; desktop: string | null; mobile: string | null } | null>(null);
  const [existingPreviewImages, setExistingPreviewImages] = useState<{ bannerId: string; desktop: string | null; mobile: string | null } | null>(null);
  const [editingBanner, setEditingBanner] = useState<AppBanner | null>(null);
  const [activatingBanner, setActivatingBanner] = useState<AppBanner | null>(null);
  const [rejectingBanner, setRejectingBanner] = useState<AppBanner | null>(null);
  const [deletingBanner, setDeletingBanner] = useState<AppBanner | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [desktopFile, setDesktopFile] = useState<File | null>(null);
  const [mobileFile, setMobileFile] = useState<File | null>(null);
  const [desktopPreviewUrl, setDesktopPreviewUrl] = useState<string | null>(null);
  const [mobilePreviewUrl, setMobilePreviewUrl] = useState<string | null>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [existingDesktopPath, setExistingDesktopPath] = useState<string | null>(null);
  const [existingMobilePath, setExistingMobilePath] = useState<string | null>(null);
  const [form, setForm] = useState(createEmptyForm);
  const [searchFilter, setSearchFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [placementFilter, setPlacementFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile" | "popup">("desktop");
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!desktopFile) {
      setDesktopPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(desktopFile);
    setDesktopPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [desktopFile]);

  useEffect(() => {
    if (!mobileFile) {
      setMobilePreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(mobileFile);
    setMobilePreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [mobileFile]);

  const canPublishDirect = role === "super_admin" || isAdminProvinsi();
  const desktopFormPreview = desktopPreviewUrl ?? (
    editingBanner && existingDesktopPath && existingPreviewImages?.bannerId === editingBanner.id
      ? existingPreviewImages.desktop
      : null
  );
  const mobileFormPreview = mobilePreviewUrl ?? (
    editingBanner && existingMobilePath && existingPreviewImages?.bannerId === editingBanner.id
      ? existingPreviewImages.mobile
      : null
  );
  const editingDraftOrRejected = Boolean(
    editingBanner && ["draft", "rejected"].includes(editingBanner.approval_status),
  );
  const canSubmitEditedBanner = Boolean(
    editingDraftOrRejected && !canPublishDirect && editingBanner?.owner_id === user?.id,
  );
  const canActivateEditedBanner = Boolean(editingDraftOrRejected && canPublishDirect);
  const formActionPending = saveBanner.isPending || submitBanner.isPending
    || reviewBanner.isPending || activateBannerDraft.isPending;

  const toggle = (values: string[], value: string) =>
    values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

  const applyCategoryPreset = (category: BannerCategory, overwrite: boolean) => {
    const preset = BANNER_CATEGORY_PRESETS[category as BannerCategoryPreset];
    if (!preset) return;
    setForm((current) => ({
      ...current,
      category,
      ...(overwrite ? {
        placements: [...preset.placements],
        priority: preset.priority,
        is_sponsor: preset.isSponsor,
        is_popup: preset.isPopup,
        target_all: preset.targetAll,
        target_roles: [...preset.targetRoles],
      } : {}),
    }));
  };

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
        event_id: form.category === "flyer_turnamen" ? form.event_id : null,
      };
      const saved = await saveBanner.mutateAsync({
        ...(editingBanner ? { id: editingBanner.id } : { insertId: bannerId }),
        userId: user.id,
        value,
      });

      if (submitForReview && saved?.id) {
        if (!editingBanner) {
          await submitBanner.mutateAsync(saved.id);
          if (directPublish) await reviewBanner.mutateAsync({ bannerId: saved.id, decision: "approved" });
        } else if (editingDraftOrRejected && canPublishDirect) {
          await activateBannerDraft.mutateAsync(saved.id);
        } else if (canSubmitEditedBanner) {
          await submitBanner.mutateAsync(saved.id);
        }
      }
      toast.success(editingBanner
        ? canActivateEditedBanner && submitForReview
          ? "Banner berhasil diaktifkan"
          : canSubmitEditedBanner && submitForReview
            ? "Banner diajukan untuk persetujuan"
            : "Perubahan konten disimpan"
        : directPublish ? "Banner aktif dan sudah diterbitkan" : submitForReview ? "Banner diajukan untuk persetujuan" : "Banner disimpan sebagai draf");
      setOpen(false);
      setEditingBanner(null);
      setDesktopFile(null);
      setMobileFile(null);
      if (desktopInputRef.current) desktopInputRef.current.value = "";
      if (mobileInputRef.current) mobileInputRef.current.value = "";
      setExistingDesktopPath(null);
      setExistingMobilePath(null);
      setExistingPreviewImages(null);
      setForm(createEmptyForm());
    } catch (error) {
      toast.error(formatBannerActionError(error));
    }
  };

  const allRows = banners.data ?? [];
  const filteredRows = useMemo(() => allRows.filter((row) => {
    const matchesSearch = row.title.toLowerCase().includes(searchFilter.toLowerCase());
    const matchesCategory = categoryFilter === "all" || row.category === categoryFilter;
    const matchesPlacement = placementFilter === "all" || row.placements.includes(placementFilter);
    const matchesStatus = statusFilter === "all"
      || (statusFilter === "active" && row.status === "active")
      || (statusFilter === "paused" && row.status === "paused")
      || (statusFilter === "pending" && row.approval_status === "pending")
      || (statusFilter === "approved" && row.approval_status === "approved")
      || (statusFilter === "draft" && row.approval_status === "draft")
      || (statusFilter === "rejected" && row.approval_status === "rejected")
      || (statusFilter === "archived" && (row.status === "archived" || row.approval_status === "archived"))
      || (statusFilter === "expired" && Boolean(row.end_at && new Date(row.end_at).getTime() < Date.now()));
    return matchesSearch && matchesCategory && matchesPlacement && matchesStatus;
  }), [allRows, searchFilter, categoryFilter, placementFilter, statusFilter]);

  const totalImpressions = allRows.reduce((sum, row) => sum + row.impressions, 0);
  const totalClicks = allRows.reduce((sum, row) => sum + row.clicks, 0);
  const ctr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;

  const approvalLabel = (approvalStatus: AppBanner["approval_status"]) => ({ draft: "Draf", pending: "Menunggu Review", approved: "Disetujui", rejected: "Ditolak", archived: "Diarsipkan" })[approvalStatus];
  const deliveryLabel = (status: AppBanner["status"]) => ({ draft: "Draf", scheduled: "Terjadwal", active: "Aktif", paused: "Dijeda", ended: "Berakhir", archived: "Diarsipkan" })[status];

  const columns: ResponsiveDataTableColumn<AppBanner>[] = [
    {
      key: "title",
      label: "Konten",
      className: "min-w-56",
      render: (row) => (
        <div className="min-w-0 break-words">
          <p className="font-medium">{row.title}</p>
          <p className="mt-1 text-xs text-muted-foreground">{categories.find((item) => item.value === row.category)?.label}</p>
          <p className="mt-1 break-words text-xs text-muted-foreground">{formatScheduleRange(row.start_at, row.end_at)}</p>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => (
        <div className="min-w-0 space-y-1">
          <Badge variant={row.approval_status === "approved" ? "default" : row.approval_status === "pending" ? "secondary" : "outline"}>{approvalLabel(row.approval_status)}</Badge>
          <p className="text-xs text-muted-foreground">{deliveryLabel(row.status)}</p>
          {Boolean(row.end_at && new Date(row.end_at).getTime() < Date.now()) && <Badge variant="outline" className="text-destructive">Kedaluwarsa</Badge>}
          {row.review_notes && <p className="max-w-52 break-words text-xs text-destructive">{row.review_notes}</p>}
        </div>
      ),
    },
    {
      key: "placement",
      label: "Lokasi",
      render: (row) => <span className="break-words text-sm">{row.placements.map((item) => placements.find((slot) => slot.value === item)?.label || item).join(", ")}</span>,
    },
    {
      key: "metrics",
      label: "Tayang/Klik/Tutup",
      render: (row) => <span className="tabular-nums text-sm">{row.impressions}/{row.clicks}/{row.dismissals}</span>,
    },
  ];

  const openPreview = async (row: AppBanner) => {
    setPreview(row);
    setPreviewImages(null);
    const [desktop, mobile] = await Promise.all([
      getBannerMediaUrl(row, "desktop"),
      getBannerMediaUrl(row, "mobile"),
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
      event_id: row.event_id ?? null,
    });
    setExistingDesktopPath(row.desktop_image_path);
    setExistingMobilePath(row.mobile_image_path);
    setExistingPreviewImages({ bannerId: row.id, desktop: null, mobile: null });
    setDesktopFile(null);
    setMobileFile(null);
    if (desktopInputRef.current) desktopInputRef.current.value = "";
    if (mobileInputRef.current) mobileInputRef.current.value = "";
    setOpen(true);
    void Promise.all([
      getBannerMediaUrl(row, "desktop"),
      getBannerMediaUrl(row, "mobile"),
    ]).then(([desktop, mobile]) => {
      setExistingPreviewImages((current) =>
        current?.bannerId === row.id ? { bannerId: row.id, desktop, mobile } : current,
      );
    }).catch(() => {
      setExistingPreviewImages((current) =>
        current?.bannerId === row.id ? { bannerId: row.id, desktop: null, mobile: null } : current,
      );
    });
  };

  const renderActions = (row: AppBanner, isMobile = false) => {
    const buttonClassName = isMobile ? "min-h-10 justify-center" : undefined;
    const isExpired = Boolean(row.end_at && new Date(row.end_at).getTime() < Date.now());
    const openActivation = () => {
      if (isExpired) {
        toast.error("Jadwal tayang sudah berakhir. Perbarui tanggal selesai sebelum banner ini diaktifkan kembali.");
        startEditing(row);
        return;
      }
      setActivatingBanner(row);
    };
    return (
    <div className={isMobile ? "grid grid-cols-2 gap-2 pt-2" : "flex flex-wrap justify-end gap-1.5"}>
      <Button className={buttonClassName} size="sm" variant="outline" onClick={() => void openPreview(row)}><Eye className="mr-1 h-4 w-4" />Pratinjau</Button>
      {(row.owner_id === user?.id || canPublishDirect) && <Button className={buttonClassName} size="sm" variant="outline" onClick={() => startEditing(row)}>Edit</Button>}
      {(row.owner_id === user?.id || canPublishDirect) && <Button className={buttonClassName} size="sm" variant="destructive" onClick={() => setDeletingBanner(row)}><Trash2 className="mr-1 h-4 w-4" />Hapus</Button>}
      {canPublishDirect && row.approval_status === "pending" && <>
        <Button className={buttonClassName} size="sm" onClick={() => reviewBanner.mutate({ bannerId: row.id, decision: "approved" }, { onSuccess: () => toast.success("Banner disetujui"), onError: (error) => toast.error(error.message) })}>Setujui</Button>
        <Button className={buttonClassName} size="sm" variant="destructive" onClick={() => { setRejectingBanner(row); setReviewNotes(""); }}>Tolak</Button>
      </>}
      {!canPublishDirect && row.owner_id === user?.id && (row.approval_status === "draft" || row.approval_status === "rejected") && (
        <Button className={buttonClassName} size="sm" disabled={submitBanner.isPending} onClick={() => submitBanner.mutate(row.id, { onSuccess: () => toast.success("Banner diajukan untuk persetujuan"), onError: (error) => toast.error(formatBannerActionError(error)) })}>Ajukan</Button>
      )}
      {canPublishDirect && (row.approval_status === "draft" || row.approval_status === "rejected") && (
        <Button className={buttonClassName} size="sm" disabled={activateBannerDraft.isPending} onClick={openActivation}>Aktifkan</Button>
      )}
      {canPublishDirect && row.approval_status === "approved" && (
        <Button className={buttonClassName} size="sm" variant="outline" disabled={setBannerStatus.isPending} onClick={() => {
          const nextStatus = row.status === "active" ? "paused" : "active";
          if (nextStatus === "active" && isExpired) {
            toast.error("Jadwal tayang sudah berakhir. Perbarui tanggal selesai sebelum banner ini diaktifkan kembali.");
            startEditing(row);
            return;
          }
          setBannerStatus.mutate({ bannerId: row.id, status: nextStatus }, {
            onSuccess: () => toast.success(row.status === "active" ? "Banner dijeda" : "Banner diaktifkan"),
            onError: (error) => toast.error(formatBannerActionError(error)),
          });
        }}>
          {row.status === "active" ? "Jeda" : row.status === "archived" ? "Pulihkan" : "Aktifkan"}
        </Button>
      )}
      {canPublishDirect && row.approval_status === "approved" && row.status !== "archived" && (
        <Button className={buttonClassName} size="sm" variant="outline" onClick={() => setBannerStatus.mutate({ bannerId: row.id, status: "archived" }, { onSuccess: () => toast.success("Banner diarsipkan"), onError: (error) => toast.error(error.message) })}>Arsipkan</Button>
      )}
    </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold">Banner &amp; Pengumuman</h1>
          <p className="mt-1 text-sm text-muted-foreground">Kelola flyer, sponsor, pengumuman, dan jadwal tayang.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button className="min-h-10 w-full shrink-0 sm:w-auto" onClick={() => { setEditingBanner(null); setForm(createEmptyForm()); setExistingDesktopPath(null); setExistingMobilePath(null); setExistingPreviewImages(null); setDesktopFile(null); setMobileFile(null); }}><Plus className="mr-2 h-4 w-4" />Tambah Konten</Button></DialogTrigger>
          <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto overscroll-contain sm:w-[calc(100%-2rem)]">
            <DialogHeader><DialogTitle>{editingBanner ? "Edit Konten" : "Konten Banner"}</DialogTitle></DialogHeader>
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              <div className="min-w-0 space-y-3">
                <label className="block min-w-0 space-y-1.5 text-sm font-medium">Judul <span className="text-destructive">*</span><Input className="w-full min-w-0" maxLength={120} placeholder="Contoh: Pendaftaran turnamen dibuka" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Judul utama yang tampil pada banner, maksimal 120 karakter.</span></label>
                <label className="block space-y-1.5 text-sm font-medium">Ringkasan<Textarea maxLength={500} placeholder="Jelaskan informasi penting dalam 1–2 kalimat" value={form.summary} onChange={(event) => setForm((current) => ({ ...current, summary: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Keterangan singkat di bawah judul, maksimal 500 karakter. Boleh dikosongkan.</span></label>
                <label className="block min-w-0 space-y-1.5 text-sm font-medium">Kategori<select className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.category} onChange={(event) => applyCategoryPreset(event.target.value as BannerCategory, !editingBanner)}>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><span className="block text-xs font-normal text-muted-foreground">Pilih jenis konten agar label banner sesuai dengan isinya.</span></label>
                <Card className="border-border bg-muted/40 shadow-none"><CardContent className="space-y-2 p-3 text-xs text-muted-foreground"><p className="font-medium text-foreground">Panduan {BANNER_CATEGORY_PRESETS[form.category as BannerCategoryPreset].label}</p><p>{BANNER_CATEGORY_PRESETS[form.category as BannerCategoryPreset].description}</p><p>Lokasi utama: {BANNER_CATEGORY_PRESETS[form.category as BannerCategoryPreset].placements.map((item) => BANNER_PLACEMENTS[item].label).join(", ")}</p><p>Lokasi opsional: {BANNER_CATEGORY_PRESETS[form.category as BannerCategoryPreset].optionalPlacements.map((item) => BANNER_PLACEMENTS[item].label).join(", ")}</p><p>Pop-up default: {BANNER_CATEGORY_PRESETS[form.category as BannerCategoryPreset].isPopup ? "Aktif" : "Mati"} · Prioritas: {BANNER_CATEGORY_PRESETS[form.category as BannerCategoryPreset].priority}</p></CardContent></Card>
                {editingBanner && <Button type="button" variant="outline" size="sm" onClick={() => applyCategoryPreset(form.category, true)}>Terapkan rekomendasi kategori</Button>}
                {form.category === "flyer_turnamen" && (
                  <label className="block min-w-0 space-y-1.5 text-sm font-medium">Tautkan ke Event<select className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.event_id ?? ""} onChange={(event) => setForm((current) => ({ ...current, event_id: event.target.value || null }))}><option value="">Tidak ditautkan</option>{(publicEvents.data ?? []).map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select><span className="block text-xs font-normal text-muted-foreground">Opsional: pilih event agar banner flyer terhubung dengan detail turnamen publik.</span></label>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block min-w-0 space-y-1.5 text-sm font-medium">Mulai tayang<DateTimeInput className="w-full min-w-0" value={form.start_at} onChange={(value) => setForm((current) => ({ ...current, start_at: value }))} /><span className="block text-xs font-normal text-muted-foreground">Waktu paling awal banner terlihat, mengikuti zona waktu perangkat. Kosongkan untuk mulai segera.</span></label>
                  <label className="block min-w-0 space-y-1.5 text-sm font-medium">Selesai tayang<DateTimeInput className="w-full min-w-0" value={form.end_at} onChange={(value) => setForm((current) => ({ ...current, end_at: value }))} /><span className="block text-xs font-normal text-muted-foreground">Waktu akhir harus setelah waktu mulai. Kosongkan agar tidak kedaluwarsa otomatis.</span></label>
                </div>
                <label className="block min-w-0 space-y-1.5 text-sm font-medium">Prioritas<Input className="w-full min-w-0" type="number" min="0" step="1" placeholder="100" value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value === "" ? Number.NaN : Number(event.target.value) }))} /><span className="block text-xs font-normal text-muted-foreground">Bilangan 0 atau lebih; angka lebih besar ditampilkan lebih dahulu.</span></label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block min-w-0 space-y-1.5 text-sm font-medium">Teks tombol<Input className="w-full min-w-0" maxLength={40} placeholder="Contoh: Lihat detail" value={form.cta_label} onChange={(event) => setForm((current) => ({ ...current, cta_label: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Label tombol ajakan, maksimal 40 karakter. Kosongkan bersama tautan jika tidak perlu tombol.</span></label>
                  <label className="block min-w-0 space-y-1.5 text-sm font-medium">Tautan tombol<Input className="w-full min-w-0" placeholder="https://... atau /events" value={form.cta_url} onChange={(event) => setForm((current) => ({ ...current, cta_url: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Gunakan URL HTTPS atau path internal yang diawali /. Jangan masukkan data rahasia.</span></label>
                </div>
                {form.category === "sponsorship" && <label className="block min-w-0 space-y-1.5 text-sm font-medium">Nama sponsor <span className="text-destructive">*</span><Input className="w-full min-w-0" maxLength={100} placeholder="Nama organisasi atau sponsor" value={form.sponsor_label} onChange={(event) => setForm((current) => ({ ...current, sponsor_label: event.target.value }))} /><span className="block text-xs font-normal text-muted-foreground">Nama yang akan ditampilkan bersama label sponsor, maksimal 100 karakter.</span></label>}
                <div className="space-y-1">
                  <label className="flex min-h-10 items-center gap-2 text-sm"><Checkbox checked={form.is_popup} onCheckedChange={(checked) => setForm((current) => ({ ...current, is_popup: checked === true }))} />Tampilkan sebagai pop-up pengumuman</label>
                  <p className="pl-6 text-xs text-muted-foreground">Pop-up tampil terpisah dari carousel dan pengunjung dapat menutupnya.</p>
                </div>
                {form.is_popup && <label className="block min-w-0 space-y-1.5 text-sm font-medium">Jeda pop-up (jam)<Input className="w-full min-w-0" type="number" min="1" step="1" value={form.popup_frequency_hours} onChange={(event) => setForm((current) => ({ ...current, popup_frequency_hours: event.target.value === "" ? Number.NaN : Number(event.target.value) }))} /><span className="block text-xs font-normal text-muted-foreground">Berapa jam sebelum pengumuman ini boleh muncul lagi setelah ditutup.</span></label>}
                {(form.category === "sponsorship" || form.category === "general") && form.is_popup && <p className="rounded-md border border-border bg-muted/40 p-2 text-xs text-muted-foreground">Peringatan: kategori {form.category === "sponsorship" ? "Iklan Sponsorship" : "Informasi Umum / Promo"} direkomendasikan tampil sebagai carousel, bukan pop-up berulang.</p>}
              </div>
              <div className="min-w-0 space-y-4">
                <Card><CardHeader><CardTitle className="text-sm">Lokasi Tayang</CardTitle><p className="text-xs text-muted-foreground">Pilih satu atau lebih halaman tempat banner akan muncul.</p></CardHeader><CardContent className="space-y-2">{placements.map((item) => { const guidance = BANNER_PLACEMENTS[item.value as keyof typeof BANNER_PLACEMENTS]; return <label key={item.value} className="flex min-h-9 items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={form.placements.includes(item.value)} onCheckedChange={() => setForm((current) => ({ ...current, placements: toggle(current.placements, item.value) }))} /><span><span className="font-medium">{item.label}</span><span className="block text-xs text-muted-foreground">{guidance.description}</span></span></label>; })}</CardContent></Card>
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0 space-y-2">
                    {desktopFormPreview && <img src={desktopFormPreview} alt="Pratinjau gambar desktop" className="aspect-video w-full rounded-md bg-muted object-contain" />}
                    <label className="flex min-h-24 w-full min-w-0 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">
                      <Upload className="mb-2 h-5 w-5" />
                      <span className="font-medium text-foreground">Gambar desktop</span>
                      <span className="mt-1">JPG, PNG, WebP · maks. 10 MB</span>
                      <span className="mt-1 w-full max-w-full break-all">{desktopFile?.name ?? (existingDesktopPath ? "Gambar desktop terpasang" : "Opsional · lanskap, mis. 16:9")}</span>
                      <input ref={desktopInputRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDesktopFile(event.target.files?.[0] ?? null)} />
                    </label>
                    {desktopFile
                      ? <Button type="button" variant="outline" size="sm" className="min-h-10 w-full" onClick={() => { setDesktopFile(null); if (desktopInputRef.current) desktopInputRef.current.value = ""; }}>Hapus pilihan</Button>
                      : editingBanner && existingDesktopPath && <Button type="button" variant="outline" size="sm" className="min-h-10 w-full" onClick={() => setExistingDesktopPath(null)}>Hapus gambar desktop</Button>}
                  </div>
                  <div className="min-w-0 space-y-2">
                    {mobileFormPreview && <div className="mx-auto aspect-[4/5] max-h-40 w-full max-w-32 overflow-hidden rounded-md bg-muted"><img src={mobileFormPreview} alt="Pratinjau gambar ponsel" className="h-full w-full object-contain" /></div>}
                    <label className="flex min-h-24 w-full min-w-0 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">
                      <Upload className="mb-2 h-5 w-5" />
                      <span className="font-medium text-foreground">Gambar ponsel</span>
                      <span className="mt-1">JPG, PNG, WebP · maks. 10 MB</span>
                      <span className="mt-1 w-full max-w-full break-all">{mobileFile?.name ?? (existingMobilePath ? "Gambar ponsel terpasang" : "Opsional · potret, mis. 4:5")}</span>
                      <input ref={mobileInputRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setMobileFile(event.target.files?.[0] ?? null)} />
                    </label>
                    {mobileFile
                      ? <Button type="button" variant="outline" size="sm" className="min-h-10 w-full" onClick={() => { setMobileFile(null); if (mobileInputRef.current) mobileInputRef.current.value = ""; }}>Hapus pilihan</Button>
                      : editingBanner && existingMobilePath && <Button type="button" variant="outline" size="sm" className="min-h-10 w-full" onClick={() => setExistingMobilePath(null)}>Hapus gambar ponsel</Button>}
                  </div>
                </div>
              </div>
            </div>
            {editingBanner?.approval_status === "approved" && <p className="text-xs text-muted-foreground">Mengubah isi banner yang sudah disetujui akan mengirimkannya kembali untuk peninjauan.</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {editingBanner ? <>
                <Button className="min-h-10 w-full sm:w-auto" variant="outline" disabled={formActionPending} onClick={() => void createBanner(false)}>Simpan Perubahan</Button>
                {canActivateEditedBanner && <Button className="min-h-10 w-full sm:w-auto" disabled={formActionPending} onClick={() => void createBanner(true)}><Check className="mr-2 h-4 w-4" />Simpan &amp; Aktifkan</Button>}
                {canSubmitEditedBanner && <Button className="min-h-10 w-full sm:w-auto" disabled={formActionPending} onClick={() => void createBanner(true)}><Send className="mr-2 h-4 w-4" />Simpan &amp; Ajukan</Button>}
              </> : <>
                <Button className="min-h-10 w-full sm:w-auto" variant="outline" disabled={formActionPending} onClick={() => void createBanner(false)}>Simpan Draf</Button>
                <Button className="min-h-10 w-full sm:w-auto" disabled={formActionPending} onClick={() => void createBanner(true)}>{canPublishDirect ? <Check className="mr-2 h-4 w-4" /> : <Send className="mr-2 h-4 w-4" />}{canPublishDirect ? "Tayang Langsung" : "Ajukan Penerbitan"}</Button>
              </>}
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Card className="min-w-0 shadow-none"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Aktif</p><p className="tabular-nums text-xl font-bold">{allRows.filter((row) => row.status === "active").length}</p></CardContent></Card>
        <Card className="min-w-0 shadow-none"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Menunggu Review</p><p className="tabular-nums text-xl font-bold">{allRows.filter((row) => row.approval_status === "pending").length}</p></CardContent></Card>
        <Card className="min-w-0 shadow-none"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Draf</p><p className="tabular-nums text-xl font-bold">{allRows.filter((row) => row.approval_status === "draft").length}</p></CardContent></Card>
        <Card className="min-w-0 shadow-none"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Total Tayang</p><p className="tabular-nums text-xl font-bold">{totalImpressions}</p></CardContent></Card>
        <Card className="min-w-0 shadow-none"><CardContent className="p-3"><p className="text-xs text-muted-foreground">Total Klik</p><p className="tabular-nums text-xl font-bold">{totalClicks}</p></CardContent></Card>
        <Card className="min-w-0 shadow-none"><CardContent className="p-3"><p className="text-xs text-muted-foreground">CTR</p><p className="tabular-nums text-xl font-bold">{ctr.toFixed(2)}%</p></CardContent></Card>
      </div>
      <Card className="min-w-0 shadow-none">
        <CardContent className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input aria-label="Cari judul banner" className="w-full min-w-0" placeholder="Cari judul" value={searchFilter} onChange={(event) => setSearchFilter(event.target.value)} />
          <select aria-label="Filter kategori" className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">Semua kategori</option>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
          <select aria-label="Filter lokasi tayang" className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={placementFilter} onChange={(event) => setPlacementFilter(event.target.value)}><option value="all">Semua lokasi</option>{placements.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
          <select aria-label="Filter status" className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Semua status</option><option value="active">Aktif</option><option value="paused">Dijeda</option><option value="pending">Menunggu Review</option><option value="approved">Disetujui</option><option value="draft">Draf</option><option value="rejected">Ditolak</option><option value="archived">Diarsipkan</option><option value="expired">Kedaluwarsa</option></select>
          <Button className="min-h-10 w-full" variant="outline" onClick={() => { setSearchFilter(""); setCategoryFilter("all"); setPlacementFilter("all"); setStatusFilter("all"); }}>Reset filter</Button>
        </CardContent>
      </Card>
      <button type="button" className="flex w-full min-w-0 items-center justify-between gap-3 rounded-md border border-border px-4 py-3 text-left" onClick={() => setGuideOpen((current) => !current)}><span className="min-w-0"><span className="block text-sm font-semibold">Panduan Penempatan Banner &amp; Iklan</span><span className="text-xs text-muted-foreground">Matriks kategori, lokasi, ukuran gambar, dan rekomendasi</span></span><span className="shrink-0 text-xs text-muted-foreground">{guideOpen ? "Tutup" : "Buka"}</span></button>
      {guideOpen && <Card className="shadow-none"><CardContent className="space-y-3 p-4 text-sm"><div className="grid gap-2 md:grid-cols-2">{Object.entries(BANNER_CATEGORY_PRESETS).map(([key, preset]) => <div key={key} className="rounded-md border border-border p-3"><p className="font-semibold">{preset.label}</p><p className="mt-1 text-xs text-muted-foreground">Utama: {preset.placements.map((item) => BANNER_PLACEMENTS[item].label).join(", ")} · Opsional: {preset.optionalPlacements.map((item) => BANNER_PLACEMENTS[item].label).join(", ")}</p></div>)}</div><p className="text-xs text-muted-foreground">Ukuran: {BANNER_IMAGE_GUIDANCE.desktop}, {BANNER_IMAGE_GUIDANCE.mobile}; maksimal {BANNER_IMAGE_GUIDANCE.maxSizeMb} MB.</p></CardContent></Card>}
      <ResponsiveDataTable
        ariaLabel="Daftar banner dan pengumuman"
        rows={filteredRows}
        getRowId={(row) => row.id}
        isLoading={banners.isLoading}
        isError={banners.isError}
        emptyMessage="Belum ada banner atau pengumuman."
        columns={columns}
        renderMobileCard={(row) => {
          const expired = Boolean(row.end_at && new Date(row.end_at).getTime() < Date.now());
          return (
            <Card className="min-w-0 shadow-none">
              <CardContent className="min-w-0 space-y-2 p-4">
                <p className="break-words font-semibold">{row.title}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={row.approval_status === "approved" ? "default" : row.approval_status === "pending" ? "secondary" : "outline"}>{approvalLabel(row.approval_status)}</Badge>
                  <Badge variant="outline">{deliveryLabel(row.status)}</Badge>
                  {expired && <Badge variant="outline" className="text-destructive">Kedaluwarsa</Badge>}
                </div>
                <div className="min-w-0 break-words text-xs text-muted-foreground">
                  <p>{categories.find((item) => item.value === row.category)?.label}</p>
                  <p>{row.placements.map((item) => placements.find((slot) => slot.value === item)?.label || item).join(", ")}</p>
                </div>
                <p className="break-words text-xs text-muted-foreground">{formatScheduleRange(row.start_at, row.end_at)}</p>
                <p className="tabular-nums text-sm text-muted-foreground">
                  {row.impressions} tayang · {row.clicks} klik · {row.dismissals} tutup
                </p>
                {row.review_notes && <p className="break-words text-sm text-destructive">Catatan: {row.review_notes}</p>}
                {renderActions(row, true)}
              </CardContent>
            </Card>
          );
        }}
        rowActions={renderActions}
      />

      <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto overscroll-contain sm:w-[calc(100%-2rem)]">
          <DialogHeader><DialogTitle>Pratinjau Banner</DialogTitle></DialogHeader>
          {preview && (
            <div className="min-w-0 space-y-3">
              <div className="grid grid-cols-3 gap-1 rounded-md border border-border p-1">
                <Button type="button" className="min-h-10 px-2 text-xs sm:text-sm" size="sm" variant={previewMode === "desktop" ? "secondary" : "ghost"} onClick={() => setPreviewMode("desktop")}>Desktop</Button>
                <Button type="button" className="min-h-10 px-2 text-xs sm:text-sm" size="sm" variant={previewMode === "mobile" ? "secondary" : "ghost"} onClick={() => setPreviewMode("mobile")}>Ponsel</Button>
                <Button type="button" className="min-h-10 px-2 text-xs sm:text-sm" size="sm" variant={previewMode === "popup" ? "secondary" : "ghost"} onClick={() => setPreviewMode("popup")}>Pop-up</Button>
              </div>
              {previewMode === "popup" ? (
                <div className="mx-auto max-w-md overflow-hidden rounded-lg border border-border bg-card">
                  <div className="relative aspect-[16/10] bg-muted">
                    {previewImages?.bannerId === preview.id && (previewImages.mobile ?? previewImages.desktop) && (
                      <img src={previewImages.mobile ?? previewImages.desktop ?? undefined} alt={preview.title} className="h-full w-full object-contain" />
                    )}
                    <Badge className="absolute left-3 top-3 max-w-[calc(100%-1.5rem)] truncate">
                      {preview.is_sponsor ? `Sponsor${preview.sponsor_label ? ` · ${preview.sponsor_label}` : ""}` : categories.find((item) => item.value === preview.category)?.label}
                    </Badge>
                  </div>
                  <div className="space-y-2 p-4">
                    <h2 className="break-words whitespace-normal text-lg font-semibold">{preview.title}</h2>
                    {preview.summary && <p className="break-words whitespace-normal text-sm text-muted-foreground">{preview.summary}</p>}
                    {preview.cta_label && <Button className="h-auto min-h-10 w-full whitespace-normal break-words py-2 text-center">{preview.cta_label}</Button>}
                  </div>
                </div>
              ) : (
                <article className="overflow-hidden rounded-lg border border-border bg-card">
                  <div className={previewMode === "mobile" ? "relative mx-auto w-full max-w-xs bg-muted" : "relative w-full bg-muted"}>
                    {previewMode === "mobile"
                      ? previewImages?.mobile
                        ? <img src={previewImages.mobile} alt={`${preview.title} versi ponsel`} className="max-h-72 w-full object-contain" />
                        : <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">Gambar ponsel belum tersedia</div>
                      : previewImages?.desktop
                        ? <img src={previewImages.desktop} alt={preview.title} className="max-h-72 w-full object-contain" />
                        : <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">Gambar desktop belum tersedia</div>}
                    <Badge className="absolute left-3 top-3 max-w-[calc(100%-1.5rem)] truncate">
                      {preview.is_sponsor ? `Sponsor${preview.sponsor_label ? ` · ${preview.sponsor_label}` : ""}` : categories.find((item) => item.value === preview.category)?.label}
                    </Badge>
                  </div>
                  <div className="space-y-2 p-4">
                    <h2 className="break-words whitespace-normal text-base font-semibold">{preview.title}</h2>
                    {preview.summary && <p className="break-words whitespace-normal text-sm text-muted-foreground">{preview.summary}</p>}
                    {preview.cta_label && <Button className="h-auto min-h-10 max-w-full whitespace-normal break-words py-2 text-center" size="sm">{preview.cta_label}</Button>}
                  </div>
                </article>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(activatingBanner)} onOpenChange={(isOpen) => { if (!isOpen) setActivatingBanner(null); }}>
        <AlertDialogContent className="w-[calc(100%-1rem)] sm:w-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {activatingBanner?.start_at && new Date(activatingBanner.start_at).getTime() > Date.now()
                ? "Jadwalkan banner ini?"
                : "Aktifkan banner ini sekarang?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {activatingBanner && <>
                <span className="block break-words font-medium text-foreground">{activatingBanner.title}</span>
                <span className="mt-1 block">Lokasi: {activatingBanner.placements.map((item) => placements.find((slot) => slot.value === item)?.label || item).join(", ") || "Belum ditentukan"}</span>
                <span className="mt-1 block">Jadwal: {formatScheduleRange(activatingBanner.start_at, activatingBanner.end_at)}</span>
                {activatingBanner.is_popup && <span className="mt-2 block text-destructive">Perhatian: banner ini akan tampil sebagai pop-up.</span>}
              </>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-10 w-full sm:w-auto">Batal</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-10 w-full sm:w-auto"
              disabled={activateBannerDraft.isPending}
              onClick={async (event) => {
                event.preventDefault();
                if (!activatingBanner) return;
                const willSchedule = Boolean(
                  activatingBanner.start_at && new Date(activatingBanner.start_at).getTime() > Date.now(),
                );
                try {
                  await activateBannerDraft.mutateAsync(activatingBanner.id);
                  setActivatingBanner(null);
                  toast.success(willSchedule ? "Banner dijadwalkan" : "Banner diaktifkan");
                } catch (error) {
                  toast.error(formatBannerActionError(error));
                }
              }}
            >Ya, Aktifkan</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
          <Textarea aria-label="Alasan penolakan" maxLength={1000} value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} placeholder="Catatan untuk pembuat konten" />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button className="min-h-10 w-full sm:w-auto" variant="outline" onClick={() => setRejectingBanner(null)}>Batal</Button>
            <Button className="min-h-10 w-full sm:w-auto" variant="destructive" disabled={!reviewNotes.trim() || reviewBanner.isPending} onClick={() => {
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
  head: () => ({
    meta: [
      { title: "Banner & Pengumuman - AFP Sulsel" },
      { name: "description", content: "Kelola banner, pengumuman, sponsor, jadwal tayang, dan pratinjau konten AFP Sulsel." },
      { property: "og:title", content: "Banner & Pengumuman - AFP Sulsel" },
      { property: "og:description", content: "Kelola banner, pengumuman, sponsor, jadwal tayang, dan pratinjau konten AFP Sulsel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["super_admin", "admin_provinsi", "admin_kab_kota", "panitia"]} requireProfileComplete>
      <AppLayout><AdminBanners /></AppLayout>
    </ProtectedRoute>
  ),
});
