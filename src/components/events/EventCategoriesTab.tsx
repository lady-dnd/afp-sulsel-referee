import { useState } from "react";
import { Ban, CalendarClock, Loader2, Pencil, Plus, ShieldAlert, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import type { Event } from "@/hooks/useEvents";
import {
  useCreateEventCategory,
  useDeleteEventCategory,
  useEventCategories,
  useToggleCategoryStatus,
  useUpdateEventCategory,
  type EventCategory,
  type EventCategoryWriteInput,
} from "@/hooks/useEventCategories";
import {
  calculateBirthDateCutOff,
  TOURNAMENT_CATEGORY_PRESETS,
  validateCategoryLimits,
  type TournamentCategoryGender,
  type TournamentCategoryType,
} from "@/lib/tournamentCategoryUtils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateInput, DateTimeInput } from "@/components/ui/date-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";

interface EventCategoriesTabProps {
  event: Event;
  canManage: boolean;
}

type CategoryFormState = Omit<EventCategoryWriteInput, "registration_deadline" | "description"> & {
  registration_deadline: string;
  description: string;
};

const CATEGORY_TYPE_LABELS: Record<TournamentCategoryType, string> = {
  SEKOLAH_SD: "Sekolah Dasar",
  SEKOLAH_SMP: "Sekolah Menengah Pertama",
  SEKOLAH_SMA: "Sekolah Menengah Atas/SMK",
  MAHASISWA: "Mahasiswa",
  AKADEMI_USIA_DINI: "Akademi Usia Dini",
  KLUB_UMUM: "Klub Umum",
  KEJURDA_AFK: "Kejurda Antar-AFK",
};

const GENDER_LABELS: Record<TournamentCategoryGender, string> = {
  PUTRA: "PUTRA",
  PUTRI: "PUTRI",
  CAMPURAN: "CAMPURAN",
};

function emptyForm(): CategoryFormState {
  return {
    category_type: "SEKOLAH_SD",
    name: "",
    gender: "PUTRA",
    min_birth_date: null,
    max_birth_date: null,
    min_players: 10,
    max_players: 14,
    max_officials: 4,
    max_teams: 16,
    registration_deadline: "",
    is_active: true,
    registration_fee: 0,
    match_duration_minutes: 40,
    extra_time_minutes: 10,
    break_duration_minutes: 10,
    yellow_card_fine: 25_000,
    red_card_fine: 50_000,
    description: "",
  };
}

function toLocalDateTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : format(date, "yyyy-MM-dd'T'HH:mm");
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("id-ID", { dateStyle: "long" });
}

function formatHalfDuration(totalMinutes: number): string {
  if (totalMinutes === 0) return "Tidak ada";
  return Number.isInteger(totalMinutes / 2)
    ? `2 x ${totalMinutes / 2} menit`
    : `${totalMinutes} menit total`;
}

function statusForCategory(category: EventCategory): { label: string; variant: "success" | "warning" | "neutral" } {
  if (!category.is_active) return { label: "Ditutup", variant: "neutral" };
  if (!category.stats_available) return { label: "Statistik belum tersedia", variant: "neutral" };
  if (category.slots_remaining <= 0) return { label: "Kuota Penuh", variant: "warning" };
  if (!category.is_registration_open) return { label: "Ditutup", variant: "neutral" };
  return { label: "Pendaftaran Dibuka", variant: "success" };
}

export function EventCategoriesTab({ event, canManage }: EventCategoriesTabProps) {
  const { data: categories = [], isLoading, isError, refetch } = useEventCategories(event.id);
  const createCategory = useCreateEventCategory();
  const updateCategory = useUpdateEventCategory();
  const deleteCategory = useDeleteEventCategory();
  const toggleCategoryStatus = useToggleCategoryStatus();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<EventCategory | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [form, setForm] = useState<CategoryFormState>(emptyForm);
  const [isSaving, setIsSaving] = useState(false);

  const openCreateDialog = () => {
    setEditingCategory(null);
    setSelectedPresetId("");
    setForm(emptyForm());
    setDialogOpen(true);
  };

  const openEditDialog = (category: EventCategory) => {
    setEditingCategory(category);
    setSelectedPresetId("");
    setForm({
      category_type: category.category_type,
      name: category.name,
      gender: category.gender,
      min_birth_date: category.min_birth_date,
      max_birth_date: category.max_birth_date,
      min_players: category.min_players,
      max_players: category.max_players,
      max_officials: category.max_officials,
      max_teams: category.max_teams,
      registration_deadline: toLocalDateTime(category.registration_deadline),
      is_active: category.is_active,
      registration_fee: category.registration_fee,
      match_duration_minutes: category.match_duration_minutes,
      extra_time_minutes: category.extra_time_minutes,
      break_duration_minutes: category.break_duration_minutes,
      yellow_card_fine: category.yellow_card_fine ?? 25_000,
      red_card_fine: category.red_card_fine ?? 50_000,
      description: category.description ?? "",
    });
    setDialogOpen(true);
  };

  const updateForm = <K extends keyof CategoryFormState>(key: K, value: CategoryFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const applyPreset = (presetId: string) => {
    const preset = TOURNAMENT_CATEGORY_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setSelectedPresetId(presetId);
    const tournamentYear = new Date(event.start_date ?? event.date).getFullYear();
    const cutoff = preset.age_limit === null
      ? { minBirthDate: null, maxBirthDate: null }
      : calculateBirthDateCutOff(tournamentYear, preset.age_limit);
    const { id: _presetId, age_limit: _ageLimit, ...presetFields } = preset;

    setForm((current) => ({
      ...current,
      ...presetFields,
      min_birth_date: cutoff.minBirthDate,
      max_birth_date: cutoff.maxBirthDate,
    }));
  };

  const handleSave = async (formEvent: React.FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault();
    if (!form.name.trim()) {
      toast.error("Masukkan nama kategori.");
      return;
    }
    if (!validateCategoryLimits(form.min_players, form.max_players, form.max_officials, form.max_teams)) {
      toast.error("Periksa batas pemain, ofisial, dan kuota tim.");
      return;
    }
    if (form.min_birth_date && form.max_birth_date && form.min_birth_date > form.max_birth_date) {
      toast.error("Tanggal lahir minimum harus sebelum tanggal maksimum.");
      return;
    }
    if ([
      form.registration_fee,
      form.match_duration_minutes,
      form.extra_time_minutes,
      form.break_duration_minutes,
      form.yellow_card_fine,
      form.red_card_fine,
    ].some((value) => !Number.isFinite(value) || value < 0)
      || form.match_duration_minutes < 1) {
      toast.error("Biaya dan denda tidak boleh negatif; durasi pertandingan harus lebih dari nol.");
      return;
    }

    const deadline = form.registration_deadline ? new Date(form.registration_deadline) : null;
    if (deadline && Number.isNaN(deadline.getTime())) {
      toast.error("Batas pendaftaran tidak valid.");
      return;
    }

    const category: EventCategoryWriteInput = {
      category_type: form.category_type,
      name: form.name.trim(),
      gender: form.gender,
      min_birth_date: form.min_birth_date ? form.min_birth_date : null,
      max_birth_date: form.max_birth_date ? form.max_birth_date : null,
      min_players: form.min_players,
      max_players: form.max_players,
      max_officials: form.max_officials,
      max_teams: form.max_teams,
      registration_deadline: deadline ? deadline.toISOString() : null,
      is_active: form.is_active,
      registration_fee: form.registration_fee,
      match_duration_minutes: form.match_duration_minutes,
      extra_time_minutes: form.extra_time_minutes,
      break_duration_minutes: form.break_duration_minutes,
      yellow_card_fine: form.yellow_card_fine,
      red_card_fine: form.red_card_fine,
      description: form.description.trim() || null,
    };

    setIsSaving(true);
    try {
      if (editingCategory) {
        await updateCategory.mutateAsync({
          eventId: event.id,
          categoryId: editingCategory.id,
          updates: category,
        });
        toast.success("Kategori berhasil diperbarui.");
      } else {
        await createCategory.mutateAsync({ eventId: event.id, category });
        toast.success("Kategori berhasil ditambahkan.");
      }
      setDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kategori tidak dapat disimpan.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = async (category: EventCategory) => {
    try {
      await toggleCategoryStatus.mutateAsync({
        eventId: event.id,
        categoryId: category.id,
        isActive: !category.is_active,
      });
      toast.success(category.is_active ? "Pendaftaran kategori ditutup." : "Pendaftaran kategori dibuka.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Status kategori gagal diperbarui.");
    }
  };

  const handleDelete = async (category: EventCategory) => {
    if (category.team_records_count > 0) {
      toast.error("Kategori sudah memiliki tim. Nonaktifkan kategori, jangan hapus.");
      return;
    }
    if (!window.confirm(`Hapus kategori "${category.name}"?`)) return;
    try {
      await deleteCategory.mutateAsync({ eventId: event.id, categoryId: category.id });
      toast.success("Kategori berhasil dihapus.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kategori tidak dapat dihapus.");
    }
  };

  const activeCategoryCount = categories.filter((category) => category.is_active).length;

  return (
    <section className="space-y-4" aria-label="Kategori event">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Kategori &amp; Kuota</h2>
          <p className="text-sm text-muted-foreground">
            {activeCategoryCount} kategori aktif dari {categories.length}
          </p>
        </div>
        {canManage && (
          <Button size="sm" onClick={openCreateDialog}>
            <Plus className="mr-2 h-4 w-4" />
            Tambah Kategori
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12" role="status" aria-label="Memuat kategori">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <Card role="alert">
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <p className="text-sm text-destructive">Kategori event gagal dimuat.</p>
            <Button size="sm" variant="outline" onClick={() => void refetch()}>Coba lagi</Button>
          </CardContent>
        </Card>
      ) : categories.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Belum ada kategori untuk event ini.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {categories.map((category) => {
            const status = statusForCategory(category);
            const progress = category.max_teams > 0
              ? Math.min(100, (category.total_registered_teams / category.max_teams) * 100)
              : 0;
            return (
              <Card key={category.id} className="h-full">
                <CardHeader className="space-y-3 pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="text-base">{category.name}</CardTitle>
                      <p className="mt-1 text-xs text-muted-foreground">{CATEGORY_TYPE_LABELS[category.category_type]}</p>
                    </div>
                    <StatusBadge status={status.variant}>{status.label}</StatusBadge>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge status="primary">{GENDER_LABELS[category.gender]}</StatusBadge>
                    <StatusBadge status={category.is_active ? "neutral" : "warning"}>
                      {category.is_active ? "Aktif" : "Nonaktif"}
                    </StatusBadge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <Users className="h-4 w-4" /> Tim terdaftar
                      </span>
                      <span className="font-medium">
                        {category.stats_available
                          ? `${category.total_registered_teams} / ${category.max_teams}`
                          : `— / ${category.max_teams}`}
                      </span>
                    </div>
                    {category.stats_available ? (
                      <Progress value={progress} aria-label={`${category.total_registered_teams} dari ${category.max_teams} tim terdaftar`} />
                    ) : (
                      <p className="text-xs text-muted-foreground">Statistik kuota belum tersedia dari database.</p>
                    )}
                    {category.stats_available && (
                      <p className="text-xs text-muted-foreground">
                        {category.slots_remaining} slot tersisa · {category.approved_teams} disetujui · {category.pending_screening_teams} menunggu skrining
                      </p>
                    )}
                  </div>

                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 text-sm">
                    <dt className="text-muted-foreground">Batas lahir</dt>
                    <dd className="text-right">
                      {category.min_birth_date && category.max_birth_date
                        ? `${formatDate(category.min_birth_date)} – ${formatDate(category.max_birth_date)}`
                        : "Tidak dibatasi"}
                    </dd>
                    <dt className="text-muted-foreground">Pemain / ofisial</dt>
                    <dd className="text-right">{category.min_players}–{category.max_players} / maks. {category.max_officials}</dd>
                    <dt className="text-muted-foreground">Durasi pertandingan</dt>
                    <dd className="text-right">{formatHalfDuration(category.match_duration_minutes)}</dd>
                    <dt className="text-muted-foreground">Babak tambahan / jeda</dt>
                    <dd className="text-right">{formatHalfDuration(category.extra_time_minutes)} / {category.break_duration_minutes} menit</dd>
                    <dt className="text-muted-foreground">Biaya pendaftaran</dt>
                    <dd className="text-right">{formatRupiah(category.registration_fee)}</dd>
                    <dt className="text-muted-foreground">Denda kuning / merah</dt>
                    <dd className="text-right">{category.yellow_card_fine == null ? "Denda dasar event" : formatRupiah(category.yellow_card_fine)} / {category.red_card_fine == null ? "Denda dasar event" : formatRupiah(category.red_card_fine)}</dd>
                    <dt className="text-muted-foreground">Batas pendaftaran</dt>
                    <dd className="text-right">
                      {category.registration_deadline
                        ? new Date(category.registration_deadline).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })
                        : "Tidak ditetapkan"}
                    </dd>
                  </dl>

                  {category.description && (
                    <p className="border-t pt-3 text-sm text-muted-foreground">{category.description}</p>
                  )}

                  {canManage && (
                    <div className="flex flex-wrap gap-2 border-t pt-3">
                      <Button size="sm" variant="outline" onClick={() => openEditDialog(category)}>
                        <Pencil className="mr-2 h-4 w-4" /> Edit
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void handleToggle(category)}>
                        <Ban className="mr-2 h-4 w-4" />
                        {category.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </Button>
                      {category.stats_available && category.team_records_count === 0 && (
                        <Button size="sm" variant="ghost" onClick={() => void handleDelete(category)}>
                          <Trash2 className="mr-2 h-4 w-4" /> Hapus
                        </Button>
                      )}
                      {category.team_records_count > 0 && category.stats_available && (
                        <p className="flex basis-full items-center gap-2 text-xs text-muted-foreground">
                          <ShieldAlert className="h-4 w-4" /> Kategori dengan tim terdaftar hanya dapat dinonaktifkan.
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editingCategory ? "Edit Kategori" : "Tambah Kategori"}</DialogTitle>
            <DialogDescription>Atur kuota, persyaratan pemain, jadwal laga, dan biaya kategori.</DialogDescription>
          </DialogHeader>

          <form onSubmit={(formEvent) => void handleSave(formEvent)} className="space-y-5">
            {!editingCategory && (
              <div className="space-y-2">
                <Label htmlFor="category-preset">Gunakan Preset Resmi FFI / AFP</Label>
                <Select value={selectedPresetId} onValueChange={applyPreset}>
                  <SelectTrigger id="category-preset"><SelectValue placeholder="Pilih preset untuk mengisi form" /></SelectTrigger>
                  <SelectContent>
                    {TOURNAMENT_CATEGORY_PRESETS.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>{preset.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="category-name">Nama kategori</Label>
                <Input id="category-name" value={form.name} onChange={(e) => updateForm("name", e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-type">Tipe kategori</Label>
                <Select value={form.category_type} onValueChange={(value) => updateForm("category_type", value as TournamentCategoryType)}>
                  <SelectTrigger id="category-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CATEGORY_TYPE_LABELS) as TournamentCategoryType[]).map((type) => (
                      <SelectItem key={type} value={type}>{CATEGORY_TYPE_LABELS[type]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-gender">Jenis kelamin</Label>
                <Select value={form.gender} onValueChange={(value) => updateForm("gender", value as TournamentCategoryGender)}>
                  <SelectTrigger id="category-gender"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PUTRA">Putra</SelectItem>
                    <SelectItem value="PUTRI">Putri</SelectItem>
                    <SelectItem value="CAMPURAN">Campuran</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-teams">Batas kuota tim</Label>
                <Input id="category-teams" type="number" min="2" step="1" value={form.max_teams} onChange={(e) => updateForm("max_teams", Number(e.target.value))} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-min-players">Pemain minimum</Label>
                <Input id="category-min-players" type="number" min="1" step="1" value={form.min_players} onChange={(e) => updateForm("min_players", Number(e.target.value))} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-max-players">Pemain maksimum</Label>
                <Input id="category-max-players" type="number" min="1" step="1" value={form.max_players} onChange={(e) => updateForm("max_players", Number(e.target.value))} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-officials">Maksimum ofisial</Label>
                <Input id="category-officials" type="number" min="1" step="1" value={form.max_officials} onChange={(e) => updateForm("max_officials", Number(e.target.value))} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-deadline">Batas pendaftaran</Label>
                <DateTimeInput id="category-deadline" value={form.registration_deadline} onChange={(value) => updateForm("registration_deadline", value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-min-birth">Tanggal lahir minimum</Label>
                <DateInput id="category-min-birth" value={form.min_birth_date} onChange={(value) => updateForm("min_birth_date", value || null)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-max-birth">Tanggal lahir maksimum</Label>
                <DateInput id="category-max-birth" value={form.max_birth_date} onChange={(value) => updateForm("max_birth_date", value || null)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-fee">Biaya pendaftaran (Rp)</Label>
                <Input id="category-fee" type="number" min="0" step="1000" value={form.registration_fee} onChange={(e) => updateForm("registration_fee", Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-match-duration">Durasi pertandingan total (menit)</Label>
                <Input id="category-match-duration" type="number" min="1" step="1" value={form.match_duration_minutes} onChange={(e) => updateForm("match_duration_minutes", Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-extra-time">Babak tambahan total (menit)</Label>
                <Input id="category-extra-time" type="number" min="0" step="1" value={form.extra_time_minutes} onChange={(e) => updateForm("extra_time_minutes", Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-break">Jeda babak (menit)</Label>
                <Input id="category-break" type="number" min="0" step="1" value={form.break_duration_minutes} onChange={(e) => updateForm("break_duration_minutes", Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-yellow-fine">Denda kartu kuning (Rp)</Label>
                <Input id="category-yellow-fine" type="number" min="0" step="1000" value={form.yellow_card_fine} onChange={(e) => updateForm("yellow_card_fine", Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="category-red-fine">Denda kartu merah (Rp)</Label>
                <Input id="category-red-fine" type="number" min="0" step="1000" value={form.red_card_fine} onChange={(e) => updateForm("red_card_fine", Number(e.target.value))} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="category-description">Catatan teknis</Label>
                <Textarea id="category-description" value={form.description ?? ""} onChange={(e) => updateForm("description", e.target.value)} rows={3} />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Batal</Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CalendarClock className="mr-2 h-4 w-4" />}
                {editingCategory ? "Simpan Perubahan" : "Simpan Kategori"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}