import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { invokeServerTask } from "@/lib/server-tasks";

export interface DatabaseBackupSettings {
  enabled: boolean;
  format: "json" | "csv";
  retention_count: number;
  retention_days: number;
  google_drive_enabled: boolean;
  google_drive_folder_id: string | null;
  schedule_reference: string | null;
}

export interface DatabaseBackupRun {
  id: string;
  backup_type: "manual" | "automatic";
  format: "json" | "csv";
  status: "pending" | "running" | "completed" | "failed" | "deleted";
  file_name: string | null;
  storage_path: string | null;
  file_size_bytes: number | null;
  table_count: number;
  row_count: number;
  checksum_sha256: string | null;
  google_drive_file_id: string | null;
  google_drive_file_url: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

async function serverAction<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const session = await supabase.auth.getSession();
  const accessToken = session.data.session?.access_token;
  if (!accessToken) throw new Error("Sesi tidak valid");
  const result = await invokeServerTask<T>("backup-database", {
    body: { action, ...body },
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

export function useDatabaseBackup() {
  const [settings, setSettings] = useState<DatabaseBackupSettings | null>(null);
  const [runs, setRuns] = useState<DatabaseBackupRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [settingsResult, runsResult] = await Promise.all([
        serverAction<{ success: boolean; settings: DatabaseBackupSettings }>("settings"),
        serverAction<{ success: boolean; runs: DatabaseBackupRun[] }>("list"),
      ]);
      setSettings(settingsResult.settings);
      setRuns(runsResult.runs);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat backup");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const updateSettings = async (next: Partial<DatabaseBackupSettings>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await serverAction<{ success: boolean; settings: DatabaseBackupSettings }>("update-settings", next);
      setSettings(result.settings);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menyimpan pengaturan");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const runNow = async (format?: "json" | "csv") => {
    setBusy(true);
    setError(null);
    try {
      await serverAction<{ success: boolean }>("run", format ? { format } : {});
      await refresh();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menjalankan backup");
      await refresh();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const download = async (runId: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await serverAction<{ success: boolean; url: string; fileName: string }>("download", { run_id: runId });
      const anchor = document.createElement("a");
      anchor.href = result.url;
      anchor.download = result.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengunduh backup");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const sendToDrive = async (runId: string) => {
    setBusy(true);
    setError(null);
    try {
      await serverAction<{ success: boolean }>("drive-upload", { run_id: runId });
      await refresh();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengirim ke Google Drive");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const removeRun = async (runId: string) => {
    setBusy(true);
    setError(null);
    try {
      await serverAction<{ success: boolean }>("delete", { run_id: runId });
      await refresh();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menghapus backup");
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { settings, runs, loading, busy, error, refresh, updateSettings, runNow, download, sendToDrive, removeRun };
}
