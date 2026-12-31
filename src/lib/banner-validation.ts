export interface BannerValidationInput {
  title: string;
  summary: string;
  category: string;
  sponsor_label: string;
  placements: string[];
  start_at: string;
  end_at: string;
  priority: number;
  cta_label: string;
  cta_url: string;
  is_popup: boolean;
  popup_frequency_hours: number;
}

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxImageBytes = 10 * 1024 * 1024;

export function getBannerFormError(
  form: BannerValidationInput,
  files: Array<File | null> = [],
): string | null {
  if (!form.title.trim()) return "Judul banner wajib diisi.";
  if (form.title.trim().length > 120) return "Judul maksimal 120 karakter.";
  if (form.summary.trim().length > 500) return "Ringkasan maksimal 500 karakter.";
  if (form.placements.length === 0) return "Pilih minimal satu lokasi tayang.";
  if (!Number.isInteger(form.priority) || form.priority < 0) return "Prioritas harus berupa bilangan bulat 0 atau lebih.";
  if (form.start_at && Number.isNaN(Date.parse(form.start_at))) return "Waktu mulai tidak valid.";
  if (form.end_at && Number.isNaN(Date.parse(form.end_at))) return "Waktu selesai tidak valid.";
  if (form.start_at && form.end_at && Date.parse(form.end_at) <= Date.parse(form.start_at)) {
    return "Waktu selesai harus setelah waktu mulai.";
  }
  if (form.category === "sponsorship" && !form.sponsor_label.trim()) return "Nama sponsor wajib diisi.";
  if (Boolean(form.cta_label.trim()) !== Boolean(form.cta_url.trim())) {
    return "Isi teks tombol dan tautan bersama-sama, atau kosongkan keduanya.";
  }
  if (form.cta_url.trim()) {
    const url = form.cta_url.trim();
    const isInternalPath = url.startsWith("/") && !url.startsWith("//");
    let isSecureExternalUrl = false;
    try {
      const parsed = new URL(url);
      isSecureExternalUrl = parsed.protocol === "https:" && Boolean(parsed.hostname);
    } catch {
      isSecureExternalUrl = false;
    }
    if (!isInternalPath && !isSecureExternalUrl) {
      return "Tautan harus berupa alamat HTTPS atau path internal seperti /events.";
    }
  }
  if (form.is_popup && (!Number.isInteger(form.popup_frequency_hours) || form.popup_frequency_hours < 1)) {
    return "Jeda pop-up harus berupa bilangan bulat minimal 1 jam.";
  }

  for (const file of files) {
    if (!file) continue;
    if (!allowedImageTypes.has(file.type)) return "Gambar harus berformat JPG, PNG, atau WebP.";
    if (file.size > maxImageBytes) return "Ukuran setiap gambar maksimal 10 MB.";
  }

  return null;
}