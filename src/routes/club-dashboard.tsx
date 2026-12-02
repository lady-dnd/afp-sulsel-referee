import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OrganizationManagerDashboard } from "@/components/organization/OrganizationManagerDashboard";

export const Route = createFileRoute("/club-dashboard")({
  ssr: false,
  head: () => ({ meta: [{ title: "Dashboard Klub - AFP Sulsel" }] }),
  component: () => (
    <ProtectedRoute
      requireRole="manajer_klub"
      requireProfileComplete
      >
      <OrganizationManagerDashboard entityType="club" />
    </ProtectedRoute>
  ),
});
