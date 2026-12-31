import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { PlayerCardBack, PlayerCardFront } from "@/components/player/PlayerCardFaces";
import { Button } from "@/components/ui/button";
import type { PublicPlayerPassport } from "@/integrations/supabase/playerTypes";

interface PlayerCardDigitalProps {
  passport: PublicPlayerPassport;
  organizationName?: string | undefined;
}

function PlayerCardPrint({ passport, organizationName, onDone }: PlayerCardDigitalProps & { onDone: () => void }) {
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const pending = Array.from(sheetRef.current?.querySelectorAll("img") ?? []).filter((image) => !image.complete);
    // A missing photo must not block printing; its placeholder is used instead.
    const ready = Promise.all(
      pending.map(
        (image) =>
          new Promise<void>((resolve) => {
            image.addEventListener("load", () => resolve(), { once: true });
            image.addEventListener("error", () => resolve(), { once: true });
          }),
      ),
    );
    const timeout = new Promise((resolve) => window.setTimeout(resolve, 5000));

    window.addEventListener("afterprint", onDone);
    void Promise.race([ready, timeout]).then(() => {
      if (!cancelled) window.setTimeout(() => window.print(), 50);
    });
    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", onDone);
    };
  }, [onDone]);

  return createPortal(
    <div ref={sheetRef} className="player-card-print" aria-hidden="true">
      <PlayerCardFront passport={passport} organizationName={organizationName} />
      <PlayerCardBack passport={passport} />
    </div>,
    document.body,
  );
}

export function PlayerCardDigital({ passport, organizationName }: PlayerCardDigitalProps) {
  const [isPrinting, setIsPrinting] = useState(false);
  const finishPrinting = useRef(() => setIsPrinting(false)).current;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-center gap-4">
        <div className="max-w-[26rem] flex-[1_1_20rem]">
          <PlayerCardFront passport={passport} organizationName={organizationName} />
        </div>
        <div className="max-w-[26rem] flex-[1_1_20rem]">
          <PlayerCardBack passport={passport} />
        </div>
      </div>
      <div className="flex flex-col items-center gap-2">
        <Button type="button" variant="outline" disabled={isPrinting} onClick={() => setIsPrinting(true)}>
          <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
          Cetak / Simpan PDF
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Cetak pada skala 100% agar ukuran kartu tepat 85,6 × 54 mm.
        </p>
      </div>
      {isPrinting && (
        <PlayerCardPrint passport={passport} organizationName={organizationName} onDone={finishPrinting} />
      )}
    </div>
  );
}
