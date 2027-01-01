import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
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
  head: () => createContentRouteHead("Video Test Wasit - AFP Sulsel", "Kelola bank soal video test dan evaluasi wasit."),
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole={["super_admin", "admin_provinsi"]} requireProfileComplete>
      <AdminVideoTestsPage />
    </ProtectedRoute>
  ),
});
