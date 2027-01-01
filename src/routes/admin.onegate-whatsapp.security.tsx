import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OneGateWhatsAppCenter } from "@/components/admin/OneGateWhatsAppCenter";

export const Route = createFileRoute("/admin/onegate-whatsapp/security")({ head: () => createContentRouteHead("Keamanan OneGate WhatsApp - AFP Sulsel", "Kelola pengaturan keamanan gateway WhatsApp AFP Sulsel."), component: () => <ProtectedRoute requireRole="super_admin" requireProfileComplete><OneGateWhatsAppCenter activeTab="security" /></ProtectedRoute> });
