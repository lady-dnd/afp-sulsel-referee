export type CardIncidentType = "yellow_card" | "red_card";

export function calculateEffectiveCardFine(
  incidentType: CardIncidentType,
  categoryFine?: number | null,
  eventFine?: number | null,
): number {
  return categoryFine ?? eventFine ?? (incidentType === "yellow_card" ? 25_000 : 50_000);
}