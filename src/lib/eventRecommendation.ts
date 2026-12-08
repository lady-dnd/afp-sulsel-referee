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