import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OneGateWhatsAppCenter } from "@/components/admin/OneGateWhatsAppCenter";

export const Route = createFileRoute("/admin/onegate-whatsapp/templates")({ head: () => createContentRouteHead("Template OneGate WhatsApp - AFP Sulsel", "Kelola template pesan WhatsApp untuk notifikasi AFP Sulsel."), component: () => <ProtectedRoute requireRole="super_admin" requireProfileComplete><OneGateWhatsAppCenter activeTab="templates" /></ProtectedRoute> });
