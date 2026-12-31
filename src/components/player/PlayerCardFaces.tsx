import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { QRCodeSVG } from "qrcode.react";
import { BadgeCheck, UserRound } from "lucide-react";
import cardBack from "@/assets/player-card-back.jpg";
import cardFront from "@/assets/player-card-front.jpg";
import afpLogo from "@/assets/ffi-logo.png";
import type { PublicPlayerPassport } from "@/integrations/supabase/playerTypes";
import { getPlayerVerificationUrl } from "@/lib/playerCard";

interface PlayerCardFaceProps {
  passport: PublicPlayerPassport;
  organizationName?: string | undefined;
}

/** An identity card never cuts the name short, so long names step down in size. */
function getNameSize(name: string): string {
  if (name.length <= 24) return "text-[4.6cqw]";
  return name.length <= 44 ? "text-[3.8cqw]" : "text-[3.1cqw]";
}

function PlayerPhoto({ passport }: { passport: PublicPlayerPassport }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!passport.photo_url || failedUrl === passport.photo_url) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-[1cqw] text-player-card-foreground/70">
        <UserRound className="h-[11cqw] w-[11cqw]" aria-hidden="true" />
        <span className="text-[2.3cqw]">Foto belum ada</span>
      </div>
    );
  }
  return (
    <img
      src={passport.photo_url}
      alt={`Foto pemain ${passport.full_name}`}
      className="h-full w-full object-cover"
      onError={() => setFailedUrl(passport.photo_url)}
    />
  );
}

export function PlayerCardFront({ passport, organizationName }: PlayerCardFaceProps) {
  const verificationUrl = getPlayerVerificationUrl(
    passport.player_id_number,
    typeof window === "undefined" ? undefined : window.location,
  );
  const organization = organizationName ?? passport.current_institution;

  return (
    <div className="player-card">
      <article className="player-card-face" aria-label={`Sisi depan kartu ${passport.full_name}`}>
        <img src={cardFront} alt="" className="absolute inset-0 h-full w-full object-cover" />

        <div className="absolute left-[4.5cqw] top-[4cqw] flex items-center gap-[3cqw]">
          <span className="flex h-[8.5cqw] items-center rounded-[1cqw] bg-scan-surface px-[1.4cqw]">
            <img src={afpLogo} alt="Asosiasi Futsal Provinsi Sulawesi Selatan" className="h-[6.4cqw] w-auto" />
          </span>
          <div>
            <p className="text-[3.4cqw] font-bold leading-tight">Kartu Pemain Futsal</p>
            <p className="mt-[0.6cqw] text-[2.7cqw] leading-tight text-player-card-foreground/80">
              {passport.kabupaten_kota_name ?? "Sulawesi Selatan"}
            </p>
          </div>
        </div>

        <div className="absolute left-[4.5cqw] top-[16cqw] h-[32cqw] w-[24cqw] overflow-hidden rounded-[1.4cqw] border-[0.5cqw] border-player-card-foreground/85 bg-player-card">
          <PlayerPhoto passport={passport} />
        </div>

        <div className="absolute left-[32cqw] top-[16cqw] flex h-[32cqw] w-[37cqw] flex-col justify-between">
          <div>
            <p className="flex items-center gap-[1cqw] text-[2.5cqw] font-semibold text-player-card-accent">
              <BadgeCheck className="h-[3.4cqw] w-[3.4cqw] shrink-0" aria-hidden="true" />
              Terverifikasi
            </p>
            <h2 className={`mt-[0.8cqw] break-words font-extrabold leading-[1.12] ${getNameSize(passport.full_name)}`}>
              {passport.full_name}
            </h2>
            {passport.nickname && (
              <p className="mt-[0.6cqw] truncate text-[2.7cqw] leading-tight text-player-card-foreground/80">{passport.nickname}</p>
            )}
          </div>
          {organization && (
            <div>
              <p className="text-[2.3cqw] leading-tight text-player-card-foreground/70">Klub / Sekolah</p>
              <p className="line-clamp-2 text-[2.9cqw] font-semibold leading-tight">{organization}</p>
            </div>
          )}
        </div>

        <div className="absolute right-[4.5cqw] top-[16cqw] w-[23cqw] text-center">
          <div className="rounded-[1.4cqw] bg-scan-surface p-[1.8cqw]">
            <QRCodeSVG
              value={verificationUrl}
              size={256}
              level="M"
              bgColor="#ffffff"
              fgColor="#000000"
              className="block h-auto w-full"
              aria-label="QR verifikasi kartu pemain"
            />
          </div>
          <p className="mt-[1.2cqw] text-[2.3cqw] leading-tight">Pindai untuk cek keabsahan</p>
        </div>

        <div className="absolute inset-x-[4.5cqw] bottom-[3cqw] flex items-end justify-between gap-[3cqw]">
          <div>
            <p className="text-[2.3cqw] leading-tight text-player-card-foreground/70">Nomor kartu</p>
            <p className="font-mono text-[4cqw] font-bold leading-tight">{passport.player_id_number}</p>
          </div>
          <p className="rounded-[1cqw] bg-player-card-accent px-[2cqw] py-[0.9cqw] text-[2.7cqw] font-bold leading-tight text-player-card">
            {passport.category}
          </p>
        </div>
      </article>
    </div>
  );
}

export function PlayerCardBack({ passport }: Pick<PlayerCardFaceProps, "passport">) {
  const barcodeRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!barcodeRef.current) return;
    JsBarcode(barcodeRef.current, passport.player_id_number, {
      format: "CODE128",
      displayValue: false,
      height: 80,
      margin: 0,
      width: 2,
      background: "#ffffff",
      lineColor: "#000000",
    });
    barcodeRef.current.setAttribute("preserveAspectRatio", "none");
  }, [passport.player_id_number]);

  return (
    <div className="player-card">
      <article className="player-card-face" aria-label={`Sisi belakang kartu ${passport.full_name}`}>
        <img src={cardBack} alt="" className="absolute inset-0 h-full w-full object-cover" />

        <div className="absolute inset-x-[7cqw] top-[5cqw] text-center">
          <p className="text-[3.4cqw] font-bold leading-tight">Asosiasi Futsal Provinsi Sulawesi Selatan</p>
          <p className="mt-[0.8cqw] text-[2.7cqw] leading-tight text-player-card-foreground/80">Kartu Pemain Futsal</p>
        </div>

        {/* Centred on the card, where people naturally aim the camera. */}
        <div className="absolute inset-x-[7cqw] top-[17cqw] rounded-[1.4cqw] bg-scan-surface px-[5cqw] pb-[1.4cqw] pt-[2cqw] text-center text-scan-ink">
          <svg
            ref={barcodeRef}
            className="block h-[18cqw] w-full"
            role="img"
            aria-label={`Barcode ${passport.player_id_number}`}
          />
          <p className="mt-[1cqw] font-mono text-[3.4cqw] font-bold leading-tight">{passport.player_id_number}</p>
        </div>

        <ul className="absolute inset-x-[7cqw] top-[46cqw] list-disc space-y-[0.6cqw] pl-[3.5cqw] text-[2.6cqw] leading-snug">
          <li>Keabsahan mengikuti status pemain saat kode dipindai.</li>
          <li>Hanya boleh digunakan oleh pemain yang tercantum.</li>
          <li>Jika ditemukan, serahkan ke sekretariat AFP Sulsel atau AFK.</li>
        </ul>
      </article>
    </div>
  );
}
