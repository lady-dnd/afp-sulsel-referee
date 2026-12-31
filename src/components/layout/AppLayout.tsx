import { ReactNode, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Header } from "./Header";
import { MobileNav } from "./MobileNav";
import { DesktopSidebar } from "./DesktopSidebar";

export interface AppLayoutProps {
  children: ReactNode;
  title?: string;
  eyebrow?: string;
  description?: string;
  showBackButton?: boolean;
  onBack?: () => void;
}

export const AppLayout = ({
  children,
  title = "AFP Sulsel",
  eyebrow = "AFP Sulawesi Selatan",
  description = "Kelola aktivitas, event, dan layanan perwasitan.",
  showBackButton,
  onBack,
}: AppLayoutProps) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="min-h-screen bg-background md:flex">
      {!showBackButton && <DesktopSidebar collapsed={sidebarCollapsed} />}
      <div className="flex min-w-0 flex-1 flex-col">
        {showBackButton ? (
          <header className="sticky top-0 z-40 rounded-b-[28px] bg-primary text-primary-foreground shadow-md">
            <div className="mx-auto flex min-h-[72px] max-w-6xl items-center gap-3 px-4 py-3 md:px-6">
              <Button
                variant="ghost"
                size="icon"
                onClick={onBack}
                className="min-h-[44px] min-w-[44px] shrink-0 text-primary-foreground hover:bg-primary-foreground/10" aria-label="Kembali"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div className="min-w-0">
                {eyebrow && <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-foreground/65">{eyebrow}</p>}
                {title && <h1 className="truncate text-base font-bold leading-tight sm:text-lg">{title}</h1>}
                {description && <p className="mt-0.5 truncate text-[11px] text-primary-foreground/75">{description}</p>}
              </div>
            </div>
          </header>
        ) : (
          <Header
            title={title}
            eyebrow={eyebrow}
            description={description}
            onMenuClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          />
        )}
        <main className="min-w-0 flex-1 mobile-content-space md:pb-6">{children}</main>
        {!showBackButton && <MobileNav />}
      </div>
    </div>
  );
};
