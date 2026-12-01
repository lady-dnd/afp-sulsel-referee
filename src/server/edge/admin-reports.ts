import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ReportPayload {
  type: "referee_activity" | "event_summary" | "financial_summary";
  startDate?: string;
  endDate?: string;
  regionId?: string;
}

interface ReportResponse {
  data: unknown;
  type: string;
}

export const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const caller = await resolveCaller(req, supabase);
    if (!caller) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!hasAnyRole(caller, ['admin_provinsi', 'admin_kab_kota'])) {
      return new Response(
        JSON.stringify({ error: 'Forbidden' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const url = new URL(req.url);
    const reportType = url.searchParams.get('type') || 'summary';
    const kabupatenKotaId = url.searchParams.get('kabupaten_kota_id') || null;
    const startDate = url.searchParams.get('start_date') || null;
    const endDate = url.searchParams.get('end_date') || null;

    if (caller.roles.includes('admin_kab_kota') && kabupatenKotaId !== caller.kabupatenKotaId) {
      return new Response(
        JSON.stringify({ error: 'Forbidden' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Fetching report: ${reportType}, filters:`, { kabupatenKotaId, startDate, endDate });

    let data: unknown;
    let error: { message: string } | null;

    switch (reportType) {
      case 'summary':
        ({ data, error } = await supabase.rpc('get_admin_dashboard_summary', {
          _kabupaten_kota_id: kabupatenKotaId,
          _start_date: startDate,
          _end_date: endDate,
        }));
        break;

      case 'income':
        ({ data, error } = await supabase.rpc('get_referee_income_summary', {
          _kabupaten_kota_id: kabupatenKotaId,
          _start_date: startDate,
          _end_date: endDate,
        }));
        break;

      case 'events':
        ({ data, error } = await supabase.rpc('get_referee_event_count', {
          _kabupaten_kota_id: kabupatenKotaId,
          _start_date: startDate,
          _end_date: endDate,
        }));
        break;

      default:
        return new Response(
          JSON.stringify({ error: 'Invalid report type. Use: summary, income, or events' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    if (error) {
      console.error('Database error:', error);
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Report ${reportType} fetched successfully, rows:`, Array.isArray(data) ? data.length : 1);

    const reportResponse: ReportResponse = { data, type: reportType };
    return new Response(
      JSON.stringify(reportResponse),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err) {
    console.error('Unexpected error:', err);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
