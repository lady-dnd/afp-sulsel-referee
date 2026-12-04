export interface DocumentDriftCheck {
  isDrifted: boolean;
  reasons: string[];
}

export function checkRecommendationDrift(
  currentEvent: { name: string; start_date: string; end_date: string; location?: string | null },
  snapshotMetadata?: Record<string, unknown> | null,
): DocumentDriftCheck {
  if (!snapshotMetadata) {
    return { isDrifted: false, reasons: [] };
  }

  const reasons: string[] = [];
  const snap = snapshotMetadata as {
    startDate?: string;
    endDate?: string;
    location?: string;
    eventName?: string;
    start_date?: string;
    end_date?: string;
    name?: string;
  };
  const snapshotStartDate = snap.startDate ?? snap.start_date;
  const snapshotEndDate = snap.endDate ?? snap.end_date;
  const snapshotEventName = snap.eventName ?? snap.name;

  if (snapshotStartDate && snapshotStartDate !== currentEvent.start_date) {
    reasons.push(`Tanggal mulai berubah dari "${snapshotStartDate}" menjadi "${currentEvent.start_date}"`);
  }
  if (snapshotEndDate && snapshotEndDate !== currentEvent.end_date) {
    reasons.push(`Tanggal selesai berubah dari "${snapshotEndDate}" menjadi "${currentEvent.end_date}"`);
  }
  if (snap.location && currentEvent.location && snap.location.trim() !== currentEvent.location.trim()) {
    reasons.push(`Lokasi berubah dari "${snap.location}" menjadi "${currentEvent.location}"`);
  }
  if (snapshotEventName && snapshotEventName.trim() !== currentEvent.name.trim()) {
    reasons.push(`Nama turnamen berubah dari "${snapshotEventName}" menjadi "${currentEvent.name}"`);
  }

  return {
    isDrifted: reasons.length > 0,
    reasons,
  };
}