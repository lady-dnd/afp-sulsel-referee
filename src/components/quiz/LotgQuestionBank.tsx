import { useMemo, useState } from "react";
import Papa from "papaparse";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Copy, Eye, FileUp, Plus, Search, Archive, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import {
  useBulkImportLotgQuestions,
  useCreateLotgQuestion,
  useLotgQuestionAction,
  useQuizLotgQuestions,
  useQuizQuestionOptions,
  useUpdateLotgQuestion,
  type LotgQuestion,
  type LotgQuestionFilters,
} from "@/hooks/useQuizLotgBank";

const emptyForm = {
  code: "", title: "", description: "", sport: "football" as "football" | "futsal",
  lotgLaw: "", ruleEdition: "", questionCategory: "", questionType: "single_select" as LotgQuestion["question_type"],
  difficulty: "medium" as LotgQuestion["difficulty"], content: "", explanation: "", referenceMaterial: "",
  isSubjective: false,
};

const optionsEmpty = [
  { option_key: "A", option_text: "", is_correct: false },
  { option_key: "B", option_text: "", is_correct: false },
  { option_key: "C", option_text: "", is_correct: false },
  { option_key: "D", option_text: "", is_correct: false },
];

export function LotgQuestionBank() {
  const [filters, setFilters] = useState<LotgQuestionFilters>({});
  const questions = useQuizLotgQuestions(filters);
  const createQuestion = useCreateLotgQuestion();
  const updateQuestion = useUpdateLotgQuestion();
  const duplicateQuestion = useLotgQuestionAction("duplicate");
  const publishQuestion = useLotgQuestionAction("publish");
  const archiveQuestion = useLotgQuestionAction("archive");
  const bulkImport = useBulkImportLotgQuestions();

  const [formOpen, setFormOpen] = useState(false);
  const [preview, setPreview] = useState<LotgQuestion | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<LotgQuestion | null>(null);
  const [editing, setEditing] = useState<LotgQuestion | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [options, setOptions] = useState(optionsEmpty);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const previewOptions = useQuizQuestionOptions(preview?.id || "");
  const rows = questions.data || [];
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const pagedRows = useMemo(() => rows.slice((page - 1) * pageSize, page * pageSize), [rows, page]);

  function updateFilter<Key extends keyof LotgQuestionFilters>(key: Key, value: LotgQuestionFilters[Key]) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setOptions(optionsEmpty.map((option) => ({ ...option })));
    setFormOpen(true);
  };

  const openEdit = async (question: LotgQuestion) => {
    setEditing(question);
    setForm({
      code: question.code,
      title: question.title,
      description: question.description || "",
      sport: question.sport,
      lotgLaw: question.lotg_law || "",
      ruleEdition: question.rule_edition || "",
      questionCategory: question.question_category || "",
      questionType: question.question_type,
      difficulty: question.difficulty,
      content: question.content,
      explanation: question.explanation || "",
      referenceMaterial: question.reference_material || "",
      isSubjective: question.is_subjective,
    });
    const result = await (await import("@/integrations/supabase/client")).supabase;
    const { data } = await (result as any).from("quiz_question_options").select("*").eq("question_id", question.id).order("sort_order", { ascending: true });
    setOptions((data || []).map((item: any) => ({ option_key: item.option_key, option_text: item.option_text, is_correct: item.is_correct })));
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.title.trim() || !form.content.trim() || !form.code.trim()) {
      toast.error("Kode, judul, dan isi soal wajib diisi");
      return;
    }
    if (form.questionType === "single_select" || form.questionType === "multiple_select" || form.questionType === "true_false") {
      const meaningful = options.filter((option) => option.option_text.trim());
      if (meaningful.length < 2) return toast.error("Minimal dua pilihan jawaban");
      if (!meaningful.some((option) => option.is_correct)) return toast.error("Jawaban benar belum dipilih");
      if (form.questionType === "single_select" && meaningful.filter((option) => option.is_correct).length !== 1) {
        return toast.error("Pilihan tunggal harus memiliki satu jawaban benar");
      }
    }

    const payload = {
      title: form.title.trim(), description: form.description.trim(), lotgLaw: form.lotgLaw.trim(),
      ruleEdition: form.ruleEdition.trim(), questionCategory: form.questionCategory.trim(), difficulty: form.difficulty,
      content: form.content.trim(), explanation: form.explanation.trim(), referenceMaterial: form.referenceMaterial.trim(),
      options,
    };

    try {
      if (editing) {
        await updateQuestion.mutateAsync({ id: editing.id, ...payload });
        toast.success("Soal diperbarui");
      } else {
        await createQuestion.mutateAsync({
          ...payload,
          code: form.code.trim(), sport: form.sport,
          questionType: form.questionType, isSubjective: form.isSubjective,
        });
        toast.success("Soal draft dibuat");
      }
      setFormOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan soal");
    }
  };

  const importCsv = (file: File) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: async ({ data, errors }) => {
        if (errors.length) return toast.error(`CSV tidak valid: ${errors[0].message}`);
        const rows = data.map((row) => {
          let options: unknown[] = [];
          try { options = row.options ? JSON.parse(row.options) : []; } catch { options = []; }
          return {
            code: row.code,
            title: row.title,
            description: row.description || null,
            sport: row.sport || "football",
            lotg_law: row.lotg_law || null,
            rule_edition: row.rule_edition || null,
            category_id: null,
            question_category: row.question_category || null,
            question_type: row.question_type || "single_select",
            difficulty: row.difficulty || "medium",
            content: row.content,
            explanation: row.explanation || null,
            reference_material: row.reference_material || null,
            is_subjective: String(row.is_subjective).toLowerCase() === "true",
            options,
          };
        });
        try {
          await bulkImport.mutateAsync(rows);
          toast.success(`${rows.length} soal diproses`);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Impor CSV gagal");
        }
      },
    });
  };

  const runAction = async (action: typeof duplicateQuestion, question: LotgQuestion, success: string) => {
    try { await action.mutateAsync(question.id); toast.success(success); } catch (error) { toast.error(error instanceof Error ? error.message : "Aksi gagal"); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Bank Soal LOTG</h1>
          <p className="text-sm text-muted-foreground">Kelola soal Laws of the Game untuk sepak bola dan futsal.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><label className="cursor-pointer"><FileUp className="mr-2 h-4 w-4" />Impor CSV<input className="hidden" type="file" accept=".csv,text/csv" onChange={(event) => event.target.files?.[0] && importCsv(event.target.files[0])}/></label></Button>
          <Button onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Soal Baru</Button>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Filter &amp; pencarian</CardTitle></CardHeader>
        <CardContent className="grid gap-2 md:grid-cols-3 lg:grid-cols-8">
          <div className="relative md:col-span-2"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input className="pl-9" placeholder="Cari kode, judul, isi" value={filters.search || ""} onChange={(event) => updateFilter("search", event.target.value)}/></div>
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={filters.sport || ""} onChange={(event) => updateFilter("sport", event.target.value as LotgQuestionFilters["sport"])}><option value="">Semua olahraga</option><option value="football">Sepak Bola</option><option value="futsal">Futsal</option></select>
          <Input placeholder="Rujukan law" value={filters.law || ""} onChange={(event) => updateFilter("law", event.target.value)}/>
          <Input placeholder="Kategori" value={filters.category || ""} onChange={(event) => updateFilter("category", event.target.value)}/>
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={filters.questionType || ""} onChange={(event) => updateFilter("questionType", event.target.value as LotgQuestionFilters["questionType"])}><option value="">Semua tipe soal</option><option value="single_select">Single select</option><option value="multiple_select">Multiple select</option><option value="true_false">Benar/Salah</option><option value="case_study">Studi kasus</option><option value="scenario_based">Skenario</option><option value="video_test">Video test</option></select>
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={filters.difficulty || ""} onChange={(event) => updateFilter("difficulty", event.target.value as LotgQuestionFilters["difficulty"])}><option value="">Semua kesulitan</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="expert">Expert</option></select>
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={filters.status || ""} onChange={(event) => updateFilter("status", event.target.value as LotgQuestionFilters["status"])}><option value="">Semua status</option><option value="draft">Draft</option><option value="published">Terbit</option><option value="archived">Arsip</option></select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Daftar Soal <Badge variant="outline" className="ml-2">{rows.length}</Badge></CardTitle></CardHeader>
        <CardContent>
          {questions.isLoading ? <p className="py-10 text-center text-sm text-muted-foreground">Memuat soal...</p> : pagedRows.length ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Soal</TableHead><TableHead>Olahraga</TableHead><TableHead>Tipe</TableHead><TableHead>Kesulitan</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader><TableBody>{pagedRows.map((question) => <TableRow key={question.id}><TableCell className="font-medium">{question.code}</TableCell><TableCell><p className="max-w-md font-medium">{question.title}</p><p className="max-w-md truncate text-xs text-muted-foreground">{question.lotg_law || "Tanpa rujukan law"}</p></TableCell><TableCell>{question.sport === "football" ? "Sepak Bola" : "Futsal"}</TableCell><TableCell>{question.question_type}</TableCell><TableCell>{question.difficulty}</TableCell><TableCell><Badge variant={question.publication_status === "published" ? "default" : "outline"}>{question.publication_status}</Badge></TableCell><TableCell><div className="flex justify-end gap-1"><Button size="icon" variant="ghost" title="Preview" onClick={() => setPreview(question)}><Eye className="h-4 w-4"/></Button><Button size="icon" variant="ghost" title="Edit" onClick={() => void openEdit(question)}>✎</Button><Button size="icon" variant="ghost" title="Duplikat" onClick={() => void runAction(duplicateQuestion, question, "Soal diduplikasi")}><Copy className="h-4 w-4"/></Button><Button size="icon" variant="ghost" title="Terbitkan" onClick={() => void runAction(publishQuestion, question, "Soal diterbitkan")}><CheckCircle2 className="h-4 w-4"/></Button><Button size="icon" variant="ghost" title="Arsipkan" onClick={() => setArchiveTarget(question)}><Archive className="h-4 w-4"/></Button></div></TableCell></TableRow>)}</TableBody></Table></div> : <p className="py-10 text-center text-sm text-muted-foreground">Belum ada soal yang cocok.</p>}
          {rows.length > 0 && <div className="mt-4 flex items-center justify-between"><p className="text-xs text-muted-foreground">Halaman {page} dari {pageCount}</p><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Sebelumnya</Button><Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>Berikutnya</Button></div></div>}
        </CardContent>
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{editing ? "Edit Soal LOTG" : "Buat Soal LOTG"}</DialogTitle></DialogHeader><div className="grid gap-3 md:grid-cols-2"><Input placeholder="Kode soal" value={form.code} disabled={Boolean(editing)} onChange={(event) => setForm({ ...form, code: event.target.value })}/><Input placeholder="Judul soal" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={form.sport} disabled={Boolean(editing)} onChange={(event) => setForm({ ...form, sport: event.target.value as "football" | "futsal" })}><option value="football">Sepak Bola</option><option value="futsal">Futsal</option></select><select className="h-10 rounded-md border bg-background px-3 text-sm" value={form.questionType} disabled={Boolean(editing)} onChange={(event) => setForm({ ...form, questionType: event.target.value as LotgQuestion["question_type"] })}><option value="single_select">Single Select</option><option value="multiple_select">Multiple Select</option><option value="true_false">True / False</option><option value="case_study">Case Study</option><option value="scenario_based">Scenario Based</option></select><Input placeholder="Rujukan LOTG law" value={form.lotgLaw} onChange={(event) => setForm({ ...form, lotgLaw: event.target.value })}/><Input placeholder="Edisi aturan" value={form.ruleEdition} onChange={(event) => setForm({ ...form, ruleEdition: event.target.value })}/><Input placeholder="Kategori soal" value={form.questionCategory} onChange={(event) => setForm({ ...form, questionCategory: event.target.value })}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={form.difficulty} onChange={(event) => setForm({ ...form, difficulty: event.target.value as LotgQuestion["difficulty"] })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="expert">Expert</option></select><Textarea className="md:col-span-2" placeholder="Isi atau skenario soal" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })}/><Textarea className="md:col-span-2" placeholder="Deskripsi" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })}/><Textarea className="md:col-span-2" placeholder="Pembahasan" value={form.explanation} onChange={(event) => setForm({ ...form, explanation: event.target.value })}/><Input className="md:col-span-2" placeholder="Materi rujukan" value={form.referenceMaterial} onChange={(event) => setForm({ ...form, referenceMaterial: event.target.value })}/>{(form.questionType === "single_select" || form.questionType === "multiple_select" || form.questionType === "true_false") && <div className="space-y-2 md:col-span-2"><p className="text-sm font-medium">Pilihan jawaban</p>{options.map((option,index)=><div key={index} className="grid grid-cols-[56px_1fr_90px] items-center gap-2"><Input value={option.option_key} onChange={(event)=>setOptions((current)=>current.map((item,itemIndex)=>itemIndex===index?{...item,option_key:event.target.value}:item))}/><Input placeholder={`Pilihan ${option.option_key}`} value={option.option_text} onChange={(event)=>setOptions((current)=>current.map((item,itemIndex)=>itemIndex===index?{...item,option_text:event.target.value}:item))}/><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={option.is_correct} onChange={(event)=>setOptions((current)=>current.map((item,itemIndex)=>itemIndex===index?{...item,is_correct:event.target.checked}:item))}/>Benar</label></div>)}</div>}</div><DialogFooter><Button variant="outline" onClick={()=>setFormOpen(false)}>Batal</Button><Button disabled={createQuestion.isPending||updateQuestion.isPending} onClick={()=>void save()}>{editing?"Simpan Perubahan":"Simpan Draft"}</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={Boolean(preview)} onOpenChange={(open)=>!open&&setPreview(null)}><DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>{preview?.title}</DialogTitle></DialogHeader>{preview&&<div className="space-y-3"><div className="flex flex-wrap gap-2"><Badge>{preview.sport}</Badge><Badge variant="outline">{preview.question_type}</Badge><Badge variant="outline">{preview.difficulty}</Badge></div><p className="text-sm">{preview.content}</p>{previewOptions.data?.map((option)=><div key={option.id} className="flex items-center gap-2 rounded-md border p-3 text-sm"><span className="font-semibold">{option.option_key}</span><span>{option.option_text}</span>{option.is_correct&&<Badge className="ml-auto">Jawaban benar</Badge>}</div>)}</div>}</DialogContent></Dialog>

      <AlertDialog open={Boolean(archiveTarget)} onOpenChange={(open)=>!open&&setArchiveTarget(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Arsipkan soal?</AlertDialogTitle><AlertDialogDescription>Soal ini tidak akan dipublikasikan kembali tanpa proses pembatalan arsip.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Batal</AlertDialogCancel><AlertDialogAction onClick={()=>{if(archiveTarget)void runAction(archiveQuestion,archiveTarget,"Soal diarsipkan");setArchiveTarget(null);}}>Arsipkan</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}
