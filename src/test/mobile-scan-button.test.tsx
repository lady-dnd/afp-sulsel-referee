import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileNav } from "@/components/layout/MobileNav";

const { navigate, auth } = vi.hoisted(() => ({ navigate: vi.fn(), auth: { role: "panitia" } }));

vi.mock("@/lib/navigation", () => ({
  useNavigate: () => navigate,
  useLocation: () => ({ pathname: "/" }),
  NavLink: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: auth.role, kabupatenKotaId: null, isAdmin: () => false, isAdminProvinsi: () => false }),
}));
vi.mock("@/hooks/useRegistrations", () => ({ usePendingCount: () => ({ data: 0 }) }));
vi.mock("@/hooks/useEvents", () => ({ usePendingEventsCount: () => ({ data: 0 }) }));
vi.mock("@/hooks/useHonors", () => ({ usePendingHonorsCount: () => ({ data: 0 }) }));
vi.mock("@/hooks/useRefereeEvents", () => ({ usePendingAssignments: () => ({ data: [] }) }));

afterEach(() => {
  cleanup();
  navigate.mockClear();
});

describe("tombol Scan QR di menu bawah", () => {
  it.each(["panitia", "wasit"])("menawarkan Scan Check-In dan Scan Tiket untuk %s", (role) => {
    auth.role = role;
    render(<MobileNav />);
    fireEvent.click(screen.getByRole("button", { name: "Scan QR" }));
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Scan Tiket/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Scan Check-In/ }));
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate.mock.calls[0]?.[0]).toBe("/scan");
  });
});
