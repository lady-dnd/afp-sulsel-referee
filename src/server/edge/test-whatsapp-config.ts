import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";
import { decryptWhatsappSecret, requireWhatsappEncryptionKey } from "./_shared/whatsapp-crypto.ts";
import { internalWhatsappErrorResponse } from "./_shared/whatsapp-errors.ts";
import { validateOneGateBaseUrl } from "./_shared/whatsapp-template-delivery.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface TestWhatsappConfigRequest {
  provider?: string;
  baseUrl?: string;
  secretValue?: string;
  senderNumber?: string;
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error("Missing Supabase service configuration");
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const caller = await resolveCaller(req, supabase);
    if (!caller) {
      return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (!hasAnyRole(caller, ["admin_provinsi"])) {
      return new Response(JSON.stringify({ success: false, error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const body: TestWhatsappConfigRequest = await req.json();
    const provider = body.provider || "meta";
    const apiBaseUrl = body.baseUrl?.trim() || Deno.env.get("ONEGATE_API_BASE_URL")?.trim() || "";
    const senderNumber = body.senderNumber?.trim() || "";
    let apiKey = body.secretValue?.trim()
      || Deno.env.get("ONEGATE_API_KEY")?.trim()
      || Deno.env.get("ONEGAET_API_KEY")?.trim()
      || Deno.env.get("ONEGATE_DEVICE_KEY")?.trim()
      || "";

    if (!apiKey) {
      const { data: storedSettings, error: settingsError } = await supabase
        .from("private_whatsapp_settings")
        .select("api_key_ciphertext, api_base_url, sender_number, provider")
        .limit(1)
        .maybeSingle();

      if (settingsError) {
        throw settingsError;
      }
      if (!storedSettings) {
        return new Response(JSON.stringify({ success: false, error: "WhatsApp configuration is not set" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      requireWhatsappEncryptionKey(Deno.env.get("WHATSAPP_ENCRYPTION_KEY"));
      apiKey = await decryptWhatsappSecret(
        storedSettings.api_key_ciphertext ?? "",
        Deno.env.get("WHATSAPP_ENCRYPTION_KEY"),
      );
    }

    if (!apiKey) {
      return new Response(JSON.stringify({ success: false, error: "WhatsApp API key is not configured" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (provider !== "onegate" && (!apiBaseUrl || !senderNumber)) {
      return new Response(JSON.stringify({ success: false, error: "WhatsApp provider configuration is incomplete" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const sanitizedProvider = provider || "configured-provider";

    if (sanitizedProvider !== "onegate") {
      return new Response(JSON.stringify({ success: false, error: "This connection test currently supports the OneGate provider only" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const validated = validateOneGateBaseUrl(apiBaseUrl || Deno.env.get("ONEGATE_API_BASE_URL")?.trim());
    if (!validated.ok) {
      return new Response(JSON.stringify({ success: false, error: "ONEGATE_API_BASE_URL is invalid" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const origin = `${validated.url.protocol}//${validated.url.host}`;
    const endpoints = [
      `${origin}/onegate/v1/device/status`,
      `${origin}/onegate/v1/me`,
    ];
    let statusResponse: Response | null = null;
    let statusBody: unknown = null;

    for (const endpoint of endpoints) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 45_000);
      try {
        const response = await fetch(endpoint, {
          method: "GET",
          headers: { "X-API-Key": apiKey },
          signal: controller.signal,
        });
        statusResponse = response;
        statusBody = await response.json().catch(() => null);
        if (response.ok) break;
        if (response.status === 401 || response.status === 403) break;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return new Response(JSON.stringify({ success: false, error: "WHATSAPP_GATEWAY_TIMEOUT" }), { status: 504, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    }

    if (!statusResponse?.ok) {
      const errorCode = statusResponse?.status === 401 || statusResponse?.status === 403
        ? "WHATSAPP_AUTH_FAILED"
        : "WHATSAPP_DEVICE_OFFLINE";
      await supabase.from("audit_logs").insert({
        action: "WHATSAPP_CONNECTION_TESTED",
        entity_type: "whatsapp_settings",
        actor_id: caller.user.id,
        metadata: { provider: sanitizedProvider, success: false, errorCode, status: statusResponse?.status ?? null },
      });
      return new Response(JSON.stringify({ success: false, provider: sanitizedProvider, error: errorCode, status: statusBody }), { status: statusResponse?.status === 401 || statusResponse?.status === 403 ? 401 : 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const response = {
      success: true,
      provider: sanitizedProvider,
      message: "Connection successful",
      status: statusBody,
    };

    await supabase.from("audit_logs").insert({
      action: "WHATSAPP_CONNECTION_TESTED",
      entity_type: "whatsapp_settings",
      actor_id: caller.user.id,
      metadata: { provider: sanitizedProvider, success: true },
    });

    return new Response(JSON.stringify(response), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch {
    return internalWhatsappErrorResponse(corsHeaders);
  }
};
export { handler };