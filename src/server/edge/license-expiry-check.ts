import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  const authorizationFailure = await authenticateCronRequest(req);
  if (authorizationFailure) return authorizationFailure;

  return Response.json({
    success: true,
    disabled: true,
    message: "Lisensi wasit berlaku permanen; reminder expiry tidak dijalankan.",
    candidates: 0,
  });
}
