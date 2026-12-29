import { useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { invokeServerTask } from "@/lib/server-tasks";
import { RefreshCw, Send, ExternalLink, ShieldCheck } from "lucide-react";

export type OneGateTab = "overview" | "device" | "pairing" | "health" | "messages" | "templates" | "queue" | "logs" | "security" | "api";

const tabLabels: Record<OneGateTab, string> = {
  overview: "Ringkasan",
  device: "Perangkat",
  pairing: "Pasangkan",
  health: "Kesehatan",
  messages: "Pesan",
  templates: "Template",
  queue: "Antrean",
  logs: "Log Kirim",
  security: "Keamanan",
  api: "API",
};

export function OneGateWhatsAppCenter({ activeTab = "overview" }: { activeTab?: OneGateTab }) {
  const [tab, setTab] = useState<OneGateTab>(activeTab);
  const [device, setDevice] = useState<Record<string, unknown> | null>(null);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [queue, setQueue] = useState<Array<Record<string, unknown>>>([]);
  const [templates, setTemplates] = useState<Array<Record<string, unknown>>>([]);
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("https://api.onegate.id/onegate/v1");
  const [apiConfigured, setApiConfigured] = useState(false);
  const [apiEnabled, setApiEnabled] = useState(false);

  const refresh = async () => {
    setBusy(true);
    const health = await invokeServerTask<{ device: Record<string, unknown> | null; history: Array<Record<string, unknown>> }>("get-whatsapp-device-health", { method: "GET" });
    if (health.data) {
      setDevice(health.data.device);
      setHistory(health.data.history);
    }
    const delivery = await invokeServerTask<{ logs: Array<Record<string, unknown>> }>("get-whatsapp-delivery-logs", { method: "GET" });
    if (delivery.data) setLogs(delivery.data.logs);

    const management = await invokeServerTask<{ queue: Array<Record<string, unknown>>; templates: Array<Record<string, unknown>> }>("get-whatsapp-management-data", { method: "GET" });
    if (management.data) {
      setQueue(management.data.queue);
      setTemplates(management.data.templates);
    }

    const apiConfig = await invokeServerTask<{ configured: boolean; api_base_url: string; enabled: boolean }>("get-whatsapp-api-config", { method: "GET" });
    if (apiConfig.data) {
      setApiConfigured(apiConfig.data.configured);
      setApiBaseUrl(apiConfig.data.api_base_url);
      setApiEnabled(apiConfig.data.enabled);
    }
    setBusy(false);
  };

  useEffect(() => { void refresh(); }, []);

  const checkHealth = async () => {
    setBusy(true);
    const result = await invokeServerTask<{ status: string; error_code: string | null }>("check-whatsapp-device", { method: "POST" });
    setNotice(result.error ? result.error.message : `Status perangkat: ${result.data?.status ?? "UNKNOWN"}${result.data?.error_code ? ` (${result.data.error_code})` : ""}`);
    await refresh();
  };

  const processQueue = async () => {
    setBusy(true);
    const result = await invokeServerTask<{ processed: number; sent: number; failed: number }>("process-whatsapp-queue", { method: "POST" });
    setNotice(result.error ? result.error.message : `Antrean diproses: ${result.data?.processed ?? 0}; terkirim ${result.data?.sent ?? 0}; gagal ${result.data?.failed ?? 0}`);
    await refresh();
  };

  const saveApiConfig = async () => {
    setBusy(true);
    const result = await invokeServerTask("upsert-whatsapp-config", {
      method: "POST",
      body: {
        provider: "onegate",
        baseUrl: apiBaseUrl,
        apiBaseUrl,
        secretValue: apiKey.trim() || undefined,
        senderNumber: "",
        enabled: apiEnabled,
      },
    });
    setNotice(result.error ? result.error.message : "Konfigurasi OneGate berhasil disimpan");
    setApiKey("");
    await refresh();
  };

  const testApiConnection = async () => {
    setBusy(true);
    const result = await invokeServerTask("test-whatsapp-config", {
      method: "POST",
      body: {
        provider: "onegate",
        baseUrl: apiBaseUrl,
        secretValue: apiKey.trim() || undefined,
        senderNumber: "",
      },
    });
    setNotice(result.error ? result.error.message : "Koneksi OneGate berhasil diuji");
    await refresh();
  };

  const sendMessage = async () => {
    setBusy(true);
    const result = await invokeServerTask("send-whatsapp-notification", { method: "POST", body: { to: recipient, text: message, notification_type: "system", priority: 20 } });
    setNotice(result.error ? result.error.message : "Pesan dimasukkan ke antrean");
    setBusy(false);
  };

  const status = String(device?.connection_status ?? "UNKNOWN");

  return (
    <AppLayout title="OneGate WhatsApp Management">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">OWMC / {!device ? "Belum dikonfigurasi" : String(device.device_name ?? "Perangkat OneGate")}</p>
            <Badge variant={status === "CONNECTED" ? "default" : "secondary"}>{status}</Badge>
          </div>
          <Button variant="outline" onClick={() => void refresh()} disabled={busy}><RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} />Segarkan</Button>
        </div>

        {notice && <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{notice}</p>}

        <Tabs value={tab} onValueChange={(value) => setTab(value as OneGateTab)}>
          <TabsList className="h-auto w-full flex-wrap justify-start">
            {(Object.keys(tabLabels) as OneGateTab[]).map((item) => <TabsTrigger key={item} value={item}>{tabLabels[item]}</TabsTrigger>)}
          </TabsList>

          <TabsContent value="overview" className="grid gap-4 md:grid-cols-4">
            <Card><CardHeader><CardTitle>Koneksi</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{status}</CardContent></Card>
            <Card><CardHeader><CardTitle>Antrean</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{queue.filter((item) => ["pending", "processing", "failed"].includes(String(item.status))).length}</CardContent></Card>
            <Card><CardHeader><CardTitle>Terkirim</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{logs.filter((item) => item.status === "sent").length}</CardContent></Card>
            <Card><CardHeader><CardTitle>Gagal</CardTitle></CardHeader><CardContent className="text-2xl font-semibold">{logs.filter((item) => item.status === "failed").length}</CardContent></Card>
          </TabsContent>

          <TabsContent value="device">
            <Card><CardHeader><CardTitle>Perangkat Aktif</CardTitle><CardDescription>Arsitektur satu perangkat organisasi.</CardDescription></CardHeader><CardContent className="space-y-3"><p>{device ? JSON.stringify(device, null, 2) : "Belum ada perangkat aktif."}</p><Button onClick={() => void checkHealth()}><RefreshCw className="mr-2 h-4 w-4" />Periksa Koneksi</Button></CardContent></Card>
          </TabsContent>

          <TabsContent value="pairing">
            <Card><CardHeader><CardTitle>Pasangkan Perangkat</CardTitle><CardDescription>Gunakan endpoint pemasangan hanya jika OneGate menyediakan API resmi.</CardDescription></CardHeader><CardContent className="space-y-3"><p>Path resmi saat ini: dashboard OneGate. Hubungkan perangkat di sana lalu verifikasi dengan tombol status.</p><Button variant="outline" asChild><a href="https://www.onegate.id" target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Buka Dashboard OneGate</a></Button><Button onClick={() => void checkHealth()}><ShieldCheck className="mr-2 h-4 w-4" />Verifikasi Koneksi</Button></CardContent></Card>
          </TabsContent>

          <TabsContent value="health">
            <Card><CardHeader><CardTitle>Riwayat Kesehatan</CardTitle></CardHeader><CardContent><div className="space-y-2">{history.map((item) => <div key={String(item.id)} className="grid grid-cols-4 gap-2 border-b py-2 text-sm"><span>{String(item.connection_status)}</span><span>{String(item.latency_ms ?? "-")} ms</span><span>{String(item.error_code ?? "-")}</span><span>{String(item.checked_at)}</span></div>)}</div></CardContent></Card>
          </TabsContent>

          <TabsContent value="messages">
            <Card><CardHeader><CardTitle>Pusat Pesan</CardTitle></CardHeader><CardContent className="space-y-3"><Input value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="6281234567890" /><Textarea value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Tulis pesan administrator" /><Button onClick={() => void sendMessage()} disabled={busy || !recipient.trim() || !message.trim()}><Send className="mr-2 h-4 w-4" />Masukkan ke Antrean</Button></CardContent></Card>
          </TabsContent>

          <TabsContent value="templates">
            <Card><CardHeader><CardTitle>Template Notifikasi</CardTitle></CardHeader><CardContent><div className="space-y-2">{templates.map((item) => <div key={String(item.id)} className="flex items-center justify-between border-b py-2"><div><p className="font-medium">{String(item.template_key)}</p><p className="text-sm text-muted-foreground">{String(item.name)}</p></div><Badge variant={item.is_active ? "default" : "secondary"}>{item.is_active ? "Aktif" : "Nonaktif"}</Badge></div>)}</div></CardContent></Card>
          </TabsContent>

          <TabsContent value="queue">
            <Card><CardHeader><CardTitle>Antrean</CardTitle></CardHeader><CardContent className="space-y-3"><Button onClick={() => void processQueue()}><Send className="mr-2 h-4 w-4" />Proses Antrean</Button><div className="space-y-2">{queue.map((item) => <div key={String(item.id)} className="grid grid-cols-5 gap-2 border-b py-2 text-sm"><span>{String(item.notification_type)}</span><span>{String(item.status)}</span><span>Prioritas {String(item.priority)}</span><span>{String(item.attempts)}/{String(item.max_attempts)}</span><span>{String(item.last_error ?? "-")}</span></div>)}</div></CardContent></Card>
          </TabsContent>

          <TabsContent value="logs">
            <Card><CardHeader><CardTitle>Log Pengiriman</CardTitle></CardHeader><CardContent><div className="space-y-2">{logs.map((item) => <div key={String(item.id)} className="grid grid-cols-4 gap-2 border-b py-2 text-sm"><span>{String(item.recipient_phone_masked ?? "-")}</span><span>{String(item.status)}</span><span>{String(item.error_code ?? "-")}</span><span>{String(item.created_at)}</span></div>)}</div></CardContent></Card>
          </TabsContent>

          <TabsContent value="security"><Card><CardHeader><CardTitle>Keamanan & Audit</CardTitle></CardHeader><CardContent className="text-sm text-muted-foreground">OTP disimpan sebagai HMAC SHA-256. API key tidak ditampilkan dan hanya dibaca dari Supabase Secrets/server. Retensi dan audit dikelola oleh migration.</CardContent></Card></TabsContent>
          <TabsContent value="api"><Card><CardHeader><CardTitle>Konfigurasi API</CardTitle><CardDescription>API key disimpan terenkripsi di server dan tidak ditampilkan kembali.</CardDescription></CardHeader><CardContent className="space-y-4"><Badge variant={apiConfigured ? "default" : "secondary"}>{apiConfigured ? "Credential terkonfigurasi" : "Credential belum terkonfigurasi"}</Badge><div className="space-y-2"><label className="text-sm font-medium" htmlFor="onegate-api-url">API URL</label><Input id="onegate-api-url" value={apiBaseUrl} onChange={(event) => setApiBaseUrl(event.target.value)} placeholder="https://api.onegate.id/onegate/v1" /></div><div className="space-y-2"><label className="text-sm font-medium" htmlFor="onegate-api-key">OneGate API Key</label><Input id="onegate-api-key" type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={apiConfigured ? "Masukkan key baru untuk mengganti" : "Masukkan API key OneGate"} autoComplete="off" /></div><div className="flex flex-wrap gap-2"><Button onClick={() => void saveApiConfig()} disabled={busy || !apiBaseUrl.trim() || (!apiKey.trim() && !apiConfigured)}>Simpan Konfigurasi</Button><Button variant="outline" onClick={() => void testApiConnection()} disabled={busy || !apiBaseUrl.trim() || (!apiKey.trim() && !apiConfigured)}>Uji Koneksi</Button></div><p className="text-sm text-muted-foreground">Wajib di Supabase: <code>OTP_HASH_SECRET</code>. Endpoint resmi menggunakan header <code>X-API-Key</code>.</p></CardContent></Card></TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
