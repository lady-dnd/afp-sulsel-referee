import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OneGateWhatsAppCenter } from "@/components/admin/OneGateWhatsAppCenter";

export const Route = createFileRoute("/admin/onegate-whatsapp/security")({ component: () => <ProtectedRoute requireRole="super_admin" requireProfileComplete><OneGateWhatsAppCenter activeTab="security" /></ProtectedRoute> });
