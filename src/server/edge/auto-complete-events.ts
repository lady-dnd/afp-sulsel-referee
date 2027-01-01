import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";
import { classifyEventAutomationRequest, unauthorizedCronResponse } from "./_shared/event-automation-cron";
import { dispatchEventCompletionNotifications } from "./send-event-completion-notification";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface AutoCompletedEvent {
  id: string;
  name: string;
  end_date: string;
  status: "completed" | "error";
  message?: string;
  notificationsSent: number;
}

interface PendingEventRow {
  id: string;
  name: string;
  end_date: string;
  status: string;
  date?: string | null;
  start_date?: string | null;
}

interface AutoCompleteTriggerRequest {
  trigger?: string;
}

interface AutoCompleteResult {
  success: boolean;
  completed: number;
  failed: number;
  skipped: number;
  events: AutoCompletedEvent[];
}

export const handler = (async (req: Request): Promise<Response> => {
  // Handle CORS preflight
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
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseServiceKey) throw new Error("Server configuration unavailable");

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const caller = isCron ? null : await resolveCaller(req, supabase);
    if (!isCron && !caller) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!isCron && caller && !hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const isProvincialAdmin = isCron || Boolean(caller?.roles.includes("admin_provinsi"));
    if (!isProvincialAdmin && !caller?.kabupatenKotaId) {
      return new Response(JSON.stringify({ error: "Forbidden: regional scope required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Parse request body
    let trigger = isCron ? "cron" : "manual";
    try {
      const body = await req.json() as AutoCompleteTriggerRequest;
      if (!isCron) trigger = body.trigger || "manual";
    } catch {
      // No body or invalid JSON, continue with default
    }

    // Get current date (start of day in UTC)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split("T")[0];

    // Find events that should be auto-completed
    // Conditions: status = DISETUJUI, end_date < today, deleted_at IS NULL
    let eligibleEventsQuery = supabase
      .from("events")
      .select("id, name, end_date, start_date, date")
      .eq("status", "DISETUJUI")
      .is("deleted_at", null)
      .lt("end_date", todayStr);
    if (!isProvincialAdmin && caller?.kabupatenKotaId) {
      eligibleEventsQuery = eligibleEventsQuery.eq("kabupaten_kota_id", caller.kabupatenKotaId);
    }
    const { data: eligibleEvents, error: fetchError } = await eligibleEventsQuery.limit(50); // Batch limit for performance

    if (fetchError) {
      console.error("[auto-complete-events] Error fetching events:", fetchError);
      throw new Error(`Failed to fetch events: ${fetchError.message}`);
    }

    if (!eligibleEvents || eligibleEvents.length === 0) {
      return new Response(
        JSON.stringify({
          success: true,
          completed: 0,
          failed: 0,
          skipped: 0,
          events: [],
          message: "No events to auto-complete",
        } as AutoCompleteResult),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const results: AutoCompletedEvent[] = [];
    let completed = 0;
    let failed = 0;

    for (const event of (eligibleEvents ?? []) as PendingEventRow[]) {
      try {
        // Update event status to SELESAI
        const { error: updateError } = await supabase
          .from("events")
          .update({ 
            status: "SELESAI",
            updated_at: new Date().toISOString()
          })
          .eq("id", event.id);

        if (updateError) {
          throw new Error(`Failed to update event: ${updateError.message}`);
        }

        // Insert event approval record
        const { error: approvalError } = await supabase
          .from("event_approvals")
          .insert({
            event_id: event.id,
            status: "completed",
            notes: "Auto-completed by system (end_date passed)",
            approver_id: null, // System action
          });

        if (approvalError) {
          console.warn(`[auto-complete-events] Failed to insert approval record: ${approvalError.message}`);
          // Don't fail the whole operation for this
        }

        const dispatchResult = await dispatchEventCompletionNotifications(supabase, event.id);
        const notificationsSent =
          "inAppSent" in dispatchResult ? (dispatchResult.inAppSent ?? 0) + (dispatchResult.whatsappSent ?? 0) : 0;

        results.push({
          id: event.id,
          name: event.name,
          end_date: event.end_date,
          status: "completed",
          notificationsSent,
        });
        completed++;

      } catch (eventError) {
        console.error(`[auto-complete-events] Error processing event ${event.id}:`, eventError);
        results.push({
          id: event.id,
          name: event.name,
          end_date: event.end_date,
          status: "error",
          message: eventError instanceof Error ? eventError.message : "Unknown error",
          notificationsSent: 0,
        });
        failed++;
      }
    }

    // Insert audit log for auto-complete action (if any events were processed)
    if (completed > 0) {
      await supabase.from("audit_logs").insert({
        action: "AUTO_COMPLETE_EVENTS",
        entity_type: "event",
        entity_id: results[0]?.id || "batch",
        actor_id: isCron ? null : caller?.user.id ?? null,
        metadata: {
          trigger,
          completed_count: completed,
          failed_count: failed,
          event_ids: results.filter(r => r.status === "completed").map(r => r.id),
        },
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        completed,
        failed,
        skipped: 0,
        events: results,
      } as AutoCompleteResult),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("[auto-complete-events] Fatal error:", error);
    
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
        completed: 0,
        failed: 0,
        skipped: 0,
        events: [],
      }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" } 
      }
    );
  }
});
