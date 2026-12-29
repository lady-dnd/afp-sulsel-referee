import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("OneGate API configuration UI", () => {
  it("provides API key input and save/test actions", () => {
    const source = fs.readFileSync(path.join(root, "src/components/admin/OneGateWhatsAppCenter.tsx"), "utf8");
    expect(source).toContain("OneGate API Key");
    expect(source).toContain("Simpan Konfigurasi");
    expect(source).toContain("Uji Koneksi");
    expect(source).toContain("get-whatsapp-api-config");
  });

  it("keeps credential mutation on server tasks and restricts updates", () => {
    const upsert = fs.readFileSync(path.join(root, "src/server/edge/upsert-whatsapp-config.ts"), "utf8");
    const status = fs.readFileSync(path.join(root, "src/server/edge/get-whatsapp-api-config.ts"), "utf8");
    expect(upsert).toContain('["super_admin"]');
    expect(upsert).toContain("encryptWhatsappSecret");
    expect(upsert).toContain("existing?.api_key_ciphertext ?? null");
    expect(status).not.toContain("api_key_ciphertext:" );
  });
});
