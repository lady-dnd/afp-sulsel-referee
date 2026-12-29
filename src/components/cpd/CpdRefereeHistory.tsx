import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Clock3, GraduationCap } from "lucide-react";

export function CpdRefereeHistory() {
  const [history,setHistory]=useState<any>({summary:null,records:[],participants:[]});
  const [loading,setLoading]=useState(true);
  useEffect(()=>{void (supabase as any).rpc("cpd_referee_history",{}).then(({data,error}:{data:any,error:any})=>{if(!error)setHistory(data||{summary:null,records:[],participants:[]});setLoading(false);});},[]);
  const total=Number(history.summary?.total_hours||0);
  const activities=Number(history.summary?.total_approved_activities||0);
  return <div className="space-y-5">
    <div><h2 className="flex items-center gap-2 text-xl font-bold"><GraduationCap className="h-6 w-6 text-primary"/>Pendidikan &amp; CPD</h2><p className="text-sm text-muted-foreground">Riwayat pembelajaran luring dan status verifikasi pribadi.</p></div>
    <div className="grid grid-cols-2 gap-3"><Card><CardContent className="flex items-center gap-3 p-4"><Clock3 className="h-8 w-8 text-primary"/><div><p className="text-2xl font-bold">{total}</p><p className="text-xs text-muted-foreground">Jam CPD disetujui</p></div></CardContent></Card><Card><CardContent className="p-4"><p className="text-2xl font-bold">{activities}</p><p className="text-xs text-muted-foreground">Aktivitas disetujui</p></CardContent></Card></div>
    <Card><CardHeader><CardTitle>Riwayat CPD</CardTitle></CardHeader><CardContent className="space-y-2">{loading?<p className="py-6 text-center text-sm text-muted-foreground">Memuat riwayat...</p>:history.records.length?history.records.map((r:any)=><div key={r.id} className="grid gap-1 rounded-md border p-3 sm:grid-cols-[1fr_auto]"><div><p className="font-medium">{r.activity_name}</p><p className="text-xs text-muted-foreground">{r.activity_category} · {r.activity_date} · {r.duration_minutes} menit</p>{r.venue&&<p className="text-xs text-muted-foreground">{r.venue}</p>}</div><Badge variant={r.status=== "approved"?"default":"outline"}>{r.status}</Badge></div>):<p className="py-8 text-center text-sm text-muted-foreground">Belum ada catatan CPD.</p>}</CardContent></Card>
  </div>;
}
