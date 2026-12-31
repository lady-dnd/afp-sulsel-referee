import { Menu, User, LogOut, Check, ChevronDown, ArrowLeftRight } from "lucide-react";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface HeaderProps {
  title?: string;
  eyebrow?: string;
  description?: string;
  onMenuClick?: () => void;
}

export const Header = ({ title = "FFSS", eyebrow, description, onMenuClick }: HeaderProps) => {
  const { signOut, isAdminProvinsi, roles, activeRole, switchRole, profile } = useAuth();
  const navigate = useNavigate();
  const isDashboard = title.toLowerCase().includes("dashboard");

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  return (
    <header className="sticky top-0 z-40 bg-primary text-primary-foreground shadow-md md:rounded-none rounded-b-[28px]">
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
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-foreground/65">
              {eyebrow || (activeRole ? getRoleLabel(activeRole) : "AFP Sulawesi Selatan")}
            </p>
            <h1 className="truncate text-base font-bold leading-tight sm:text-lg">{title}</h1>
            <p className="mt-0.5 truncate text-[11px] text-primary-foreground/75">
              {description || "Kelola aktivitas, event, dan layanan perwasitan."}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {roles.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className={isDashboard
                    ? "h-11 w-11 sm:w-auto sm:max-w-48 gap-1.5 rounded-full bg-primary-foreground/20 px-2.5 text-xs text-primary-foreground hover:bg-primary-foreground/30"
                    : "h-11 w-11 sm:w-auto sm:max-w-48 gap-1.5 rounded-full px-2.5 text-xs"
                  }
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
                className={isDashboard
                  ? "relative text-primary-foreground hover:bg-primary-foreground/10 min-h-[44px] min-w-[44px]"
                  : "relative min-h-[44px] min-w-[44px]"
                }
                aria-label="Menu profil"
              >
                <Avatar className={isDashboard ? "h-9 w-9 border border-primary-foreground/25" : "h-9 w-9 border border-border"}>
                  <AvatarImage src={profile?.profile_photo_url || undefined} alt={profile?.full_name || "Profil pengguna"} />
                  <AvatarFallback className={isDashboard ? "bg-primary-foreground/15 text-xs font-bold text-primary-foreground" : "text-xs font-bold"}>
                    {profile?.full_name?.split(" ").map((name) => name[0]).join("").slice(0, 2) || <User className="h-4 w-4" />}
                  </AvatarFallback>
                </Avatar>
                <span className={profile?.is_profile_complete
                  ? `absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 ${isDashboard ? "border-primary" : "border-card"} bg-success`
                  : `absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 ${isDashboard ? "border-primary" : "border-card"} bg-warning`
                } />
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
    </header>
  );
};
