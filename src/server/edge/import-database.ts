// @ts-nocheck -- ported from the original project's Deno server functions.
import { Deno } from "@/server/edge-runtime";
import { createClient } from "@/server/edge-runtime";
import { hasAnyRole, resolveCaller } from "./_shared/authorization.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const IMPORTABLE_TABLES = [
  'profiles',
  'events', 
  'event_assignments',
  'event_approvals',
  'honors',
  'evaluations',
  'evaluation_scores',
  'kabupaten_kota',
  'pengurus',
] as const;

type ImportableTable = typeof IMPORTABLE_TABLES[number];
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_RECORDS = 10000;

type ConflictStrategy = 'skip' | 'update';

interface ValidatedImportTable {
  table: ImportableTable;
  records: Record<string, unknown>[];
  ignoredColumns: string[];
}

interface ValidatedImportPayload {
  data: ValidatedImportTable[];
  format: 'json';
  conflictStrategy: ConflictStrategy;
  dryRun: boolean;
}

const ALLOWED_IMPORT_COLUMNS: Record<ImportableTable, readonly string[]> = {
  profiles: ['id', 'full_name', 'birth_date', 'afk_origin', 'occupation', 'license_level', 'kabupaten_kota_id', 'is_active'],
  events: ['id', 'name', 'date', 'start_date', 'end_date', 'location', 'category', 'description', 'kabupaten_kota_id', 'status'],
  event_assignments: ['id', 'event_id', 'referee_id', 'role', 'status'],
  event_approvals: ['id', 'event_id', 'status', 'notes'],
  honors: ['id', 'event_id', 'referee_id', 'amount', 'notes', 'status'],
  evaluations: ['id', 'event_id', 'referee_id', 'evaluator_id', 'notes', 'status', 'total_score'],
  evaluation_scores: ['id', 'evaluation_id', 'criteria_id', 'score', 'notes'],
  kabupaten_kota: ['id', 'name', 'code', 'provinsi_id'],
  pengurus: ['id', 'user_id', 'jabatan', 'level', 'kabupaten_kota_id', 'provinsi_id', 'is_active'],
};

interface ImportResult {
  table: string;
  success: number;
  failed: number;
  skipped: number;
  errors: string[];
  warnings: string[];
}

function sanitizeRecord(record: Record<string, unknown>, table: ImportableTable): Record<string, unknown> {
  const allowedColumns = ALLOWED_IMPORT_COLUMNS[table];
  const sanitized: Record<string, unknown> = {};
  for (const column of allowedColumns) {
    if (Object.prototype.hasOwnProperty.call(record, column)) {
      sanitized[column] = record[column];
    }
  }
  return sanitized;
}

export function validateImportPayload(input: unknown): ValidatedImportPayload {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Payload import tidak valid');
  const body = input as Record<string, unknown>;
  if (!Array.isArray(body.data) || body.data.length === 0) throw new Error('Data import harus berisi tabel');
  if (body.format !== undefined && body.format !== 'json') throw new Error('Format import tidak didukung');
  if (body.conflictStrategy !== undefined && body.conflictStrategy !== 'skip' && body.conflictStrategy !== 'update') {
    throw new Error('Strategi konflik tidak valid');
  }
  if (body.dryRun !== undefined && typeof body.dryRun !== 'boolean') throw new Error('Mode dry-run tidak valid');

  let totalRecords = 0;
  const data = body.data.map((entry): ValidatedImportTable => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Bentuk data tabel tidak valid');
    const tableEntry = entry as Record<string, unknown>;
    if (typeof tableEntry.table !== 'string' || !IMPORTABLE_TABLES.includes(tableEntry.table as ImportableTable)) {
      throw new Error(`Tabel '${String(tableEntry.table)}' tidak diizinkan untuk import`);
    }
    if (!Array.isArray(tableEntry.records)) throw new Error(`Daftar record tabel ${tableEntry.table} tidak valid`);

    totalRecords += tableEntry.records.length;
    if (totalRecords > MAX_IMPORT_RECORDS) throw new Error(`Import dibatasi hingga ${MAX_IMPORT_RECORDS} record`);

    const table = tableEntry.table as ImportableTable;
    const allowedColumns = ALLOWED_IMPORT_COLUMNS[table];
    const ignoredColumns = new Set<string>();
    const records = tableEntry.records.map((record) => {
      if (!record || typeof record !== 'object' || Array.isArray(record)) {
        throw new Error(`Record pada tabel ${table} harus berupa object`);
      }
      for (const column of Object.keys(record)) {
        if (!allowedColumns.includes(column)) ignoredColumns.add(column);
      }
      const sanitized = sanitizeRecord(record as Record<string, unknown>, table);
      if (Object.keys(sanitized).length === 0) throw new Error(`Record pada tabel ${table} tidak memiliki kolom yang dapat diimport`);
      return sanitized;
    });

    return { table, records, ignoredColumns: [...ignoredColumns].sort() };
  });

  return {
    data,
    format: 'json',
    conflictStrategy: (body.conflictStrategy as ConflictStrategy | undefined) ?? 'skip',
    dryRun: body.dryRun === true,
  };
}

export const handler = (async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (Number(req.headers.get('content-length') ?? 0) > MAX_IMPORT_BYTES) {
    return new Response(JSON.stringify({ error: `Payload import melebihi ${MAX_IMPORT_BYTES} byte` }), {
      status: 413,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Get authorization header
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ code: 401, message: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const token = authHeader.replace("Bearer ", "");
    
    // Create client with user token to verify identity
    const supabaseUser = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const { data: { user }, error: userError } = await supabaseUser.auth.getUser(token);
    
    if (userError || !user) {
      console.error("Auth error:", userError);
      return new Response(
        JSON.stringify({ code: 401, message: "Invalid token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if user is admin_provinsi
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const caller = await resolveCaller(req, supabase);
    if (!caller) {
      return new Response(JSON.stringify({ code: 401, message: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (!hasAnyRole(caller, ["admin_provinsi"])) {
      return new Response(JSON.stringify({ code: 403, message: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    
    const { data: isAdmin, error: roleError } = await supabase.rpc('is_admin_provinsi', { 
      _user_id: user.id 
    });

    if (roleError || !isAdmin) {
      console.error("Role check error:", roleError);
      return new Response(
        JSON.stringify({ code: 403, message: "Hanya Admin Provinsi yang dapat mengimport data" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Parse request body
    if (!req.headers.get("content-type")?.includes("application/json")) {
      return new Response(
        JSON.stringify({ code: 400, message: "Content-Type must be application/json" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_IMPORT_BYTES) {
      return new Response(JSON.stringify({ error: `Payload import melebihi ${MAX_IMPORT_BYTES} byte` }), {
        status: 413,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let payload: ValidatedImportPayload;
    try {
      payload = validateImportPayload(JSON.parse(rawBody) as unknown);
    } catch (error) {
      return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Payload import tidak valid' }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: importData, format, conflictStrategy, dryRun } = payload;

    console.log(`Import request: ${importData.length} tables, format: ${format}, strategy: ${conflictStrategy}, dryRun=${dryRun}`);

    const results: ImportResult[] = [];
    let totalSuccess = 0;
    let totalFailed = 0;

    for (const { table, records, ignoredColumns } of importData) {
      const tableResult: ImportResult = {
        table,
        success: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        warnings: ignoredColumns.length ? [`Kolom diabaikan: ${ignoredColumns.join(', ')}`] : [],
      };

      for (const record of records) {
        if (dryRun) {
          tableResult.success++;
          continue;
        }
        try {
          const sanitizedRecord = record;
          
          if (conflictStrategy === 'update' && sanitizedRecord.id) {
            // Upsert - update if exists, insert if not
            const { error } = await supabase
              .from(table)
              .upsert(sanitizedRecord, { onConflict: 'id' });
            
            if (error) throw error;
            tableResult.success++;
          } else if (conflictStrategy === 'skip' && sanitizedRecord.id) {
            // Check if exists first
            const { data: existing, error: lookupError } = await supabase
              .from(table)
              .select('id')
              .eq('id', sanitizedRecord.id)
              .maybeSingle();
            if (lookupError) throw lookupError;
            
            if (existing) {
              tableResult.skipped++;
            } else {
              const { error } = await supabase
                .from(table)
                .insert(sanitizedRecord);
              
              if (error) throw error;
              tableResult.success++;
            }
          } else {
            // Insert new records (remove id to let DB generate it)
            const recordWithoutId = { ...sanitizedRecord };
            delete recordWithoutId.id;
            
            const { error } = await supabase
              .from(table)
              .insert(recordWithoutId);
            
            if (error) throw error;
            tableResult.success++;
          }
        } catch (err) {
          tableResult.failed++;
          const errorMessage = err instanceof Error ? err.message : String(err);
          if (tableResult.errors.length < 5) {
            tableResult.errors.push(`Record error: ${errorMessage}`);
          }
          console.error(`Import error for ${table}:`, errorMessage);
        }
      }

      totalSuccess += tableResult.success;
      totalFailed += tableResult.failed;
      results.push(tableResult);
    }

    // Log to audit
    if (!dryRun) {
      await supabase.from("audit_logs").insert({
        entity_type: "database_import",
        entity_id: user.id,
        action: "IMPORT",
        actor_id: user.id,
        metadata: {
          tables: importData.map(d => d.table),
          format,
          conflict_strategy: conflictStrategy,
          total_success: totalSuccess,
          total_failed: totalFailed,
        },
      });
    }

    console.log(`Import completed: ${totalSuccess} success, ${totalFailed} failed`);

    return new Response(
      JSON.stringify({
        success: totalFailed === 0,
        partial: totalSuccess > 0 && totalFailed > 0,
        dry_run: dryRun,
        results,
        summary: {
          total_success: totalSuccess,
          total_failed: totalFailed,
          total_skipped: results.reduce((sum, result) => sum + result.skipped, 0),
        },
        imported_at: new Date().toISOString(),
        imported_by: user.email,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Import error:", error);
    return new Response(
      JSON.stringify({ 
        code: 500, 
        message: error instanceof Error ? error.message : "Internal server error" 
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
