import { useEffect, useMemo, useState } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { invokeServerTask } from "@/lib/server-tasks";
import { Loader2, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";

interface ChecklistItem { id: string; title: string; description: string; priority: "high" | "medium" | "low" }
interface ChecklistPillar { id: string; name: string; items: ChecklistItem[] }
interface ChecklistData { summary: string; pillars: ChecklistPillar[] }

const fallbackChecklist: ChecklistData = {
  summary: "Checklist dasar kesiapan operasional futsal AFP Sulsel.",
  pillars: [
    { id: "administrasi", name: "Administrasi & Regulasi", items: [{ id: "adm-1", title: "Dokumen turnamen", description: "Pastikan regulasi, jadwal, dan daftar peserta telah disahkan.", priority: "high" }] },
    { id: "lapangan", name: "Kelayakan Lapangan & Venue", items: [{ id: "lap-1", title: "Inspeksi lapangan", description: "Periksa permukaan, markah, gawang, pencahayaan, dan akses pemain.", priority: "high" }] },
    { id: "perangkat", name: "Perangkat Pertandingan & Wasit", items: [{ id: "was-1", title: "Konfirmasi perangkat", description: "Pastikan wasit, pencatat waktu, dan peralatan pertandingan tersedia.", priority: "high" }] },
    { id: "medis", name: "Medis & Keselamatan", items: [{ id: "med-1", title: "Siapkan tim medis", description: "Sediakan kotak P3K, akses ambulans, dan petugas respons darurat.", priority: "high" }] },
    { id: "keamanan_logistik", name: "Keamanan & Logistik", items: [{ id: "log-1", title: "Kontrol keamanan", description: "Susun petugas pintu, pembatas penonton, transportasi, dan transportasi tim.", priority: "medium" }] },
  ],
};

interface Props {
  event: {
    id: string;
    name: string;
    category?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    location?: string | null;
  };
}

export function OperationalChecklistTab({ event }: Props) {
  const storageKey = `operational-checklist:${event.id}`;
  const [data, setData] = useState<ChecklistData>(fallbackChecklist);
  const [readyItems, setReadyItems] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState({
    category: event.category || "Umum/Pelajar",
    teamCountEstimate: "16",
    startDate: event.start_date || "",
    endDate: event.end_date || "",
    venueName: event.location || "",
    venueType: "indoor" as "indoor" | "semi-indoor" | "outdoor",
    notes: "",
  });

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null") as { data?: ChecklistData; readyItems?: Record<string, boolean> } | null;
      if (saved?.data?.pillars) setData(saved.data);
      if (saved?.readyItems) setReadyItems(saved.readyItems);
    } catch {
      localStorage.removeItem(storageKey);
    }
  }, [storageKey]);

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify({ data, readyItems }));
  }, [storageKey, data, readyItems]);

  const allItems = useMemo(() => data.pillars.flatMap((pillar) => pillar.items), [data]);
  const readyCount = allItems.filter((item) => readyItems[item.id]).length;
  const progress = allItems.length ? Math.round((readyCount / allItems.length) * 100) : 0;

  const generateChecklist = async () => {
    setLoading(true);
    const { data: responseData, error } = await invokeServerTask<{ success: boolean; data: ChecklistData }>("generate-operational-checklist", {
      body: {
        eventId: event.id,
        category: form.category,
        teamCountEstimate: Number(form.teamCountEstimate) || 16,
        startDate: form.startDate,
        endDate: form.endDate,
        venueName: form.venueName,
        venueType: form.venueType,
        notes: form.notes,
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (responseData?.data?.pillars?.length === 5) {
      setData(responseData.data);
      setReadyItems({});
      setDialogOpen(false);
      toast.success("Checklist kesiapan operasional berhasil disusun");
    } else {
      toast.error("Respons AI tidak memiliki struktur checklist yang lengkap");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">Kesiapan Operasional</p>
              <p className="text-sm text-muted-foreground">{readyCount} dari {allItems.length} item siap</p>
            </div>
            <div className="flex gap-2">
              <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm"><RefreshCw className="mr-2 h-4 w-4" />Susun Ulang Checklist AI</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Parameter Checklist Turnamen</DialogTitle></DialogHeader>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2"><Label>Kategori/Level</Label><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
                    <div className="space-y-2"><Label>Estimasi Jumlah Tim</Label><Input type="number" min="1" value={form.teamCountEstimate} onChange={(e) => setForm({ ...form, teamCountEstimate: e.target.value })} /></div>
                    <div className="space-y-2"><Label>Tanggal Mulai</Label><DateInput value={form.startDate} onChange={(startDate) => setForm({ ...form, startDate })} /></div>
                    <div className="space-y-2"><Label>Tanggal Selesai</Label><DateInput value={form.endDate} onChange={(endDate) => setForm({ ...form, endDate })} /></div>
                    <div className="space-y-2 sm:col-span-2"><Label>Venue/Lapangan</Label><Input value={form.venueName} onChange={(e) => setForm({ ...form, venueName: e.target.value })} /></div>
                    <div className="space-y-2 sm:col-span-2"><Label>Catatan Khusus</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
                  </div>
                  <DialogFooter><Button onClick={() => void generateChecklist()} disabled={loading}>{loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Susun Checklist</Button></DialogFooter>
                </DialogContent>
              </Dialog>
              <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Cetak Checklist</Button>
            </div>
          </div>
          <Progress value={progress} />
          <p className="text-sm font-medium">{progress}% siap</p>
          <p className="text-sm text-muted-foreground">{data.summary}</p>
        </CardContent>
      </Card>

      <Accordion type="multiple" className="space-y-2">
        {data.pillars.map((pillar) => (
          <AccordionItem key={pillar.id} value={pillar.id} className="border rounded-md px-4">
            <AccordionTrigger className="hover:no-underline">{pillar.name}</AccordionTrigger>
            <AccordionContent className="space-y-3 pb-4">
              {pillar.items.map((item) => (
                <label key={item.id} className="flex items-start gap-3 rounded-md border p-3">
                  <Checkbox checked={Boolean(readyItems[item.id])} onCheckedChange={(checked) => setReadyItems((current) => ({ ...current, [item.id]: checked === true }))} />
                  <span><span className="block font-medium">{item.title}</span><span className="block text-sm text-muted-foreground">{item.description}</span></span>
                </label>
              ))}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
}
