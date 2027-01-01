import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useQuizAnalytics } from "@/hooks/useQuizAnalytics";
import { useKabupatenKotaList } from "@/hooks/useOrganization";

function AdminQuizResultsPage() {
  const [filters,setFilters]=useState<{startAt:string;endAt:string;afkId:string;licenseLevel:string}>({startAt:"",endAt:"",afkId:"",licenseLevel:""});
  const analytics=useQuizAnalytics({startAt:filters.startAt||undefined,endAt:filters.endAt||undefined,afkId:filters.afkId||undefined,licenseLevel:filters.licenseLevel||undefined});
  const regions=useKabupatenKotaList();
  const data=analytics.data||{summary:{},by_afk:[],by_license:[],by_category:[],question_analysis:[]};
  const summary=data.summary||{};

  return <AppLayout><div className="mx-auto max-w-7xl space-y-5 px-4 py-5">
    <div><h1 className="text-2xl font-bold">Hasil &amp; Analisis Kuis</h1><p className="text-sm text-muted-foreground">Analitik LOTG, Video Test, AFK, lisensi, dan kualitas soal.</p></div>
    <Card><CardHeader><CardTitle className="text-base">Filter laporan</CardTitle></CardHeader><CardContent className="grid gap-2 md:grid-cols-4"><DateInput value={filters.startAt} onChange={(startAt)=>setFilters({...filters,startAt})} aria-label="Tanggal mulai"/><DateInput value={filters.endAt} onChange={(endAt)=>setFilters({...filters,endAt})} aria-label="Tanggal akhir"/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={filters.afkId} onChange={(event)=>setFilters({...filters,afkId:event.target.value})}><option value="">Semua AFK</option>{(regions.data||[]).map((region:any)=><option key={region.id} value={region.id}>{region.name}</option>)}</select><select className="h-10 rounded-md border bg-background px-3 text-sm" value={filters.licenseLevel} onChange={(event)=>setFilters({...filters,licenseLevel:event.target.value})}><option value="">Semua lisensi</option>{["Lisensi A","Lisensi B","Lisensi C","Lisensi D","level_1","level_2","level_3"].map((level)=><option key={level} value={level}>{level}</option>)}</select></CardContent></Card>

    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[
      ["Total assessments",summary.total_assessments||0],["Peserta",summary.total_participants||0],["Attempt selesai",summary.completed_attempts||0],["Rata-rata skor",`${summary.average_score||0}%`],
      ["Passing rate",`${summary.passing_rate||0}%`],["Failure rate",`${summary.failure_rate||0}%`],["Rata-rata LOTG",`${summary.lotg_average||0}%`],["Rata-rata Video",`${summary.video_average||0}%`],
    ].map(([label,value])=><Card key={String(label)}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></CardContent></Card>)}</div>

    <div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle className="text-base">Skor rata-rata per AFK</CardTitle></CardHeader><CardContent><div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.by_afk||[]}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="afk_name" hide/><YAxis/><Tooltip/><Bar dataKey="average_score" fill="#2563eb" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div></CardContent></Card><Card><CardHeader><CardTitle className="text-base">Skor rata-rata per lisensi</CardTitle></CardHeader><CardContent><div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.by_license||[]}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="license_level"/><YAxis/><Tooltip/><Bar dataKey="average_score" fill="#16a34a" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div></CardContent></Card></div>

    <Card><CardHeader><CardTitle className="text-base">Analisis soal paling sulit</CardTitle></CardHeader><CardContent><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Soal</TableHead><TableHead>Jawaban</TableHead><TableHead>Benar</TableHead><TableHead>Salah</TableHead><TableHead>Success rate</TableHead></TableRow></TableHeader><TableBody>{(data.question_analysis||[]).slice(0,25).map((row:any)=><TableRow key={row.question_id}><TableCell className="font-medium">{row.code}</TableCell><TableCell className="max-w-lg">{row.title}</TableCell><TableCell>{row.answer_count}</TableCell><TableCell>{row.correct_count}</TableCell><TableCell>{row.incorrect_count}</TableCell><TableCell><Badge variant={Number(row.success_rate)<50?"destructive":"outline"}>{row.success_rate}%</Badge></TableCell></TableRow>)}</TableBody></Table></div>{(data.question_analysis||[]).length===0&&<p className="py-8 text-center text-sm text-muted-foreground">Belum ada hasil soal.</p>}</CardContent></Card>

    <Card><CardHeader><CardTitle className="text-base">Performa per kategori soal</CardTitle></CardHeader><CardContent><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Kategori</TableHead><TableHead>Jawaban</TableHead><TableHead>Benar</TableHead><TableHead>Success rate</TableHead></TableRow></TableHeader><TableBody>{(data.by_category||[]).map((row:any)=><TableRow key={row.category}><TableCell>{row.category}</TableCell><TableCell>{row.answer_count}</TableCell><TableCell>{row.correct_count}</TableCell><TableCell>{row.success_rate}%</TableCell></TableRow>)}</TableBody></Table></div></CardContent></Card>
  </div></AppLayout>;
}

export const Route=createFileRoute("/admin/quiz-results")({ssr:false,head:()=>createContentRouteHead("Analitik Kuis Wasit - AFP Sulsel","Analisis hasil kuis, performa peserta, dan kualitas soal."),component:()=> <ProtectedRoute requireRole={["super_admin","admin_provinsi","admin_kab_kota"]} requireProfileComplete><AdminQuizResultsPage/></ProtectedRoute>});
