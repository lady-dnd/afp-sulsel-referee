// @ts-nocheck -- ported from the original project's Deno server functions.
import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { serializeRecordsToCsv } from "@/lib/database-csv";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Tables that can be exported
const EXPORTABLE_TABLES = [
  'profiles',
  'events',
  'event_assignments',
  'event_approvals',
  'honors',
  'evaluations',
  'evaluation_scores',
  'kabupaten_kota',
  'user_roles',
  'pengurus',
  'audit_logs',
] as const;

type ExportableTable = typeof EXPORTABLE_TABLES[number];
const EXPORT_PAGE_SIZE = 1000;
const MAX_EXPORT_ROWS_PER_TABLE = 10000;
const MAX_EXPORT_ROWS_TOTAL = 25000;

export interface ExportOptions {
  tables: ExportableTable[];
  format: 'json' | 'csv';
  startDate: string | null;
  endDate: string | null;
}

export function parseExportOptions(input: Record<string, unknown>): ExportOptions {
  const rawTables = input.tables;
  const requestedTables = rawTables === undefined
    ? [...EXPORTABLE_TABLES]
    : Array.isArray(rawTables)
      ? rawTables
      : typeof rawTables === 'string'
        ? rawTables.split(',')
        : null;

  if (!requestedTables || requestedTables.length === 0 || requestedTables.some(
    (table) => typeof table !== 'string' || !EXPORTABLE_TABLES.includes(table as ExportableTable),
  )) {
    throw new Error('Daftar tabel export tidak valid');
  }

  const format = input.format ?? 'json';
  if (format !== 'json' && format !== 'csv') throw new Error('Format export tidak valid');

  const startDate = input.start_date ?? null;
  const endDate = input.end_date ?? null;
  const isValidDate = (value: unknown): value is string =>
    value === null || (
      typeof value === 'string'
      && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
      && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
    );

  if (!isValidDate(startDate) || !isValidDate(endDate)) throw new Error('Rentang tanggal export tidak valid');
  if (startDate && endDate && startDate > endDate) throw new Error('Tanggal awal melebihi tanggal akhir');

  return {
    tables: [...new Set(requestedTables as ExportableTable[])],
    format,
    startDate,
    endDate,
  };
}

export async function collectPaginatedRows(
  fetchPage: (offset: number, limit: number) => Promise<Record<string, unknown>[]>,
  pageSize = EXPORT_PAGE_SIZE,
  maxRows = MAX_EXPORT_ROWS_PER_TABLE,
): Promise<{ rows: Record<string, unknown>[]; truncated: boolean }> {
  const rows: Record<string, unknown>[] = [];

  while (rows.length < maxRows) {
    const limit = Math.min(pageSize, maxRows - rows.length);
    const page = await fetchPage(rows.length, limit);
    rows.push(...page);
    if (page.length < limit) return { rows, truncated: false };
  }

  const overflow = await fetchPage(rows.length, 1);
  return { rows, truncated: overflow.length > 0 };
}

export const handler = (async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const caller = await resolveCaller(req, supabase);
    if (!caller) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    if (!hasAnyRole(caller, ['admin_provinsi'])) return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

    // Get authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verify user and check admin provinsi role
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      console.error('Auth error:', authError);
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if user is admin_provinsi (only admin_provinsi can export)
    const { data: isAdminProvinsi } = await supabase.rpc('is_admin_provinsi', { _user_id: user.id });
    if (!isAdminProvinsi) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: Admin Provinsi access required' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let requestOptions: Record<string, unknown> = {};
    if (req.headers.get('content-type')?.includes('application/json')) {
      const body: unknown = await req.json();
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return new Response(JSON.stringify({ error: 'Parameter export tidak valid' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      requestOptions = body as Record<string, unknown>;
    } else {
      const url = new URL(req.url);
      requestOptions = Object.fromEntries(url.searchParams);
    }

    let options: ExportOptions;
    try {
      options = parseExportOptions(requestOptions);
    } catch (error) {
      return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Parameter export tidak valid' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { tables, format, startDate, endDate } = options;

    console.log(`Export requested by ${user.id}: tables=${tables.join(',')}, format=${format}, startDate=${startDate}, endDate=${endDate}`);

    const exportData: Record<string, unknown[]> = {};
    const errors: string[] = [];
    let exportedRowCount = 0;

    for (const table of tables) {
      try {
        const remainingRows = MAX_EXPORT_ROWS_TOTAL - exportedRowCount;
        if (remainingRows <= 0) {
          exportData[table] = [];
          errors.push(`${table}: batas total export ${MAX_EXPORT_ROWS_TOTAL} record telah tercapai`);
          continue;
        }
        const result = await collectPaginatedRows(async (offset, limit) => {
          let query = supabase.from(table).select('*');
          if (startDate) query = query.gte('created_at', startDate);
          if (endDate) query = query.lte('created_at', endDate + 'T23:59:59.999Z');
          const { data, error } = await query
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);
          if (error) throw error;
          return data || [];
        }, EXPORT_PAGE_SIZE, Math.min(MAX_EXPORT_ROWS_PER_TABLE, remainingRows));

        exportData[table] = result.rows;
        exportedRowCount += result.rows.length;
        if (result.truncated) {
          errors.push(`${table}: export mencapai batas ${Math.min(MAX_EXPORT_ROWS_PER_TABLE, remainingRows)} record`);
        }
      } catch (err) {
        console.error(`Error processing ${table}:`, err);
        errors.push(`${table}: ${err instanceof Error ? err.message : 'Unknown error'}`);
      }
    }

    // Log the export action to audit_logs
    await supabase.from('audit_logs').insert({
      entity_type: 'database_export',
      entity_id: user.id,
      action: 'EXPORT',
      actor_id: user.id,
      metadata: {
        tables: tables,
        format: format,
        start_date: startDate,
        end_date: endDate,
        record_counts: Object.fromEntries(
          Object.entries(exportData).map(([table, data]) => [table, (data as unknown[]).length])
        ),
      },
    });

    // Prepare response based on format
    if (format === 'csv') {
      // For CSV, we'll return a zip-like structure or multiple files info
      const csvData: Record<string, string> = {};
      for (const [table, data] of Object.entries(exportData)) {
        csvData[table] = serializeRecordsToCsv(data as Record<string, unknown>[]);
      }

      return new Response(
        JSON.stringify({ 
          data: csvData, 
          format: 'csv',
          errors: errors.length > 0 ? errors : undefined,
          partial: errors.length > 0,
          exported_at: new Date().toISOString(),
          exported_by: user.id,
        }),
        { 
          status: 200, 
          headers: { 
            ...corsHeaders, 
            'Content-Type': 'application/json',
          } 
        }
      );
    }

    // Default: JSON format
    return new Response(
      JSON.stringify({ 
        data: exportData, 
        format: 'json',
        errors: errors.length > 0 ? errors : undefined,
        partial: errors.length > 0,
        exported_at: new Date().toISOString(),
        exported_by: user.id,
      }),
      { 
        status: 200, 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json',
        } 
      }
    );

  } catch (err) {
    console.error('Unexpected error:', err);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
