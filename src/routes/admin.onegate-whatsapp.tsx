import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OneGateWhatsAppCenter } from "@/components/admin/OneGateWhatsAppCenter";

function Page() {
  return <ProtectedRoute requireRole="super_admin" requireProfileComplete><OneGateWhatsAppCenter activeTab="overview" /></ProtectedRoute>;
}

export const Route = createFileRoute("/admin/onegate-whatsapp")({ component: Page });
