import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProfilePage } from "@/routes/profile.index";
import { validatePasswordChange } from "@/lib/profileSecurity";
import type { AppRole } from "@/contexts/AuthContext";
import { readFileSync } from "node:fs";

const profileMocks = vi.hoisted(() => ({
  role: "admin_provinsi" as AppRole,
  user: {
    id: "profile-test-user",
    email: "profile@example.invalid",
    user_metadata: { full_name: "Akun Uji" },
  },
  profile: { id: "profile-test-user", full_name: "Akun Uji", kabupaten_kota_id: "region-makassar" },
  kabupatenKotaId: "region-makassar",
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ ...profileMocks, role: profileMocks.role }),
}));
vi.mock("@/components/layout/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/profile/ProfileHeaderCard", () => ({
  ProfileHeaderCard: () => <div>Identitas pengguna</div>,
}));
vi.mock("@/components/profile/ProfileSecurityTab", async () => {
  const actual = await vi.importActual<typeof import("@/components/profile/ProfileSecurityTab")>(
    "@/components/profile/ProfileSecurityTab",
  );
  return { ...actual, ProfileSecurityTab: () => <div>Keamanan akun</div> };
});
vi.mock("@/components/notifications/NotificationPreferences", () => ({
  NotificationPreferences: () => <div>Preferensi notifikasi</div>,
}));
vi.mock("@/hooks/useOrganization", () => ({
  useKabupatenKotaList: () => ({ data: [{ id: "region-makassar", name: "Kota Makassar" }] }),
}));
vi.mock("@/hooks/useSettings", () => ({ useSettingsMap: () => ({ settingsMap: {} }) }));
vi.mock("@/hooks/useProfile", () => ({
  useProfile: () => ({ data: { full_name: "Akun Uji", license_level: "level_2" } }),
}));
vi.mock("@/hooks/useRefereeContact", () => ({
  useRefereeContact: () => ({ data: { whatsapp_number: "6281234567890" } }),
}));
vi.mock("@/hooks/useRefereeAssessments", () => ({
  useRefereeAssessmentStats: () => ({
    data: { total: 3, average: 8.5 },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: [], isLoading: false, isError: false }),
  useMutation: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn().mockResolvedValue(undefined),
    isPending: false,
  }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/lib/navigation", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/components/profile/BankAccountForm", () => ({
  BankAccountForm: () => <div>Rekening pencairan honor</div>,
}));
vi.mock("@/components/referee/RefereeLogbook", () => ({
  RefereeLogbook: () => <div>Logbook Wasit</div>,
}));
vi.mock("@/components/referee/RefereePerformanceCard", () => ({
  RefereePerformanceCard: () => <div>Kartu Rapor Kinerja</div>,
}));

afterEach(() => {
  cleanup();
});

describe("unified role profile", () => {
  const notificationSource = readFileSync(`${process.cwd()}/src/components/notifications/NotificationPreferences.tsx`, "utf8");
  const headerSource = readFileSync(`${process.cwd()}/src/components/profile/ProfileHeaderCard.tsx`, "utf8");

  const roleCases: Array<[AppRole, string]> = [
    ["admin_provinsi", "membawahi 24 AFK Kabupaten/Kota"],
    ["admin_kab_kota", "AFK Kota Makassar"],
    ["panitia", "Riwayat pengajuan"],
    ["evaluator", "Assessor / Evaluator Wasit"],
    ["wasit", "Berlaku Seumur Hidup"],
    ["manajer_klub", "Profil Klub Futsal"],
    ["official_sekolah", "Profil Tim Sekolah"],
  ];

  it.each(roleCases)("renders identity and profile tabs for %s", (role, expectedRoleContent) => {
    profileMocks.role = role;
    render(<ProfilePage />);

    expect(screen.getByText("Identitas pengguna")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Ringkasan" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Keamanan & Akun" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Notifikasi" })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(expectedRoleContent, "i"))).toBeInTheDocument();
  });

  it("shows role-specific notification switches and universal WhatsApp editing", () => {
    expect(notificationSource).toContain("Persetujuan & Rekomendasi Turnamen");
    expect(notificationSource).toContain("Verifikasi Klub & Pemain");
    expect(notificationSource).toContain("Pencairan Honor");
    expect(notificationSource).toContain("ROLE_NOTIFICATION_CONFIG");
    expect(headerSource).toContain('id="whatsapp-number"');
    expect(headerSource).toContain("supabase.auth.updateUser");
  });

  it("rejects short passwords and mismatched confirmations", () => {
    expect(validatePasswordChange("short7", "short7")).toMatch(/minimal 8 karakter/i);
    expect(validatePasswordChange("correct-pass", "different-pass")).toMatch(/tidak cocok/i);
    expect(validatePasswordChange("correct-pass", "correct-pass")).toBeNull();
  });

  it("routes sidebar, header, and mobile profile actions to /profile", () => {
    const root = process.cwd();
    const desktopSidebar = readFileSync(`${root}/src/components/layout/DesktopSidebar.tsx`, "utf8");
    const header = readFileSync(`${root}/src/components/layout/Header.tsx`, "utf8");
    const mobileNav = readFileSync(`${root}/src/components/layout/MobileNav.tsx`, "utf8");

    expect(desktopSidebar).toContain('const profilePath = "/profile"');
    expect(header).toContain('navigate("/profile")');
    expect(mobileNav).toContain('label: "Profil", path: "/profile"');
  });
});
