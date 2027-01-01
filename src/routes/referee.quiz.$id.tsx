import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, CheckCircle2, Clock3, XCircle } from "lucide-react";
import { useParams, useNavigate } from "@/lib/navigation";
import { useLearningQuiz, useSubmitLearningQuiz } from "@/hooks/useLearningQuiz";
import { LearningVideoPlayer } from "@/components/learning/LearningVideoPlayer";

function shuffle<T>(items: T[]) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const target = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[target]] = [copy[target], copy[index]];
  }
  return copy;
}

function RefereeQuiz() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const quizQuery = useLearningQuiz(id || "");
  const submitQuiz = useSubmitLearningQuiz();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [startedAt] = useState(() => Date.now());
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState<Awaited<ReturnType<typeof submitQuiz.mutateAsync>> | null>(null);

  const questions = useMemo(() => {
    if (!quizQuery.data) return [];
    const ordered = quizQuery.data.questions;
    const questionList = quizQuery.data.quiz.shuffle_questions ? shuffle(ordered) : ordered;
    if (!quizQuery.data.quiz.shuffle_answers) return questionList;
    return questionList.map((question) => ({
      ...question,
      options: Array.isArray(question.options) ? shuffle<any>(question.options) : question.options,
    }));
  }, [quizQuery.data]);

  useEffect(() => {
    const limit = quizQuery.data?.quiz.time_limit_minutes;
    if (!limit) return;
    setRemainingSeconds(limit * 60);
  }, [quizQuery.data?.quiz.time_limit_minutes]);

  useEffect(() => {
    if (remainingSeconds === null || submitted) return;
    if (remainingSeconds <= 0) {
      void handleSubmit(true);
      return;
    }
    const timer = window.setTimeout(() => setRemainingSeconds((value) => (value === null ? null : value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [remainingSeconds, submitted]);

  const answeredCount = Object.keys(answers).length;
  const progressPercent = questions.length ? (answeredCount / questions.length) * 100 : 0;

  const handleSubmit = async (auto = false) => {
    if (submitQuiz.isPending || submitted) return;
    const unanswered = questions.filter((question) => !answers[question.id]);
    if (!auto && unanswered.length > 0) {
      return;
    }
    const elapsed = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    try {
      const result = await submitQuiz.mutateAsync({
        quizId: id || "",
        answers: questions
          .filter((question) => answers[question.id])
          .map((question) => ({ question_id: question.id, answer: answers[question.id] })),
        timeTakenSeconds: elapsed,
      });
      setSubmitted(result);
    } catch {
      return;
    }
  };

  if (quizQuery.isLoading) {
    return <AppLayout><Skeleton className="h-96 w-full" /></AppLayout>;
  }

  if (quizQuery.isError || !quizQuery.data) {
    return <AppLayout><Card><CardContent className="py-10 text-center"><p className="font-medium">Kuis tidak tersedia</p><Button variant="outline" className="mt-4" onClick={() => navigate("/referee/learning")}>Kembali</Button></CardContent></Card></AppLayout>;
  }

  const quiz = quizQuery.data.quiz;

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl space-y-5 pb-24">
        <Button variant="ghost" size="sm" onClick={() => navigate("/referee/learning")}> 
          <ArrowLeft className="mr-2 h-4 w-4" />Kembali
        </Button>

        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>{quiz.title}</CardTitle>
                {quiz.description && <p className="mt-2 text-sm text-muted-foreground">{quiz.description}</p>}
              </div>
              {remainingSeconds !== null && !submitted && (
                <Badge variant="outline" className="min-h-8 shrink-0 tabular-nums">
                  <Clock3 className="mr-1 h-4 w-4" />
                  {String(Math.floor(remainingSeconds / 60)).padStart(2, "0")}:{String(remainingSeconds % 60).padStart(2, "0")}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-2 flex justify-between text-xs text-muted-foreground"><span>Jawaban terisi</span><span>{answeredCount}/{questions.length}</span></div>
            <Progress value={progressPercent} className="h-2" />
          </CardContent>
        </Card>

        {!submitted ? (
          <div className="space-y-4">
            {questions.map((question, index) => {
              const options = question.question_type === "true_false"
                ? ["Benar", "Salah"]
                : Array.isArray(question.options)
                  ? question.options.map((option) => typeof option === "string" ? { id: option, text: option } : option)
                  : [];
              return (
                <Card key={question.id}>
                  <CardHeader>
                    <div className="flex items-start gap-3">
                      <Badge variant="secondary" className="shrink-0">{index + 1}</Badge>
                      <div className="space-y-2">
                        <CardTitle className="text-base leading-6">{question.prompt}</CardTitle>
                        {question.law_reference && <p className="text-xs text-muted-foreground">Rujukan: {question.law_reference}</p>}
                      </div>
                    </div>
                  </CardHeader>
                  {question.question_type === "video_case" && question.video_url && (
                    <CardContent className="pb-0"><LearningVideoPlayer url={question.video_url} /></CardContent>
                  )}
                  <CardContent className="grid gap-2">
                    {options.map((option) => {
                      const value = typeof option === "string" ? option : option.id;
                      const label = typeof option === "string" ? option : option.text;
                      return (
                        <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm hover:border-primary/50">
                          <input
                            type="radio"
                            name={question.id}
                            value={value}
                            checked={answers[question.id] === value}
                            onChange={() => setAnswers((current) => ({ ...current, [question.id]: value }))}
                            className="h-4 w-4 accent-primary"
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })}
                  </CardContent>
                </Card>
              );
            })}

            <Button className="min-h-12 w-full" disabled={submitQuiz.isPending} onClick={() => void handleSubmit(false)}>
              {submitQuiz.isPending ? "Memproses..." : "Kirim Jawaban"}
            </Button>
            {Object.keys(answers).length < questions.length && (
              <p className="text-center text-sm text-muted-foreground">Semua soal wajib dijawab sebelum mengirim.</p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Card>
              <CardContent className="py-8 text-center">
                {submitted.passed
                  ? <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
                  : <XCircle className="mx-auto h-12 w-12 text-destructive" />}
                <p className="mt-3 text-3xl font-bold">{submitted.score}%</p>
                <p className="mt-1 font-medium">{submitted.passed ? "Kuis Lulus" : "Belum Lulus"}</p>
                <p className="mt-1 text-sm text-muted-foreground">Nilai lulus: {submitted.passing_score}%</p>
              </CardContent>
            </Card>

            {questions.map((question, index) => {
              const review = submitted.review.find((item) => item.question_id === question.id);
              return (
                <Card key={question.id}>
                  <CardHeader>
                    <div className="flex items-start gap-3">
                      {review?.correct ? <CheckCircle2 className="mt-0.5 h-5 w-5 text-success" /> : <XCircle className="mt-0.5 h-5 w-5 text-destructive" />}
                      <div>
                        <CardTitle className="text-base">Soal {index + 1}</CardTitle>
                        <p className="mt-2 text-sm">{question.prompt}</p>
                      </div>
                    </div>
                  </CardHeader>
                  {!review?.correct && (
                    <CardContent className="space-y-2 text-sm">
                      <p><span className="font-medium">Jawaban Anda:</span> {review?.selected_answer || "Tidak dijawab"}</p>
                      <p><span className="font-medium">Jawaban benar:</span> {review?.correct_answer}</p>
                      {(review?.explanation || question.explanation) && <p className="text-muted-foreground">{review?.explanation || question.explanation}</p>}
                      {(review?.law_reference || question.law_reference) && <p className="text-muted-foreground">Rujukan: {review?.law_reference || question.law_reference}</p>}
                    </CardContent>
                  )}
                </Card>
              );
            })}

            <Button variant="outline" className="min-h-12 w-full" onClick={() => navigate("/referee/learning")}>Selesai</Button>
          </div>
        )}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/referee/quiz/$id")({
  head: () => createContentRouteHead("Kuis Wasit - AFP Sulsel", "Kerjakan kuis pembelajaran dan evaluasi peraturan futsal."),
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole="wasit" requireProfileComplete>
      <RefereeQuiz />
    </ProtectedRoute>
  ),
});
