import JsBarcode from "jsbarcode";

export async function renderCode128BarcodePngBytes(value: string): Promise<Uint8Array | null> {
  if (typeof document === "undefined" || (typeof process !== "undefined" && process.versions?.node)) {
    return null;
  }
  if (!value.trim()) return null;

  try {
    const canvas = document.createElement("canvas");
    JsBarcode(canvas, value.trim(), {
      format: "CODE128",
      displayValue: false,
      margin: 4,
      width: 2,
      height: 44,
      background: "#ffffff",
      lineColor: "#000000",
    });

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error("Barcode PNG could not be encoded."));
      }, "image/png");
    });
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  }
}
