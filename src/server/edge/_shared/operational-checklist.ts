export interface ChecklistInput {
  eventId: string;
  category?: string;
  teamCountEstimate?: number;
  startDate?: string;
  endDate?: string;
  venueName?: string;
  venueType?: "indoor" | "semi-indoor" | "outdoor";
  notes?: string;
}

interface ChecklistCaller {
  user: { id: string };
  roles: readonly string[];
  kabupatenKotaId: string | null;
}

interface ChecklistEvent {
  created_by: string | null;
  organizer_user_id: string | null;
  kabupaten_kota_id: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const VENUE_TYPES = new Set(["indoor", "semi-indoor", "outdoor"]);

function isOptionalString(value: unknown, maxLength: number): value is string | undefined {
  return value === undefined || (typeof value === "string" && value.length <= maxLength);
}

function isOptionalDate(value: unknown): value is string | undefined {
  return (
    value === undefined ||
    value === "" ||
    (typeof value === "string" &&
      DATE_PATTERN.test(value) &&
      !Number.isNaN(Date.parse(`${value}T00:00:00Z`)))
  );
}

export function parseChecklistInput(value: unknown): ChecklistInput | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;

  const body = value as Record<string, unknown>;
  if (typeof body.eventId !== "string" || !UUID_PATTERN.test(body.eventId)) return null;
  if (!isOptionalString(body.category, 80)) return null;
  if (!isOptionalString(body.venueName, 120)) return null;
  if (!isOptionalString(body.notes, 2000)) return null;
  if (!isOptionalDate(body.startDate) || !isOptionalDate(body.endDate)) return null;
  if (
    body.teamCountEstimate !== undefined &&
    (typeof body.teamCountEstimate !== "number" ||
      !Number.isInteger(body.teamCountEstimate) ||
      body.teamCountEstimate < 2 ||
      body.teamCountEstimate > 128)
  )
    return null;
  if (
    body.venueType !== undefined &&
    (typeof body.venueType !== "string" || !VENUE_TYPES.has(body.venueType))
  )
    return null;

  return {
    eventId: body.eventId,
    category: body.category,
    teamCountEstimate: body.teamCountEstimate,
    startDate: body.startDate,
    endDate: body.endDate,
    venueName: body.venueName,
    venueType: body.venueType as ChecklistInput["venueType"],
    notes: body.notes,
  };
}

export function canGenerateChecklist(caller: ChecklistCaller, event: ChecklistEvent): boolean {
  if (caller.roles.includes("admin_provinsi")) return true;
  if (caller.roles.includes("admin_kab_kota")) {
    return caller.kabupatenKotaId !== null && event.kabupaten_kota_id === caller.kabupatenKotaId;
  }
  return (
    caller.roles.includes("panitia") &&
    (event.created_by === caller.user.id || event.organizer_user_id === caller.user.id)
  );
}
