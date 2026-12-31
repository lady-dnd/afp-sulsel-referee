import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { NotificationPreferences } from "@/components/notifications/NotificationPreferences";
import { ProfileHeaderCard } from "@/components/profile/ProfileHeaderCard";
import { ProfileSecurityTab } from "@/components/profile/ProfileSecurityTab";
import { AdminKabKotaProfileView } from "@/components/profile/roles/AdminKabKotaProfileView";
import { AdminProvinsiProfileView } from "@/components/profile/roles/AdminProvinsiProfileView";
import { EvaluatorProfileView } from "@/components/profile/roles/EvaluatorProfileView";
import { PanitiaProfileView } from "@/components/profile/roles/PanitiaProfileView";
import { WasitProfileView } from "@/components/profile/roles/WasitProfileView";
import { ManajerKlubProfileView } from "@/components/profile/roles/ManajerKlubProfileView";
import { OfficialSekolahProfileView } from "@/components/profile/roles/OfficialSekolahProfileView";
import { useAuth } from "@/contexts/AuthContext";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CpdRefereeHistory } from "@/components/cpd/CpdRefereeHistory";
import { QuizRefereeEducation } from "@/components/quiz/QuizRefereeEducation";

function ActiveRoleProfile() {
  const { role } = useAuth();
  switch (role) {
    case "admin_provinsi":
      return <AdminProvinsiProfileView />;
    case "admin_kab_kota":
      return <AdminKabKotaProfileView />;
    case "panitia":
      return <PanitiaProfileView />;
    case "evaluator":
      return <EvaluatorProfileView />;
    case "wasit":
      return <WasitProfileView />;
    case "manajer_klub":
      return <ManajerKlubProfileView />;
    case "official_sekolah":
      return <OfficialSekolahProfileView />;
    default:
      return <p className="text-sm text-muted-foreground">Data profil peran belum tersedia.</p>;
  }
}

export function ProfilePage() {
  const { role } = useAuth();
  return (
    <AppLayout title="Profil Saya" eyebrow="Akun pengguna" description="Kelola identitas, data pribadi, dan kelengkapan profil.">
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 lg:py-7">
        <ProfileHeaderCard />
        <Tabs defaultValue="overview" className="space-y-4">
          <TabsList className={`grid h-auto w-full ${role === "wasit" ? "grid-cols-5 sm:max-w-3xl" : "grid-cols-3 sm:max-w-xl"}`}>
            <TabsTrigger value="overview">Ringkasan</TabsTrigger>
            {role === "wasit" && <TabsTrigger value="cpd">Pendidikan &amp; CPD</TabsTrigger>}
            {role === "wasit" && <TabsTrigger value="evaluation">Pendidikan &amp; Evaluasi</TabsTrigger>}
            <TabsTrigger value="security">Keamanan &amp; Akun</TabsTrigger>
            <TabsTrigger value="notifications">Notifikasi</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <ActiveRoleProfile />
          </TabsContent>
          {role === "wasit" && <TabsContent value="cpd"><CpdRefereeHistory /></TabsContent>}
          {role === "wasit" && <TabsContent value="evaluation"><QuizRefereeEducation /></TabsContent>}
          <TabsContent value="security">
            <ProfileSecurityTab />
          </TabsContent>
          <TabsContent value="notifications">
            <NotificationPreferences />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/profile/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Profil Pengguna - AFP Sulsel" },
      {
        name: "description",
        content: "Kelola identitas, keamanan akun, dan informasi peran AFP Sulsel.",
      },
      { property: "og:title", content: "Profil Pengguna - AFP Sulsel" },
      {
        property: "og:description",
        content: "Kelola identitas, keamanan akun, dan informasi peran AFP Sulsel.",
      },
    ],
  }),
  component: () => (
    <ProtectedRoute>
      <ProfilePage />
    </ProtectedRoute>
  ),
});
