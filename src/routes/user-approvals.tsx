import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useEffect, useState } from "react";
import { ArrowLeft, Search, CheckCircle, XCircle, Clock, User, MapPin, Calendar, FileText, Loader2, Mail } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ResponsiveDataTable, type ResponsiveDataTableColumn } from "@/components/ui/responsive-data-table";
import {
  usePendingRegistrations,
  usePendingRegistrationsCount,
  useRegistrationHistory,
  useApproveRegistration,
  useRejectRegistration,
  useRequestRegistrationChanges,
  useRegistrationDossier,
  normalizeRegistrationApprovalRole,
  type RegistrationApprovalRole,
} from "@/hooks/useRegistrations";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { Badge } from "@/components/ui/badge";
import { createSignedPreviewUrl } from "@/hooks/useSignedUrl";

interface PendingUser {
  id: string;
  full_name: string;
  email: string | null;
  kabupaten_kota_id: string | null;
  kabupaten_kota_name: string | null;
  requested_role: string | null;
  registration_status: string | null;
  is_profile_complete: boolean | null;
  birth_date: string | null;
  occupation: string | null;
  created_at: string | null;
  organizations: Array<{ id: string; name: string; email: string | null; phone: string | null; address: string | null; isVerified: boolean; type: "club" | "school" }>;
}

function UserApprovals() {
  const { toast } = useToast();
  const { isAdminProvinsi, kabupatenKotaId, role } = useAuth();
  const isRegionalAdmin = !isAdminProvinsi();
  const [activeTab, setActiveTab] = useState("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterKabKota, setFilterKabKota] = useState("all");
  const [filterRole, setFilterRole] = useState("all");
  const [selectedUser, setSelectedUser] = useState<PendingUser | null>(null);
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [selectedApprovalRole, setSelectedApprovalRole] = useState<RegistrationApprovalRole | "">("");

  useEffect(() => {
    if (!selectedUser) {
      setSelectedApprovalRole("");
      return;
    }

    try {
      setSelectedApprovalRole(normalizeRegistrationApprovalRole(selectedUser.requested_role));
    } catch {
      setSelectedApprovalRole("wasit");
    }
  }, [selectedUser]);

  const { data: pendingUsers, isLoading: loadingPending } = usePendingRegistrations();
  const { data: historyUsers, isLoading: loadingHistory } = useRegistrationHistory();
  const { data: kabupatenKotaList } = useKabupatenKotaList();
  const approveRegistration = useApproveRegistration();
  const rejectRegistration = useRejectRegistration();

  const kabKotaOptions = Array.from(
    new Set(pendingUsers?.map((u) => u.kabupaten_kota_name).filter(Boolean) || [])
  );
  const activeRegionName = kabupatenKotaList?.find((region) => region.id === kabupatenKotaId)?.name
    ?? pendingUsers?.find((user) => user.kabupaten_kota_id === kabupatenKotaId)?.kabupaten_kota_name
    ?? historyUsers?.find((user) => user.kabupaten_kota_id === kabupatenKotaId)?.kabupaten_kota_name
    ?? "Wilayah belum diatur";

  const filteredPendingUsers = pendingUsers?.filter((user) => {
    const matchesSearch = user.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      user.email?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesKabKota = isRegionalAdmin || filterKabKota === "all" || user.kabupaten_kota_name === filterKabKota;
    const matchesRole = filterRole === "all" || user.requested_role === filterRole;
    return matchesSearch && matchesKabKota && matchesRole;
  }) || [];

  const filteredHistoryUsers = historyUsers?.filter((user) => {
    const matchesSearch = user.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      user.email?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesKabKota = isRegionalAdmin || filterKabKota === "all" || user.kabupaten_kota_name === filterKabKota;
    const matchesRole = filterRole === "all" || user.requested_role === filterRole;
    return matchesSearch && matchesKabKota && matchesRole;
  }) || [];

  const handleApprove = async () => {
    if (!selectedUser || !selectedApprovalRole) return;

    try {
      const approvalResult = await approveRegistration.mutateAsync({
        userId: selectedUser.id,
        role: selectedApprovalRole,
        userKabupatenKotaId: selectedUser.kabupaten_kota_id,
      });
      const whatsappMessage = approvalResult.whatsappStatus === "sent"
        ? "Permintaan notifikasi WhatsApp diterima OneGate."
        : approvalResult.whatsappStatus === "skipped"
          ? "Notifikasi WhatsApp dilewati karena kontak tidak tersedia atau sudah diproses."
          : "Akun disetujui, tetapi notifikasi WhatsApp gagal dikirim.";
      toast({
        title: "Pendaftaran Disetujui",
        description: `"${selectedUser.full_name}" telah disetujui sebagai ${getRoleLabel(selectedApprovalRole)}. ${whatsappMessage}`,
      });
      setShowApproveDialog(false);
      setSelectedApprovalRole("");
      setSelectedUser(null);
    } catch (error: any) {
      const code = String(error?.code || "");
      const message = String(error?.message || "");
      const description = code === "42P10"
        ? "Data akun tidak dapat disimpan karena constraint database belum sinkron. Hubungi administrator sistem."
        : code === "FORBIDDEN_OBSERVER_APPROVAL"
          ? "Persetujuan pemantau harus dilakukan oleh Admin Provinsi."
          : code === "FORBIDDEN_REGION_SCOPE"
            ? "Anda tidak berwenang menyetujui akun dari wilayah lain."
            : /REGISTRATION_.*_INCOMPLETE/.test(code) || message.includes("INCOMPLETE")
              ? "Dokumen atau data pendaftaran belum lengkap. Tampilkan pendaftar pada alur revisi."
              : message || "Terjadi kesalahan saat menyetujui pendaftaran.";
      toast({
        title: "Gagal Menyetujui",
        description,
        variant: "destructive",
      });
    }
  };

  const handleReject = async () => {
    if (!selectedUser) return;

    if (!rejectReason.trim()) {
      toast({
        title: "Alasan Diperlukan",
        description: "Mohon masukkan alasan penolakan",
        variant: "destructive",
      });
      return;
    }

    try {
      await rejectRegistration.mutateAsync({
        userId: selectedUser.id,
        reason: rejectReason,
        userKabupatenKotaId: selectedUser.kabupaten_kota_id,
      });
      toast({
        title: "Pendaftaran Ditolak",
        description: `"${selectedUser.full_name}" telah ditolak.`,
        variant: "destructive",
      });
      setShowRejectDialog(false);
      setRejectReason("");
      setSelectedUser(null);
    } catch (error: any) {
      toast({
        title: "Gagal Menolak",
        description: error.message || "Terjadi kesalahan",
        variant: "destructive",
      });
    }
  };

  const getRoleLabel = (role: string | null) => {
    switch (role) {
      case "wasit":
        return "Wasit";
      case "panitia":
        return "Panitia";
      case "manajer_klub":
        return "Manajer Klub Futsal";
      case "official_sekolah":
        return "Official / Pembina Tim Sekolah";
      case "pelatih":
        return "Pelatih Futsal";
      case "pemantau":
        return "Pemantau & Pengawas Pertandingan";
      case "pemain":
        return "Pemain Futsal";
      default:
        return role || "-";
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "-";
    return format(new Date(dateString), "d MMM yyyy, HH:mm", { locale: localeId });
  };

  const pendingCount = pendingUsers?.length || 0;

  return (
    <AppLayout title="Persetujuan Pendaftaran">
      <div className="mobile-review-height flex min-h-0 flex-col lg:flex-row animate-fade-in">
        {/* Left Panel - User List */}
        <div className={`min-h-0 w-full lg:w-[420px] xl:w-[480px] shrink-0 border-r border-border flex-col bg-muted/30 ${selectedUser ? "hidden lg:flex" : "flex"}`}>
          {/* Summary Cards */}
          <div className="p-4 border-b border-border bg-background">
            <div className="grid grid-cols-3 gap-3">
              <Card className="bg-warning/10 border-warning/20">
                <CardContent className="p-3 text-center">
                  <Clock className="h-5 w-5 mx-auto mb-1 text-warning" />
                  <p className="text-2xl font-bold text-warning">{pendingCount}</p>
                  <p className="text-xs text-muted-foreground">Menunggu</p>
                </CardContent>
              </Card>
              <Card className="bg-success/10 border-success/20">
                <CardContent className="p-3 text-center">
                  <CheckCircle className="h-5 w-5 mx-auto mb-1 text-success" />
                  <p className="text-2xl font-bold text-success">
                    {historyUsers?.filter((u) => u.registration_status === "approved").length || 0}
                  </p>
                  <p className="text-xs text-muted-foreground">Disetujui</p>
                </CardContent>
              </Card>
              <Card className="bg-destructive/10 border-destructive/20">
                <CardContent className="p-3 text-center">
                  <XCircle className="h-5 w-5 mx-auto mb-1 text-destructive" />
                  <p className="text-2xl font-bold text-destructive">
                    {historyUsers?.filter((u) => u.registration_status === "rejected").length || 0}
                  </p>
                  <p className="text-xs text-muted-foreground">Ditolak</p>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="p-4 space-y-3 border-b border-border bg-background">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Cari nama..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            {isRegionalAdmin ? (
              <Badge variant="outline" className="w-fit border-primary/20 bg-primary/5 px-3 py-1 text-primary">
                Wilayah: {activeRegionName}
              </Badge>
            ) : kabKotaOptions.length > 0 && (
              <Select value={filterKabKota} onValueChange={setFilterKabKota}>
                <SelectTrigger>
                  <MapPin className="h-4 w-4 mr-2 text-muted-foreground" />
                  <SelectValue placeholder="Filter Kab/Kota" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Kab/Kota</SelectItem>
                  {kabKotaOptions.map((option) => (
                    <SelectItem key={option} value={option ?? "all"}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select value={filterRole} onValueChange={setFilterRole}>
              <SelectTrigger><SelectValue placeholder="Filter peran" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua Peran</SelectItem>
                <SelectItem value="wasit">Wasit</SelectItem>
                <SelectItem value="panitia">Panitia</SelectItem>
                <SelectItem value="manajer_klub">Manajer Klub Futsal</SelectItem>
                <SelectItem value="official_sekolah">Official / Pembina Tim Sekolah</SelectItem>
                <SelectItem value="pelatih">Pelatih Futsal</SelectItem>
                <SelectItem value="pemantau">Pemantau & Pengawas Pertandingan</SelectItem>
                <SelectItem value="pemain">Pemain Futsal</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Tabs */}
          <div className="px-4 pt-3 bg-background">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="w-full grid grid-cols-2">
                <TabsTrigger value="pending" className="relative">
                  Menunggu
                  {pendingCount > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.5 text-xs bg-warning text-warning-foreground rounded-full">
                      {pendingCount}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="history">Riwayat</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* User List */}
          <ScrollArea className="min-h-0 flex-1">
            <div className="p-4 space-y-2">
              {activeTab === "pending" && (
                <>
                  {loadingPending ? (
                    <div className="text-center py-12">
                      <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                    </div>
                  ) : filteredPendingUsers.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <Clock className="h-12 w-12 mx-auto mb-3 opacity-30" />
                      <p className="font-medium">Tidak ada pendaftaran menunggu</p>
                      <p className="text-sm">Semua pendaftaran sudah diproses</p>
                    </div>
                  ) : (
                    <ResponsiveDataTable
                      ariaLabel="Antrean persetujuan pengguna"
                      rows={filteredPendingUsers}
                      getRowId={(user) => user.id}
                      emptyMessage="Tidak ada pendaftaran menunggu persetujuan."
                      columns={[
                        {
                          key: "user",
                          label: "Pengguna",
                          className: "min-w-52",
                          render: (user) => (
                            <div>
                              <p className="font-semibold">{user.full_name}</p>
                              <p className="mt-1 text-xs text-muted-foreground">{user.email || "-"}</p>
                            </div>
                          ),
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingUsers)[number]>,
                        {
                          key: "role",
                          label: "Peran Diminta",
                          render: (user) => <span className="text-sm">{getRoleLabel(user.requested_role)}</span>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingUsers)[number]>,
                        {
                          key: "region",
                          label: "Wilayah",
                          render: (user) => <span>{user.kabupaten_kota_name || "-"}</span>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingUsers)[number]>,
                        {
                          key: "date",
                          label: "Tanggal Daftar",
                          render: (user) => <span>{formatDate(user.created_at)}</span>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingUsers)[number]>,
                        {
                          key: "status",
                          label: "Status",
                          render: () => <StatusBadge status="warning">Menunggu Review</StatusBadge>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingUsers)[number]>,
                      ]}
                      renderMobileCard={(user) => (
                        <Card className={selectedUser?.id === user.id ? "ring-2 ring-primary" : "shadow-none"}>
                          <CardContent className="p-4">
                            <button type="button" className="w-full text-left" onClick={() => setSelectedUser(user)}>
                              <p className="font-semibold">{user.full_name}</p>
                              <p className="mt-1 text-xs text-muted-foreground">{user.email || "-"}</p>
                              <p className="mt-2 text-sm text-primary">Ingin menjadi {getRoleLabel(user.requested_role)}</p>
                              <p className="mt-2 text-xs text-muted-foreground">{user.kabupaten_kota_name || "-"} - {formatDate(user.created_at)}</p>
                            </button>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              <Button size="sm" variant="outline" onClick={() => setSelectedUser(user)}>Detail</Button>
                              <Button size="sm" onClick={() => {
                                setSelectedUser(user);
                                try { setSelectedApprovalRole(normalizeRegistrationApprovalRole(user.requested_role)); } catch { setSelectedApprovalRole("wasit"); }
                                setShowApproveDialog(true);
                              }}>Setujui</Button>
                              <Button size="sm" variant="destructive" className="col-span-2" onClick={() => { setSelectedUser(user); setShowRejectDialog(true); }}>Tolak</Button>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                      rowActions={(user) => (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setSelectedUser(user)}>Detail</Button>
                          <Button size="sm" onClick={() => {
                            setSelectedUser(user);
                            try { setSelectedApprovalRole(normalizeRegistrationApprovalRole(user.requested_role)); } catch { setSelectedApprovalRole("wasit"); }
                            setShowApproveDialog(true);
                          }}>Setujui</Button>
                          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setSelectedUser(user); setShowRejectDialog(true); }}>Tolak</Button>
                        </>
                      )}
                    />
                  )}
                </>
              )}

              {activeTab === "history" && (
                <>
                  {loadingHistory ? (
                    <div className="text-center py-12">
                      <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                    </div>
                  ) : filteredHistoryUsers.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
                      <p className="font-medium">Tidak ada riwayat</p>
                    </div>
                  ) : (
                    filteredHistoryUsers.map((user) => (
                      <Card key={user.id}>
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex-1 min-w-0">
                              <h3 className="font-semibold text-sm truncate">{user.full_name}</h3>
                              <p className="text-xs text-muted-foreground truncate">{user.email || "-"}</p>
                              <p className="text-xs text-muted-foreground">
                                {getRoleLabel(user.requested_role)}
                              </p>
                            </div>
                            <StatusBadge
                              status={user.registration_status === "approved" ? "success" : "error"}
                            >
                              {user.registration_status === "approved" ? "Disetujui" : "Ditolak"}
                            </StatusBadge>
                          </div>
                          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {user.kabupaten_kota_name || "-"}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-2">
                            Diproses: {formatDate(user.approved_at)}
                            {user.approver_name && ` oleh ${user.approver_name}`}
                          </p>
                          {user.registration_status === "rejected" && user.rejected_reason && (
                            <p className="text-xs text-destructive mt-2 p-2 bg-destructive/10 rounded">
                              Alasan: {user.rejected_reason}
                            </p>
                          )}
                        </CardContent>
                      </Card>
                    ))
                  )}
                </>
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Right Panel - User Detail */}
        <div className={`min-h-0 min-w-0 flex-1 flex-col bg-background ${selectedUser ? "flex" : "hidden lg:flex"}`}>
          {selectedUser && <div className="shrink-0 border-b p-2 lg:hidden"><Button variant="ghost" className="min-h-11" onClick={() => setSelectedUser(null)}><ArrowLeft className="mr-2 h-4 w-4" />Kembali ke Daftar</Button></div>}
          {selectedUser ? (
            <>
              <ScrollArea className="min-h-0 flex-1">
                <div className="p-4 lg:p-8 max-w-3xl break-words">
                  {/* Header */}
                  <div className="mb-6">
                    <StatusBadge status="warning" className="mb-2">
                      Menunggu Review
                    </StatusBadge>
                    <h1 className="text-2xl font-bold">{selectedUser.full_name}</h1>
                    <p className="text-muted-foreground">
                      Ingin mendaftar sebagai {getRoleLabel(selectedUser.requested_role)}
                    </p>
                  </div>

                  <Separator className="mb-6" />

                  {/* User Details */}
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="flex items-start gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          <User className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Role yang Diminta</p>
                          <p className="font-medium">{getRoleLabel(selectedUser.requested_role)}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          <Mail className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Email</p>
                          <p className="font-medium">{selectedUser.email || "-"}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          <MapPin className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Kabupaten/Kota</p>
                          <p className="font-medium">{selectedUser.kabupaten_kota_name || "-"}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                          <Calendar className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Tanggal Daftar</p>
                          <p className="font-medium">{formatDate(selectedUser.created_at)}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </ScrollArea>

            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <User className="h-16 w-16 mx-auto mb-4 opacity-30" />
                <p className="font-medium">Pilih pendaftaran untuk melihat detail</p>
                <p className="text-sm">Klik pada daftar di sebelah kiri</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Approve Dialog */}
      <Dialog open={showApproveDialog} onOpenChange={setShowApproveDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Setujui Pendaftaran</DialogTitle>
            <DialogDescription>
              Pilih peran yang akan diberikan kepada "{selectedUser?.full_name}".
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="approvalRole">Peran yang akan diberikan</Label>
            <Select
              value={selectedApprovalRole || undefined}
              onValueChange={(value) => setSelectedApprovalRole(value as RegistrationApprovalRole)}
            >
              <SelectTrigger id="approvalRole">
                <SelectValue placeholder="Pilih peran" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="wasit">Wasit</SelectItem>
                <SelectItem value="panitia">Panitia</SelectItem>
                <SelectItem value="manajer_klub">Manajer Klub Futsal</SelectItem>
                <SelectItem value="official_sekolah">Official / Pembina Tim Sekolah</SelectItem>
                <SelectItem value="pelatih">Pelatih Futsal</SelectItem>
                <SelectItem value="pemantau">Pemantau & Pengawas Pertandingan</SelectItem>
                <SelectItem value="pemain">Pemain Futsal</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowApproveDialog(false)}>
              Batal
            </Button>
            {role === "admin_kab_kota" && selectedUser?.requested_role === "pemantau" && (
              <p className="mr-auto max-w-xs text-sm text-destructive">Hanya Admin Provinsi yang dapat menyetujui akun Pemantau</p>
            )}
            <Button onClick={handleApprove} disabled={approveRegistration.isPending || !selectedApprovalRole || (role === "admin_kab_kota" && selectedUser?.requested_role === "pemantau")}>
              {approveRegistration.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Menyetujui...
                </>
              ) : (
                <>
                  <CheckCircle className="h-4 w-4 mr-2" />
                  Setujui
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Dialog */}
      <Dialog open={showRejectDialog} onOpenChange={setShowRejectDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak Pendaftaran</DialogTitle>
            <DialogDescription>
              Berikan alasan mengapa pendaftaran "{selectedUser?.full_name}" ditolak.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="rejectReason">Alasan Penolakan</Label>
            <Textarea
              id="rejectReason"
              placeholder="Masukkan alasan penolakan..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRejectDialog(false)}>
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleReject}
              disabled={rejectRegistration.isPending}
            >
              {rejectRegistration.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Menolak...
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4 mr-2" />
                  Tolak
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

function PaginatedUserApprovals() {
  const { toast } = useToast();
  const { role } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [filterRole, setFilterRole] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedUser, setSelectedUser] = useState<PendingUser | null>(null);
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [showRevisionDialog, setShowRevisionDialog] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [revisionReason, setRevisionReason] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState("");
  const [previewMime, setPreviewMime] = useState("");
  const [selectedApprovalRole, setSelectedApprovalRole] = useState<RegistrationApprovalRole | "">("");
  const { data: selectedDossier } = useRegistrationDossier(selectedUser?.id);

  const offset = (page - 1) * pageSize;
  const { data: pendingUsers = [], isLoading, isError } = usePendingRegistrations({
    search: searchQuery,
    role: filterRole,
    limit: pageSize,
    offset,
  });
  const { data: total = 0 } = usePendingRegistrationsCount({
    search: searchQuery,
    role: filterRole,
  });
  const approveRegistration = useApproveRegistration();
  const rejectRegistration = useRejectRegistration();
  const requestRegistrationChanges = useRequestRegistrationChanges();

  const openApprove = (user: PendingUser) => {
    setSelectedUser(user);
    try {
      setSelectedApprovalRole(normalizeRegistrationApprovalRole(user.requested_role));
    } catch {
      setSelectedApprovalRole("wasit");
    }
    setShowApproveDialog(true);
  };

  const handleApprove = async () => {
    if (!selectedUser || !selectedApprovalRole) return;
    try {
      const approvalResult = await approveRegistration.mutateAsync({
        userId: selectedUser.id,
        role: selectedApprovalRole,
        userKabupatenKotaId: selectedUser.kabupaten_kota_id,
      });
      toast({
        title: "Pendaftaran disetujui",
        description: `${selectedUser.full_name} disetujui sebagai ${roleLabel(selectedApprovalRole)}. WhatsApp: ${approvalResult.whatsappStatus}.`,
      });
      setShowApproveDialog(false);
      setSelectedApprovalRole("");
      setSelectedUser(null);
    } catch (error: any) {
      const code = String(error?.code || "");
      const message = String(error?.message || "");
      const description = code === "42P10"
        ? "Data akun tidak dapat disimpan karena constraint database belum sinkron. Hubungi administrator sistem."
        : code === "FORBIDDEN_OBSERVER_APPROVAL"
          ? "Persetujuan pemantau harus dilakukan oleh Admin Provinsi."
          : code === "FORBIDDEN_REGION_SCOPE"
            ? "Anda tidak berwenang menyetujui akun dari wilayah lain."
            : /REGISTRATION_.*_INCOMPLETE/.test(code) || message.includes("INCOMPLETE")
              ? "Dokumen atau data pendaftaran belum lengkap. Gunakan aksi revisi."
              : message || "Terjadi kesalahan saat menyetujui pendaftaran.";
      toast({ title: "Gagal menyetujui", description, variant: "destructive" });
    }
  };

  const handleRevision = async () => {
    if (!selectedUser || !revisionReason.trim()) return;
    try {
      await requestRegistrationChanges.mutateAsync({
        userId: selectedUser.id,
        reason: revisionReason.trim(),
      });
      toast({ title: "Permintaan revisi dikirim", description: `Revisi dikirim kepada ${selectedUser.full_name}.` });
      setShowRevisionDialog(false);
      setRevisionReason("");
      setSelectedUser(null);
    } catch (error: any) {
      toast({ title: "Gagal mengirim revisi", description: error?.message || "Terjadi kesalahan.", variant: "destructive" });
    }
  };

  const handleReject = async () => {
    if (!selectedUser || !rejectReason.trim()) return;
    try {
      await rejectRegistration.mutateAsync({
        userId: selectedUser.id,
        reason: rejectReason.trim(),
        userKabupatenKotaId: selectedUser.kabupaten_kota_id,
      });
      toast({ title: "Pendaftaran ditolak", description: `${selectedUser.full_name} telah ditolak.`, variant: "destructive" });
      setShowRejectDialog(false);
      setRejectReason("");
      setSelectedUser(null);
    } catch (error: any) {
      toast({ title: "Gagal menolak", description: error?.message || "Terjadi kesalahan.", variant: "destructive" });
    }
  };

  const roleLabel = (role: string | null) => {
    switch (role) {
      case "wasit": return "Wasit";
      case "panitia": return "Panitia";
      case "manajer_klub": return "Manajer Klub Futsal";
      case "official_sekolah": return "Official / Pembina Tim Sekolah";
      case "pelatih": return "Pelatih Futsal";
      case "pemantau": return "Pemantau & Pengawas Pertandingan";
      case "pemain": return "Pemain Futsal";
      default: return role || "-";
    }
  };

  const requiredDocumentTypes = (role: string | null) => role === "wasit"
    ? ["profile_photo", "ktp", "license"]
    : role === "panitia"
      ? ["ktp", "organizer_assignment"]
      : role === "manajer_klub"
        ? ["ktp", "club_assignment", "organization_legal_document"]
        : role === "official_sekolah"
          ? ["ktp", "school_assignment"]
          : role === "pelatih"
            ? ["ktp", "coach_recommendation"]
            : role === "pemantau"
              ? ["ktp", "observer_assignment"]
              : role === "pemain"
                ? ["ktp", "player_identity"]
                : [];

  const requiredTypes = requiredDocumentTypes(selectedUser?.requested_role ?? null);
  const dossierDocuments = selectedDossier?.documents || [];
  const schoolPayload = (selectedDossier?.profile?.payload as Record<string, unknown> | undefined);
  const coachPayload = selectedDossier?.profile?.payload as Record<string, unknown> | undefined;
  const playerPayload = selectedDossier?.profile?.payload as Record<string, unknown> | undefined;
  const dossierSubmitted = String(selectedDossier?.profile?.registration_review_status ?? "draft") === "submitted";
  const dossierComplete = dossierSubmitted && requiredTypes.every((type) =>
    dossierDocuments.some((document) => document.document_type === type && document.status !== "rejected")
    || (type === "profile_photo" && Boolean(selectedDossier?.profile?.profile_photo_url))
  );

  const openDocument = async (filePath: string, mimeType: string | null, fileName: string | null) => {
    const signedUrl = await createSignedPreviewUrl(filePath, "account-registration-documents");
    if (!signedUrl) return;
    setPreviewUrl(signedUrl);
    setPreviewMime(mimeType || "");
    setPreviewName(fileName || "Dokumen Pendaftar");
  };

  const formatDate = (value: string | null) => value
    ? format(new Date(value), "d MMM yyyy, HH:mm", { locale: localeId })
    : "-";

  useEffect(() => {
    setPage(1);
  }, [searchQuery, filterRole, pageSize]);

  return (
    <AppLayout title="Persetujuan Pendaftaran">
      <div className="space-y-4 p-4 animate-fade-in">
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-semibold">Persetujuan Pendaftaran</h1>
                <p className="text-sm text-muted-foreground">{total} pendaftar menunggu persetujuan</p>
              </div>
              <Select value={String(pageSize)} onValueChange={(value) => setPageSize(Number(value))}>
                <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 per halaman</SelectItem>
                  <SelectItem value="25">25 per halaman</SelectItem>
                  <SelectItem value="50">50 per halaman</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Cari nama atau email..." className="pl-9" />
              </div>
              <Select value={filterRole} onValueChange={setFilterRole}>
                <SelectTrigger className="w-full sm:w-[220px]"><SelectValue placeholder="Semua peran" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Peran</SelectItem>
                  <SelectItem value="wasit">Wasit</SelectItem>
                  <SelectItem value="panitia">Panitia</SelectItem>
                  <SelectItem value="manajer_klub">Manajer Klub Futsal</SelectItem>
                  <SelectItem value="official_sekolah">Official / Pembina Sekolah</SelectItem>
                  <SelectItem value="pelatih">Pelatih Futsal</SelectItem>
                  <SelectItem value="pemantau">Pemantau & Pengawas Pertandingan</SelectItem>
                  <SelectItem value="pemain">Pemain Futsal</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <ResponsiveDataTable
              ariaLabel="Daftar persetujuan pendaftaran"
              rows={pendingUsers as PendingUser[]}
              getRowId={(user) => user.id}
              isLoading={isLoading}
              isError={isError}
              emptyMessage="Tidak ada pendaftaran menunggu persetujuan."
              page={page}
              pageSize={pageSize}
              total={total}
              onPageChange={setPage}
              columns={[
                { key: "name", label: "Pendaftar", className: "min-w-56", render: (user) => (
                  <div><p className="font-semibold">{user.full_name}</p><p className="text-sm text-muted-foreground">{user.email || "Email belum tersedia"}</p></div>
                ) },
                { key: "role", label: "Peran", render: (user) => <Badge variant="secondary">{roleLabel(user.requested_role)}</Badge> },
                { key: "region", label: "Wilayah", render: (user) => <span>{user.kabupaten_kota_name || "Belum diatur"}</span> },
                { key: "date", label: "Tanggal Daftar", render: (user) => <span>{formatDate(user.created_at)}</span> },
              ]}
              renderMobileCard={(user) => (
                <Card>
                  <CardContent className="p-4">
                    <p className="font-semibold">{user.full_name}</p>
                    <p className="text-sm text-muted-foreground">{user.email || "Email belum tersedia"}</p>
                    <p className="mt-2 text-sm">{roleLabel(user.requested_role)}</p>
                    <p className="text-xs text-muted-foreground">{user.kabupaten_kota_name || "Belum diatur"} - {formatDate(user.created_at)}</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button size="sm" variant="outline" onClick={() => setSelectedUser(user)}>Detail</Button>
                      <Button size="sm" onClick={() => openApprove(user)} disabled={approveRegistration.isPending}>Setujui</Button>
                      <Button size="sm" variant="destructive" className="col-span-2" onClick={() => { setSelectedUser(user); setShowRejectDialog(true); }}>Tolak</Button>
                    </div>
                  </CardContent>
                </Card>
              )}
              rowActions={(user) => (
                <>
                  <Button size="sm" variant="outline" onClick={() => setSelectedUser(user)}>Detail</Button>
                  <Button size="sm" onClick={() => openApprove(user)} disabled={approveRegistration.isPending}>Setujui</Button>
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setSelectedUser(user); setShowRejectDialog(true); }}>Tolak</Button>
                </>
              )}
            />
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(selectedUser) && !showApproveDialog && !showRejectDialog && !showRevisionDialog} onOpenChange={(open) => { if (!open) setSelectedUser(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Detail Pendaftar</DialogTitle><DialogDescription>Informasi akun dan organisasi</DialogDescription></DialogHeader>
          {selectedUser && (
            <div className="grid gap-3 py-2 sm:grid-cols-2">
              <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Nama</p><p className="mt-1 font-medium">{selectedUser.full_name}</p></div>
              <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Email</p><p className="mt-1 break-all font-medium">{selectedUser.email || "Belum tersedia"}</p></div>
              <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Peran</p><p className="mt-1 font-medium">{roleLabel(selectedUser.requested_role)}</p></div>
              <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Wilayah</p><p className="mt-1 font-medium">{selectedUser.kabupaten_kota_name || "Belum diatur"}</p></div>
              <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Tanggal Lahir</p><p className="mt-1 font-medium">{selectedUser.birth_date ? format(new Date(`${selectedUser.birth_date}T00:00:00`), "d MMM yyyy", { locale: localeId }) : "Belum diisi"}</p></div>
              <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">Pekerjaan</p><p className="mt-1 font-medium">{selectedUser.occupation || "Belum diisi"}</p></div>
              <div className="rounded-md border p-3 sm:col-span-2">
                <p className="text-xs text-muted-foreground">Status Kelengkapan</p>
                <p className="mt-1 font-medium">{String(selectedDossier?.profile?.registration_review_status ?? "draft")}</p>
                <div className="mt-3 space-y-1">
                  {requiredTypes.map((type) => {
                    const present = dossierDocuments.some((document) => document.document_type === type && document.status !== "rejected") || (type === "profile_photo" && Boolean(selectedDossier?.profile?.profile_photo_url));
                    return <div key={type} className="flex items-center gap-2 text-sm"><span>{present ? "✓" : "○"}</span><span>{type}</span></div>;
                  })}
                </div>
                {selectedDossier?.documents?.length ? (
                  <div className="mt-3 space-y-2">
                    {selectedDossier.documents.map((document) => (
                      <div key={document.id} className="flex items-center justify-between gap-2 border-t pt-2">
                        <span className="text-sm">{document.document_type}</span>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={document.status === "verified" ? "success" : document.status === "rejected" ? "error" : "warning"}>{document.status}</StatusBadge>
                          {document.file_path && <Button type="button" size="sm" variant="outline" onClick={() => openDocument(document.file_path, document.mime_type, document.file_name)}>Lihat</Button>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">Belum ada dokumen terunggah.</p>
                )}
              </div>
              {selectedUser.requested_role === "official_sekolah" && (
                <div className="rounded-md border p-3 sm:col-span-2">
                  <p className="text-xs text-muted-foreground">Profil Sekolah dari Pendaftaran</p>
                  <p className="mt-1 font-medium">{String(schoolPayload?.organization_name || "Nama sekolah belum diisi")}</p>
                  <p className="text-sm text-muted-foreground">NPSN: {String(schoolPayload?.organization_npsn || "Belum diisi")}</p>
                </div>
              )}
              {selectedUser.requested_role === "pelatih" && (
                <div className="rounded-md border p-3 sm:col-span-2">
                  <p className="text-xs text-muted-foreground">Data Kepelatihan dari Pendaftaran</p>
                  <p className="mt-1 font-medium">Lisensi: {String(coachPayload?.coach_license_level || "Belum dipilih")}</p>
                  <p className="text-sm text-muted-foreground">Nomor lisensi: {String(coachPayload?.coach_license_number || "Belum diisi")}</p>
                  <p className="text-sm text-muted-foreground">NIK: {String(coachPayload?.nik || "Belum diisi")}</p>
                </div>
              )}
              {selectedUser.requested_role === "pemain" && (
                <div className="rounded-md border p-3 sm:col-span-2">
                  <p className="text-xs text-muted-foreground">Data Pemain dari Pendaftaran</p>
                  <p className="mt-1 font-medium">NIK: {String(playerPayload?.nik || "Belum diisi")}</p>
                  <p className="text-sm text-muted-foreground">Tempat lahir: {String(playerPayload?.birth_place || "Belum diisi")}</p>
                  <p className="text-sm text-muted-foreground">Posisi utama: {String(playerPayload?.primary_position || "Belum dipilih")}</p>
                </div>
              )}
              {selectedUser.organizations?.map((organization) => (
                <div key={organization.id} className="rounded-md border p-3 sm:col-span-2">
                  <p className="font-medium">{organization.name}</p>
                  <p className="text-xs text-muted-foreground">{organization.type === "club" ? "Klub Futsal" : "Sekolah"}</p>
                  {organization.email && <p className="mt-1 text-sm">{organization.email}</p>}
                  {organization.phone && <p className="mt-1 text-sm">{organization.phone}</p>}
                  {organization.address && <p className="mt-1 text-xs text-muted-foreground">{organization.address}</p>}
                </div>
              ))}
            </div>
          )}
          <div className="grid gap-2 border-t pt-4 sm:grid-cols-3">
            <Button variant="outline" onClick={() => setShowRevisionDialog(true)} disabled={requestRegistrationChanges.isPending}>Minta Perbaikan</Button>
            <Button variant="destructive" onClick={() => setShowRejectDialog(true)}>Tolak</Button>
            <Button onClick={() => { if (selectedUser) openApprove(selectedUser); }} disabled={approveRegistration.isPending || !dossierComplete || !selectedUser}>Setujui</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(previewUrl)} onOpenChange={(open) => { if (!open) setPreviewUrl(null); }}>
        <DialogContent className="max-h-[90vh] max-w-5xl">
          <DialogHeader>
            <DialogTitle>Preview Dokumen</DialogTitle>
            <DialogDescription>{previewName}</DialogDescription>
          </DialogHeader>
          <div className="h-[70vh] overflow-hidden rounded-md border bg-muted/20">
            {previewMime === "application/pdf" ? (
              <iframe title={previewName} src={previewUrl || undefined} className="h-full w-full border-0" />
            ) : previewUrl ? (
              <img src={previewUrl} alt={previewName} className="h-full w-full object-contain p-2" />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showRevisionDialog} onOpenChange={setShowRevisionDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Minta Perbaikan</DialogTitle><DialogDescription>Berikan arahan revisi terarah tanpa menolak akun.</DialogDescription></DialogHeader>
          <div className="space-y-2"><Label>Catatan Revisi</Label><Textarea value={revisionReason} onChange={(event) => setRevisionReason(event.target.value)} placeholder="Dokumen atau data yang perlu diperbaiki..." /></div>
          <DialogFooter><Button variant="outline" onClick={() => setShowRevisionDialog(false)}>Batal</Button><Button onClick={handleRevision} disabled={requestRegistrationChanges.isPending || !revisionReason.trim()}>{requestRegistrationChanges.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Kirim Revisi</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showApproveDialog} onOpenChange={setShowApproveDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Setujui Pendaftaran</DialogTitle><DialogDescription>Pilih peran final untuk {selectedUser?.full_name}.</DialogDescription></DialogHeader>
          <Select value={selectedApprovalRole || undefined} onValueChange={(value) => setSelectedApprovalRole(value as RegistrationApprovalRole)}>
            <SelectTrigger><SelectValue placeholder="Pilih peran" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="wasit">Wasit</SelectItem>
              <SelectItem value="panitia">Panitia</SelectItem>
              <SelectItem value="manajer_klub">Manajer Klub Futsal</SelectItem>
              <SelectItem value="official_sekolah">Official / Pembina Tim Sekolah</SelectItem>
              <SelectItem value="pelatih">Pelatih Futsal</SelectItem>
              <SelectItem value="pemantau">Pemantau & Pengawas Pertandingan</SelectItem>
              <SelectItem value="pemain">Pemain Futsal</SelectItem>
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowApproveDialog(false)}>Batal</Button>
            {role === "admin_kab_kota" && selectedUser?.requested_role === "pemantau" && (
              <p className="mr-auto max-w-xs text-sm text-destructive">Hanya Admin Provinsi yang dapat menyetujui akun Pemantau</p>
            )}
            <Button onClick={handleApprove} disabled={approveRegistration.isPending || !selectedApprovalRole || !dossierComplete || (role === "admin_kab_kota" && selectedUser?.requested_role === "pemantau")}>{approveRegistration.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Setujui</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showRejectDialog} onOpenChange={setShowRejectDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Tolak Pendaftaran</DialogTitle><DialogDescription>Berikan alasan penolakan untuk {selectedUser?.full_name}.</DialogDescription></DialogHeader>
          <div className="space-y-2"><Label>Alasan Penolakan</Label><Textarea value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="Masukkan alasan penolakan..." /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRejectDialog(false)}>Batal</Button>
            <Button variant="destructive" onClick={handleReject} disabled={rejectRegistration.isPending || !rejectReason.trim()}>{rejectRegistration.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Tolak</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

export const Route = createFileRoute("/user-approvals")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Persetujuan Pengguna \u2014 AFP Sulsel" },
      { name: "description", content: "Persetujuan Pengguna \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:title", content: "Persetujuan Pengguna \u2014 AFP Sulsel" },
      { property: "og:description", content: "Persetujuan Pengguna \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["super_admin", "admin_provinsi"]} requireProfileComplete>
      <PaginatedUserApprovals />
    </ProtectedRoute>
  ),
});
