import { afterEach, describe, expect, it, vi } from "vitest";
import { createUuidV4 } from "@/lib/uuid";

describe("createUuidV4", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses randomUUID when available", () => {
    vi.stubGlobal("crypto", {
      randomUUID: vi.fn(() => "550e8400-e29b-41d4-a716-446655440000"),
    });
    expect(createUuidV4()).toBe("550e8400-e29b-41d4-a716-446655440000");
  });

  it("falls back to getRandomValues", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: vi.fn((bytes: Uint8Array) => {
        bytes.fill(0xab);
        return bytes;
      }),
    });
    expect(createUuidV4()).toBe("abababab-abab-4bab-abab-abababababab");
  });

  it("reports unavailable secure randomness clearly", () => {
    vi.stubGlobal("crypto", {});
    expect(() => createUuidV4()).toThrow("Fitur keamanan browser");
  });
});
