import { LayoutDashboard, LogIn, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { getDefaultRouteForRole } from "@/lib/roleLabels";
import { Link } from "@/lib/navigation";

export function PublicHeader() {
  const { isAuthenticated, role } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/90">
      <div className="container flex h-16 items-center justify-between gap-3">
        <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="Beranda AFP Sulsel">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-black text-primary-foreground">
            AFP
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-bold text-foreground">Sulawesi Selatan</span>
            <span className="block text-[10px] font-medium uppercase text-muted-foreground">Asosiasi Futsal Provinsi</span>
          </span>
        </Link>

        {isAuthenticated ? (
          <Button asChild size="sm" className="h-10 shrink-0 gap-2">
            <Link to={getDefaultRouteForRole(role)}>
              <LayoutDashboard className="h-4 w-4" />
              <span className="hidden sm:inline">Buka Dashboard</span>
              <span className="sm:hidden">Dashboard</span>
            </Link>
          </Button>
        ) : (
          <div className="flex shrink-0 items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="h-10 px-2.5 sm:px-3">
              <Link to="/login">
                <LogIn className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Masuk</span>
              </Link>
            </Button>
            <Button asChild size="sm" className="h-10 px-2.5 sm:px-3">
              <Link to="/signup">
                <UserPlus className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Daftar</span>
              </Link>
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}
