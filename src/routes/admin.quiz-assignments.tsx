import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { QuizAssignmentManager } from "@/components/quiz/QuizAssignmentManager";

function AdminQuizAssignmentsPage() {
  return (
    <AppLayout>
      <div className="mx-auto max-w-7xl px-4 py-5">
        <QuizAssignmentManager />
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/admin/quiz-assignments")({
  head: () => createContentRouteHead("Penugasan Kuis Wasit - AFP Sulsel", "Kelola penugasan kuis dan tenggat evaluasi wasit."),
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole={["super_admin","admin_provinsi"]} requireProfileComplete>
      <AdminQuizAssignmentsPage />
    </ProtectedRoute>
  ),
});
