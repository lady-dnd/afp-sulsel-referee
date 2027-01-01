import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OneGateWhatsAppCenter } from "@/components/admin/OneGateWhatsAppCenter";

function Page() {
  return <ProtectedRoute requireRole="super_admin" requireProfileComplete><OneGateWhatsAppCenter activeTab="overview" /></ProtectedRoute>;
}

export const Route = createFileRoute("/admin/onegate-whatsapp")({ head: () => createContentRouteHead("OneGate WhatsApp - AFP Sulsel", "Pengelolaan gateway WhatsApp, koneksi, pengiriman, dan konfigurasi AFP Sulsel."), component: Page });
