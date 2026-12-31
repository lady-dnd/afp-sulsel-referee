import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LearningVideoPlayer, parseLearningVideoUrl } from "@/components/learning/LearningVideoPlayer";
import { Archive, CheckCircle2, Eye, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  useCreateVideoAsset,
  useCreateVideoQuestion,
  useQuizVideoAssets,
  useUpdateVideoAsset,
  useVideoAssetAction,
  type VideoAsset,
} from "@/hooks/useQuizVideoTest";
import { useLotgQuestionAction, useQuizLotgQuestions, type LotgQuestion } from "@/hooks/useQuizLotgBank";

const videoCategories = [
  "Foul Recognition","Handball","Offside","DOGSO","SPA","Disciplinary Decisions",
  "Penalty Decisions","Advantage","Match Control","Referee Positioning",
];

const emptyAsset = {
  code: "", title: "", description: "", sport: "football" as "football" | "futsal",
  provider: "youtube" as "youtube" | "vimeo", sourceUrl: "", thumbnailUrl: "",
  matchReference: "", lotgReference: "", videoCategory: "Foul Recognition",
  difficulty: "medium" as VideoAsset["difficulty"], durationSeconds: "",
  startSeconds: "0", endSeconds: "", seekPolicy: "restricted" as VideoAsset["seek_policy"],
};

export function VideoTestManager() {
  const assetsQuery = useQuizVideoAssets();
  const createAsset = useCreateVideoAsset();
  const updateAsset = useUpdateVideoAsset();
  const publishAsset = useVideoAssetAction("publish");
  const archiveAsset = useVideoAssetAction("archive");
  const createQuestion = useCreateVideoQuestion();
  const videoQuestions = useQuizLotgQuestions({ questionType: "video_test" });
  const publishQuestion = useLotgQuestionAction("publish");

  const [assetDialogOpen, setAssetDialogOpen] = useState(false);
  const [questionDialogOpen, setQuestionDialogOpen] = useState(false);
  const [editing, setEditing] = useState<VideoAsset | null>(null);
  const [preview, setPreview] = useState<VideoAsset | null>(null);
  const [assetForm, setAssetForm] = useState(emptyAsset);
  const [questionAssetId, setQuestionAssetId] = useState("");
  const [questionForm, setQuestionForm] = useState({
    code: "", title: "", description: "", sport: "football" as "football" | "futsal",
    lotgLaw: "", ruleEdition: "", questionCategory: "Foul Recognition",
    difficulty: "medium" as VideoAsset["difficulty"], content: "", explanation: "", referenceMaterial: "", isSubjective: false,
  });
  const [options, setOptions] = useState([
    { option_key: "A", option_text: "", is_correct: false },
    { option_key: "B", option_text: "", is_correct: false },
    { option_key: "C", option_text: "", is_correct: false },
    { option_key: "D", option_text: "", is_correct: false },
  ]);

  const parsedPreview = useMemo(() => preview ? parseLearningVideoUrl(preview.embed_url) : null, [preview]);

  const openCreate = () => {
    setEditing(null);
    setAssetForm(emptyAsset);
    setAssetDialogOpen(true);
  };

  const openEdit = (asset: VideoAsset) => {
    setEditing(asset);
    setAssetForm({
      code: asset.code,
      title: asset.title,
      description: asset.description || "",
      sport: asset.sport,
      provider: asset.provider,
      sourceUrl: asset.embed_url,
      thumbnailUrl: asset.thumbnail_url || "",
      matchReference: asset.match_reference || "",
      lotgReference: asset.lotg_reference || "",
      videoCategory: asset.video_category || "Foul Recognition",
      difficulty: asset.difficulty,
      durationSeconds: asset.duration_seconds ? String(asset.duration_seconds) : "",
      startSeconds: String(asset.start_seconds),
      endSeconds: asset.end_seconds ? String(asset.end_seconds) : "",
      seekPolicy: asset.seek_policy,
    });
    setAssetDialogOpen(true);
  };

  const buildEmbedUrl = () => {
    const parsed = parseLearningVideoUrl(assetForm.sourceUrl);
    if (!parsed) throw new Error("Gunakan URL YouTube atau Vimeo yang valid");
    if (assetForm.provider === "youtube") {
      if (parsed.type !== "youtube") throw new Error("URL YouTube tidak sesuai provider yang dipilih");
      const start = Number(assetForm.startSeconds || 0);
      const end = assetForm.endSeconds ? Number(assetForm.endSeconds) : null;
      return `https://www.youtube.com/embed/${parsed.id}?enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}&rel=0&playsinline=1&start=${start}${end ? `&end=${end}` : ""}`;
    }
    if (parsed.type !== "vimeo") throw new Error("URL Vimeo tidak sesuai provider yang dipilih");
    const hash = "hash" in parsed ? parsed.hash : undefined;
    const hashParam = hash ? `h=${encodeURIComponent(hash)}&` : "";
    const start = Number(assetForm.startSeconds || 0);
    const end = assetForm.endSeconds ? Number(assetForm.endSeconds) : null;
    return `https://player.vimeo.com/video/${parsed.id}?${hashParam}dnt=1&controls=1&autopause=1&start_time=${start}${end ? `&end_time=${end}` : ""}`;
  };

  const saveAsset = async () => {
    if (!assetForm.code.trim() || !assetForm.title.trim() || !assetForm.sourceUrl.trim()) {
      toast.error("Kode, judul, dan URL video wajib diisi");
      return;
    }
    try {
      const embedUrl = buildEmbedUrl();
      const parsed = parseLearningVideoUrl(assetForm.sourceUrl);
      const externalId = parsed?.type === "youtube" || parsed?.type === "vimeo" ? parsed.id : null;
      const payload = {
        title: assetForm.title.trim(), description: assetForm.description.trim(), embedUrl,
        externalId, thumbnailUrl: assetForm.thumbnailUrl.trim(), matchReference: assetForm.matchReference.trim(),
        lotgReference: assetForm.lotgReference.trim(), videoCategory: assetForm.videoCategory,
        difficulty: assetForm.difficulty, durationSeconds: assetForm.durationSeconds ? Number(assetForm.durationSeconds) : null,
        startSeconds: Number(assetForm.startSeconds || 0), endSeconds: assetForm.endSeconds ? Number(assetForm.endSeconds) : null,
        seekPolicy: assetForm.seekPolicy,
      };
      if (editing) {
        await updateAsset.mutateAsync({ id: editing.id, ...payload });
        toast.success("Aset video diperbarui");
      } else {
        await createAsset.mutateAsync({
          ...payload, code: assetForm.code.trim(), sport: assetForm.sport, provider: assetForm.provider,
        });
        toast.success("Aset video draft dibuat");
      }
      setAssetDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan aset video");
    }
  };

  const openQuestion = (asset: VideoAsset) => {
    setQuestionAssetId(asset.id);
    setQuestionForm((current) => ({ ...current, sport: asset.sport, lotgLaw: asset.lotg_reference || "", questionCategory: asset.video_category || "Foul Recognition", difficulty: asset.difficulty }));
    setOptions([
      { option_key: "A", option_text: "", is_correct: false },
      { option_key: "B", option_text: "", is_correct: false },
      { option_key: "C", option_text: "", is_correct: false },
      { option_key: "D", option_text: "", is_correct: false },
    ]);
    setQuestionDialogOpen(true);
  };

  const saveQuestion = async () => {
    if (!questionAssetId || !questionForm.code.trim() || !questionForm.title.trim() || !questionForm.content.trim()) {
      toast.error("Kode, judul, asset, dan isi pertanyaan wajib diisi");
      return;
    }
    if (!questionForm.isSubjective && !options.some((option) => option.is_correct)) {
      toast.error("Pertanyaan objektif memerlukan satu jawaban benar");
      return;
    }
    if (!questionForm.isSubjective && options.filter((option) => option.is_correct).length !== 1) {
      toast.error("Pertanyaan objektif hanya boleh memiliki satu jawaban benar");
      return;
    }
    try {
      await createQuestion.mutateAsync({
        code: questionForm.code.trim(), title: questionForm.title.trim(), description: questionForm.description.trim(),
        sport: questionForm.sport, lotgLaw: questionForm.lotgLaw.trim(), ruleEdition: questionForm.ruleEdition.trim(),
        questionCategory: questionForm.questionCategory, difficulty: questionForm.difficulty,
        content: questionForm.content.trim(), explanation: questionForm.explanation.trim(), referenceMaterial: questionForm.referenceMaterial.trim(),
        assetId: questionAssetId, options, isSubjective: questionForm.isSubjective,
      });
      toast.success("Pertanyaan Video Test dibuat");
      setQuestionDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan pertanyaan video");
    }
  };

  const runAction = async (action: typeof publishAsset, asset: VideoAsset, success: string) => {
    try { await action.mutateAsync(asset.id); toast.success(success); } catch (error) { toast.error(error instanceof Error ? error.message : "Aksi gagal"); }
  };

  const assets = assetsQuery.data || [];
  const videoQuestionRows = videoQuestions.data || [];

  const publishVideoQuestion = async (question: LotgQuestion) => {
    const asset = assets.find((item) => item.id === question.video_asset_id);
    if (asset?.publication_status !== "published") {
      toast.error("Terbitkan aset video terlebih dahulu");
      return;
    }
    try {
      await publishQuestion.mutateAsync(question.id);
      toast.success("Soal video diterbitkan");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menerbitkan soal video");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-bold">Bank Video Test</h1><p className="text-sm text-muted-foreground">Kelola klip YouTube/Vimeo untuk penilaian situasi pertandingan.</p></div>
        <Button onClick={openCreate}><Plus className="mr-2 h-4 w-4" />Tambah Video</Button>
      </div>

      <Card><CardHeader><CardTitle className="text-base">Aset Video</CardTitle></CardHeader><CardContent>
        {assetsQuery.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Memuat aset video...</p> : assets.length ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Video</TableHead><TableHead>Olahraga</TableHead><TableHead>Kategori</TableHead><TableHead>Waktu</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader><TableBody>{assets.map((asset)=><TableRow key={asset.id}><TableCell className="font-medium">{asset.code}</TableCell><TableCell><p className="max-w-sm font-medium">{asset.title}</p><p className="max-w-sm truncate text-xs text-muted-foreground">{asset.provider} · {asset.external_id || "-"}</p></TableCell><TableCell>{asset.sport}</TableCell><TableCell>{asset.video_category || "-"}</TableCell><TableCell>{asset.start_seconds}-{asset.end_seconds ?? "akhir"} dtk</TableCell><TableCell><Badge variant={asset.publication_status === "published" ? "default" : "outline"}>{asset.publication_status}</Badge></TableCell><TableCell><div className="flex justify-end gap-1"><Button size="icon" variant="ghost" title="Preview" onClick={()=>setPreview(asset)}><Eye className="h-4 w-4"/></Button><Button size="icon" variant="ghost" title="Edit" onClick={()=>openEdit(asset)}>✎</Button><Button size="sm" variant="outline" onClick={()=>openQuestion(asset)}>Tambah Soal</Button><Button size="icon" variant="ghost" title="Terbitkan" onClick={()=>void runAction(publishAsset,asset,"Video Test diterbitkan")}><CheckCircle2 className="h-4 w-4"/></Button><Button size="icon" variant="ghost" title="Arsipkan" onClick={()=>void runAction(archiveAsset,asset,"Video Test diarsipkan")}><Archive className="h-4 w-4"/></Button></div></TableCell></TableRow>)}</TableBody></Table></div> : <p className="py-8 text-center text-sm text-muted-foreground">Belum ada aset video.</p>}
      </CardContent></Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Pertanyaan Video Test</CardTitle></CardHeader>
        <CardContent>
          {videoQuestions.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Memuat pertanyaan video...</p> : videoQuestionRows.length ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Kode</TableHead><TableHead>Pertanyaan</TableHead><TableHead>Aset Video</TableHead><TableHead>Status soal</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader><TableBody>{videoQuestionRows.map((question) => {
            const asset = assets.find((item) => item.id === question.video_asset_id);
            return <TableRow key={question.id}>
              <TableCell className="font-medium">{question.code}</TableCell>
              <TableCell>{question.title}</TableCell>
              <TableCell>{asset ? <div><p>{asset.title}</p><Badge variant={asset.publication_status === "published" ? "default" : "outline"}>{asset.publication_status}</Badge></div> : "Aset tidak ditemukan"}</TableCell>
              <TableCell><Badge variant={question.publication_status === "published" ? "default" : "outline"}>{question.publication_status}</Badge></TableCell>
              <TableCell className="text-right">{question.publication_status !== "published" && <Button size="sm" variant="outline" disabled={publishQuestion.isPending || asset?.publication_status !== "published"} title={asset?.publication_status === "published" ? "Terbitkan soal" : "Terbitkan aset video terlebih dahulu"} onClick={() => void publishVideoQuestion(question)}><CheckCircle2 className="mr-2 h-4 w-4"/>Terbitkan</Button>}</TableCell>
            </TableRow>;
          })}</TableBody></Table></div> : <p className="py-8 text-center text-sm text-muted-foreground">Belum ada pertanyaan video.</p>}
        </CardContent>
      </Card>

      <Dialog open={assetDialogOpen} onOpenChange={setAssetDialogOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{editing ? "Edit Aset Video" : "Tambah Aset Video"}</DialogTitle></DialogHeader><div className="grid gap-3 md:grid-cols-2"><Input placeholder="Kode aset" value={assetForm.code} disabled={Boolean(editing)} onChange={(event)=>setAssetForm({...assetForm,code:event.target.value})}/><Input placeholder="Judul video" value={assetForm.title} onChange={(event)=>setAssetForm({...assetForm,title:event.target.value})}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={assetForm.provider} disabled={Boolean(editing)} onChange={(event)=>setAssetForm({...assetForm,provider:event.target.value as "youtube"|"vimeo"})}><option value="youtube">YouTube</option><option value="vimeo">Vimeo</option></select><select className="h-10 rounded-md border bg-background px-3 text-sm" value={assetForm.sport} disabled={Boolean(editing)} onChange={(event)=>setAssetForm({...assetForm,sport:event.target.value as "football"|"futsal"})}><option value="football">Sepak Bola</option><option value="futsal">Futsal</option></select><Input className="md:col-span-2" placeholder="URL YouTube atau Vimeo" value={assetForm.sourceUrl} onChange={(event)=>setAssetForm({...assetForm,sourceUrl:event.target.value})}/><Input className="md:col-span-2" placeholder="URL thumbnail (opsional)" value={assetForm.thumbnailUrl} onChange={(event)=>setAssetForm({...assetForm,thumbnailUrl:event.target.value})}/><Textarea className="md:col-span-2" placeholder="Deskripsi" value={assetForm.description} onChange={(event)=>setAssetForm({...assetForm,description:event.target.value})}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={assetForm.videoCategory} onChange={(event)=>setAssetForm({...assetForm,videoCategory:event.target.value})}>{videoCategories.map((category)=><option key={category} value={category}>{category}</option>)}</select><select className="h-10 rounded-md border bg-background px-3 text-sm" value={assetForm.difficulty} onChange={(event)=>setAssetForm({...assetForm,difficulty:event.target.value as VideoAsset["difficulty"]})}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="expert">Expert</option></select><Input placeholder="Rujukan match" value={assetForm.matchReference} onChange={(event)=>setAssetForm({...assetForm,matchReference:event.target.value})}/><Input placeholder="Rujukan LOTG" value={assetForm.lotgReference} onChange={(event)=>setAssetForm({...assetForm,lotgReference:event.target.value})}/><Input type="number" min="0" placeholder="Durasi detik" value={assetForm.durationSeconds} onChange={(event)=>setAssetForm({...assetForm,durationSeconds:event.target.value})}/><Input type="number" min="0" placeholder="Mulai detik" value={assetForm.startSeconds} onChange={(event)=>setAssetForm({...assetForm,startSeconds:event.target.value})}/><Input type="number" min="1" placeholder="Selesai detik" value={assetForm.endSeconds} onChange={(event)=>setAssetForm({...assetForm,endSeconds:event.target.value})}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={assetForm.seekPolicy} onChange={(event)=>setAssetForm({...assetForm,seekPolicy:event.target.value as VideoAsset["seek_policy"]})}><option value="free">Seek bebas</option><option value="restricted">Seek terbatas</option><option value="no_seek">Tanpa seek</option></select></div><DialogFooter><Button variant="outline" onClick={()=>setAssetDialogOpen(false)}>Batal</Button><Button disabled={createAsset.isPending||updateAsset.isPending} onClick={()=>void saveAsset()}>{editing?"Simpan Perubahan":"Simpan Draft"}</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={questionDialogOpen} onOpenChange={setQuestionDialogOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>Tambah Pertanyaan Video Test</DialogTitle></DialogHeader><div className="grid gap-3 md:grid-cols-2"><Input placeholder="Kode pertanyaan" value={questionForm.code} onChange={(event)=>setQuestionForm({...questionForm,code:event.target.value})}/><Input placeholder="Judul pertanyaan" value={questionForm.title} onChange={(event)=>setQuestionForm({...questionForm,title:event.target.value})}/><select className="h-10 rounded-md border bg-background px-3 text-sm" value={questionForm.difficulty} onChange={(event)=>setQuestionForm({...questionForm,difficulty:event.target.value as VideoAsset["difficulty"]})}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="expert">Expert</option></select><select className="h-10 rounded-md border bg-background px-3 text-sm" value={questionForm.questionCategory} onChange={(event)=>setQuestionForm({...questionForm,questionCategory:event.target.value})}>{videoCategories.map((category)=><option key={category} value={category}>{category}</option>)}</select><Input placeholder="Rujukan LOTG" value={questionForm.lotgLaw} onChange={(event)=>setQuestionForm({...questionForm,lotgLaw:event.target.value})}/><Input placeholder="Edisi aturan" value={questionForm.ruleEdition} onChange={(event)=>setQuestionForm({...questionForm,ruleEdition:event.target.value})}/><Textarea className="md:col-span-2" placeholder="Pertanyaan atau situasi" value={questionForm.content} onChange={(event)=>setQuestionForm({...questionForm,content:event.target.value})}/><Textarea className="md:col-span-2" placeholder="Pembahasan / keputusan instruktur" value={questionForm.explanation} onChange={(event)=>setQuestionForm({...questionForm,explanation:event.target.value})}/><Input className="md:col-span-2" placeholder="Materi rujukan" value={questionForm.referenceMaterial} onChange={(event)=>setQuestionForm({...questionForm,referenceMaterial:event.target.value})}/><label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={questionForm.isSubjective} onChange={(event)=>setQuestionForm({...questionForm,isSubjective:event.target.checked})}/>Pertanyaan subjektif, memerlukan review instruktur</label>{!questionForm.isSubjective&&<div className="space-y-2 md:col-span-2">{options.map((option,index)=><div key={index} className="grid grid-cols-[56px_1fr_90px] items-center gap-2"><Input value={option.option_key} onChange={(event)=>setOptions((current)=>current.map((item,itemIndex)=>itemIndex===index?{...item,option_key:event.target.value}:item))}/><Input placeholder={`Pilihan ${option.option_key}`} value={option.option_text} onChange={(event)=>setOptions((current)=>current.map((item,itemIndex)=>itemIndex===index?{...item,option_text:event.target.value}:item))}/><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={option.is_correct} onChange={(event)=>setOptions((current)=>current.map((item,itemIndex)=>itemIndex===index?{...item,is_correct:event.target.checked}:item))}/>Benar</label></div>)}</div>}</div><DialogFooter><Button variant="outline" onClick={()=>setQuestionDialogOpen(false)}>Batal</Button><Button disabled={createQuestion.isPending} onClick={()=>void saveQuestion()}>Simpan Pertanyaan</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={Boolean(preview)} onOpenChange={(open)=>!open&&setPreview(null)}><DialogContent className="sm:max-w-3xl"><DialogHeader><DialogTitle>{preview?.title}</DialogTitle></DialogHeader>{preview&&<div className="space-y-3"><div className="flex flex-wrap gap-2"><Badge>{preview.provider}</Badge><Badge variant="outline">{preview.video_category}</Badge><Badge variant="outline">{preview.difficulty}</Badge></div>{parsedPreview?<LearningVideoPlayer url={preview.embed_url} resumeSeconds={preview.start_seconds} seekSeconds={0}/>:<p className="text-sm text-destructive">URL preview tidak dapat diproses.</p>}</div>}</DialogContent></Dialog>
    </div>
  );
}
