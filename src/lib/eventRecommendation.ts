export interface EventRecommendationApprovalWhatsAppInput {
  applicantName: string;
  eventName: string;
  documentNumber: string;
  verificationUrl: string;
  onegateTemplateId?: string;
  onegateVariables?: Record<string, string>;
}

export const EVENT_RECOMMENDATION_APPROVAL_TEMPLATE_NAME = "afp_sulsel_event_recommendation_approved";
export const EVENT_RECOMMENDATION_APPROVAL_TEMPLATE_LANGUAGE = "id";
export const EVENT_RECOMMENDATION_APPROVAL_MESSAGE =
  'Halo {{1}}, Pengajuan event "{{2}}" telah RESMI DISETUJUI oleh Asosiasi Futsal Provinsi (AFP) Sulawesi Selatan. Surat Rekomendasi Resmi No. {{3}} telah diterbitkan. Unduh dan verifikasi keabsahan dokumen Anda di: {{4}}';

export interface EventRecommendationWaitingWhatsAppInput {
  applicantName: string;
  eventName: string;
  eventDates: string;
  venue: string;
  onegateTemplateId?: string;
  onegateVariables?: Record<string, string>;
}

export interface EventRejectionWhatsAppInput {
  applicantName: string;
  eventName: string;
  rejectionReason: string;
  submitUrl?: string;
  onegateTemplateId?: string;
}

export interface EventReminderWhatsAppInput {
  refereeName: string;
  role: string;
  eventName: string;
  eventDates: string;
  venue: string;
  daysBeforeEvent: number;
  onegateTemplateId?: string;
}

function getOptionalTemplateId(input: string | undefined, envName: string): string | undefined {
  const fromEnvironment = typeof process !== "undefined" ? process.env[envName] : undefined;
  return (input ?? fromEnvironment)?.trim() || undefined;
}

export function buildEventRejectionWhatsApp(input: EventRejectionWhatsAppInput) {
  const reason = input.rejectionReason.replace(/\s+/g, " ").trim().slice(0, 300);
  const variables = {
    applicant_name: input.applicantName.trim(),
    event_name: input.eventName.trim(),
    rejection_reason: reason || "Alasan tidak dicantumkan.",
  };
  const text = `Halo *${variables.applicant_name}*, pengajuan event *"${variables.event_name}"* telah *DITOLAK*.\nAlasan: ${variables.rejection_reason}\nSilakan perbaiki pengajuan atau ajukan kembali melalui aplikasi AFP Sulsel.${input.submitUrl ? `\n${input.submitUrl}` : ""}`;
  const templateName = "afp_sulsel_event_rejection";
  return {
    templateName,
    variables,
    metaTemplateName: templateName,
    metaTemplateLanguage: "id",
    metaParameters: Object.values(variables).map((text) => ({ text })),
    onegateTemplateId: getOptionalTemplateId(input.onegateTemplateId, "ONEGATE_EVENT_REJECTION_TEMPLATE_ID"),
    onegateVariables: variables,
    text,
  };
}

export function buildEventReminderWhatsApp(input: EventReminderWhatsAppInput) {
  const timing = input.daysBeforeEvent === 1 ? "dimulai besok" : `dimulai dalam ${input.daysBeforeEvent} hari`;
  const variables = {
    referee_name: input.refereeName.trim(),
    role: input.role.trim(),
    event_name: input.eventName.trim(),
    event_dates: input.eventDates.trim(),
    venue: input.venue.trim(),
    event_timing: timing,
  };
  const templateName = "afp_sulsel_event_reminder";
  const text = `Halo *${variables.referee_name}*, pengingat: event *"${variables.event_name}"* ${timing}.\nPeran tugas: *${variables.role}*\nLokasi: ${variables.venue}\nTanggal: ${variables.event_dates}\nAFP Sulsel`;
  return {
    templateName,
    variables,
    metaTemplateName: templateName,
    metaTemplateLanguage: "id",
    metaParameters: Object.values(variables).map((text) => ({ text })),
    onegateTemplateId: getOptionalTemplateId(input.onegateTemplateId, "ONEGATE_EVENT_REMINDER_TEMPLATE_ID"),
    onegateVariables: variables,
    text,
  };
}

export interface RecommendationRefereeAttachment {
  fullName: string;
  licenseLevel: string | null;
  kabupatenKotaName: string | null;
  role: string;
  status: "confirmed" | "pending";
}

export function buildEventApprovedPendingRefereeWhatsApp(input: EventRecommendationWaitingWhatsAppInput) {
  return buildEventRecommendationWaitingWhatsApp(input);
}

export function filterEligibleRefereesForAttachment(assignments: unknown[]): RecommendationRefereeAttachment[] {
  return assignments
    .flatMap((assignment) => {
      if (!assignment || typeof assignment !== "object") return [];
      const item = assignment as Record<string, unknown>;
      if (item.deleted_at != null) return [];
      if (item.status !== "confirmed" && item.status !== "pending") return [];
      const referee = item.referee && typeof item.referee === "object"
        ? item.referee as Record<string, unknown>
        : {};
      const kabupaten = referee.kabupaten_kota && typeof referee.kabupaten_kota === "object"
        ? referee.kabupaten_kota as Record<string, unknown>
        : null;
      const fullName = typeof referee.full_name === "string" ? referee.full_name.trim() : "";
      if (!fullName) return [];
      return [{
        fullName,
        licenseLevel: typeof referee.license_level === "string" ? referee.license_level : null,
        kabupatenKotaName: typeof kabupaten?.name === "string" ? kabupaten.name : null,
        role: typeof item.role === "string" && item.role.trim() ? item.role : "CADANGAN",
        status: item.status as "confirmed" | "pending",
      }];
    })
    .sort((a, b) => a.role.localeCompare(b.role, "id-ID") || a.fullName.localeCompare(b.fullName, "id-ID"));
}

export const EVENT_RECOMMENDATION_WAITING_MESSAGE =
  'Halo *{{1}}*,\n\nPengajuan kegiatan *"{{2}}"* telah **DISETUJUI** oleh Asosiasi Futsal Provinsi (AFP) Sulawesi Selatan.\n\nPelaksanaan: {{3}}\nLokasi: {{4}}\nStatus: **Menunggu Penugasan Wasit**\n\nSaat ini kami sedang menyiapkan penetapan perangkat wasit untuk dilampirkan pada Surat Rekomendasi Resmi. Anda tidak perlu mengajukan ulang — surat beserta tautan unduh PDF akan dikirimkan otomatis ke WhatsApp dan email ini setelah penugasan wasit selesai.\n\nTerima kasih.\n*AFP Sulawesi Selatan*';

export function buildEventRecommendationWaitingWhatsApp(input: EventRecommendationWaitingWhatsAppInput) {
  const values = [input.applicantName, input.eventName, input.eventDates, input.venue];
  return {
    metaTemplateName: "afp_sulsel_event_waiting_referee_assignment",
    metaTemplateLanguage: "id",
    metaParameters: values.map((text) => ({ text })),
    onegateTemplateId: input.onegateTemplateId,
    onegateVariables: input.onegateVariables ?? {
      applicant_name: input.applicantName,
      event_name: input.eventName,
      event_dates: input.eventDates,
      venue: input.venue,
    },
    text: values.reduce(
      (message, value, index) => message.replace(`{{${index + 1}}}`, value),
      EVENT_RECOMMENDATION_WAITING_MESSAGE,
    ),
  };
}

export interface EventAssignmentWhatsAppInput {
  refereeName: string;
  role: string;
  eventName: string;
  eventDates: string;
  venue: string;
  documentNumber: string;
  confirmationStatus: "confirmed" | "pending";
  verificationUrl: string;
  assignedTeamList?: string;
  onegateTemplateId?: string;
}

export function formatAssignedRefereesList(
  referees: Array<{ name: string; role: string }>,
  maxItems = 15,
): string {
  const cleanReferees = referees
    .map((referee) => ({
      name: referee.name.trim(),
      role: referee.role.trim() || "CADANGAN",
    }))
    .filter((referee) => referee.name);

  if (cleanReferees.length === 0) return "Belum ada daftar wasit yang ditugaskan.";

  const visible = cleanReferees.slice(0, maxItems);
  const lines = visible.map((referee, index) => `${index + 1}. ${referee.name} (${referee.role})`);
  if (cleanReferees.length > maxItems) {
    lines.push(`...dan ${cleanReferees.length - maxItems} wasit lainnya (lihat daftar lengkap di Surat Tugas).`);
  }
  return lines.join("\n");
}

export function buildEventAssignmentWhatsApp(input: EventAssignmentWhatsAppInput) {
  const assignedTeamList = input.assignedTeamList?.trim() || "Belum ada daftar wasit yang ditugaskan.";
  const text = `Halo *${input.refereeName}*, Anda tercatat sebagai *${input.role}* untuk kegiatan "${input.eventName}".\nPelaksanaan: ${input.eventDates}\nLokasi: ${input.venue}\nNomor Surat Tugas Wasit: ${input.documentNumber}\nStatus Konfirmasi: ${input.confirmationStatus === "confirmed" ? "Terkonfirmasi" : "Menunggu Konfirmasi"}\nDaftar Wasit Bersama:\n${assignedTeamList}\nVerifikasi/unduh Surat Tugas: ${input.verificationUrl}`;
  return {
    metaTemplateName: "afp_sulsel_event_referee_assignment",
    metaTemplateLanguage: "id",
    metaParameters: [
      { text: input.refereeName },
      { text: input.role },
      { text: input.eventName },
      { text: input.eventDates },
      { text: input.venue },
      { text: input.documentNumber },
      { text: input.confirmationStatus },
      { text: input.verificationUrl },
    ],
    onegateTemplateId: input.onegateTemplateId,
    onegateVariables: {
      referee_name: input.refereeName,
      role: input.role,
      event_name: input.eventName,
      event_dates: input.eventDates,
      venue: input.venue,
      document_number: input.documentNumber,
      confirmation_status: input.confirmationStatus,
      assigned_team_list: assignedTeamList,
      verify_url: input.verificationUrl,
    },
    text,
  };
}

export function buildEventRecommendationApprovalWhatsApp(input: EventRecommendationApprovalWhatsAppInput) {
  const values = [
    input.applicantName,
    input.eventName,
    input.documentNumber,
    input.verificationUrl,
  ];

  return {
    metaTemplateName: EVENT_RECOMMENDATION_APPROVAL_TEMPLATE_NAME,
    metaTemplateLanguage: EVENT_RECOMMENDATION_APPROVAL_TEMPLATE_LANGUAGE,
    metaParameters: values.map((text) => ({ text })),
    onegateTemplateId: input.onegateTemplateId,
    onegateVariables: input.onegateVariables ?? {
      applicant_name: input.applicantName,
      event_name: input.eventName,
      document_number: input.documentNumber,
      verify_url: input.verificationUrl,
    },
    text: values.reduce(
      (message, value, index) => message.replace(`{{${index + 1}}}`, value),
      EVENT_RECOMMENDATION_APPROVAL_MESSAGE,
    ),
  };
}