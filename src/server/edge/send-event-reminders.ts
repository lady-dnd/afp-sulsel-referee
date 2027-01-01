import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";
import { classifyEventAutomationRequest, unauthorizedCronResponse } from "./_shared/event-automation-cron";
import { normalizeWhatsAppNumber } from "@/lib/notificationOrchestrator";
import { buildEventReminderWhatsApp } from "@/lib/eventRecommendation";
import { getActiveWhatsAppProvider, sendWhatsAppTemplate } from "./_shared/whatsapp-template-delivery";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface EventReminderRow {
  id: string;
  name: string;
  start_date: string;
  end_date?: string | null;
  date?: string | null;
  location?: string | null;
  kabupaten_kota_id?: string | null;
  created_by?: string | null;
}

interface AssignmentWithRefereeRow {
  id: string;
  referee_id: string;
  role: string;
  profiles?: { id: string; full_name: string; phone_number?: string | null; email?: string | null } | null;
}

interface SendEventRemindersRequest {
  daysBeforeEvent?: number;
}

interface ReminderResult {
  success: boolean;
  eventId: string;
  eventName: string;
  refereesNotified: number;
  whatsappSent: number;
  whatsappFailed: number;
  whatsappSkipped: number;
  errors: string[];
}

function formatEventDates(startDate: string, endDate?: string | null): string {
  const format = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return endDate && endDate !== startDate ? `${format(startDate)} s.d. ${format(endDate)}` : format(startDate);
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), {
    status: 405,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

  try {
    const automationAuth = classifyEventAutomationRequest(req);
    if (automationAuth === "invalid-cron") return unauthorizedCronResponse();
    const isCron = automationAuth === "cron";
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const caller = isCron ? null : await resolveCaller(req, supabase);
    if (!isCron && !caller) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!isCron && caller && !hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota", "panitia"])) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({})) as SendEventRemindersRequest;
    const daysBeforeEvent = body.daysBeforeEvent ?? 1;
    if (!Number.isInteger(daysBeforeEvent) || daysBeforeEvent < 1 || daysBeforeEvent > 14) {
      return new Response(JSON.stringify({ error: "daysBeforeEvent must be an integer from 1 to 14" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const targetDate = new Date();
    targetDate.setUTCDate(targetDate.getUTCDate() + daysBeforeEvent);
    const targetDateStr = targetDate.toISOString().split("T")[0];

    // Find approved events that start on the target date
    const { data: events, error: eventsError } = await supabase
      .from("events")
      .select(`
        id, 
        name, 
        start_date, 
        end_date, 
        date, 
        location, 
        category,
        created_by,
        kabupaten_kota_id,
        kabupaten_kota:kabupaten_kota_id (name)
      `)
      .eq("status", "DISETUJUI")
      .is("deleted_at", null)
      .eq("start_date", targetDateStr);

    if (eventsError) {
      console.error("Error fetching events:", eventsError);
      throw new Error("Failed to fetch events");
    }

    const scopedEvents = ((events ?? []) as EventReminderRow[]).filter((event) => {
      if (isCron || caller?.roles.includes("admin_provinsi")) return true;
      if (caller?.roles.includes("admin_kab_kota")) {
        return event.kabupaten_kota_id === caller.kabupatenKotaId;
      }
      return event.created_by === caller?.user.id;
    });

    const results: ReminderResult[] = [];

    for (const event of scopedEvents) {
      const result: ReminderResult = {
        success: true,
        eventId: event.id,
        eventName: event.name,
        refereesNotified: 0,
        whatsappSent: 0,
        whatsappFailed: 0,
        whatsappSkipped: 0,
        errors: [],
      };

      // Get confirmed assignments for this event
      const { data: assignments, error: assignmentsError } = await supabase
        .from("event_assignments")
        .select("id, referee_id, role")
        .eq("event_id", event.id)
        .eq("status", "confirmed")
        .is("deleted_at", null);

      if (assignmentsError) {
        result.success = false;
        result.errors.push(`Failed to fetch assignments: ${assignmentsError.message}`);
        results.push(result);
        continue;
      }

      // Send reminder to each referee
      for (const assignment of (assignments ?? []) as AssignmentWithRefereeRow[]) {
        try {
          // Create in-app notification
          await supabase.from("notifications").insert({
            user_id: assignment.referee_id,
            title: "Reminder Event",
            message: `Event "${event.name}" akan dimulai ${daysBeforeEvent === 1 ? "besok" : `dalam ${daysBeforeEvent} hari`}. Pastikan Anda sudah siap!`,
            type: "assignment",
            action: "reminder",
            entity_type: "events",
            entity_id: event.id,
          });

          // Send email reminder
          const emailResponse = await supabase.functions.invoke("send-assignment-notification", {
            headers: {
              Authorization: isCron
                ? `Bearer ${Deno.env.get("EVENT_AUTOMATION_CRON_SECRET")}`
                : req.headers.get("Authorization") || "",
            },
            body: {
              assignmentId: assignment.id,
              refereeId: assignment.referee_id,
              eventId: event.id,
              type: "reminder",
              role: assignment.role,
            },
          });

          if (emailResponse.error) {
            result.errors.push(`Email failed for referee ${assignment.referee_id}: ${emailResponse.error.message}`);
          } else {
            result.refereesNotified++;
          }
        } catch (err: unknown) {
          result.errors.push(`Failed for referee ${assignment.referee_id}: ${err instanceof Error ? err.message : "Unknown error"}`);
        }

        try {
          const [contactResult, profileResult] = await Promise.all([
            supabase.from("referee_contacts").select("whatsapp_number").eq("referee_id", assignment.referee_id).maybeSingle(),
            supabase.from("profiles").select("full_name").eq("id", assignment.referee_id).maybeSingle(),
          ]);
          if (contactResult.error || profileResult.error) throw new Error("Contact lookup failed");
          const phone = normalizeWhatsAppNumber(contactResult.data?.whatsapp_number);
          if (!phone) {
            result.whatsappSkipped++;
            continue;
          }

          const eventStartDate = event.start_date || event.date || targetDateStr;
          const provider = await getActiveWhatsAppProvider(supabase);
          const delivery = await sendWhatsAppTemplate(provider, {
            phone,
            ...buildEventReminderWhatsApp({
              refereeName: profileResult.data?.full_name || "Wasit",
              role: assignment.role === "UTAMA" ? "Wasit Utama" : assignment.role === "CADANGAN" ? "Wasit Cadangan" : assignment.role,
              eventName: event.name,
              eventDates: formatEventDates(eventStartDate, event.end_date),
              venue: event.location || "Lokasi belum ditentukan",
              daysBeforeEvent,
              onegateTemplateId: Deno.env.get("ONEGATE_EVENT_REMINDER_TEMPLATE_ID")?.trim() || undefined,
            }),
          });
          if (delivery.ok) result.whatsappSent++;
          else {
            result.whatsappFailed++;
            result.errors.push(`WhatsApp failed for referee ${assignment.referee_id}: ${delivery.errorCode}`);
          }
        } catch {
          result.whatsappFailed++;
          result.errors.push(`WhatsApp failed for referee ${assignment.referee_id}`);
        }
      }

      results.push(result);
    }

    const totalNotified = results.reduce((sum, r) => sum + r.refereesNotified, 0);
    const totalEvents = results.length;
    const failedEvents = results.filter(r => !r.success).length;

    const whatsappSent = results.reduce((sum, result) => sum + result.whatsappSent, 0);
    const whatsappFailed = results.reduce((sum, result) => sum + result.whatsappFailed, 0);
    const whatsappSkipped = results.reduce((sum, result) => sum + result.whatsappSkipped, 0);

    // Log to audit
    if (totalEvents > 0) {
      await supabase.from("audit_logs").insert({
        action: "SEND_EVENT_REMINDERS",
        entity_type: "events",
        entity_id: "00000000-0000-0000-0000-000000000000",
        actor_id: isCron ? null : caller?.user.id ?? null,
        metadata: {
          daysBeforeEvent,
          targetDate: targetDateStr,
          totalEvents,
          totalNotified,
          failedEvents,
          whatsapp_sent: whatsappSent,
          whatsapp_failed: whatsappFailed,
          whatsapp_skipped: whatsappSkipped,
          trigger: isCron ? "cron" : "manual",
        },
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        targetDate: targetDateStr,
        daysBeforeEvent,
        totalEvents,
        totalNotified,
        failedEvents,
        whatsappSent,
        whatsappFailed,
        whatsappSkipped,
        results,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    console.error("Event reminder task failed");
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};
export { handler };