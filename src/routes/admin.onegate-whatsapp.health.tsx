import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OneGateWhatsAppCenter } from "@/components/admin/OneGateWhatsAppCenter";

export const Route = createFileRoute("/admin/onegate-whatsapp/health")({ head: () => createContentRouteHead("Kesehatan OneGate WhatsApp - AFP Sulsel", "Pantau kesehatan koneksi dan layanan WhatsApp AFP Sulsel."), component: () => <ProtectedRoute requireRole="super_admin" requireProfileComplete><OneGateWhatsAppCenter activeTab="health" /></ProtectedRoute> });
