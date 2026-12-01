import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { QRCodeSVG } from "qrcode.react";
import { BadgeCheck, Printer, ShieldCheck } from "lucide-react";
import type { PublicPlayerPassport } from "@/integrations/supabase/playerTypes";
import { Button } from "@/components/ui/button";

export function PlayerCardDigital({ passport }: { passport: PublicPlayerPassport }) {
  const barcodeRef = useRef<SVGSVGElement>(null);
  const verificationUrl =
    typeof window === "undefined"
      ? `/players/verify/${encodeURIComponent(passport.player_id_number)}`
      : `${window.location.origin}/players/verify/${encodeURIComponent(passport.player_id_number)}`;

  useEffect(() => {
    if (!barcodeRef.current) return;
    JsBarcode(barcodeRef.current, passport.player_id_number, {
      format: "CODE128",
      displayValue: false,
      height: 42,
      margin: 0,
      width: 1.5,
      background: "transparent",
      lineColor: "var(--foreground)",
    });
  }, [passport.player_id_number]);

  return (
    <div className="space-y-3 print:space-y-0">
      <article className="mx-auto aspect-[85.6/54] w-full max-w-[420px] overflow-hidden rounded-xl border border-border bg-gradient-to-br from-primary via-primary to-primary/80 text-primary-foreground shadow-lg print:shadow-none">
        <div className="flex items-center justify-between border-b border-primary-foreground/15 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-primary-foreground/40 text-xs font-bold">
              AFP
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide">AFP SULSEL</p>
              <p className="text-[10px] text-primary-foreground/75">Identitas Pemain Futsal</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-medium">ASOSIASI FUTSAL</p>
            <p className="text-[10px] text-primary-foreground/75">
              {passport.kabupaten_kota_name ?? "Sulawesi Selatan"}
            </p>
          </div>
        </div>

        <div className="grid h-[calc(100%-56px)] grid-cols-[76px_minmax(0,1fr)_58px] gap-3 px-4 py-3 sm:grid-cols-[94px_minmax(0,1fr)_68px] sm:px-5">
          <div className="h-24 w-[76px] overflow-hidden rounded-md border border-primary-foreground/30 bg-primary-foreground/10 sm:h-28 sm:w-[94px]">
            {passport.photo_url ? (
              <img
                src={passport.photo_url}
                alt={`Foto pemain ${passport.full_name}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs">Foto</div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="text-[9px] font-bold uppercase tracking-wide">
                Verified Keabsahan
              </span>
            </div>
            <h2 className="mt-1 truncate text-sm font-bold sm:text-base">{passport.full_name}</h2>
            <p className="truncate text-[10px] text-primary-foreground/80">
              {passport.nickname || passport.player_id_number}
            </p>
            <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-sm border border-primary-foreground/25 bg-primary-foreground/10 px-2 py-1 text-[10px] font-semibold">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              {passport.category.toUpperCase()}
            </p>
            <p className="mt-2 truncate text-[10px] font-medium">
              {passport.current_tier ?? "Jenjang belum tersedia"}
            </p>
            <p className="truncate text-[10px] text-primary-foreground/75">
              {passport.current_institution ?? "Institusi belum tersedia"}
            </p>
          </div>
          <div className="flex flex-col items-center justify-start gap-1 rounded-md bg-background p-1.5 text-foreground">
            <QRCodeSVG
              value={verificationUrl}
              size={54}
              level="M"
              includeMargin={false}
              aria-label="QR verifikasi paspor pemain"
            />
            <span className="text-center text-[7px] leading-tight">Pindai untuk verifikasi</span>
          </div>
        </div>

        <div className="mx-4 -mt-2 flex items-center justify-between gap-3 border-t border-primary-foreground/20 pt-1.5 sm:mx-5">
          <span className="truncate font-mono text-[9px]">{passport.player_id_number}</span>
          <span className="shrink-0 text-[8px] text-primary-foreground/70">AFP Sulsel</span>
        </div>
        <svg
          ref={barcodeRef}
          className="mx-auto mt-1 h-8 max-w-[58%] bg-background px-2 py-0.5"
          role="img"
          aria-label={`Barcode Code 128 ${passport.player_id_number}`}
        />
      </article>
      <div className="flex justify-center print:hidden">
        <Button type="button" variant="outline" onClick={() => window.print()}>
          <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
          Cetak / Simpan PDF
        </Button>
      </div>
    </div>
  );
}
