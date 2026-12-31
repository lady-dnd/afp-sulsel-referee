import { ScanLine, Ticket } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useLocation, useNavigate } from "@/lib/navigation";

interface ScanChoiceSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const optionClass = "h-auto min-h-[72px] w-full justify-start gap-4 whitespace-normal px-4 py-3 text-left";

export function ScanChoiceSheet({ open, onOpenChange }: ScanChoiceSheetProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const openCardScanner = () => {
    onOpenChange(false);
    navigate("/scan", { replace: pathname === "/scan", state: { scanRequest: Date.now() } });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-lg pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
        <SheetHeader className="pb-4 text-left">
          <SheetTitle>Pilih jenis scan</SheetTitle>
          <SheetDescription className="sr-only">Pilih kartu atau tiket yang akan dipindai.</SheetDescription>
        </SheetHeader>
        <div className="space-y-3">
          <Button variant="outline" className={optionClass} onClick={openCardScanner}>
            <ScanLine className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">Scan Check-In</span>
              <span className="block text-sm font-normal text-muted-foreground">Periksa kartu pemain atau wasit</span>
            </span>
          </Button>
          <Button variant="outline" className={optionClass} disabled>
            <Ticket className="h-6 w-6 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">Scan Tiket</span>
              <span className="block text-sm font-normal">Periksa tiket penonton di pintu masuk</span>
            </span>
            <Badge variant="secondary" className="shrink-0">Segera Hadir</Badge>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
