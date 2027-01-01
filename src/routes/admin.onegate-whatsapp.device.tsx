import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OneGateWhatsAppCenter } from "@/components/admin/OneGateWhatsAppCenter";

export const Route = createFileRoute("/admin/onegate-whatsapp/device")({ head: () => createContentRouteHead("Perangkat OneGate WhatsApp - AFP Sulsel", "Kelola status perangkat pengiriman WhatsApp AFP Sulsel."), component: () => <ProtectedRoute requireRole="super_admin" requireProfileComplete><OneGateWhatsAppCenter activeTab="device" /></ProtectedRoute> });
