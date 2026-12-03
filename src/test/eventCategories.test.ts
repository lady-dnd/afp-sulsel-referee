import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  calculateBirthDateCutOff,
  calculateCategoryAvailability,
  isCategorySlotAvailable,
  TOURNAMENT_CATEGORY_PRESETS,
  validateCategoryLimits,
} from "@/lib/tournamentCategoryUtils";

const categoryMigration = readFileSync(
  `${process.cwd()}/database/migrations/0038_tournament_categories_and_event_config.sql`,
  "utf8",
);
const categoryFormSource = readFileSync(
  `${process.cwd()}/src/components/events/EventCategoriesTab.tsx`,
  "utf8",
);
const categoryHookSource = readFileSync(
  `${process.cwd()}/src/hooks/useEventCategories.ts`,
  "utf8",
);

describe("tournament category configuration", () => {
  it("calculates four birth-year cohorts from the January 1 cutoff", () => {
    expect(calculateBirthDateCutOff(2026, 12)).toEqual({
      minBirthDate: "2014-01-01",
      maxBirthDate: "2017-12-31",
    });
    expect(calculateBirthDateCutOff(2026, 15)).toEqual({
      minBirthDate: "2011-01-01",
      maxBirthDate: "2014-12-31",
    });
    expect(calculateBirthDateCutOff(2026, 18)).toEqual({
      minBirthDate: "2008-01-01",
      maxBirthDate: "2011-12-31",
    });
  });

  it("rejects invalid player, official, and team limits", () => {
    expect(validateCategoryLimits(10, 14, 4, 16)).toBe(true);
    expect(validateCategoryLimits(15, 14, 4, 16)).toBe(false);
    expect(validateCategoryLimits(0, 14, 4, 16)).toBe(false);
    expect(validateCategoryLimits(10, 14, 0, 16)).toBe(false);
    expect(validateCategoryLimits(10, 14, 4, 1)).toBe(false);
    expect(validateCategoryLimits(10.5, 14, 4, 16)).toBe(false);
  });

  it("provides the official U-18 roster and match defaults", () => {
    const preset = TOURNAMENT_CATEGORY_PRESETS.find((item) => item.id === "sma-u18");

    expect(preset).toMatchObject({
      min_players: 10,
      max_players: 14,
      max_officials: 4,
      match_duration_minutes: 40,
      yellow_card_fine: 25_000,
      red_card_fine: 50_000,
    });
  });

  it("keeps preset metadata and non-database fields out of category write payloads", () => {
    expect(categoryFormSource).toContain("const { id: _presetId, age_limit: _ageLimit, ...presetFields } = preset;");
    expect(categoryFormSource).toContain("...presetFields,");
    expect(categoryFormSource).not.toContain("...preset,");
    expect(categoryFormSource).toContain("category_type: form.category_type,");
    expect(categoryFormSource).toContain("min_birth_date: form.min_birth_date ? form.min_birth_date : null,");
    expect(categoryFormSource).not.toContain("...form,");

    expect(categoryHookSource).toContain("function sanitizeCategoryPayload(category: Partial<EventCategoryWriteInput>)");
    expect(categoryHookSource).toContain(".insert({ ...sanitizeCategoryPayload(input.category), event_id: input.eventId })");
    expect(categoryHookSource).toContain(".update(sanitizeCategoryPayload(input.updates))");
  });

  it("calculates quota and registration state for full, inactive, and expired categories", () => {
    expect(isCategorySlotAvailable(16, 15)).toBe(true);
    expect(isCategorySlotAvailable(16, 16)).toBe(false);
    expect(calculateCategoryAvailability(16, 12, true, null, new Date("2026-01-01"))).toEqual({
      slotsRemaining: 4,
      isRegistrationOpen: true,
    });
    expect(calculateCategoryAvailability(16, 16, true, null, new Date("2026-01-01")))
      .toMatchObject({ slotsRemaining: 0, isRegistrationOpen: false });
    expect(calculateCategoryAvailability(16, 0, false, null, new Date("2026-01-01")))
      .toMatchObject({ slotsRemaining: 16, isRegistrationOpen: false });
    expect(calculateCategoryAvailability(16, 0, true, "2025-12-31T23:59:59Z", new Date("2026-01-01")))
      .toMatchObject({ isRegistrationOpen: false });
  });

  it("keeps database quota, delete, RLS, and age-cutoff protections in the draft", () => {
    expect(categoryMigration).toContain("get_event_categories_with_stats_rpc");
    expect(categoryMigration).toContain("team_row.status <> 'REJECTED'");
    expect(categoryMigration).toContain("validate_event_team_category_capacity");
    expect(categoryMigration).toContain("prevent_event_category_delete_with_teams");
    expect(categoryMigration).toContain("Event managers insert categories");
    expect(categoryMigration).toContain("event_row.organizer_user_id = (SELECT auth.uid())");
    expect(categoryMigration).toContain("player_row.date_of_birth < category_row.min_birth_date");
    expect(categoryMigration).toContain("player_row.date_of_birth > category_row.max_birth_date");
    expect(categoryMigration).toContain("SET search_path = ''");
  });
});