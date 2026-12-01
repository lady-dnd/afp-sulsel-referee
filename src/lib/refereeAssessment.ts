export const ASSESSMENT_ASPECTS = [
  {
    key: "laws_application_score",
    label: "Penerapan LOTG Futsal",
    weight: 0.3,
    weightLabel: "30%",
  },
  {
    key: "positioning_movement_score",
    label: "Posisi & Kebugaran Fisik",
    weight: 0.25,
    weightLabel: "25%",
  },
  {
    key: "match_control_score",
    label: "Kontrol Emosi & Disiplin",
    weight: 0.25,
    weightLabel: "25%",
  },
  {
    key: "teamwork_communication_score",
    label: "Kerja Sama & Komunikasi",
    weight: 0.2,
    weightLabel: "20%",
  },
] as const;

export type AssessmentAspectKey = (typeof ASSESSMENT_ASPECTS)[number]["key"];
export type AssessmentScores = Record<AssessmentAspectKey, number>;

export function canEditRefereeAssessment(
  status: "draft" | "published",
  isAdminProvinsi: boolean,
): boolean {
  return status !== "published" || isAdminProvinsi;
}

export function buildRefereeAssessmentNotificationMessage(finalScore: number): string {
  return `Penilai telah menerbitkan evaluasi teknis performa Anda. Skor akhir: ${finalScore.toFixed(2)}/100.`;
}

export function calculateAssessmentFinalScore(scores: AssessmentScores): number {
  const invalidAspect = ASSESSMENT_ASPECTS.find(({ key }) => {
    const score = scores[key];
    return !Number.isFinite(score) || score < 0 || score > 100;
  });
  if (invalidAspect) {
    throw new RangeError(`${invalidAspect.label} must be between 0 and 100`);
  }

  const weightedScore = ASSESSMENT_ASPECTS.reduce(
    (total, { key, weight }) => total + scores[key] * weight,
    0,
  );
  return Math.round((weightedScore + Number.EPSILON) * 100) / 100;
}

export function getAssessmentFeedback(score: number): string {
  if (score >= 90) return "Sangat baik, pertahankan konsistensi pada level ini.";
  if (score >= 80) return "Baik, beberapa detail masih dapat dipertajam.";
  if (score >= 70) return "Cukup, fokuskan latihan pada aspek yang nilainya paling rendah.";
  return "Perlu pembinaan terarah sebelum penugasan dengan tingkat kesulitan lebih tinggi.";
}
