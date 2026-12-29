import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("OneGate OTP and queue contracts", () => {
  it("uses HMAC OTP storage and keeps OTP sessions unchanged", () => {
    const request = fs.readFileSync(path.join(root, "src/server/edge/request-whatsapp-otp.ts"), "utf8");
    const verify = fs.readFileSync(path.join(root, "src/server/edge/verify-whatsapp-otp.ts"), "utf8");
    expect(request).toContain("OTP_HASH_SECRET");
    expect(request).toContain("hmacHex");
    expect(request).toContain("payload: { challenge_id");
    expect(request).not.toContain("otp, challenge_id");
    expect(verify).not.toContain("signIn");
    expect(verify).not.toContain("setSession");
  });

  it("mirrors queue cleanup and transactional claim operations", () => {
    const draft = fs.readFileSync(path.join(root, "database/migrations/20261230170000_onegate_whatsapp_queue_otp_operations.sql"), "utf8");
    const mirror = fs.readFileSync(path.join(root, "supabase/migrations/20261230170000_onegate_whatsapp_queue_otp_operations.sql"), "utf8");
    expect(mirror).toBe(draft);
    expect(draft).toContain("cleanup_expired_whatsapp_otp");
    expect(draft).toContain("claim_whatsapp_notification_queue");
    expect(draft).toContain("FOR UPDATE SKIP LOCKED");
    expect(draft).toContain("REVOKE EXECUTE ON FUNCTION");
  });

  it("normalizes phones and limits OTP attempts", () => {
    const request = fs.readFileSync(path.join(root, "src/server/edge/request-whatsapp-otp.ts"), "utf8");
    const verify = fs.readFileSync(path.join(root, "src/server/edge/verify-whatsapp-otp.ts"), "utf8");
    expect(request).toContain("max_attempts: 5");
    expect(request).toContain("/^62\\d{9,13}$/");
    expect(verify).toContain("attempts_remaining");
  });
});
