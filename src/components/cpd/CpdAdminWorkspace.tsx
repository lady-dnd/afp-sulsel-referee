import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { DateInput, DateTimeInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

const db = supabase as any;
const categories = ["LAWS_OF_GAME","TECHNICAL_TRAINING","PHYSICAL_TRAINING","WORKSHOP","SEMINAR","MATCH_ANALYSIS","MENTORING","ASSESSMENT","OTHER"];

export function CpdAdminWorkspace() {
  const { isAdmin } = useAuth();
  const [dashboard, setDashboard] = useState<any>({});
  const [packages, setPackages] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [records, setRecords] = useState<any[]>([]);
  const [referees, setReferees] = useState<any[]>([]);
  const [packageForm, setPackageForm] = useState({ code:"", name:"", category:"", level:"", description:"", duration:"" });
  const [sessionForm, setSessionForm] = useState({ packageId:"", code:"", title:"", start:"", end:"", venue:"", instructor:"", organizer:"" });
  const [participantForm, setParticipantForm] = useState({ sessionId:"", refereeId:"", attendance:"present", duration:"", score:"", completion:"completed" });
  const [cpdForm, setCpdForm] = useState({ refereeId:"", participantId:"", name:"", category:"WORKSHOP", date:"", venue:"", organizer:"", instructor:"", duration:"", learning:"", reflection:"", status:"submitted" });
  const [evidenceFiles, setEvidenceFiles] = useState<Record<string, File | null>>({});

  const load = async () => {
    const [dash, pkg, ses, cpd, ref] = await Promise.all([
      db.rpc("cpd_dashboard"), db.from("course_packages").select("*").order("created_at",{ascending:false}),
      db.from("course_sessions").select("*").order("start_date",{ascending:false}),
      db.from("referee_cpd_records").select("*,referee:profiles!referee_id(full_name)").order("activity_date",{ascending:false}),
      db.from("profiles").select("id,full_name").eq("is_active",true).order("full_name")
    ]);
    if (dash.error) throw dash.error;
    setDashboard(dash.data || {}); setPackages(pkg.data || []); setSessions(ses.data || []); setRecords(cpd.data || []); setReferees(ref.data || []);
  };
  useEffect(() => { if (isAdmin()) void load().catch((error) => toast.error(error.message)); }, []);

  const createPackage = async () => {
    if (!packageForm.name.trim()) return toast.error("Nama paket wajib diisi");
    const { error } = await db.rpc("cpd_create_package",{p_code:packageForm.code,p_name:packageForm.name,p_category:packageForm.category,p_level:packageForm.level,p_description:packageForm.description,p_duration:packageForm.duration ? Number(packageForm.duration) : null});
    if (error) return toast.error(error.message);
    toast.success("Paket kursus dibuat"); setPackageForm({ code:"",name:"",category:"",level:"",description:"",duration:"" }); await load();
  };
  const createSession = async () => {
    if (!sessionForm.packageId || !sessionForm.title.trim()) return toast.error("Paket dan judul wajib diisi");
    const { error } = await db.rpc("cpd_create_session",{p_package_id:sessionForm.packageId,p_session_code:sessionForm.code,p_title:sessionForm.title,p_start:sessionForm.start||null,p_end:sessionForm.end||null,p_venue:sessionForm.venue,p_instructor:sessionForm.instructor,p_organizer:sessionForm.organizer});
    if (error) return toast.error(error.message);
    toast.success("Sesi luring dibuat"); await load();
  };
  const upsertParticipant = async () => {
    const { error } = await db.rpc("cpd_upsert_participant",{p_session_id:participantForm.sessionId,p_referee_id:participantForm.refereeId,p_attendance:participantForm.attendance,p_duration:participantForm.duration ? Number(participantForm.duration) : null,p_score:participantForm.score ? Number(participantForm.score) : null,p_completion:participantForm.completion});
    if (error) return toast.error(error.message); toast.success("Peserta diperbarui");
  };
  const createRecord = async () => {
    if (!cpdForm.refereeId || !cpdForm.name.trim() || !cpdForm.date || !cpdForm.duration) return toast.error("Lengkapi data wajib CPD");
    const { data,error } = await db.rpc("cpd_create_record",{p_referee_id:cpdForm.refereeId,p_participant_id:cpdForm.participantId||null,p_name:cpdForm.name,p_category:cpdForm.category,p_date:cpdForm.date,p_venue:cpdForm.venue,p_organizer:cpdForm.organizer,p_instructor:cpdForm.instructor,p_duration:Number(cpdForm.duration)*1,p_learning:cpdForm.learning,p_reflection:cpdForm.reflection,p_status:cpdForm.status});
    if (error) return toast.error(error.message);
    const recordId = data?.id;
    const file = evidenceFiles[recordId];
    if (recordId && file) await uploadEvidence(recordId,file);
    toast.success("Catatan CPD luring tersimpan"); await load();
  };
  const uploadEvidence = async (recordId:string,file:File) => {
    const path=`cpd/${recordId}/${crypto.randomUUID()}-${file.name}`;
    const { error:uploadError }=await db.storage.from("cpd-evidence").upload(path,file,{contentType:file.type});
    if (uploadError) throw uploadError;
    const { error }=await db.rpc("cpd_add_evidence",{p_record_id:recordId,p_file_name:file.name,p_storage_path:path,p_file_type:file.type});
    if (error) throw error;
  };
  const verify = async (recordId:string,action:string,reason="") => {
    const { error }=await db.rpc("cpd_verify_record",{p_record_id:recordId,p_action:action,p_reason:reason||null});
    if (error) return toast.error(error.message); toast.success(action=== "approve"?"CPD disetujui":"Status CPD diperbarui"); await load();
  };

  return <div className="space-y-5">
    <div><h1 className="text-2xl font-bold">Kelola Kursus &amp; CPD</h1><p className="text-sm text-muted-foreground">Pengelolaan kursus luring dan perkembangan profesional wasit.</p></div>
    <Tabs defaultValue="dashboard" className="space-y-4"><TabsList className="flex h-auto w-full flex-wrap justify-start"><TabsTrigger value="dashboard">Dashboard CPD</TabsTrigger><TabsTrigger value="packages">Paket Kursus</TabsTrigger><TabsTrigger value="sessions">Pelaksanaan Kursus</TabsTrigger><TabsTrigger value="participants">Peserta Kursus</TabsTrigger><TabsTrigger value="record">Catatan CPD Luring</TabsTrigger><TabsTrigger value="verify">Verifikasi CPD</TabsTrigger><TabsTrigger value="reports">Laporan CPD</TabsTrigger></TabsList>
      <TabsContent value="dashboard"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[["Paket Kursus",dashboard.packages],["Sesi Aktif",dashboard.active_sessions],["Peserta",dashboard.participants],["Menunggu Verifikasi",dashboard.pending_verification],["Aktivitas Disetujui",dashboard.approved_activities],["Jam CPD Disetujui",dashboard.approved_hours]].map(([label,value])=><Card key={String(label)}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold">{value ?? 0}</p></CardContent></Card>)}</div></TabsContent>
      <TabsContent value="packages"><Card><CardHeader><CardTitle>Paket Kursus</CardTitle></CardHeader><CardContent className="space-y-3"><div className="grid gap-2 md:grid-cols-3"><Input placeholder="Kode" value={packageForm.code} onChange={e=>setPackageForm({...packageForm,code:e.target.value})}/><Input placeholder="Nama paket" value={packageForm.name} onChange={e=>setPackageForm({...packageForm,name:e.target.value})}/><Input placeholder="Kategori" value={packageForm.category} onChange={e=>setPackageForm({...packageForm,category:e.target.value})}/><Input placeholder="Level" value={packageForm.level} onChange={e=>setPackageForm({...packageForm,level:e.target.value})}/><Input type="number" min="0" placeholder="Durasi standar (menit)" value={packageForm.duration} onChange={e=>setPackageForm({...packageForm,duration:e.target.value})}/><Textarea placeholder="Deskripsi" value={packageForm.description} onChange={e=>setPackageForm({...packageForm,description:e.target.value})}/></div><Button onClick={()=>void createPackage()}>Buat Paket</Button><div className="grid gap-2 pt-2">{packages.map(p=><div key={p.id} className="flex items-center justify-between rounded-md border p-3"><div><p className="font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.code||"Tanpa kode"}</p></div><Badge variant="outline">{p.status}</Badge></div>)}</div></CardContent></Card></TabsContent>
      <TabsContent value="sessions"><Card><CardHeader><CardTitle>Pelaksanaan Kursus Luring</CardTitle></CardHeader><CardContent className="space-y-3"><div className="grid gap-2 md:grid-cols-2"><select className="h-10 rounded-md border bg-background px-3" value={sessionForm.packageId} onChange={e=>setSessionForm({...sessionForm,packageId:e.target.value})}><option value="">Pilih paket</option>{packages.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><Input placeholder="Kode sesi" value={sessionForm.code} onChange={e=>setSessionForm({...sessionForm,code:e.target.value})}/><Input placeholder="Judul sesi" value={sessionForm.title} onChange={e=>setSessionForm({...sessionForm,title:e.target.value})}/><DateTimeInput value={sessionForm.start} onChange={(value)=>setSessionForm({...sessionForm,start:value})}/><DateTimeInput value={sessionForm.end} onChange={(value)=>setSessionForm({...sessionForm,end:value})}/><Input placeholder="Venue" value={sessionForm.venue} onChange={e=>setSessionForm({...sessionForm,venue:e.target.value})}/><Input placeholder="Instruktur" value={sessionForm.instructor} onChange={e=>setSessionForm({...sessionForm,instructor:e.target.value})}/><Input placeholder="Penyelenggara" value={sessionForm.organizer} onChange={e=>setSessionForm({...sessionForm,organizer:e.target.value})}/></div><Button onClick={()=>void createSession()}>Buat Sesi</Button><div className="grid gap-2">{sessions.map(s=><div key={s.id} className="rounded-md border p-3"><p className="font-medium">{s.title}</p><p className="text-xs text-muted-foreground">{s.venue||"Venue belum diisi"} · {s.status}</p></div>)}</div></CardContent></Card></TabsContent>
      <TabsContent value="participants"><Card><CardHeader><CardTitle>Peserta &amp; Kehadiran</CardTitle></CardHeader><CardContent className="space-y-3"><div className="grid gap-2 md:grid-cols-2"><select className="h-10 rounded-md border bg-background px-3" value={participantForm.sessionId} onChange={e=>setParticipantForm({...participantForm,sessionId:e.target.value})}><option value="">Pilih sesi</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select><select className="h-10 rounded-md border bg-background px-3" value={participantForm.refereeId} onChange={e=>setParticipantForm({...participantForm,refereeId:e.target.value})}><option value="">Pilih wasit</option>{referees.map(r=><option key={r.id} value={r.id}>{r.full_name}</option>)}</select><select className="h-10 rounded-md border bg-background px-3" value={participantForm.attendance} onChange={e=>setParticipantForm({...participantForm,attendance:e.target.value})}><option value="present">Hadir</option><option value="absent">Tidak hadir</option><option value="excused">Berizin</option><option value="registered">Terdaftar</option></select><Input type="number" min="0" placeholder="Durasi aktual (menit)" value={participantForm.duration} onChange={e=>setParticipantForm({...participantForm,duration:e.target.value})}/><Input type="number" min="0" max="100" placeholder="Nilai" value={participantForm.score} onChange={e=>setParticipantForm({...participantForm,score:e.target.value})}/><select className="h-10 rounded-md border bg-background px-3" value={participantForm.completion} onChange={e=>setParticipantForm({...participantForm,completion:e.target.value})}><option value="completed">Selesai</option><option value="in_progress">Berjalan</option><option value="failed">Tidak lulus</option><option value="cancelled">Dibatalkan</option></select></div><Button onClick={()=>void upsertParticipant()}>Simpan Peserta</Button></CardContent></Card></TabsContent>
      <TabsContent value="record"><Card><CardHeader><CardTitle>Catatan CPD Luring</CardTitle></CardHeader><CardContent className="space-y-3"><div className="grid gap-2 md:grid-cols-2"><select className="h-10 rounded-md border bg-background px-3" value={cpdForm.refereeId} onChange={e=>setCpdForm({...cpdForm,refereeId:e.target.value})}><option value="">Pilih wasit</option>{referees.map(r=><option key={r.id} value={r.id}>{r.full_name}</option>)}</select><Input placeholder="Nama aktivitas" value={cpdForm.name} onChange={e=>setCpdForm({...cpdForm,name:e.target.value})}/><select className="h-10 rounded-md border bg-background px-3" value={cpdForm.category} onChange={e=>setCpdForm({...cpdForm,category:e.target.value})}>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select><DateInput value={cpdForm.date} onChange={(date)=>setCpdForm({...cpdForm,date})} aria-label="Tanggal aktivitas"/><Input placeholder="Venue" value={cpdForm.venue} onChange={e=>setCpdForm({...cpdForm,venue:e.target.value})}/><Input placeholder="Penyelenggara" value={cpdForm.organizer} onChange={e=>setCpdForm({...cpdForm,organizer:e.target.value})}/><Input placeholder="Instruktur" value={cpdForm.instructor} onChange={e=>setCpdForm({...cpdForm,instructor:e.target.value})}/><Input type="number" min="1" placeholder="Durasi aktual (menit)" value={cpdForm.duration} onChange={e=>setCpdForm({...cpdForm,duration:e.target.value})}/><Textarea className="md:col-span-2" placeholder="Deskripsi pembelajaran" value={cpdForm.learning} onChange={e=>setCpdForm({...cpdForm,learning:e.target.value})}/><Textarea className="md:col-span-2" placeholder="Catatan refleksi" value={cpdForm.reflection} onChange={e=>setCpdForm({...cpdForm,reflection:e.target.value})}/><Input className="md:col-span-2" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0]||null; setEvidenceFiles({...evidenceFiles,temp:file})}}/></div><Button onClick={()=>{const file=evidenceFiles.temp; void (async()=>{if(!cpdForm.refereeId||!cpdForm.name.trim()||!cpdForm.date||!cpdForm.duration)return toast.error("Lengkapi data wajib CPD"); const {data,error}=await db.rpc("cpd_create_record",{p_referee_id:cpdForm.refereeId,p_participant_id:cpdForm.participantId||null,p_name:cpdForm.name,p_category:cpdForm.category,p_date:cpdForm.date,p_venue:cpdForm.venue,p_organizer:cpdForm.organizer,p_instructor:cpdForm.instructor,p_duration:Number(cpdForm.duration),p_learning:cpdForm.learning,p_reflection:cpdForm.reflection,p_status:cpdForm.status});if(error)return toast.error(error.message);if(file)await uploadEvidence(data.id,file);toast.success("Catatan CPD luring tersimpan");await load();})();}}>Simpan CPD Luring</Button></CardContent></Card></TabsContent>
      <TabsContent value="verify"><div className="space-y-3">{records.filter(r=>["submitted","under_review","revision_required","rejected","approved"].includes(r.status)).map(r=><Card key={r.id}><CardHeader><CardTitle className="flex items-center justify-between gap-3"><span>{r.activity_name}</span><Badge variant={r.status=== "approved"?"default":"outline"}>{r.status}</Badge></CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm">{r.referee?.full_name||"Wasit"} · {r.activity_date} · {r.duration_minutes} menit</p><div className="flex flex-wrap gap-2"><Button size="sm" onClick={()=>void verify(r.id,"approve")}>Setujui</Button><Button size="sm" variant="outline" onClick={()=>{const reason=window.prompt("Alasan revisi:"); if(reason)void verify(r.id,"revision_required",reason)}}>Minta Revisi</Button><Button size="sm" variant="destructive" onClick={()=>{const reason=window.prompt("Alasan penolakan:"); if(reason)void verify(r.id,"rejected",reason)}}>Tolak</Button></div></CardContent></Card>)}</div></TabsContent>
      <TabsContent value="reports"><Card><CardHeader><CardTitle>Laporan CPD</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground">Unduhan CSV mencakup identitas wasit, aktivitas, tanggal, durasi, dan status verifikasi.</p><Button className="mt-3" variant="outline" onClick={()=>{const rows=records.map(r=>({nama:r.referee?.full_name||"",aktivitas:r.activity_name,tanggal:r.activity_date,durasi_menit:r.duration_minutes,status:r.status}));const csv=[Object.keys(rows[0]||{nama:"",aktivitas:"",tanggal:"",durasi_menit:"",status:""}).join(";"),...rows.map(row=>Object.values(row).map(v=>`"${String(v).replaceAll('"','""')}"`).join(";"))].join("\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="laporan-cpd.csv";a.click();URL.revokeObjectURL(url);}}>Ekspor Excel/CSV</Button></CardContent></Card></TabsContent>
    </Tabs>
  </div>;
}
