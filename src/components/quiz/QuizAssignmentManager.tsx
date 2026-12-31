import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateTimeInput } from "@/components/ui/date-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useQuizPackages } from "@/hooks/useQuizPackages";
import { useQuizAssignments, useCreateQuizAssignment, useQuizAssignmentStatus } from "@/hooks/useQuizAssignments";
import { useReferees } from "@/hooks/useReferees";
import { useKabupatenKotaList } from "@/hooks/useOrganization";

const emptyForm = {
  packageId: "", code: "", title: "", instructions: "", startAt: "", deadlineAt: "",
  durationMinutes: "60", maxAttempts: "1", passingScore: "80",
  scope: "all" as "all"|"afk"|"license_level"|"category"|"individual",
  refereeIds: [] as string[], afkIds: [] as string[], licenseLevels: [] as string[], categories: [] as string[],
};

export function QuizAssignmentManager() {
  const packages = useQuizPackages();
  const assignments = useQuizAssignments();
  const createAssignment = useCreateQuizAssignment();
  const setStatus = useQuizAssignmentStatus();
  const referees = useReferees({ isActive: true, pageSize: 500 });
  const regions = useKabupatenKotaList();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const save = async () => {
    if (!form.packageId || !form.code.trim() || !form.title.trim()) {
      toast.error("Paket, kode, dan judul penugasan wajib diisi");
      return;
    }
    if (form.scope === "individual" && form.refereeIds.length === 0) {
      toast.error("Pilih minimal satu wasit");
      return;
    }
    if (form.scope === "afk" && form.afkIds.length === 0) {
      toast.error("Pilih minimal satu AFK");
      return;
    }
    if (form.scope === "license_level" && form.licenseLevels.length === 0) {
      toast.error("Pilih minimal satu level lisensi");
      return;
    }
    if (form.scope === "category" && form.categories.length === 0) {
      toast.error("Pilih minimal satu kategori lisensi");
      return;
    }
    if (form.startAt && form.deadlineAt && new Date(form.deadlineAt) <= new Date(form.startAt)) {
      toast.error("Deadline harus setelah waktu mulai");
      return;
    }
    if (form.deadlineAt && new Date(form.deadlineAt) <= new Date()) {
      toast.error("Deadline harus berada di masa depan");
      return;
    }
    try {
      await createAssignment.mutateAsync({
        packageId: form.packageId,
        code: form.code.trim(),
        title: form.title.trim(),
        instructions: form.instructions.trim(),
        startAt: form.startAt ? new Date(form.startAt).toISOString() : null,
        deadlineAt: form.deadlineAt ? new Date(form.deadlineAt).toISOString() : null,
        durationMinutes: form.durationMinutes ? Number(form.durationMinutes) : null,
        maxAttempts: form.maxAttempts ? Number(form.maxAttempts) : null,
        passingScore: form.passingScore ? Number(form.passingScore) : null,
        scope: form.scope,
        refereeIds: form.refereeIds,
        afkIds: form.afkIds,
        licenseLevels: form.licenseLevels,
        categories: form.categories,
      });
      toast.success("Penugasan kuis dibuat");
      setOpen(false);
      setForm(emptyForm);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal membuat penugasan");
    }
  };

  const toggle = (values: string[], value: string) => values.includes(value) ? values.filter((item) => item!==value) : [...values,value];

  const rows = assignments.data || [];

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3"><div><h1 className="text-2xl font-bold">Penugasan Kuis</h1><p className="text-sm text-muted-foreground">Tugaskan paket kuis kepada wasit berdasarkan scope yang dipilih.</p></div><Button onClick={()=>setOpen(true)}><Plus className="mr-2 h-4 w-4"/>Penugasan Baru</Button></div>

      <Card><CardHeader><CardTitle className="text-base">Daftar Penugasan</CardTitle></CardHeader><CardContent>
        {assignments.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Memuat penugasan...</p> : rows.length ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Judul</TableHead><TableHead>Paket</TableHead><TableHead>Periode</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader><TableBody>{rows.map((assignment:any)=><TableRow key={assignment.id}><TableCell className="font-medium">{assignment.code}</TableCell><TableCell>{assignment.title}</TableCell><TableCell>{assignment.package?.title||assignment.package_id}</TableCell><TableCell><p className="text-xs">Mulai: {assignment.start_at?new Date(assignment.start_at).toLocaleString("id-ID"):"Segera"}</p><p className="text-xs text-muted-foreground">Deadline: {assignment.deadline_at?new Date(assignment.deadline_at).toLocaleString("id-ID"):"Tanpa batas"}</p></TableCell><TableCell><Badge variant="outline">{assignment.status}</Badge></TableCell><TableCell><div className="flex justify-end gap-2">{assignment.status!=="available"&&<Button size="sm" variant="outline" onClick={()=>void setStatus.mutateAsync({assignmentId:assignment.id,status:"available"}).then(()=>toast.success("Penugasan tersedia")).catch((error)=>toast.error(error.message))}>Aktifkan</Button>}<Button size="sm" variant="outline" onClick={()=>void setStatus.mutateAsync({assignmentId:assignment.id,status:"expired"}).then(()=>toast.success("Penugasan kedaluwarsa")).catch((error)=>toast.error(error.message))}>Expire</Button></div></TableCell></TableRow>)}</TableBody></Table></div> : <p className="py-8 text-center text-sm text-muted-foreground">Belum ada penugasan kuis.</p>}
      </CardContent></Card>

      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl"><DialogHeader><DialogTitle>Buat Penugasan Kuis</DialogTitle></DialogHeader><div className="grid gap-3 md:grid-cols-2"><select className="h-10 rounded-md border bg-background px-3 text-sm" value={form.packageId} onChange={(event)=>setForm({...form,packageId:event.target.value})}><option value="">Pilih paket published</option>{(packages.data||[]).filter((item:any)=>item.publication_status=== "published").map((item:any)=><option key={item.id} value={item.id}>{item.code} · {item.title}</option>)}</select><Input placeholder="Kode penugasan" value={form.code} onChange={(event)=>setForm({...form,code:event.target.value})}/><Input placeholder="Judul penugasan" value={form.title} onChange={(event)=>setForm({...form,title:event.target.value})}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={form.scope} onChange={(event)=>setForm({...form,scope:event.target.value as typeof form.scope})}><option value="all">Semua wasit</option><option value="afk">Selected AFK</option><option value="license_level">Level lisensi</option><option value="category">Kategori lisensi</option><option value="individual">Wasit individual</option></select><DateTimeInput value={form.startAt} onChange={(value)=>setForm({...form,startAt:value})}/><DateTimeInput value={form.deadlineAt} onChange={(value)=>setForm({...form,deadlineAt:value})}/><Input type="number" min="1" placeholder="Durasi menit" value={form.durationMinutes} onChange={(event)=>setForm({...form,durationMinutes:event.target.value})}/><Input type="number" min="1" placeholder="Maks percobaan" value={form.maxAttempts} onChange={(event)=>setForm({...form,maxAttempts:event.target.value})}/><Input type="number" min="0" max="100" placeholder="Nilai lulus" value={form.passingScore} onChange={(event)=>setForm({...form,passingScore:event.target.value})}/><Textarea className="md:col-span-2" placeholder="Instruksi penugasan" value={form.instructions} onChange={(event)=>setForm({...form,instructions:event.target.value})}/>

        {form.scope=== "afk"&&<div className="md:col-span-2 space-y-2"><p className="text-sm font-medium">Pilih AFK</p><div className="max-h-44 overflow-y-auto rounded-md border p-2">{(regions.data||[]).map((region:any)=><label key={region.id} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={form.afkIds.includes(region.id)} onChange={()=>setForm({...form,afkIds:toggle(form.afkIds,region.id)})}/>{region.name}</label>)}</div></div>}
        {form.scope=== "license_level"&&<div className="md:col-span-2 space-y-2"><p className="text-sm font-medium">Pilih level lisensi</p>{["Lisensi A","Lisensi B","Lisensi C","Lisensi D","level_1","level_2","level_3"].map((level)=><label key={level} className="mr-4 inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={form.licenseLevels.includes(level)} onChange={()=>setForm({...form,licenseLevels:toggle(form.licenseLevels,level)})}/>{level}</label>)}</div>}
        {form.scope=== "category"&&<div className="md:col-span-2 space-y-2"><p className="text-sm font-medium">Kategori lisensi</p>{["Lisensi A","Lisensi B","Lisensi C","Lisensi D","level_1","level_2","level_3"].map((category)=><label key={category} className="mr-4 inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={form.categories.includes(category)} onChange={()=>setForm({...form,categories:toggle(form.categories,category)})}/>{category}</label>)}</div>}
        {form.scope=== "individual"&&<div className="md:col-span-2 space-y-2"><p className="text-sm font-medium">Pilih wasit</p><div className="max-h-52 overflow-y-auto rounded-md border p-2">{(referees.data||[]).map((referee:any)=><label key={referee.id} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={form.refereeIds.includes(referee.id)} onChange={()=>setForm({...form,refereeIds:toggle(form.refereeIds,referee.id)})}/>{referee.full_name}</label>)}</div></div>}
      </div><DialogFooter><Button variant="outline" onClick={()=>setOpen(false)}>Batal</Button><Button disabled={createAssignment.isPending} onClick={()=>void save()}>Buat Penugasan</Button></DialogFooter></DialogContent></Dialog>
    </div>
  );
}
