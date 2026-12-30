import { CalendarDays, Clock3 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useCurrentYear } from "@/contexts/CurrentYearContext";

export function CurrentYearCard() {
  const { currentYear, formattedToday, periodLabel } = useCurrentYear();

  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardContent className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
        <span className="flex items-center gap-2 font-semibold text-primary">
          <CalendarDays className="h-4 w-4" />
          {currentYear}
        </span>
        <span className="h-4 w-px bg-border" />
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Clock3 className="h-4 w-4" />
          {formattedToday}
        </span>
        <span className="h-4 w-px bg-border" />
        <span className="truncate text-muted-foreground">Periode: <strong className="font-medium text-foreground">{periodLabel}</strong></span>
      </CardContent>
    </Card>
  );
}
