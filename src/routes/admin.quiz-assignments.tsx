import { createFileRoute } from "@tanstack/react-router";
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
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole={["super_admin","admin_provinsi","admin_kab_kota"]} requireProfileComplete>
      <AdminQuizAssignmentsPage />
    </ProtectedRoute>
  ),
});
