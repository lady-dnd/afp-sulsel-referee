/** Name -> lazy loader for every ported server task. Names match the original function names. */
type Handler = (req: Request) => Promise<Response> | Response;
type Loader = () => Promise<{ handler: Handler }>;

export const serverTasks: Record<string, Loader> = {
  "admin-reports": () => import("./admin-reports"),
  "backup-database": () => import("./backup-database"),
  "check-whatsapp-device": () => import("./check-whatsapp-device"),
  "get-whatsapp-device-health": () => import("./get-whatsapp-device-health"),
  "send-whatsapp-notification": () => import("./send-whatsapp-notification"),
  "process-whatsapp-queue": () => import("./process-whatsapp-queue"),
  "get-whatsapp-delivery-logs": () => import("./get-whatsapp-delivery-logs"),
  "get-whatsapp-management-data": () => import("./get-whatsapp-management-data"),
  "get-whatsapp-api-config": () => import("./get-whatsapp-api-config"),
  "request-whatsapp-otp": () => import("./request-whatsapp-otp"),
  "verify-whatsapp-otp": () => import("./verify-whatsapp-otp"),
  "auto-complete-events": () => import("./auto-complete-events"),
  "create-user": () => import("./create-user"),
  "create-users-bulk": () => import("./create-users-bulk"),
  "disburse-honor": () => import("./disburse-honor"),
  "delete-user": () => import("./delete-user"),
  "export-database": () => import("./export-database"),
  "event-whatsapp-status": () => import("./event-whatsapp-status"),
  "finalize-match-sheet": () => import("./finalize-match-sheet"),
  "finalize-event-referee-assignment": () => import("./finalize-event-referee-assignment"),
  "get-honor-bank-details": () => import("./get-honor-bank-details"),
  "get-incomplete-profiles": () => import("./get-incomplete-profiles"),
  "get-own-coach-license": () => import("./get-own-coach-license"),
  "get-own-incomplete-cleanup": () => import("./get-own-incomplete-cleanup"),
  "get-own-bank-account": () => import("./get-own-bank-account"),
  "generate-report-pdf": () => import("./generate-report-pdf"),
  "generate-operational-checklist": () => import("./generate-operational-checklist"),
  "import-database": () => import("./import-database"),
  "notification-orchestrator": () => import("./notification-orchestrator"),
  "referee-leaderboard": () => import("./referee-leaderboard"),
  "reset-user-password": () => import("./reset-user-password"),
  "seed-database": () => import("./seed-database"),
  "send-assignment-notification": () => import("./send-assignment-notification"),
  "send-account-approval-notification": () =>
    import("./send-account-approval-notification"),
  "send-account-registration-notification": () =>
    import("./send-account-registration-notification"),
  "send-event-completion-notification": () => import("./send-event-completion-notification"),
  "send-event-notification": () => import("./send-event-notification"),
  "send-event-reminders": () => import("./send-event-reminders"),
  "send-license-reminder": () => import("./send-license-reminder"),
  "send-profile-reminder": () => import("./send-profile-reminder"),
  "send-whatsapp": () => import("./send-whatsapp"),
  "transition-honor-status": () => import("./transition-honor-status"),
  "test-email-config": () => import("./test-email-config"),
  "test-whatsapp-config": () => import("./test-whatsapp-config"),
  "update-application-settings": () => import("./update-application-settings"),
  "update-user-email": () => import("./update-user-email"),
  "upsert-whatsapp-config": () => import("./upsert-whatsapp-config"),
};

/** Public webhook receivers; reached only through /api/public/* routes. */
export const webhookTasks: Record<string, Loader> = {
  "meta-whatsapp-webhook": () => import("./meta-whatsapp-webhook"),
  "onegate-webhook": () => import("./onegate-webhook"),
};

export async function runServerTask(name: string, request: Request): Promise<Response> {
  const load = serverTasks[name];
  if (!load) {
    return Response.json({ error: `Unknown server task: ${name}` }, { status: 404 });
  }
  const mod = await load();
  return mod.handler(request);
}
