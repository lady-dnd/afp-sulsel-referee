import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";
import { hasOperationalHistory, removeRegistrationDocuments } from "./_shared/account-cleanup";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface DeleteUserRequest {
  user_id?: string;
  registration_rejection?: boolean;
}

export const handler = (async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const caller = await resolveCaller(req, supabaseAdmin);
    if (!caller) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (!hasAnyRole(caller, ["admin_provinsi", "super_admin"])) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    // Verify requesting user is admin_provinsi
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: { user: requestingUser }, error: authError } = await supabaseAdmin.auth.getUser(token);

    if (authError || !requestingUser) {
      return new Response(
        JSON.stringify({ error: "Invalid token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if requesting user is admin_provinsi or super_admin
    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", requestingUser.id)
      .in("role", ["admin_provinsi", "super_admin"])
      .limit(1)
      .maybeSingle();

    if (!roleData) {
      return new Response(
        JSON.stringify({ error: "Only admin_provinsi or super_admin can delete users" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { user_id, registration_rejection } = await req.json() as DeleteUserRequest;

    if (!user_id) {
      return new Response(
        JSON.stringify({ error: "user_id is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Prevent self-deletion
    if (user_id === requestingUser.id) {
      return new Response(
        JSON.stringify({ error: "Cannot delete your own account" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (registration_rejection) {
      const { data: rejectedProfile } = await supabaseAdmin
        .from("profiles")
        .select("registration_status")
        .eq("id", user_id)
        .maybeSingle();
      if (rejectedProfile?.registration_status !== "rejected") {
        return new Response(
          JSON.stringify({ error: "Target account is not rejected" }),
          { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Check if target user is also admin_provinsi (prevent deleting another privileged account)
    const { data: targetRoleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user_id)
      .in("role", ["admin_provinsi", "super_admin"])
      .limit(1)
      .maybeSingle();

    if (targetRoleData) {
      return new Response(
        JSON.stringify({ error: "Cannot delete another privileged account" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (await hasOperationalHistory(supabaseAdmin, user_id)) {
      return new Response(
        JSON.stringify({ error: "Cannot delete an account with operational history" }),
        { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get user info for logging before deletion
    const { data: targetProfile } = await supabaseAdmin
      .from("profiles")
      .select("full_name, kabupaten_kota_id")
      .eq("id", user_id)
      .maybeSingle();

    // Log the deletion action to audit_logs before deleting
    await supabaseAdmin
      .from("audit_logs")
      .insert({
        action: "USER_DELETED",
        entity_type: "profiles",
        entity_id: user_id,
        actor_id: requestingUser.id,
        old_data: targetProfile ? { full_name: targetProfile.full_name, kabupaten_kota_id: targetProfile.kabupaten_kota_id } : null,
        metadata: {
        deleted_by: requestingUser.id,
        registration_rejection: Boolean(registration_rejection),
      }
      });

    await removeRegistrationDocuments(supabaseAdmin, user_id);

    // Delete user using admin API
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(user_id);

    if (deleteError) {
      console.error("Error deleting user:", deleteError);
      return new Response(
        JSON.stringify({ error: deleteError.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`User ${user_id} deleted successfully by ${requestingUser.id}`);

    return new Response(
      JSON.stringify({ success: true, registration_rejection: Boolean(registration_rejection) }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Unexpected error:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
