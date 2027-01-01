import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Clock, LogOut, Mail, Phone, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FFILogo } from "@/components/reviews/FFILogo";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKota } from "@/hooks/useUsers";
import { getDefaultRouteByRole, getRequestedRoleLabel } from "@/lib/routeUtils";
import { invokeServerTask } from "@/lib/server-tasks";
import { useOwnIncompleteCleanup } from "@/hooks/useProfile";
import { IncompleteCleanupWarning } from "@/components/dashboard/IncompleteCleanupWarning";

function PendingApproval() {
  const navigate = useNavigate();
  const {
    user,
    profile,
    requestedRole,
    registrationStatus,
    role,
    kabupatenKotaId,
    isLoading,
    isAdmin,
    refreshProfile,
    signOut,
  } = useAuth();
  const { data: kabupatenKotaList } = useKabupatenKota();
  const cleanup = useOwnIncompleteCleanup();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const currentUserId = user?.id;

  useEffect(() => {
    if (isLoading) return;

    if (!user) {
      navigate("/login", { replace: true });
      return;
    }

    // If user is approved and has role, redirect to appropriate page
    if (registrationStatus === "approved" && role) {
      navigate(getDefaultRouteByRole(role, isAdmin()), { replace: true });
    }
  }, [user, registrationStatus, role, isLoading, isAdmin, navigate]);

  useEffect(() => {
    if (!currentUserId || registrationStatus !== "pending") return;
    void invokeServerTask<{ success?: boolean; skipped?: boolean; errorCode?: string }>(
      "send-account-registration-notification",
    ).then(({ data, error }) => {
      if (error) {
        console.warn("Account registration notification could not be sent", error.message);
      } else if (data && !data.success && !data.skipped) {
        console.warn("Account registration notification was not delivered", data.errorCode);
      }
    });
  }, [currentUserId, registrationStatus]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshProfile();
      toast.success("Status akun berhasil diperbarui");
    } catch {
      toast.error("Gagal memeriksa status terbaru");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const metadataFullName =
    typeof user?.user_metadata?.["full_name"] === "string"
      ? user.user_metadata["full_name"]
      : null;
  const metadataRequestedRole =
    typeof user?.user_metadata?.["requested_role"] === "string"
      ? user.user_metadata["requested_role"]
      : null;
  const metadataKabKotaId =
    typeof user?.user_metadata?.["kabupaten_kota_id"] === "string"
      ? user.user_metadata["kabupaten_kota_id"]
      : null;

  const displayName = profile?.full_name || metadataFullName || "-";
  const displayRole = getRequestedRoleLabel(
    requestedRole ?? profile?.requested_role ?? metadataRequestedRole
  );
  const activeKabKotaId = kabupatenKotaId ?? profile?.kabupaten_kota_id ?? metadataKabKotaId;
  const displayRegion =
    kabupatenKotaList?.find((item) => item.id === activeKabKotaId)?.name ?? "-";
  const isRejected = registrationStatus === "rejected";
  const isChangesRequired = profile?.registration_review_status === "changes_required";

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse">
          <Clock className="h-12 w-12 text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header with gradient */}
      <div className="bg-gradient-to-br from-primary to-accent px-6 pt-12 pb-16 text-center">
        <FFILogo size="lg" showSubtitle={true} />
      </div>

      {/* Content Card */}
      <div className="flex-1 px-6 -mt-8 pb-8">
        <Card className="max-w-md mx-auto animate-fade-in">
          <CardContent className="pt-8 pb-6 px-6 text-center">
            {/* Icon */}
            <div
              className={`mx-auto w-20 h-20 rounded-full flex items-center justify-center mb-5 ${
                isRejected ? "bg-destructive/10" : "bg-warning/10"
              }`}
            >
              {isRejected ? (
                <XCircle className="h-10 w-10 text-destructive" />
              ) : (
                <Clock className="h-10 w-10 text-warning" />
              )}
            </div>

            <Badge
              variant="outline"
              className={`mb-3 border-0 ${
                isRejected
                  ? "bg-destructive/10 text-destructive"
                  : "bg-warning/10 text-warning"
              }`}
            >
              {isRejected
                ? "Pendaftaran Ditolak"
                : isChangesRequired
                  ? "Revisi Dokumen Diperlukan"
                  : "Menunggu Persetujuan Admin Provinsi"}
            </Badge>

            {!cleanup.data?.isProfileComplete && cleanup.data?.cleanupAfter && (
              <div className="mb-5 text-left">
                <IncompleteCleanupWarning cleanupAfter={cleanup.data.cleanupAfter} destination="/onboarding" />
              </div>
            )}

            {/* Title */}
            <h1 className="text-xl font-bold mb-2">
              {isRejected
                ? "Pendaftaran Belum Disetujui"
                : isChangesRequired
                  ? "Lengkapi atau Perbaiki Berkas"
                  : "Akun Menunggu Pengesahan"}
            </h1>

            {/* Description */}
            {isChangesRequired && (
              <div className="mb-6 rounded-lg border border-warning/30 bg-warning/10 p-4 text-left">
                <p className="text-sm font-semibold text-warning">Perbaikan diperlukan</p>
                <p className="mt-1 text-sm text-foreground">
                  {profile?.registration_review_notes || "Lengkapi data atau dokumen yang ditandai admin."}
                </p>
              </div>
            )}

            <p className="text-sm text-muted-foreground mb-6">
              {isRejected
                ? "Maaf, pengajuan akun Anda ditolak oleh admin. Silakan hubungi admin provinsi untuk informasi lebih lanjut."
                : isChangesRequired
                  ? `Admin Provinsi meminta revisi: ${profile?.registration_review_notes || "Lengkapi dokumen atau data yang ditandai."}`
                  : "Akun Anda sudah berhasil masuk, namun pendaftaran Anda sedang ditinjau oleh Admin Provinsi sebelum akses sistem dibuka."}
            </p>

            {/* Status Card */}
            <div className="bg-muted/50 rounded-lg p-4 mb-6 space-y-2.5 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Nama Lengkap</span>
                <span className="text-sm font-medium text-right truncate">{displayName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Email</span>
                <span className="text-sm font-medium text-right truncate">{user?.email ?? "-"}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Peran Diajukan</span>
                <span className="text-sm font-medium text-right">{displayRole}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Kabupaten/Kota</span>
                <span className="text-sm font-medium text-right truncate">{displayRegion}</span>
              </div>
            </div>

            {/* Info */}
            {!isRejected && (
              <div className="text-left bg-primary/5 rounded-lg p-4 mb-6">
                <p className="text-sm font-medium mb-2">Apa selanjutnya?</p>
                <ul className="text-sm text-muted-foreground space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="text-primary font-bold">1.</span>
                    Admin Provinsi akan meninjau data pendaftaran Anda
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-primary font-bold">2.</span>
                    Setelah disahkan, Anda dapat menekan tombol Periksa Ulang Status di bawah
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-primary font-bold">3.</span>
                    Anda akan otomatis diarahkan ke dashboard sesuai peran
                  </li>
                </ul>
              </div>
            )}

            {/* Contact Info */}
            <div className="text-left mb-6">
              <p className="text-sm font-medium mb-2">Butuh bantuan?</p>
              <div className="space-y-2">
                <a
                  href="mailto:admin@ffss.id"
                  className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  <Mail className="h-4 w-4" />
                  admin@afpsulsel.org / sulsel.afp@gmail.com
                </a>
                <a
                  href="tel:+6282277770241"
                  className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  <Phone className="h-4 w-4" />
                  +62 822-7777-0241 / sulfitrah
                </a>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              {!isRejected && (
                <Button
                  variant="default"
                  onClick={() => navigate("/onboarding")}
                  className="w-full sm:flex-1"
                >
                  {isChangesRequired ? "Perbaiki Pendaftaran" : "Lengkapi Profil & Dokumen"}
                </Button>
              )}
              <Button
                onClick={handleRefresh}
                disabled={isRefreshing}
                className="w-full sm:flex-1"
              >
                <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
                {isRefreshing ? "Memeriksa..." : "Periksa Ulang Status"}
              </Button>
              <Button
                variant="outline"
                onClick={handleLogout}
                className="w-full sm:w-auto"
              >
                <LogOut className="h-4 w-4 mr-2" />
                Keluar
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Footer */}
        <div className="text-center mt-6">
          <p className="text-xs text-muted-foreground">
            © 2024 Asosiasi Futsal Provinsi Sulawesi Selatan
          </p>
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/pending-approval")({
  head: () => ({
    meta: [
      { title: "Menunggu Persetujuan \u2014 AFP Sulsel" },
      { name: "description", content: "Menunggu Persetujuan \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Menunggu Persetujuan \u2014 AFP Sulsel" },
      { property: "og:description", content: "Menunggu Persetujuan \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: PendingApproval,
});
