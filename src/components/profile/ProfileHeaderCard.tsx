import { useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2, Pencil, ShieldCheck, UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { uploadProfileImage, useProfile, useUpdateProfile } from "@/hooks/useProfile";
import { useRefereeContact, useUpsertRefereeContact } from "@/hooks/useRefereeContact";
import { ROLE_LABELS } from "@/lib/roleLabels";
import { getAvatarExtension } from "@/lib/profileImage";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function ProfileHeaderCard() {
  const { user, role, kabupatenKotaId, registrationStatus } = useAuth();
  const { data: profile } = useProfile();
  const { data: regions = [] } = useKabupatenKotaList();
  const { data: refereeContact } = useRefereeContact();
  const updateProfile = useUpdateProfile();
  const updateContact = useUpsertRefereeContact();
  const fileInput = useRef<HTMLInputElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [uploading, setUploading] = useState(false);
  const displayName = profile?.full_name || user?.user_metadata?.full_name || "Pengguna";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const regionName =
    role === "admin_provinsi"
      ? "Provinsi Sulawesi Selatan"
      : (regions.find((region) => region.id === kabupatenKotaId)?.name ?? "Wilayah belum diatur");

  const openEdit = () => {
    setFullName(displayName);
    setWhatsappNumber(
      refereeContact?.whatsapp_number
      ?? (typeof user?.user_metadata?.whatsapp_number === "string" ? user.user_metadata.whatsapp_number : "")
    );
    setDialogOpen(true);
  };

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user) return;
    if (!getAvatarExtension(file.type)) {
      toast.error("Format foto harus PNG, JPG, WebP, atau GIF.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran foto maksimal 5 MB.");
      return;
    }

    setUploading(true);
    try {
      const profilePhotoUrl = await uploadProfileImage(user.id, file, "avatars", "profile");
      await updateProfile.mutateAsync({ profile_photo_url: profilePhotoUrl });
    } catch {
      toast.error("Foto profil gagal diunggah. Silakan coba lagi.");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    const normalizedName = fullName.trim();
    if (normalizedName.length < 2 || normalizedName.length > 120) {
      toast.error("Nama lengkap harus terdiri dari 2 sampai 120 karakter.");
      return;
    }

    try {
      await updateProfile.mutateAsync({ full_name: normalizedName });
      if (role === "wasit") {
        if (whatsappNumber.trim()) await updateContact.mutateAsync({ whatsapp_number: whatsappNumber });
      } else if (whatsappNumber.trim()) {
        const { error } = await supabase.auth.updateUser({
          data: { whatsapp_number: whatsappNumber.trim() },
        });
        if (error) throw error;
      }
      setDialogOpen(false);
    } catch {
      // Mutations show their own error feedback.
    }
  };

  return (
    <section
      className="overflow-hidden rounded-lg border border-border bg-card"
      aria-label="Identitas pengguna"
    >
      <div className="bg-gradient-to-r from-primary to-primary/80 px-5 py-6 text-primary-foreground sm:px-7">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            <div className="relative shrink-0">
              <Avatar className="h-20 w-20 border-4 border-background/80 sm:h-24 sm:w-24">
                <AvatarImage
                  src={profile?.profile_photo_url ?? undefined}
                  alt={`Foto ${displayName}`}
                />
                <AvatarFallback className="bg-primary-foreground/15 text-xl text-primary-foreground">
                  {initials || <UserRound />}
                </AvatarFallback>
              </Avatar>
              <input
                ref={fileInput}
                className="sr-only"
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                aria-label="Pilih foto profil"
              />
              <Button
                type="button"
                size="icon"
                variant="secondary"
                className="absolute -bottom-1 -right-1 h-9 w-9 rounded-full border-2 border-background"
                onClick={() => fileInput.current?.click()}
                disabled={uploading}
                aria-label="Ganti foto profil"
                title="Ganti foto profil"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
              </Button>
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-primary-foreground/75">
                Profil pengguna
              </p>
              <h1 className="mt-1 truncate text-2xl font-semibold">{displayName}</h1>
              <p className="mt-1 max-w-full truncate text-sm text-primary-foreground/80">
                {user?.email ?? "Email belum tersedia"}
              </p>
            </div>
          </div>
          <Button type="button" variant="secondary" className="gap-2" onClick={openEdit}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Edit Profil
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-5 py-4 sm:px-7">
        <Badge>{role ? ROLE_LABELS[role] : "Pengguna"}</Badge>
        <Badge variant="outline" className="gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" />
          {regionName}
        </Badge>
        <Badge variant="outline" className="gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {registrationStatus === "approved"
            ? "Terverifikasi"
            : user?.email_confirmed_at
              ? "Aktif"
              : "Akun aktif"}
        </Badge>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit profil</DialogTitle>
            <DialogDescription>Perbarui nama yang ditampilkan pada akun Anda.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="profile-full-name">Nama lengkap</Label>
              <Input
                id="profile-full-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                maxLength={120}
                autoComplete="name"
              />
            </div>
            <div className="space-y-2">
                <Label htmlFor="whatsapp-number">Nomor WhatsApp</Label>
                <Input
                  id="whatsapp-number"
                  value={whatsappNumber}
                  onChange={(event) => setWhatsappNumber(event.target.value)}
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="6285812345678"
                />
                <p className="text-xs text-muted-foreground">
                  Gunakan format internasional, misalnya 6285812345678.
                </p>
              </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Batal
            </Button>
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={updateProfile.isPending || updateContact.isPending}
            >
              {(updateProfile.isPending || updateContact.isPending) && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Simpan perubahan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
