import { invokeServerTask } from "@/lib/server-tasks";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { EXPORTABLE_TABLES, ExportableTable } from "./useExportDatabase";
import { parseRecordsFromCsv } from "@/lib/database-csv";

export type ConflictStrategy = 'skip' | 'update';

interface ImportResult {
  table: string;
  success: number;
  failed: number;
  skipped: number;
  errors: string[];
  warnings: string[];
}

interface ImportResponse {
  success: boolean;
  partial: boolean;
  dry_run: boolean;
  results: ImportResult[];
  summary: {
    total_success: number;
    total_failed: number;
    total_skipped: number;
  };
  imported_at: string;
  imported_by: string;
}

// Tables that can be imported (exclude audit_logs as it's read-only)
export const IMPORTABLE_TABLES = EXPORTABLE_TABLES.filter(t => t.id !== 'audit_logs');

export function useImportDatabase() {
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<string>("");

  const parseFile = async (file: File): Promise<{ table: string; records: Record<string, unknown>[] }[] | null> => {
    const content = await file.text();
    const fileName = file.name.toLowerCase();

    try {
      if (fileName.endsWith('.json')) {
        const jsonData = JSON.parse(content);
        
        // Handle export format (object with table names as keys)
        if (typeof jsonData === 'object' && !Array.isArray(jsonData)) {
          return Object.entries(jsonData).map(([table, records]) => ({
            table,
            records: Array.isArray(records) ? records as Record<string, unknown>[] : [],
          }));
        }
        
        toast.error("Format JSON tidak valid. Gunakan file hasil export.");
        return null;
      } else if (fileName.endsWith('.csv')) {
        // Extract table name from filename (e.g., "ffss-export-2026-01-05-profiles.csv")
        const tableMatch = fileName.match(/-([a-z_]+)\.csv$/);
        const tableName = tableMatch ? tableMatch[1] : null;
        
        if (!tableName) {
          toast.error("Nama file CSV tidak valid. Gunakan file hasil export.");
          return null;
        }
        
        const records = parseRecordsFromCsv(content);
        return [{ table: tableName, records }];
      }
      
      toast.error("Format file tidak didukung. Gunakan JSON atau CSV.");
      return null;
    } catch (error) {
      console.error("Parse error:", error);
      toast.error("Gagal membaca file: " + (error instanceof Error ? error.message : "Unknown error"));
      return null;
    }
  };

  const importDatabase = async ({
    files,
    conflictStrategy,
    dryRun = false,
  }: {
    files: File[];
    conflictStrategy: ConflictStrategy;
      dryRun?: boolean;
  }): Promise<ImportResponse | null> => {
    setIsImporting(true);
    setProgress("Membaca file...");

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Sesi tidak valid. Silakan login ulang.");
        return null;
      }

      // Parse all files
      const allData: { table: string; records: Record<string, unknown>[] }[] = [];
      
      for (const file of files) {
        setProgress(`Membaca ${file.name}...`);
        const parsed = await parseFile(file);
        if (parsed) {
          allData.push(...parsed);
        }
      }

      if (allData.length === 0) {
        toast.error("Tidak ada data valid untuk diimport.");
        return null;
      }

      // Filter out tables that shouldn't be imported
      const validTableIds = IMPORTABLE_TABLES.map(t => t.id);
      const filteredData = allData.filter(d => validTableIds.includes(d.table as typeof validTableIds[number]));
      
      if (filteredData.length === 0) {
        toast.error("Tidak ada tabel valid untuk diimport.");
        return null;
      }

      const totalRecords = filteredData.reduce((sum, d) => sum + d.records.length, 0);
      setProgress(`Mengimport ${totalRecords} record ke ${filteredData.length} tabel...`);

      const response = await invokeServerTask('import-database', {
        body: {
          data: filteredData,
          format: 'json',
          conflictStrategy,
          dryRun,
        },
      });

      if (response.error) {
        throw new Error(response.error.message);
      }

      const result = response.data as ImportResponse;

      if (result.dry_run) {
        toast.success(`Validasi selesai: ${result.summary.total_success} record lolos pemeriksaan struktur; tidak ada data disimpan.`);
      } else if (result.partial) {
        toast.warning(`Import parsial: ${result.summary.total_success} berhasil, ${result.summary.total_failed} gagal`);
      } else if (result.summary.total_failed > 0) {
        toast.warning(`Import selesai: ${result.summary.total_success} berhasil, ${result.summary.total_failed} gagal`);
      } else {
        toast.success(`Import berhasil! ${result.summary.total_success} record diimport.`);
      }

      setProgress("Import selesai!");
      return result;

    } catch (error) {
      console.error('Import error:', error);
      toast.error("Gagal import database: " + (error instanceof Error ? error.message : "Unknown error"));
      return null;
    } finally {
      setIsImporting(false);
      setProgress("");
    }
  };

  return {
    importDatabase,
    parseFile,
    isImporting,
    progress,
  };
}
