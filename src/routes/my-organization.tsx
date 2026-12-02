import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "@/lib/navigation";
import { getDefaultRouteByRole } from "@/lib/routeUtils";

function LegacyOrganizationRedirect() {
  const { role, isAdmin } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (role === "official_sekolah") {
      navigate("/school-dashboard", { replace: true });
    } else if (role === "manajer_klub") {
      navigate("/club-dashboard", { replace: true });
    } else {
      navigate(getDefaultRouteByRole(role, isAdmin()), { replace: true });
    }
  }, [role, isAdmin, navigate]);

  return (
    <AppLayout title="Memuat Organisasi...">
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Mengalihkan ke dashboard entitas resmi Anda...</p>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/my-organization")({
  ssr: false,
  head: () => ({ meta: [{ title: "Organisasi Saya - AFP Sulsel" }] }),
  component: () => (
    <ProtectedRoute
      requireRole={["admin_provinsi", "admin_kab_kota", "manajer_klub", "official_sekolah"]}
      requireProfileComplete
    >
      <LegacyOrganizationRedirect />
    </ProtectedRoute>
  ),
});
