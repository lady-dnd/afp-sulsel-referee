import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { QuizPackageBuilder } from "@/components/quiz/QuizPackageBuilder";

function AdminQuizPackagesPage() {
  return (
    <AppLayout title="Susun Paket Kuis" eyebrow="Performa & penilaian" description="Gabungkan soal LOTG dan Video Test dalam satu paket penilaian.">
      <div className="mx-auto max-w-7xl px-4 py-5">
        <QuizPackageBuilder />
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/admin/quiz-packages")({
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole={["super_admin", "admin_provinsi"]} requireProfileComplete>
      <AdminQuizPackagesPage />
    </ProtectedRoute>
  ),
});
