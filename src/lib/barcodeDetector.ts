let loading: Promise<void> | null = null;

/**
 * html5-qrcode uses `window.BarcodeDetector` when present. iPhone and most desktop browsers lack it,
 * and the library's bundled fallback misses Code 128 bars as soon as anything dark sits beside them.
 * The decoder file is served by this app and fetched only when a scan starts.
 */
export function ensureBarcodeDetector(): Promise<void> {
  if ("BarcodeDetector" in window) return Promise.resolve();
  loading ??= Promise.all([
    import("barcode-detector/ponyfill"),
    import("zxing-wasm/reader/zxing_reader.wasm?url"),
  ])
    .then(async ([{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }]) => {
      await prepareZXingModule({ overrides: { locateFile: () => wasmUrl }, fireImmediately: true });
      Object.assign(window, { BarcodeDetector });
    })
    .catch((error: unknown) => {
      // QR codes still work through the bundled fallback; the next scan tries again.
      loading = null;
      console.warn("Barcode decoder could not be loaded:", error);
    });
  return loading;
}
