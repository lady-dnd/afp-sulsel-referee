import { useEffect, useId, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, CameraOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ensureBarcodeDetector } from "@/lib/barcodeDetector";
import { extractScannedCode } from "@/lib/scanCode";
import { cn } from "@/lib/utils";

// The library decodes at the viewfinder's layout size. A phone-sized viewfinder leaves about
// one pixel per bar, too few for Code 128, so it is laid out larger and scaled to fit.
const VIEWFINDER_WIDTH = 800;

interface QRScannerProps {
  onScan: (result: string) => void | Promise<void>;
  onError?: (error: string) => void;
  onClose?: () => void;
  className?: string;
  scanPrompt?: string;
  continuous?: boolean;
}

export function QRScanner({
  onScan,
  onError,
  onClose,
  className,
  scanPrompt = "ID Card wasit",
  continuous = false,
}: QRScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isProcessingScan = useRef(false);
  const lastScan = useRef({ text: "", at: 0 });
  const [isScanning, setIsScanning] = useState(false);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const reactId = useId();
  const frameRef = useRef<HTMLDivElement>(null);
  const viewfinderRef = useRef<HTMLDivElement>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const [viewfinderHeight, setViewfinderHeight] = useState(0);
  const scale = frameWidth / VIEWFINDER_WIDTH;
  // The camera picture gets its height a moment after scanning starts.
  const hasVideo = isScanning && viewfinderHeight > VIEWFINDER_WIDTH * 0.4;
  const containerId = `qr-scanner-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const startScanner = async () => {
    try {
      await ensureBarcodeDetector();
      const html5QrCode = new Html5Qrcode(containerId, {
        verbose: false,
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.CODE_128],
      });
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: (width, height) => ({
            // Tall enough for a square QR, wide enough for a full barcode.
            width: Math.floor(width * 0.9),
            height: Math.floor(Math.min(height * 0.85, width * 0.7)),
          }),
          videoConstraints: {
            facingMode: "environment",
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
        },
        (decodedText) => {
          const code = extractScannedCode(decodedText);
          const now = Date.now();
          if (isProcessingScan.current || (lastScan.current.text === code && now - lastScan.current.at < 1600)) {
            return;
          }
          lastScan.current = { text: code, at: now };
          isProcessingScan.current = true;
          void Promise.resolve(onScan(code)).finally(() => {
            window.setTimeout(() => {
              isProcessingScan.current = false;
            }, 900);
          });
          if (!continuous) void stopScanner();
        },
        () => {
          // Ignore scan errors (no code found)
        }
      );

      setIsScanning(true);
      setHasPermission(true);
    } catch (err: unknown) {
      console.error("Scanner error:", err);
      setHasPermission(false);
      onError?.(err instanceof Error ? err.message : "Gagal mengakses kamera");
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current?.isScanning) {
      await scannerRef.current.stop();
    }
    setIsScanning(false);
  };

  useEffect(() => {
    const frame = frameRef.current;
    const viewfinder = viewfinderRef.current;
    if (!frame || !viewfinder) return;
    const measure = () => {
      setFrameWidth(frame.clientWidth);
      setViewfinderHeight(viewfinder.offsetHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(viewfinder);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  return (
    <div className={cn("relative", className)}>
      {/* Scanner Container */}
      <div
        ref={frameRef}
        className="relative overflow-hidden rounded-md bg-muted"
        style={{ height: hasVideo ? viewfinderHeight * scale : Math.max(240, frameWidth * 0.75) }}
      >
        <div
          ref={viewfinderRef}
          className="absolute left-0 top-0 origin-top-left"
          style={{ width: VIEWFINDER_WIDTH, transform: `scale(${scale})` }}
        >
          <div id={containerId} />
        </div>

        {/* Overlay when not scanning */}
        {!isScanning && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-muted/90">
            {hasPermission === false ? (
              <>
                <CameraOff className="h-12 w-12 text-muted-foreground mb-4" />
                <p className="text-sm text-muted-foreground text-center px-4 mb-4">
                  Akses kamera ditolak. Mohon izinkan akses kamera di pengaturan browser.
                </p>
                <Button onClick={startScanner} variant="outline">
                  Coba Lagi
                </Button>
              </>
            ) : (
              <>
                <Camera className="h-12 w-12 text-muted-foreground mb-4" />
                <p className="text-sm text-muted-foreground text-center px-4 mb-4">
                  Scan QR / barcode pada {scanPrompt}
                </p>
                <Button onClick={startScanner}>
                  <Camera className="h-4 w-4 mr-2" />
                  Mulai Scan
                </Button>
              </>
            )}
          </div>
        )}

        {/* Close button */}
        {onClose && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute top-2 right-2 bg-background/80 text-foreground hover:bg-background"
            onClick={() => {
              stopScanner();
              onClose();
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        )}

        {/* Scanning indicator */}
        {isScanning && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2">
            <div className="bg-background/90 text-foreground text-xs px-3 py-1.5 rounded-full flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-success" />
              {continuous ? "Scan beruntun aktif" : "Memindai..."}
            </div>
          </div>
        )}
      </div>

      {isScanning && (
        <p className="mt-2 text-center text-sm text-muted-foreground">
          Arahkan QR atau barcode ke tengah kotak.
        </p>
      )}

      {/* Stop button */}
      {isScanning && (
        <Button
          variant="outline"
          className="mt-3 w-full"
          onClick={stopScanner}
        >
          <CameraOff className="h-4 w-4 mr-2" />
          Stop Scan
        </Button>
      )}
    </div>
  );
}
