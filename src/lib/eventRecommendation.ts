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

export const EVENT_RECOMMENDATION_WAITING_MESSAGE =
  'Halo {{1}}, Pengajuan kegiatan "{{2}}" telah DISETUJUI oleh Asosiasi Futsal Provinsi (AFP) Sulawesi Selatan. Pelaksanaan: {{3}} Lokasi: {{4}} Status: Menunggu Penugasan Wasit Saat ini kami sedang menyiapkan penetapan perangkat wasit untuk dilampirkan pada Surat Rekomendasi Resmi. Anda tidak perlu mengajukan ulang — surat beserta tautan unduh PDF akan dikirimkan otomatis ke WhatsApp dan email ini setelah penugasan wasit selesai. Terima kasih. AFP Sulawesi Selatan';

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