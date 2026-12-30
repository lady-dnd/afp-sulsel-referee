import { useEffect, useState } from "react";
import { Menu, User, LogOut, Check, ChevronDown, ArrowLeftRight, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "@/lib/navigation";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { getDefaultRouteForRole, getRoleLabel } from "@/lib/roleLabels";
import { usePublicRegions } from "@/hooks/usePublicEvents";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface HeaderProps {
  title?: string;
  onMenuClick?: () => void;
}

export const Header = ({ title = "FFSS", onMenuClick }: HeaderProps) => {
  const { signOut, isAdminProvinsi, roles, activeRole, switchRole, profile, kabupatenKotaId } = useAuth();
  const { data: regions = [] } = usePublicRegions();
  const navigate = useNavigate();
  const [regionId, setRegionId] = useState(kabupatenKotaId ?? "all");

  useEffect(() => {
    if (!window.localStorage.getItem("afp-selected-region")) {
      setRegionId(kabupatenKotaId ?? "all");
    } else {
      setRegionId(window.localStorage.getItem("afp-selected-region") || kabupatenKotaId || "all");
    }
  }, [kabupatenKotaId]);

  const handleRegionChange = (nextRegion: string) => {
    setRegionId(nextRegion);
    window.localStorage.setItem("afp-selected-region", nextRegion);
    window.dispatchEvent(new CustomEvent("afp-region-change", { detail: nextRegion }));
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  const regionName = regionId === "all" ? "Seluruh Sulawesi Selatan" : (regions.find((region) => region.id === regionId)?.name ?? "Wilayah Terpilih");

  return (
    <header className="sticky top-0 z-40 bg-primary text-primary-foreground shadow-md md:rounded-none md:shadow-md rounded-b-[28px]">
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-3 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:flex text-primary-foreground hover:bg-primary-foreground/10 min-h-[44px] min-w-[44px]"
            onClick={onMenuClick}
            aria-label="Ciutkan atau lebarkan navigasi"
          >
            <Menu className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-primary-foreground/70">Selamat datang</p>
            <h1 className="truncate text-base font-bold leading-tight sm:text-lg">{profile?.full_name || title}</h1>
            <p className="truncate text-[10px] text-primary-foreground/75">{activeRole ? getRoleLabel(activeRole) : title}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {roles.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11 w-11 sm:w-auto sm:max-w-48 gap-1.5 rounded-full bg-primary-foreground/20 px-2.5 text-xs text-primary-foreground hover:bg-primary-foreground/30"
                  aria-label={`Peran aktif: ${getRoleLabel(activeRole)}`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden max-w-36 truncate sm:inline">{getRoleLabel(activeRole)}</span>
                  <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 sm:block" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>Beralih workspace</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {roles.map((availableRole) => (
                  <DropdownMenuItem
                    key={availableRole}
                    onClick={() => {
                      if (availableRole === activeRole) return;
                      switchRole(availableRole);
                      navigate(getDefaultRouteForRole(availableRole));
                    }}
                    aria-current={availableRole === activeRole ? "true" : undefined}
                  >
                    <span>{getRoleLabel(availableRole)}</span>
                    {availableRole === activeRole && <Check className="ml-auto h-4 w-4" aria-hidden="true" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <NotificationBell />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="text-primary-foreground hover:bg-primary-foreground/10 min-h-[44px] min-w-[44px]"
                aria-label="Menu profil"
              >
                <Avatar className="h-9 w-9 border border-primary-foreground/25">
                  <AvatarImage src={profile?.profile_photo_url || undefined} alt={profile?.full_name || "Profil pengguna"} />
                  <AvatarFallback className="bg-primary-foreground/15 text-xs font-bold text-primary-foreground">
                    {profile?.full_name?.split(" ").map((name) => name[0]).join("").slice(0, 2) || <User className="h-4 w-4" />}
                  </AvatarFallback>
                </Avatar>
                <span className={profile?.is_profile_complete ? "absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-primary bg-success" : "absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-primary bg-warning"} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => navigate("/profile")}>
                Profil Saya
              </DropdownMenuItem>
              {isAdminProvinsi() && (
                <DropdownMenuItem onClick={() => navigate("/settings")}>
                  Pengaturan
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive" onClick={handleLogout}>
                <LogOut className="h-4 w-4 mr-2" />
                Keluar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-3 md:px-6">
        <Select value={regionId} onValueChange={handleRegionChange}>
          <SelectTrigger
            className="h-11 w-full justify-center border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground md:w-[260px]"
            aria-label="Pilih Kabupaten/Kota"
          >
            <MapPin className="mr-2 h-4 w-4 shrink-0" />
            <SelectValue>{regionName}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Seluruh Sulawesi Selatan</SelectItem>
            {regions.map((region) => (
              <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </header>
  );
};
