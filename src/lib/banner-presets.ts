export type BannerPlacement = "home" | "dashboard" | "events" | "learning";
export type BannerCategoryPreset = "official" | "flyer_turnamen" | "course_cpd" | "sponsorship" | "general";

export interface BannerCategoryPresetValue {
  label: string;
  description: string;
  placements: BannerPlacement[];
  optionalPlacements: BannerPlacement[];
  isPopup: boolean;
  isSponsor: boolean;
  priority: number;
  targetAll: boolean;
  targetRoles: string[];
}

export const BANNER_PLACEMENTS: Record<BannerPlacement, { label: string; description: string }> = {
  home: { label: "Beranda Publik", description: "Pengumuman penting, turnamen, sponsor, atau promo umum untuk pengunjung dan pengguna." },
  dashboard: { label: "Atas Dasbor", description: "Pengumuman konteks, kursus/CPD, dan informasi yang relevan untuk pengguna masuk." },
  events: { label: "Halaman Turnamen", description: "Flyer turnamen, kegiatan pertandingan, sponsor, dan pengumuman lomba." },
  learning: { label: "Halaman Belajar", description: "Kursus, pelatihan, webinar, dan materi pengembangan wasit atau pemantau." },
};

export const BANNER_CATEGORY_PRESETS: Record<BannerCategoryPreset, BannerCategoryPresetValue> = {
  official: {
    label: "Pengumuman Resmi",
    description: "Informasi resmi organisasi. Gunakan pop-up hanya untuk pengumuman penting selama 24-72 jam.",
    placements: ["home", "dashboard"],
    optionalPlacements: ["events"],
    isPopup: false,
    isSponsor: false,
    priority: 95,
    targetAll: true,
    targetRoles: [],
  },
  flyer_turnamen: {
    label: "Flyer Turnamen",
    description: "Promosi kompetisi dan agenda pertandingan. Utamakan di halaman turnamen.",
    placements: ["events", "home"],
    optionalPlacements: ["dashboard"],
    isPopup: false,
    isSponsor: false,
    priority: 75,
    targetAll: true,
    targetRoles: [],
  },
  course_cpd: {
    label: "Info Kursus / CPD",
    description: "Informasi kursus atau pengembangan kompetensi untuk wasit dan peran terkait.",
    placements: ["learning", "dashboard"],
    optionalPlacements: ["home"],
    isPopup: false,
    isSponsor: false,
    priority: 65,
    targetAll: false,
    targetRoles: ["wasit", "pelatih", "evaluator", "pemantau"],
  },
  sponsorship: {
    label: "Iklan Sponsorship",
    description: "Iklan komersial dengan label sponsor jelas. Hindari penggunaan pop-up berulang.",
    placements: ["home", "events"],
    optionalPlacements: ["dashboard"],
    isPopup: false,
    isSponsor: true,
    priority: 45,
    targetAll: true,
    targetRoles: [],
  },
  general: {
    label: "Informasi Umum / Promo",
    description: "Promo atau informasi umum non-komersial. Pertahankan sebagai banner carousel.",
    placements: ["home"],
    optionalPlacements: ["dashboard"],
    isPopup: false,
    isSponsor: false,
    priority: 25,
    targetAll: true,
    targetRoles: [],
  },
};

export const BANNER_IMAGE_GUIDANCE = {
  desktop: "Desktop 16:9",
  mobile: "Ponsel 4:5 atau 1:1",
  maxSizeMb: 10,
};
