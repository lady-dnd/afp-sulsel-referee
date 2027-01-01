import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface UpdateEmailRequest {
  user_id: string;
  new_email: string;
}

export const handler = (async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const caller = await resolveCaller(req, supabaseAdmin);
    if (!caller) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (!hasAnyRole(caller, ["admin_provinsi", "admin_kab_kota"])) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const requestingUser = caller.user;

    const { user_id, new_email }: UpdateEmailRequest = await req.json();

    if (!user_id || !new_email) {
      return new Response(
        JSON.stringify({ error: "user_id dan new_email harus diisi" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(new_email)) {
      return new Response(
        JSON.stringify({ error: "Format email tidak valid" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const isRegionalOnlyAdmin = caller.roles.includes("admin_kab_kota")
      && !caller.roles.includes("admin_provinsi")
      && !caller.roles.includes("super_admin");
    if (isRegionalOnlyAdmin) {
      const [
        { data: targetProfile, error: targetProfileError },
        { data: targetRoles, error: targetRolesError },
      ] = await Promise.all([
        supabaseAdmin.from("profiles")
          .select("kabupaten_kota_id")
          .eq("id", user_id)
          .maybeSingle(),
        supabaseAdmin.from("user_roles")
          .select("role")
          .eq("user_id", user_id),
      ]);
      const hasPrivilegedRole = (targetRoles ?? []).some(
        (roleRow) => roleRow.role === "admin_provinsi" || roleRow.role === "super_admin",
      );
      if (
        targetProfileError ||
        targetRolesError ||
        !targetProfile ||
        !caller.kabupatenKotaId ||
        targetProfile.kabupaten_kota_id !== caller.kabupatenKotaId ||
        hasPrivilegedRole
      ) {
        return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    // Get old email for audit log
    const { data: oldUserData } = await supabaseAdmin.auth.admin.getUserById(user_id);
    const oldEmail = oldUserData?.user?.email;

    // Check if email already exists
    const { data: existingUser } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", new_email)
      .neq("id", user_id)
      .maybeSingle();

    if (existingUser) {
      return new Response(
        JSON.stringify({ error: "Email sudah digunakan oleh user lain" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update email in auth.users
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
      user_id,
      { email: new_email, email_confirm: true }
    );

    if (updateError) {
      return new Response(
        JSON.stringify({ error: updateError.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Audit log
    await supabaseAdmin.from("audit_logs").insert({
      action: "USER_EMAIL_UPDATED",
      entity_type: "profiles",
      entity_id: user_id,
      actor_id: requestingUser.id,
      old_data: { email: oldEmail },
      new_data: { email: new_email },
    });

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error updating user email:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
