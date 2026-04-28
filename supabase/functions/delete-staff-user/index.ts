// Edge function: delete a staff record. Optionally also delete the linked login account.
// Only callable by an admin. Uses the service role key.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!;

    const authHeader = req.headers.get("Authorization") ?? "";
    const callerClient = createClient(SUPABASE_URL, ANON, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
    const { data: isAdminData } = await admin.rpc("is_admin", { _user_id: userData.user.id });
    if (!isAdminData) {
      return new Response(JSON.stringify({ error: "Admin access required" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const staff_id = String(body.staff_id ?? "");
    const delete_login = Boolean(body.delete_login);

    if (!staff_id) {
      return new Response(JSON.stringify({ error: "staff_id is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Look up staff to get linked user_id
    const { data: staff } = await admin.from("staff").select("id, user_id").eq("id", staff_id).maybeSingle();
    if (!staff) {
      return new Response(JSON.stringify({ error: "Staff not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Prevent admin removing themself
    if (staff.user_id === userData.user.id) {
      return new Response(JSON.stringify({ error: "You cannot remove your own staff record." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Detach project assignments so deletion doesn't break projects
    await admin.from("project").update({ staff_id: null }).eq("staff_id", staff_id);

    // Delete the staff record
    const { error: delErr } = await admin.from("staff").delete().eq("id", staff_id);
    if (delErr) {
      return new Response(JSON.stringify({ error: delErr.message }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Optionally delete the auth user + profile
    let login_deleted = false;
    if (delete_login && staff.user_id) {
      // Don't delete if this user is also an admin
      const { data: isUserAdmin } = await admin.rpc("is_admin", { _user_id: staff.user_id });
      if (!isUserAdmin) {
        const { error: authErr } = await admin.auth.admin.deleteUser(staff.user_id);
        if (!authErr) login_deleted = true;
      }
    }

    return new Response(JSON.stringify({ ok: true, login_deleted }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
