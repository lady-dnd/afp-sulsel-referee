import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { toast } from "sonner";
import { 
  useUsers, 
  useKabupatenKota, 
  useCreateUser, 
  useUpdateUserRoles,
  useUpdateUserKabupatenKota,
  useDeleteUser,
  useResetUserPassword,
  useUpdateUserEmail,
  exportUsersToCSV,
  filterUsers,
  canManageUser as canManageUserInRegion,
  type User
} from "@/hooks/useUsers";
import type { AppRole } from "@/contexts/AuthContext";
import { 
  Plus, 
  Search, 
  Edit, 
  Loader2, 
  Eye, 
  EyeOff, 
  Trash2, 
  KeyRound,
  UserCheck,
  Upload,
  Download,
  X
} from "lucide-react";
import { Link } from "@/lib/navigation";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { z } from "zod";
import { createUserSchema, passwordSchema } from "@/lib/validations";
import { usePendingCount } from "@/hooks/useRegistrations";
import { BulkUserImportDialog } from "@/components/users/BulkUserImportDialog";
import { useAuth } from "@/contexts/AuthContext";
import { Checkbox } from "@/components/ui/checkbox";

const ROLE_LABELS: Record<AppRole, string> = {
  admin_provinsi: "Admin Provinsi",
  admin_kab_kota: "Admin Kab/Kota",
  panitia: "Panitia",
  wasit: "Wasit",
  evaluator: "Evaluator",
  manajer_klub: "Manajer Klub",
  official_sekolah: "Official / Pembina Sekolah",
};

const ROLE_COLORS: Record<AppRole, string> = {
  admin_provinsi: "bg-primary/10 text-primary",
  admin_kab_kota: "bg-accent text-accent-foreground",
  panitia: "bg-success/10 text-success",
  wasit: "bg-warning/10 text-warning",
  evaluator: "bg-muted text-muted-foreground",
  manajer_klub: "bg-primary/10 text-primary",
  official_sekolah: "bg-accent text-accent-foreground",
};

function UserManagement() {
  const { role, isAdminProvinsi, kabupatenKotaId } = useAuth();
  const isRegionalAdmin = role === "admin_kab_kota" && !isAdminProvinsi();
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 50;
  const { data: usersResponse, isLoading: usersLoading } = useUsers({ 
    page: currentPage, 
    pageSize 
  });
  const users = usersResponse?.users || [];
  const totalCount = usersResponse?.totalCount || 0;
  const totalPages = Math.ceil(totalCount / pageSize);
  
  const { data: kabupatenKotaList } = useKabupatenKota();
  const { data: pendingCount } = usePendingCount();
  const createUser = useCreateUser();
  const updateUserRoles = useUpdateUserRoles();
  const updateKabupatenKota = useUpdateUserKabupatenKota();
  const deleteUser = useDeleteUser();
  const resetPassword = useResetUserPassword();
  const updateEmail = useUpdateUserEmail();

  const [searchQuery, setSearchQuery] = useState("");
  const [filterRole, setFilterRole] = useState<AppRole | "">("");
  const [filterKabupatenKotaId, setFilterKabupatenKotaId] = useState(kabupatenKotaId ?? "");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isResetPasswordDialogOpen, setIsResetPasswordDialogOpen] = useState(false);
  const [isBulkImportDialogOpen, setIsBulkImportDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Form states
  const [formEmail, setFormEmail] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formFullName, setFormFullName] = useState("");
  const [formRole, setFormRole] = useState<AppRole | "">("");
  const [formKabupatenKotaId, setFormKabupatenKotaId] = useState(kabupatenKotaId ?? "");
  const [formError, setFormError] = useState<string | null>(null);

  // Edit form states
  const [editEmail, setEditEmail] = useState("");
  const [editRoles, setEditRoles] = useState<AppRole[]>([]);
  const [editKabupatenKotaId, setEditKabupatenKotaId] = useState("");

  // Reset password form
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  useEffect(() => {
    if (isRegionalAdmin && kabupatenKotaId) {
      setFilterKabupatenKotaId(kabupatenKotaId);
      setFormKabupatenKotaId(kabupatenKotaId);
    }
  }, [isRegionalAdmin, kabupatenKotaId]);

  const effectiveKabupatenKotaId = isRegionalAdmin
    ? kabupatenKotaId ?? ""
    : filterKabupatenKotaId;
  const canManageUser = (user: User) =>
    canManageUserInRegion(user, isRegionalAdmin, kabupatenKotaId);

  // Filter users using the helper function
  const filteredUsers = filterUsers(users, {
    role: filterRole || null,
    kabupatenKotaId: effectiveKabupatenKotaId || null,
    searchQuery: searchQuery || undefined,
  });

  const hasActiveFilters = filterRole || effectiveKabupatenKotaId;

  const clearFilters = () => {
    setFilterRole("");
    setFilterKabupatenKotaId(isRegionalAdmin ? kabupatenKotaId ?? "" : "");
  };

  const handleExportCSV = () => {
    if (!filteredUsers || filteredUsers.length === 0) {
      toast.error("Tidak ada data untuk di-export");
      return;
    }

    const timestamp = new Date().toISOString().split("T")[0];
    let filename = `users-export-${timestamp}`;
    
    if (filterRole) {
      filename += `-${filterRole}`;
    }
    if (effectiveKabupatenKotaId) {
      const kabName = kabupatenKotaList?.find(k => k.id === effectiveKabupatenKotaId)?.name;
      if (kabName) {
        filename += `-${kabName.replace(/\s+/g, "-").toLowerCase()}`;
      }
    }
    filename += ".csv";

    exportUsersToCSV(filteredUsers as User[], filename);
    toast.success(`${filteredUsers.length} user berhasil di-export`);
  };

  const resetForm = () => {
    setFormEmail("");
    setFormPassword("");
    setFormFullName("");
    setFormRole("");
    setFormKabupatenKotaId(isRegionalAdmin ? kabupatenKotaId ?? "" : "");
    setFormError(null);
    setShowPassword(false);
  };

  const handleCreateUser = async () => {
    setFormError(null);
    const assignedKabupatenKotaId = isRegionalAdmin ? kabupatenKotaId ?? "" : formKabupatenKotaId;

    if (isRegionalAdmin && !["wasit", "panitia"].includes(formRole)) {
      setFormError("Admin Kab/Kota hanya dapat membuat akun Wasit atau Panitia");
      return;
    }

    // Validate with Zod
    try {
      createUserSchema.parse({
        email: formEmail,
        password: formPassword,
        full_name: formFullName,
        role: formRole,
        kabupaten_kota_id: assignedKabupatenKotaId || undefined,
      });
    } catch (err) {
      if (err instanceof z.ZodError) {
        setFormError(err.errors[0].message);
        return;
      }
    }

    // Additional validation for kabupaten_kota
    if (formRole !== "admin_provinsi" && !assignedKabupatenKotaId) {
      setFormError("Kabupaten/Kota wajib dipilih untuk role ini");
      return;
    }

    try {
      await createUser.mutateAsync({
        email: formEmail,
        password: formPassword,
        full_name: formFullName,
        role: formRole as AppRole,
        kabupaten_kota_id: assignedKabupatenKotaId || undefined,
      });

      toast.success("User Berhasil Dibuat", {
        description: `User ${formFullName} berhasil ditambahkan`,
      });

      setIsAddDialogOpen(false);
      resetForm();
    } catch (error: any) {
      setFormError(error.message || "Gagal membuat user");
    }
  };

  const handleEditUser = (user: typeof users extends (infer T)[] ? T : never) => {
    if (!canManageUser(user)) return;
    setSelectedUser(user);
    setEditEmail(user.email || "");
    setEditRoles(
      user.roles && user.roles.length > 0
        ? [...user.roles]
        : user.role
          ? [user.role]
          : [],
    );
    setEditKabupatenKotaId(user.kabupaten_kota_id || "");
    setIsEditDialogOpen(true);
  };

  const handleToggleRole = (targetRole: AppRole) => {
    setEditRoles((previousRoles) =>
      previousRoles.includes(targetRole)
        ? previousRoles.filter((currentRole) => currentRole !== targetRole)
        : [...previousRoles, targetRole],
    );
  };

  const handleSaveEdit = async () => {
    if (!selectedUser || !canManageUser(selectedUser)) return;
    if (editRoles.length === 0) {
      toast.error("Pengguna harus memiliki minimal satu peran");
      return;
    }

    try {
      // Update email if changed
      if (editEmail && editEmail !== selectedUser.email) {
        await updateEmail.mutateAsync({
          userId: selectedUser.id,
          newEmail: editEmail,
        });
      }

      const currentRoles = selectedUser.roles?.length
        ? selectedUser.roles
        : selectedUser.role
          ? [selectedUser.role]
          : [];
      if (editRoles.length !== currentRoles.length || editRoles.some((role) => !currentRoles.includes(role))) {
        await updateUserRoles.mutateAsync({
          userId: selectedUser.id,
          roles: editRoles,
        });
      }

      // Update kabupaten_kota if changed
      if (editKabupatenKotaId !== selectedUser.kabupaten_kota_id) {
        await updateKabupatenKota.mutateAsync({
          userId: selectedUser.id,
          kabupatenKotaId: editKabupatenKotaId || null,
        });
      }

      toast.success("User Berhasil Diupdate", {
        description: `Data user ${selectedUser.full_name} berhasil diperbarui`,
      });

      setIsEditDialogOpen(false);
      setSelectedUser(null);
    } catch (error: any) {
      toast.error("Gagal Update User", {
        description: error.message,
      });
    }
  };

  const handleDeleteClick = (user: typeof users extends (infer T)[] ? T : never) => {
    if (!canManageUser(user)) return;
    setSelectedUser(user);
    setIsDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!selectedUser || !canManageUser(selectedUser)) return;

    try {
      await deleteUser.mutateAsync(selectedUser.id);
      toast.success("User Berhasil Dihapus", {
        description: `User ${selectedUser.full_name} telah dihapus`,
      });
      setIsDeleteDialogOpen(false);
      setSelectedUser(null);
    } catch (error: any) {
      toast.error("Gagal Hapus User", {
        description: error.message,
      });
    }
  };

  const handleResetPasswordClick = (user: typeof users extends (infer T)[] ? T : never) => {
    if (!canManageUser(user)) return;
    setSelectedUser(user);
    setNewPassword("");
    setConfirmNewPassword("");
    setFormError(null);
    setShowNewPassword(false);
    setIsResetPasswordDialogOpen(true);
  };

  const handleConfirmResetPassword = async () => {
    if (!selectedUser) return;

    setFormError(null);

    // Validate password
    try {
      passwordSchema.parse(newPassword);
    } catch (err) {
      if (err instanceof z.ZodError) {
        setFormError(err.errors[0].message);
        return;
      }
    }

    if (newPassword !== confirmNewPassword) {
      setFormError("Password dan konfirmasi password tidak cocok");
      return;
    }

    try {
      await resetPassword.mutateAsync({
        userId: selectedUser.id,
        newPassword,
      });
      toast.success("Password Berhasil Direset", {
        description: `Password untuk ${selectedUser.full_name} telah diubah`,
      });
      setIsResetPasswordDialogOpen(false);
      setSelectedUser(null);
    } catch (error: any) {
      setFormError(error.message || "Gagal reset password");
    }
  };

  return (
    <AppLayout title="Manajemen User">
      <div className="space-y-4 p-4">
        {/* Pending Approvals Banner */}
        {pendingCount && pendingCount > 0 && (
          <Card className="bg-warning/10 border-warning/30">
            <CardContent className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-warning/20 rounded-lg">
                  <UserCheck className="h-5 w-5 text-warning" />
                </div>
                <div>
                  <p className="font-medium">
                    {pendingCount} pendaftaran baru menunggu persetujuan
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Klik untuk meninjau dan menyetujui pendaftaran
                  </p>
                </div>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link to="/user-approvals">
                  Lihat Pendaftaran
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <CardTitle className="text-lg">Daftar User</CardTitle>
              <div className="flex gap-2 flex-wrap">
                <Button size="sm" variant="outline" onClick={handleExportCSV} disabled={!filteredUsers || filteredUsers.length === 0}>
                  <Download className="h-4 w-4 mr-1" />
                  Export CSV
                </Button>
                {!isRegionalAdmin && (
                  <Button size="sm" variant="outline" onClick={() => setIsBulkImportDialogOpen(true)}>
                    <Upload className="h-4 w-4 mr-1" />
                    Import Bulk
                  </Button>
                )}
                <Dialog open={isAddDialogOpen} onOpenChange={(open) => {
                  setIsAddDialogOpen(open);
                  if (!open) resetForm();
                }}>
                  <DialogTrigger asChild>
                    <Button size="sm">
                      <Plus className="h-4 w-4 mr-1" />
                      Tambah User
                    </Button>
                  </DialogTrigger>
                <DialogContent className="max-w-md">
                  <DialogHeader>
                    <DialogTitle>Tambah User Baru</DialogTitle>
                    <DialogDescription>
                      Buat akun baru untuk anggota Asosiasi
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    {formError && (
                      <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
                        {formError}
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label>Nama Lengkap</Label>
                      <Input
                        value={formFullName}
                        onChange={(e) => setFormFullName(e.target.value)}
                        placeholder="Masukkan nama lengkap"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Email</Label>
                      <Input
                        type="email"
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                        placeholder="nama@email.com"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Password</Label>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          value={formPassword}
                          onChange={(e) => setFormPassword(e.target.value)}
                          placeholder="Minimal 8 karakter"
                          className="pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Password harus mengandung huruf dan angka
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label>Role</Label>
                      <Select value={formRole} onValueChange={(v) => setFormRole(v as AppRole)}>
                        <SelectTrigger>
                          <SelectValue placeholder="Pilih role" />
                        </SelectTrigger>
                        <SelectContent>
                          {!isRegionalAdmin && <SelectItem value="admin_provinsi">Admin Provinsi</SelectItem>}
                          {!isRegionalAdmin && <SelectItem value="admin_kab_kota">Admin Kab/Kota</SelectItem>}
                          <SelectItem value="panitia">Panitia</SelectItem>
                          <SelectItem value="wasit">Wasit</SelectItem>
                          {!isRegionalAdmin && <SelectItem value="evaluator">Evaluator</SelectItem>}
                        </SelectContent>
                      </Select>
                    </div>
                    {formRole && formRole !== "admin_provinsi" && (
                      <div className="space-y-2">
                        <Label>Kabupaten/Kota</Label>
                        <Select value={isRegionalAdmin ? kabupatenKotaId ?? "" : formKabupatenKotaId} onValueChange={setFormKabupatenKotaId}>
                          <SelectTrigger disabled={isRegionalAdmin}>
                            <SelectValue placeholder="Pilih kabupaten/kota" />
                          </SelectTrigger>
                          <SelectContent>
                            {kabupatenKotaList?.map((kab) => (
                              <SelectItem key={kab.id} value={kab.id}>
                                {kab.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                  <DialogFooter>
                    <Button
                      onClick={handleCreateUser}
                      disabled={createUser.isPending}
                    >
                      {createUser.isPending && (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      )}
                      Simpan
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Search and Filter Row */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Cari user..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={filterRole || "all"} onValueChange={(v) => setFilterRole(v === "all" ? "" : v as AppRole)}>
                <SelectTrigger className="w-full sm:w-[180px]">
                  <SelectValue placeholder="Semua Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Role</SelectItem>
                  <SelectItem value="admin_provinsi">Admin Provinsi</SelectItem>
                  <SelectItem value="admin_kab_kota">Admin Kab/Kota</SelectItem>
                  <SelectItem value="panitia">Panitia</SelectItem>
                  <SelectItem value="wasit">Wasit</SelectItem>
                  <SelectItem value="evaluator">Evaluator</SelectItem>
                </SelectContent>
              </Select>
              {!isRegionalAdmin && (
                <Select value={filterKabupatenKotaId || "all"} onValueChange={(v) => setFilterKabupatenKotaId(v === "all" ? "" : v)}>
                  <SelectTrigger className="w-full sm:w-[200px]">
                    <SelectValue placeholder="Semua Kabupaten/Kota" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua Kabupaten/Kota</SelectItem>
                    {kabupatenKotaList?.map((kab) => (
                      <SelectItem key={kab.id} value={kab.id}>
                        {kab.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* Active Filters Info */}
            {hasActiveFilters && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Filter aktif:</span>
                {filterRole && (
                  <Badge variant="secondary" className="gap-1">
                    {ROLE_LABELS[filterRole as AppRole] || filterRole}
                    <button onClick={() => setFilterRole("")} className="hover:text-foreground">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {effectiveKabupatenKotaId && (
                  <Badge variant="secondary" className="gap-1">
                    {kabupatenKotaList?.find(k => k.id === effectiveKabupatenKotaId)?.name}
                    {!isRegionalAdmin && (
                      <button onClick={() => setFilterKabupatenKotaId("")} className="hover:text-foreground">
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </Badge>
                )}
                <Button variant="ghost" size="sm" onClick={clearFilters} className="h-6 px-2 text-xs">
                  Hapus Semua Filter
                </Button>
              </div>
            )}

            {/* Results Count */}
            <div className="text-sm text-muted-foreground">
              Menampilkan {filteredUsers.length} dari {totalCount} user 
              {currentPage > 1 && ` (Halaman ${currentPage} dari ${totalPages})`}
            </div>

            {usersLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : filteredUsers && filteredUsers.length > 0 ? (
              <>
              <div className="space-y-3 md:hidden">
                {filteredUsers.map((user) => (
                  <Card key={user.id}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{user.full_name}</p>
                          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                          <p className="text-sm text-muted-foreground">{user.kabupaten_kota?.name || "-"}</p>
                        </div>
                        {canManageUser(user) && (
                          <div className="flex shrink-0 items-center gap-1">
                            <Button variant="ghost" size="icon" onClick={() => handleEditUser(user)} title="Edit User">
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleResetPasswordClick(user)} title="Reset Password">
                              <KeyRound className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleDeleteClick(user)} title="Hapus User" className="text-destructive hover:text-destructive">
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {user.roles?.length ? user.roles.map((userRole) => (
                          <Badge key={userRole} className={ROLE_COLORS[userRole]} variant="secondary">
                            {ROLE_LABELS[userRole]}
                          </Badge>
                        )) : user.role ? (
                          <Badge className={ROLE_COLORS[user.role]} variant="secondary">
                            {ROLE_LABELS[user.role]}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">Pending Setup</Badge>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              <div className="hidden overflow-hidden rounded-lg border md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nama</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Kabupaten/Kota</TableHead>
                      <TableHead className="w-[100px]">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredUsers.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <Avatar className="h-8 w-8">
                              <AvatarFallback className="text-xs">
                                {user.full_name?.slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <div className="font-medium">{user.full_name}</div>
                              <div className="text-sm text-muted-foreground">{user.email}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {user.roles?.length ? user.roles.map((userRole) => (
                              <Badge key={userRole} className={ROLE_COLORS[userRole]} variant="secondary">
                                {ROLE_LABELS[userRole]}
                              </Badge>
                            )) : user.role ? (
                              <Badge className={ROLE_COLORS[user.role]} variant="secondary">
                                {ROLE_LABELS[user.role]}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground">
                                Pending Setup
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {user.kabupaten_kota?.name || "-"}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            {canManageUser(user) && <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleEditUser(user)}
                              title="Edit User"
                            >
                              <Edit className="h-4 w-4" />
                            </Button>}
                            {canManageUser(user) && <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleResetPasswordClick(user)}
                              title="Reset Password"
                            >
                              <KeyRound className="h-4 w-4" />
                            </Button>}
                            {canManageUser(user) && <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteClick(user)}
                              title="Hapus User"
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              </>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                {searchQuery ? "Tidak ada user yang ditemukan" : "Belum ada user"}
              </div>
            )}
            
            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="mt-6">
                <Pagination>
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious 
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        className={currentPage === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                      />
                    </PaginationItem>
                    
                    {/* First page */}
                    {currentPage > 2 && (
                      <PaginationItem>
                        <PaginationLink 
                          onClick={() => setCurrentPage(1)}
                          className="cursor-pointer"
                        >
                          1
                        </PaginationLink>
                      </PaginationItem>
                    )}
                    
                    {/* Ellipsis before current */}
                    {currentPage > 3 && (
                      <PaginationItem>
                        <PaginationEllipsis />
                      </PaginationItem>
                    )}
                    
                    {/* Previous page */}
                    {currentPage > 1 && (
                      <PaginationItem>
                        <PaginationLink 
                          onClick={() => setCurrentPage(currentPage - 1)}
                          className="cursor-pointer"
                        >
                          {currentPage - 1}
                        </PaginationLink>
                      </PaginationItem>
                    )}
                    
                    {/* Current page */}
                    <PaginationItem>
                      <PaginationLink isActive>
                        {currentPage}
                      </PaginationLink>
                    </PaginationItem>
                    
                    {/* Next page */}
                    {currentPage < totalPages && (
                      <PaginationItem>
                        <PaginationLink 
                          onClick={() => setCurrentPage(currentPage + 1)}
                          className="cursor-pointer"
                        >
                          {currentPage + 1}
                        </PaginationLink>
                      </PaginationItem>
                    )}
                    
                    {/* Ellipsis after current */}
                    {currentPage < totalPages - 2 && (
                      <PaginationItem>
                        <PaginationEllipsis />
                      </PaginationItem>
                    )}
                    
                    {/* Last page */}
                    {currentPage < totalPages - 1 && (
                      <PaginationItem>
                        <PaginationLink 
                          onClick={() => setCurrentPage(totalPages)}
                          className="cursor-pointer"
                        >
                          {totalPages}
                        </PaginationLink>
                      </PaginationItem>
                    )}
                    
                    <PaginationItem>
                      <PaginationNext 
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        className={currentPage === totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Edit User Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
              <DialogDescription>
                Ubah email, role atau kabupaten/kota untuk {selectedUser?.full_name}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="email@example.com"
                />
              </div>
              <div className="space-y-2">
                <Label>Peran</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    ...(!isRegionalAdmin ? ["admin_provinsi", "admin_kab_kota"] : []),
                    "wasit",
                    "panitia",
                    ...(!isRegionalAdmin ? ["evaluator"] : []),
                  ] as AppRole[]).map((availableRole) => (
                    <label
                      key={availableRole}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border p-3"
                    >
                      <Checkbox
                        checked={editRoles.includes(availableRole)}
                        onCheckedChange={() => handleToggleRole(availableRole)}
                        aria-label={ROLE_LABELS[availableRole]}
                      />
                      <Badge className={ROLE_COLORS[availableRole]} variant="secondary">
                        {ROLE_LABELS[availableRole]}
                      </Badge>
                    </label>
                  ))}
                </div>
              </div>
              {editRoles.some((selectedRole) => selectedRole !== "admin_provinsi") && (
                <div className="space-y-2">
                  <Label>Kabupaten/Kota</Label>
                  <Select value={isRegionalAdmin ? kabupatenKotaId ?? "" : editKabupatenKotaId} onValueChange={setEditKabupatenKotaId}>
                    <SelectTrigger disabled={isRegionalAdmin}>
                      <SelectValue placeholder="Pilih kabupaten/kota" />
                    </SelectTrigger>
                    <SelectContent>
                      {kabupatenKotaList?.map((kab) => (
                        <SelectItem key={kab.id} value={kab.id}>
                          {kab.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button
                onClick={handleSaveEdit}
                disabled={updateUserRoles.isPending || updateKabupatenKota.isPending || updateEmail.isPending}
              >
                {(updateUserRoles.isPending || updateKabupatenKota.isPending || updateEmail.isPending) && (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                )}
                Simpan
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Hapus User?</AlertDialogTitle>
              <AlertDialogDescription>
                Anda yakin ingin menghapus user <strong>{selectedUser?.full_name}</strong>? 
                Tindakan ini tidak dapat dibatalkan.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Batal</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleConfirmDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {deleteUser.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Hapus
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Reset Password Dialog */}
        <Dialog open={isResetPasswordDialogOpen} onOpenChange={setIsResetPasswordDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reset Password</DialogTitle>
              <DialogDescription>
                Ubah password untuk {selectedUser?.full_name}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {formError && (
                <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
                  {formError}
                </div>
              )}
              <div className="space-y-2">
                <Label>Password Baru</Label>
                <div className="relative">
                  <Input
                    type={showNewPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Password harus mengandung huruf dan angka
                </p>
              </div>
              <div className="space-y-2">
                <Label>Konfirmasi Password</Label>
                <Input
                  type="password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Ulangi password baru"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                onClick={handleConfirmResetPassword}
                disabled={resetPassword.isPending}
              >
                {resetPassword.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Reset Password
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <BulkUserImportDialog
          open={isBulkImportDialogOpen}
          onOpenChange={setIsBulkImportDialogOpen}
        />
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/users")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Manajemen Pengguna \u2014 AFP Sulsel" },
      { name: "description", content: "Manajemen Pengguna \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Manajemen Pengguna \u2014 AFP Sulsel" },
      { property: "og:description", content: "Manajemen Pengguna \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota"]} requireProfileComplete>
      <UserManagement />
    </ProtectedRoute>
  ),
});
