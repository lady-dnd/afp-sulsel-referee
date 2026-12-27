import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OrganizationManagerDashboard } from "@/components/organization/OrganizationManagerDashboard";

export const Route = createFileRoute("/club-dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dashboard Klub - AFP Sulsel" },
      { name: "description", content: "Kelola profil klub, skuad pemain, ofisial, turnamen, dan dokumen legalitas AFP Sulsel." },
      { property: "og:title", content: "Dashboard Klub - AFP Sulsel" },
      { property: "og:description", content: "Pengelolaan klub dan tim turnamen resmi AFP Sulsel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ProtectedRoute
      requireRole="manajer_klub"
      requireProfileComplete
      >
      <OrganizationManagerDashboard entityType="club" />
    </ProtectedRoute>
  ),
});
