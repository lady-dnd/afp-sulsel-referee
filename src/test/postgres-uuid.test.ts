import { describe, expect, it } from "vitest";
import { POSTGRES_UUID_PATTERN } from "@/lib/postgresUuid";

describe("PostgreSQL UUID format", () => {
  it.each([
    "a0000005-0000-0000-0000-000000000005",
    "b0000000-0000-0000-0000-000000000001",
    "b0000000-0000-0000-0000-000000000002",
    "e7b092f3-5bf7-4929-85dc-66f1b3518e42",
    "E7B092F3-5BF7-4929-85DC-66F1B3518E42",
    "00000000-0000-0000-0000-000000000000",
  ])("accepts valid stored identifier %s", (value) => {
    expect(POSTGRES_UUID_PATTERN.test(value)).toBe(true);
  });

  it.each([
    "", "not-a-uuid", "a0000005-0000-0000-0000-00000000000g",
    "a0000005-0000-0000-0000-000000000005-extra",
    "a0000005-0000-0000-0000000000000005",
  ])("rejects malformed identifier %s", (value) => {
    expect(POSTGRES_UUID_PATTERN.test(value)).toBe(false);
  });
});