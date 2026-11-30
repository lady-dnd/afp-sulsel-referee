import { Menu, User, LogOut, Check, ChevronDown, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "@/lib/navigation";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { getDefaultRouteForRole, getRoleLabel } from "@/lib/roleLabels";

interface HeaderProps {
  title?: string;
  onMenuClick?: () => void;
}

export const Header = ({ title = "FFSS", onMenuClick }: HeaderProps) => {
  const { signOut, isAdminProvinsi, roles, activeRole, role, switchRole } = useAuth();
  const navigate = useNavigate();
  const profileRole = activeRole ?? role;

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  return (
    <header className="sticky top-0 z-40 bg-primary text-primary-foreground shadow-md">
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:flex text-primary-foreground hover:bg-primary-foreground/10 min-h-[44px] min-w-[44px]"
            onClick={onMenuClick}
            aria-label="Ciutkan atau lebarkan navigasi"
          >
            <Menu className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 bg-primary-foreground/20 rounded-full flex items-center justify-center">
              <span className="text-sm font-bold">FF</span>
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">{title}</h1>
              <p className="text-[10px] text-primary-foreground/70">Sulawesi Selatan</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {roles.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 max-w-48 gap-1.5 rounded-full bg-primary-foreground/20 px-2.5 text-xs text-primary-foreground hover:bg-primary-foreground/30"
                  aria-label={`Peran aktif: ${getRoleLabel(activeRole)}`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{getRoleLabel(activeRole)}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {roles.map((availableRole) => (
                  <DropdownMenuItem
                    key={availableRole}
                    onClick={() => {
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
              >
                <User className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                onClick={() => navigate(profileRole === "wasit" ? "/referee/profile" : "/profile/complete")}
              >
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
