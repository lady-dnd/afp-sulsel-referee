import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useNavigate } from "@/lib/navigation";

function OnboardingEntry() {
  const navigate = useNavigate();

  useEffect(() => {
    navigate("/profile/complete", { replace: true });
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}

export const Route = createFileRoute("/onboarding")({
  ssr: false,
  component: () => (
    <ProtectedRoute>
      <OnboardingEntry />
    </ProtectedRoute>
  ),
});
