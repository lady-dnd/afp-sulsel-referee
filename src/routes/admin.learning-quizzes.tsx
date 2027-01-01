import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Plus, Settings2 } from "lucide-react";
import { useNavigate } from "@/lib/navigation";
import { useLearningMaterials } from "@/hooks/useLearning";
import { LotgQuestionBank } from "@/components/quiz/LotgQuestionBank";
import {
  useAddAdminLearningQuizQuestion,
  useAdminLearningQuizQuestions,
  useAdminLearningQuizzes,
  useCreateAdminLearningQuiz,
  useUpdateAdminLearningQuiz,
} from "@/hooks/useAdminLearningQuiz";

function AdminLearningQuizzes() {
  const navigate = useNavigate();
  const quizzes = useAdminLearningQuizzes();
  const materials = useLearningMaterials();
  const createQuiz = useCreateAdminLearningQuiz();
  const addQuestion = useAddAdminLearningQuizQuestion();
  const updateQuiz = useUpdateAdminLearningQuiz();
  const [selectedQuizId, setSelectedQuizId] = useState("");
  const questions = useAdminLearningQuizQuestions(selectedQuizId);

  const [quizForm, setQuizForm] = useState({
    material_id: "",
    title: "",
    description: "",
    time_limit_minutes: "",
    passing_score: "80",
    max_attempts: "",
  });
  const [questionForm, setQuestionForm] = useState({
    question_type: "multiple_choice" as "multiple_choice" | "true_false" | "video_case",
    prompt: "",
    video_url: "",
    option_a: "",
    option_b: "",
    option_c: "",
    option_d: "",
    correct_answer: "",
    explanation: "",
    law_reference: "",
  });

  const quizOptions = useMemo(() => quizzes.data || [], [quizzes.data]);

  const handleCreateQuiz = async () => {
    if (!quizForm.title.trim()) return;
    await createQuiz.mutateAsync({
      material_id: quizForm.material_id || null,
      title: quizForm.title.trim(),
      description: quizForm.description.trim(),
      time_limit_minutes: quizForm.time_limit_minutes ? Number(quizForm.time_limit_minutes) : null,
      passing_score: Number(quizForm.passing_score || 80),
      max_attempts: quizForm.max_attempts ? Number(quizForm.max_attempts) : null,
      shuffle_questions: true,
      shuffle_answers: true,
      is_published: false,
    });
    setQuizForm({ material_id: "", title: "", description: "", time_limit_minutes: "", passing_score: "80", max_attempts: "" });
  };

  const handleAddQuestion = async () => {
    if (!selectedQuizId || !questionForm.prompt.trim() || !questionForm.correct_answer.trim()) return;
    const options = questionForm.question_type === "true_false"
      ? ["Benar", "Salah"]
      : [questionForm.option_a, questionForm.option_b, questionForm.option_c, questionForm.option_d]
          .filter((option) => option.trim())
          .map((text, index) => ({ id: String.fromCharCode(65 + index), text: text.trim() }));
    await addQuestion.mutateAsync({
      quiz_id: selectedQuizId,
      question_type: questionForm.question_type,
      prompt: questionForm.prompt.trim(),
      video_url: questionForm.video_url.trim(),
      options,
      correct_answer: questionForm.correct_answer.trim(),
      explanation: questionForm.explanation.trim(),
      law_reference: questionForm.law_reference.trim(),
      sort_order: (questions.data?.length || 0) + 1,
    });
    setQuestionForm({ question_type: "multiple_choice", prompt: "", video_url: "", option_a: "", option_b: "", option_c: "", option_d: "", correct_answer: "", explanation: "", law_reference: "" });
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5 pb-10">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/admin/learning")}><ArrowLeft className="mr-2 h-4 w-4" />Materi</Button>
          <div>
            <h1 className="text-2xl font-bold">Bank Soal &amp; Kuis</h1>
            <p className="text-sm text-muted-foreground">Kelola LOTG Quiz dan Video Test</p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <Card>
            <CardHeader><CardTitle className="text-base">Buat Kuis Baru</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Input placeholder="Judul kuis" value={quizForm.title} onChange={(event) => setQuizForm((current) => ({ ...current, title: event.target.value }))} />
              <Textarea placeholder="Deskripsi" value={quizForm.description} onChange={(event) => setQuizForm((current) => ({ ...current, description: event.target.value }))} />
              <label className="block text-xs text-muted-foreground">Materi terkait
                <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={quizForm.material_id} onChange={(event) => setQuizForm((current) => ({ ...current, material_id: event.target.value }))}>
                  <option value="">Tidak terikat</option>
                  {(materials.data || []).map((material) => <option key={material.id} value={material.id}>{material.title}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <Input type="number" placeholder="Menit" value={quizForm.time_limit_minutes} onChange={(event) => setQuizForm((current) => ({ ...current, time_limit_minutes: event.target.value }))} />
                <Input type="number" placeholder="Nilai lulus" value={quizForm.passing_score} onChange={(event) => setQuizForm((current) => ({ ...current, passing_score: event.target.value }))} />
                <Input type="number" placeholder="Max coba" value={quizForm.max_attempts} onChange={(event) => setQuizForm((current) => ({ ...current, max_attempts: event.target.value }))} />
              </div>
              <Button className="min-h-10 w-full" disabled={createQuiz.isPending} onClick={() => void handleCreateQuiz()}><Plus className="mr-2 h-4 w-4" />Buat Kuis Draft</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Daftar Kuis</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {quizOptions.map((quiz) => (
                <div key={quiz.id} className="flex min-h-14 items-center justify-between gap-2 rounded-md border px-3 py-2">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelectedQuizId(quiz.id)}>
                    <span className="block truncate font-medium">{quiz.title}</span>
                    <span className="text-xs text-muted-foreground">Lulus {quiz.passing_score}%</span>
                  </button>
                  <Badge variant={quiz.is_published ? "default" : "outline"}>{quiz.is_published ? "Terbit" : "Draft"}</Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-10"
                    disabled={updateQuiz.isPending}
                    onClick={() => void updateQuiz.mutateAsync({ id: quiz.id, is_published: !quiz.is_published })}
                  >
                    {quiz.is_published ? "Arsipkan" : "Terbitkan"}
                  </Button>
                </div>
              ))}
              {quizOptions.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Belum ada kuis.</p>}
            </CardContent>
          </Card>
        </div>

        {selectedQuizId && (
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Settings2 className="h-5 w-5" />Bank Soal</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-muted-foreground">Jenis soal
                  <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={questionForm.question_type} onChange={(event) => setQuestionForm((current) => ({ ...current, question_type: event.target.value as typeof current.question_type }))}>
                    <option value="multiple_choice">Pilihan Ganda</option>
                    <option value="true_false">Benar/Salah</option>
                    <option value="video_case">Video Test</option>
                  </select>
                </label>
                {questionForm.question_type === "video_case" && <Input placeholder="URL klip video" value={questionForm.video_url} onChange={(event) => setQuestionForm((current) => ({ ...current, video_url: event.target.value }))} />}
              </div>
              <Textarea placeholder="Pertanyaan / situasi" value={questionForm.prompt} onChange={(event) => setQuestionForm((current) => ({ ...current, prompt: event.target.value }))} />
              {questionForm.question_type === "multiple_choice" && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {["A", "B", "C", "D"].map((letter) => (
                    <Input key={letter} placeholder={`Pilihan ${letter}`} value={questionForm[`option_${letter.toLowerCase()}` as "option_a" | "option_b" | "option_c" | "option_d"]} onChange={(event) => setQuestionForm((current) => ({ ...current, [`option_${letter.toLowerCase()}`]: event.target.value }))} />
                  ))}
                </div>
              )}
              {questionForm.question_type === "true_false" ? (
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={questionForm.correct_answer} onChange={(event) => setQuestionForm((current) => ({ ...current, correct_answer: event.target.value }))}>
                  <option value="">Jawaban benar</option><option value="Benar">Benar</option><option value="Salah">Salah</option>
                </select>
              ) : (
                <Input placeholder="Jawaban benar (A/B/C/D atau teks pilihan)" value={questionForm.correct_answer} onChange={(event) => setQuestionForm((current) => ({ ...current, correct_answer: event.target.value }))} />
              )}
              <Input placeholder="Rujukan Law" value={questionForm.law_reference} onChange={(event) => setQuestionForm((current) => ({ ...current, law_reference: event.target.value }))} />
              <Textarea placeholder="Pembahasan jawaban" value={questionForm.explanation} onChange={(event) => setQuestionForm((current) => ({ ...current, explanation: event.target.value }))} />
              <Button className="min-h-10" disabled={addQuestion.isPending} onClick={() => void handleAddQuestion()}><Plus className="mr-2 h-4 w-4" />Tambah Soal</Button>

              <div className="space-y-2 pt-2">
                {(questions.data || []).map((question, index) => (
                  <div key={question.id} className="rounded-md border p-3">
                    <p className="text-sm font-medium">{index + 1}. {question.prompt}</p>
                    {question.law_reference && <p className="mt-1 text-xs text-muted-foreground">Rujukan: {question.law_reference}</p>}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/admin/learning-quizzes")({
  head: () => createContentRouteHead("Kuis Pembelajaran Wasit - AFP Sulsel", "Kelola kuis pembelajaran dan materi untuk wasit."),
  ssr: false,
  component: () => (
    <ProtectedRoute requireRole={["super_admin","admin_provinsi"]} requireProfileComplete>
      <AppLayout>
        <div className="mx-auto max-w-7xl px-4 py-5">
          <LotgQuestionBank />
        </div>
      </AppLayout>
    </ProtectedRoute>
  ),
});
