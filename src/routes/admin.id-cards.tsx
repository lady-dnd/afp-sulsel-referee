import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useState } from "react";
import { Link, useNavigate } from "@/lib/navigation";
import {
  IdCard,
  Search,
  Filter,
  RefreshCw,
  Eye,
  MoreVertical,
  Users,
  ShieldCheck,
  ShieldX,
  ShieldOff,
  Loader2,
  ChevronRight,
  QrCode,
  Camera,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { StatCard } from "@/components/ui/stat-card";
import { ResponsiveDataTable, type ResponsiveDataTableColumn } from "@/components/ui/responsive-data-table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AppLayout } from "@/components/layout/AppLayout";
import {
  useRefereeCards,
  useRefereeCardsCount,
  useAdminRegenerateCard,
  useUpdateCardStatus,
  useBulkGenerateCards,
  useCardVerificationLogs,
  useVerifyCard,
  RefereeCard,
} from "@/hooks/useRefereeCard";
import { QRScanner } from "@/components/admin/QRScanner";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import { toast } from "sonner";

function AdminIDCards() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;
  const [selectedCard, setSelectedCard] = useState<RefereeCard | null>(null);
  const [showLogsDialog, setShowLogsDialog] = useState(false);
  const [showScannerDialog, setShowScannerDialog] = useState(false);
  const [scannedCode, setScannedCode] = useState<string | null>(null);

  const { data: cards, isLoading } = useRefereeCards({
    status: statusFilter !== "all" ? statusFilter : undefined,
    search: searchQuery,
    page: currentPage,
    pageSize: pageSize,
  });
  
  const { data: totalCount = 0 } = useRefereeCardsCount({
    status: statusFilter !== "all" ? statusFilter : undefined,
    search: searchQuery,
  });
  
  const totalPages = Math.ceil(totalCount / pageSize);

  const regenerateCard = useAdminRegenerateCard();
  const updateStatus = useUpdateCardStatus();
  const bulkGenerate = useBulkGenerateCards();
  const { data: logs } = useCardVerificationLogs(selectedCard?.id || "");
  const { data: verifyResult, isLoading: isVerifying } = useVerifyCard(scannedCode || "");

  // Reset to page 1 when filters change
  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  const handleStatusChange = (value: string) => {
    setStatusFilter(value);
    setCurrentPage(1);
  };

  // Handle scan result
  const handleScanResult = (code: string) => {
    setScannedCode(code);
  };

  // Open verification result in new tab
  const handleViewVerification = () => {
    if (scannedCode) {
      window.open(`/verify/${scannedCode}`, "_blank");
    }
  };

  const stats = {
    total: cards?.length || 0,
    active: cards?.filter((c) => c.status === "active").length || 0,
    suspended: cards?.filter((c) => c.status === "suspended").length || 0,
    revoked: cards?.filter((c) => c.status === "revoked").length || 0,
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <StatusBadge status="success">Aktif</StatusBadge>;
      case "suspended":
        return <StatusBadge status="warning">Suspend</StatusBadge>;
      case "revoked":
        return <StatusBadge status="error">Dicabut</StatusBadge>;
      case "expired":
        return <StatusBadge status="neutral">Kadaluarsa</StatusBadge>;
      default:
        return <StatusBadge status="neutral">{status}</StatusBadge>;
    }
  };

  const handleViewLogs = (card: RefereeCard) => {
    setSelectedCard(card);
    setShowLogsDialog(true);
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Manajemen ID Card</h1>
            <p className="text-muted-foreground text-sm">
              Kelola ID Card digital wasit
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setScannedCode(null);
                setShowScannerDialog(true);
              }}
            >
              <Camera className="h-4 w-4 mr-2" />
              Scan QR
            </Button>
            <Button
              onClick={() => bulkGenerate.mutate()}
              disabled={bulkGenerate.isPending}
            >
              {bulkGenerate.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Users className="h-4 w-4 mr-2" />
              )}
              Generate Massal
            </Button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            icon={IdCard}
            title="Total Kartu"
            value={stats.total}
          />
          <StatCard
            icon={ShieldCheck}
            title="Aktif"
            value={stats.active}
          />
          <StatCard
            icon={ShieldOff}
            title="Disuspend"
            value={stats.suspended}
          />
          <StatCard
            icon={ShieldX}
            title="Dicabut"
            value={stats.revoked}
          />
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="py-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Cari nama atau nomor kartu..."
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={statusFilter} onValueChange={handleStatusChange}>
                <SelectTrigger className="w-full md:w-[180px]">
                  <Filter className="h-4 w-4 mr-2" />
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status</SelectItem>
                  <SelectItem value="active">Aktif</SelectItem>
                  <SelectItem value="suspended">Disuspend</SelectItem>
                  <SelectItem value="revoked">Dicabut</SelectItem>
                  <SelectItem value="expired">Kadaluarsa</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Cards Table */}
        <Card>
          <CardHeader><CardTitle className="text-base">Daftar ID Card</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveDataTable
              ariaLabel="Daftar ID Card wasit"
              rows={cards ?? []}
              getRowId={(card) => card.id}
              isLoading={isLoading}
              emptyMessage="Belum ada ID Card."
              columns={[
                { key: "referee", label: "Wasit", className: "min-w-52", render: (card) => <div className="flex items-center gap-3"><Avatar className="h-10 w-10"><AvatarImage src={card.referee?.profile_photo_url || ""} /><AvatarFallback>{card.referee?.full_name?.split(" ").map((name) => name[0]).join("").slice(0, 2) || "?"}</AvatarFallback></Avatar><div><p className="font-medium">{card.referee?.full_name || "-"}</p><p className="mt-1 text-xs text-muted-foreground font-mono">{card.card_number}</p></div></div> } satisfies ResponsiveDataTableColumn<RefereeCard>,
                { key: "status", label: "Status", render: (card) => getStatusBadge(card.status) } satisfies ResponsiveDataTableColumn<RefereeCard>,
                { key: "verification", label: "Verifikasi", render: (card) => <span>{card.verification_count}x</span> } satisfies ResponsiveDataTableColumn<RefereeCard>,
                { key: "expiry", label: "Masa Berlaku", render: (card) => <span>{card.expires_at ? format(new Date(card.expires_at), "dd/MM/yy") : "-"}</span> } satisfies ResponsiveDataTableColumn<RefereeCard>,
              ]}
              renderMobileCard={(card) => (
                <Card className="shadow-none"><CardContent className="p-4"><div className="flex items-start gap-3"><Avatar className="h-12 w-12"><AvatarImage src={card.referee?.profile_photo_url || ""} /><AvatarFallback>{card.referee?.full_name?.slice(0, 2).toUpperCase() || "?"}</AvatarFallback></Avatar><div className="min-w-0 flex-1"><p className="font-semibold">{card.referee?.full_name || "-"}</p><p className="mt-1 text-xs text-muted-foreground font-mono">{card.card_number}</p></div>{getStatusBadge(card.status)}</div><p className="mt-3 text-xs text-muted-foreground">Verifikasi {card.verification_count}x - Berlaku {card.expires_at ? format(new Date(card.expires_at), "dd/MM/yy") : "-"}</p><div className="mt-3 grid grid-cols-2 gap-2"><Button size="sm" variant="outline" onClick={() => window.open(`/verify/${card.verification_code}`, "_blank")}>Lihat Verifikasi</Button><Button size="sm" variant="outline" onClick={() => handleViewLogs(card)}>Riwayat Scan</Button>{card.status === "active" && <Button size="sm" variant="outline" onClick={() => updateStatus.mutate({ cardId: card.id, status: "suspended" })}>Suspend</Button>}{card.status === "suspended" && <Button size="sm" onClick={() => updateStatus.mutate({ cardId: card.id, status: "active" })}>Aktifkan</Button>}{card.status !== "revoked" && <Button size="sm" variant="destructive" onClick={() => updateStatus.mutate({ cardId: card.id, status: "revoked" })}>Cabut</Button>}</div></CardContent></Card>
              )}
              rowActions={(card) => (
                <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm"><MoreVertical className="mr-1 h-4 w-4" />Aksi</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onClick={() => window.open(`/verify/${card.verification_code}`, "_blank")}><Eye className="mr-2 h-4 w-4" />Lihat Verifikasi</DropdownMenuItem><DropdownMenuItem onClick={() => handleViewLogs(card)}><QrCode className="mr-2 h-4 w-4" />Riwayat Scan</DropdownMenuItem><DropdownMenuItem onClick={() => regenerateCard.mutate(card.id)}><RefreshCw className="mr-2 h-4 w-4" />Regenerate</DropdownMenuItem><DropdownMenuSeparator />{card.status === "active" && <DropdownMenuItem onClick={() => updateStatus.mutate({ cardId: card.id, status: "suspended" })}><ShieldOff className="mr-2 h-4 w-4" />Suspend</DropdownMenuItem>}{card.status === "suspended" && <DropdownMenuItem onClick={() => updateStatus.mutate({ cardId: card.id, status: "active" })}><ShieldCheck className="mr-2 h-4 w-4" />Aktifkan</DropdownMenuItem>}{card.status !== "revoked" && <DropdownMenuItem className="text-destructive" onClick={() => updateStatus.mutate({ cardId: card.id, status: "revoked" })}><ShieldX className="mr-2 h-4 w-4" />Cabut Kartu</DropdownMenuItem>}</DropdownMenuContent></DropdownMenu>
              )}
              page={currentPage}
              pageSize={pageSize}
              total={totalCount}
              onPageChange={setCurrentPage}
            />
          </CardContent>
        </Card>

        {/* Verification Logs Dialog */}
        <Dialog open={showLogsDialog} onOpenChange={setShowLogsDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Riwayat Verifikasi</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 max-h-[400px] overflow-y-auto">
              {!logs || logs.length === 0 ? (
                <p className="text-center text-muted-foreground py-8">
                  Belum ada riwayat verifikasi
                </p>
              ) : (
                logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start gap-3 p-3 rounded-lg bg-muted/50"
                  >
                    <QrCode className="h-5 w-5 text-primary mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">
                        {format(
                          new Date(log.verified_at),
                          "dd MMM yyyy, HH:mm:ss",
                          { locale: id }
                        )}
                      </p>
                      {log.ip_address && (
                        <p className="text-xs text-muted-foreground">
                          IP: {log.ip_address}
                        </p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* QR Scanner Dialog */}
        <Dialog open={showScannerDialog} onOpenChange={setShowScannerDialog}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Scan ID Card Wasit</DialogTitle>
            </DialogHeader>
            
            {!scannedCode ? (
              <QRScanner
                onScan={handleScanResult}
                onError={(err) => toast.error(err)}
              />
            ) : (
              <div className="space-y-4">
                {isVerifying ? (
                  <div className="flex flex-col items-center justify-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
                    <p className="text-sm text-muted-foreground">Memverifikasi...</p>
                  </div>
                ) : verifyResult?.valid ? (
                  <div className="text-center">
                    <div className="w-16 h-16 rounded-full bg-success/10 mx-auto mb-4 flex items-center justify-center">
                      <ShieldCheck className="h-8 w-8 text-success" />
                    </div>
                    <h3 className="font-bold text-lg text-success mb-1">
                      Kartu Valid
                    </h3>
                    <p className="text-sm font-medium">
                      {verifyResult.card?.referee?.full_name}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono mb-4">
                      {verifyResult.card?.card_number}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() => setScannedCode(null)}
                      >
                        Scan Lagi
                      </Button>
                      <Button
                        className="flex-1"
                        onClick={handleViewVerification}
                      >
                        <Eye className="h-4 w-4 mr-2" />
                        Detail
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="text-center">
                    <div className="w-16 h-16 rounded-full bg-destructive/10 mx-auto mb-4 flex items-center justify-center">
                      <ShieldX className="h-8 w-8 text-destructive" />
                    </div>
                    <h3 className="font-bold text-lg text-destructive mb-1">
                      Kartu Tidak Valid
                    </h3>
                    <p className="text-sm text-muted-foreground mb-4">
                      {verifyResult?.message || "QR Code tidak dikenali"}
                    </p>
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => setScannedCode(null)}
                    >
                      Scan Lagi
                    </Button>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/admin/id-cards")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Kartu Identitas Wasit \u2014 AFP Sulsel" },
      { name: "description", content: "Kartu Identitas Wasit \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Kartu Identitas Wasit \u2014 AFP Sulsel" },
      { property: "og:description", content: "Kartu Identitas Wasit \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: () => (
    <ProtectedRoute requireAdmin requireProfileComplete>
      <AdminIDCards />
    </ProtectedRoute>
  ),
});
