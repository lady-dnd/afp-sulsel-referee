import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OrganizationManagerDashboard } from "@/components/organization/OrganizationManagerDashboard";

export const Route = createFileRoute("/school-dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dashboard Sekolah - AFP Sulsel" },
      { name: "description", content: "Kelola profil sekolah, siswa-atlet, ofisial, turnamen, dan dokumen AFP Sulsel." },
      { property: "og:title", content: "Dashboard Sekolah - AFP Sulsel" },
      { property: "og:description", content: "Pengelolaan sekolah dan tim turnamen resmi AFP Sulsel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ProtectedRoute
      requireRole="official_sekolah"
      requireProfileComplete
    >
      <OrganizationManagerDashboard entityType="school" />
    </ProtectedRoute>
  ),
});
