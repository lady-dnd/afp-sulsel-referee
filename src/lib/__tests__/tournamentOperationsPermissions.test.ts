import { describe, expect, it } from "vitest";
import * as legacyPermissions from "../eventPermissions";
import { canManageTournamentOperations, isEventOrganizer } from "../tournamentOperationsPermissions";

describe("tournament operation module loading", () => {
  it("exports the same callable guards through the direct and legacy paths", () => {
    expect(typeof canManageTournamentOperations).toBe("function");
    expect(legacyPermissions.canManageTournamentOperations).toBe(canManageTournamentOperations);
    expect(legacyPermissions.isEventOrganizer).toBe(isEventOrganizer);
    const event = { status: "DISETUJUI", organizer_user_id: "panitia-1" };
    expect(canManageTournamentOperations("panitia", "panitia-1", event)).toBe(true);
    expect(legacyPermissions.canManageTournamentOperations("panitia", "other-user", event)).toBe(false);
  });

  it("does not grant tournament operations when the event or session is absent", () => {
    expect(canManageTournamentOperations("panitia", "panitia-1", undefined)).toBe(false);
    expect(canManageTournamentOperations("panitia", undefined, { status: "DISETUJUI" })).toBe(false);
  });
});