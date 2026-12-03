import { ReactNode, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Header } from "./Header";
import { MobileNav } from "./MobileNav";
import { DesktopSidebar } from "./DesktopSidebar";

export interface AppLayoutProps {
  children: ReactNode;
  title?: string;
  showBackButton?: boolean;
  onBack?: () => void;
}

export const AppLayout = ({ children, title, showBackButton, onBack }: AppLayoutProps) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="min-h-screen bg-background md:flex">
      {!showBackButton && <DesktopSidebar collapsed={sidebarCollapsed} />}
      <div className="flex min-w-0 flex-1 flex-col">
        {showBackButton ? (
          <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <div className="flex items-center gap-3 px-4 py-3">
              <Button
                variant="ghost"
                size="icon"
                onClick={onBack}
                className="min-h-[44px] min-w-[44px] shrink-0" aria-label="Kembali"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
              {title && <h1 className="min-w-0 truncate text-lg font-semibold">{title}</h1>}
            </div>
          </header>
        ) : (
          <Header
            title={title}
            onMenuClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          />
        )}
        <main className="min-w-0 flex-1 mobile-content-space md:pb-6">{children}</main>
        {!showBackButton && <MobileNav />}
      </div>
    </div>
  );
};
