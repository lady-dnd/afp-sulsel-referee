import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { LearningVideoPlayer } from "@/components/learning/LearningVideoPlayer";
import { useParams } from "@/lib/navigation";
import { useQuizAssessment, useSaveQuizAnswer, useSubmitQuizAttempt } from "@/hooks/useQuizAssignments";
import { Clock3 } from "lucide-react";
import { toast } from "sonner";

function shuffle<T>(items:T[]) { const copy=[...items]; for(let i=copy.length-1;i>0;i-=1){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];} return copy; }

function RefereeAssessmentPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const assessment = useQuizAssessment(assignmentId || "");
  const saveAnswer = useSaveQuizAnswer();
  const submitAttempt = useSubmitQuizAttempt();
  const [answers,setAnswers]=useState<Record<string,string[]>>({});
  const [textAnswers,setTextAnswers]=useState<Record<string,string>>({});
  const [remaining,setRemaining]=useState<number|null>(null);
  const [result,setResult]=useState<any|null>(null);

  const questions = useMemo(() => {
    const data:any[] = assessment.data?.questions || [];
    const packageInfo=assessment.data?.package;
    const ordered=packageInfo?.randomize_questions ? shuffle(data) : data;
    if (!packageInfo?.randomize_answers) return ordered;
    return ordered.map((question:any)=>({...question,options:Array.isArray(question.options)?shuffle(question.options):[]}));
  }, [assessment.data]);

  useEffect(() => {
    const expires=assessment.data?.attempt?.expires_at;
    if (!expires) return;
    const update=()=>setRemaining(Math.max(0,Math.ceil((new Date(expires).getTime()-Date.now())/1000)));
    update();
    const timer=window.setInterval(update,1000);
    return ()=>window.clearInterval(timer);
  }, [assessment.data?.attempt?.expires_at]);

  useEffect(() => {
    if (remaining !== 0 || !assessment.data || result) return;
    void submit();
  }, [remaining]);

  const saveSelection = (questionId:string,keys:string[],textAnswer?:string) => {
    setAnswers((current)=>({...current,[questionId]:keys}));
    if (!assessment.data?.attempt?.id) return;
    void saveAnswer.mutateAsync({attemptId:assessment.data.attempt.id,questionId,selectedKeys:keys,textAnswer}).catch((error)=>toast.error(error.message));
  };

  const submit = async () => {
    if (!assessment.data?.attempt?.id || submitAttempt.isPending || result) return;
    if (!window.confirm("Kirim jawaban akhir? Jawaban tidak dapat diubah setelah dikirim.")) return;
    try {
      const submission=await submitAttempt.mutateAsync(assessment.data.attempt.id);
      setResult(submission);
    } catch (error) {
      toast.error(error instanceof Error?error.message:"Gagal mengirim assessment");
    }
  };

  if (assessment.isLoading) return <AppLayout><Skeleton className="h-96 w-full"/></AppLayout>;
  if (assessment.isError || !assessment.data) {
    const errorMessage = assessment.error instanceof Error
      ? assessment.error.message
      : "Assessment tidak tersedia atau belum ditugaskan.";
    return <AppLayout><Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Assessment tidak dapat dibuka: {errorMessage}</CardContent></Card></AppLayout>;
  }

  const answered=questions.filter((question:any)=>((answers[question.id]?.length||0)>0)||(textAnswers[question.id]?.trim())).length;

  if (result) {
    return <AppLayout><div className="mx-auto max-w-3xl space-y-5 px-4 py-5"><Card><CardContent className="py-8 text-center"><p className="text-3xl font-bold">{result.overall_score}%</p><Badge className="mt-3">{result.passing_status}</Badge><p className="mt-3 text-sm text-muted-foreground">LOTG {result.lotg_score}% · Video {result.video_score}% · Benar {result.correct_answers} · Salah {result.incorrect_answers} · Tidak dijawab {result.unanswered_questions}</p></CardContent></Card><Button className="w-full" variant="outline" onClick={()=>window.history.back()}>Kembali</Button></div></AppLayout>;
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-5 pb-24">
        <Card><CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle>{assessment.data.assignment.title}</CardTitle>{assessment.data.assignment.instructions&&<p className="mt-2 text-sm text-muted-foreground">{assessment.data.assignment.instructions}</p>}</div>{remaining!==null&&<Badge variant="outline" className="tabular-nums"><Clock3 className="mr-1 h-4 w-4"/>{String(Math.floor(remaining/3600)).padStart(2,"0")}:{String(Math.floor((remaining%3600)/60)).padStart(2,"0")}:{String(remaining%60).padStart(2,"0")}</Badge>}</div></CardHeader><CardContent><div className="mb-2 flex justify-between text-xs text-muted-foreground"><span>Progress jawaban</span><span>{answered}/{questions.length}</span></div><Progress value={questions.length?(answered/questions.length)*100:0}/></CardContent></Card>
        {questions.map((question:any,index:number)=><Card key={question.id}><CardHeader><div className="flex gap-3"><Badge variant="secondary">{index+1}</Badge><div><CardTitle className="text-base">{question.title}</CardTitle><p className="mt-2 text-sm">{question.content}</p>{question.lotg_law&&<p className="mt-1 text-xs text-muted-foreground">LOTG: {question.lotg_law}</p>}</div></div></CardHeader>{question.question_type=== "video_test"&&question.video_asset?.embed_url&&<CardContent><LearningVideoPlayer url={question.video_asset.embed_url} resumeSeconds={question.video_asset.start_seconds||0}/></CardContent>}<CardContent className="space-y-2">
          {question.question_type=== "multiple_select" ? (question.options||[]).map((option:any)=><label key={option.option_key} className="flex min-h-11 items-center gap-3 rounded-md border px-3 text-sm"><input type="checkbox" checked={(answers[question.id]||[]).includes(option.option_key)} onChange={(event)=>{const current=answers[question.id]||[];const next=event.target.checked?[...current,option.option_key]:current.filter((key)=>key!==option.option_key);saveSelection(question.id,next);}}/><span>{option.option_key}. {option.option_text}</span></label>) : question.question_type=== "case_study"||question.question_type=== "scenario_based"||question.is_subjective ? <Textarea value={textAnswers[question.id]||""} placeholder="Jawaban / analisis" onChange={(event)=>{setTextAnswers((current)=>({...current,[question.id]:event.target.value}));void saveAnswer.mutateAsync({attemptId:assessment.data.attempt.id,questionId:question.id,selectedKeys:[],textAnswer:event.target.value});}}/> : (question.options||[]).map((option:any)=><label key={option.option_key} className="flex min-h-11 items-center gap-3 rounded-md border px-3 text-sm"><input type="radio" name={question.id} checked={(answers[question.id]||[])[0]===option.option_key} onChange={()=>saveSelection(question.id,[option.option_key])}/><span>{option.option_key}. {option.option_text}</span></label>)}
        </CardContent></Card>)}
        <Button className="min-h-12 w-full" disabled={submitAttempt.isPending} onClick={()=>void submit()}>{submitAttempt.isPending?"Mengirim...":"Kirim Jawaban Akhir"}</Button>
      </div>
    </AppLayout>
  );
}

export const Route=createFileRoute("/referee/assessment/$assignmentId")({ssr:false,head:()=>createContentRouteHead("Detail Penilaian Wasit - AFP Sulsel","Kerjakan dan tinjau penilaian performa dari penugasan wasit."),component:()=> <ProtectedRoute requireRole="wasit" requireProfileComplete><RefereeAssessmentPage/></ProtectedRoute>});
