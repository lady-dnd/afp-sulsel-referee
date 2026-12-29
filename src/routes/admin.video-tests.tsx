import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { VideoTestManager } from "@/components/quiz/VideoTestManager";

function AdminVideoTestsPage() {
  return (
    <AppLayout>
      <div className="mx-auto max-w-7xl px-4 py-5">
        <VideoTestManager />
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/admin/video-tests")({
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole={["super_admin", "admin_provinsi", "admin_kab_kota"]} requireProfileComplete>
      <AdminVideoTestsPage />
    </ProtectedRoute>
  ),
});
