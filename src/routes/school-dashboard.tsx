import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OrganizationManagerDashboard } from "@/components/organization/OrganizationManagerDashboard";

export const Route = createFileRoute("/school-dashboard")({
  ssr: false,
  head: () => ({ meta: [{ title: "Dashboard Sekolah - AFP Sulsel" }] }),
  component: () => (
    <ProtectedRoute
      requireRole="official_sekolah"
      requireProfileComplete
    >
      <OrganizationManagerDashboard entityType="school" />
    </ProtectedRoute>
  ),
});
