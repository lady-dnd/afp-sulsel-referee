import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useParams, useNavigate } from "@/lib/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  FileText,
  Play,
  ExternalLink,
} from "lucide-react";
import {
  useLearningMaterial,
  useLearningProgress,
  useMarkComplete,
  useMarkIncomplete,
  useUpdateLearningVideoProgress,
  getCategoryLabel,
  getDifficultyLabel,
  getDifficultyColor,
} from "@/hooks/useLearning";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { LearningVideoPlayer, parseLearningVideoUrl } from "@/components/learning/LearningVideoPlayer";
import { useLearningQuizzes, useLearningQuizAttempts } from "@/hooks/useLearningQuiz";

const LearningMaterialDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: material, isLoading } = useLearningMaterial(id || "");
  const { data: progress } = useLearningProgress();
  const markComplete = useMarkComplete();
  const markIncomplete = useMarkIncomplete();
  const updateVideoProgress = useUpdateLearningVideoProgress();
  const learningQuizzes = useLearningQuizzes(id);
  const quizAttempts = useLearningQuizAttempts();
  const [watchPercentage, setWatchPercentage] = useState(0);
  const [seekSeconds, setSeekSeconds] = useState(0);
  const progressSaveTimer = useRef<number | null>(null);

  const materialProgress = progress?.find((p) => p.material_id === id);
  const isCompleted = materialProgress?.is_completed;
  const resumeSeconds = materialProgress?.last_position_seconds || 0;

  useEffect(() => {
    setWatchPercentage(materialProgress?.watch_percentage || 0);
  }, [materialProgress?.watch_percentage]);

  const chapters = useMemo(() => {
    const matches = Array.from((material?.content || "").matchAll(/(?:^|\n)[*-]?\s*(\d{1,2}:\d{2})\s*[–-]\s*(.+)$/gm));
    return matches.map((match) => {
      const [minutes, seconds] = match[1].split(":").map(Number);
      return { seconds: minutes * 60 + seconds, label: match[2].trim() };
    });
  }, [material?.content]);

  const handleVideoProgress = (positionSeconds: number, durationSeconds: number, percentage: number) => {
    setWatchPercentage(percentage);
    if (progressSaveTimer.current) window.clearTimeout(progressSaveTimer.current);
    progressSaveTimer.current = window.setTimeout(() => {
      updateVideoProgress.mutate({
        materialId: id || "",
        lastPositionSeconds: positionSeconds,
        durationSeconds,
        watchPercentage: percentage,
      });
    }, 5000);
  };

  useEffect(() => () => {
    if (progressSaveTimer.current) window.clearTimeout(progressSaveTimer.current);
  }, []);

  const handleToggleComplete = async () => {
    if (!id) return;
    if (!isCompleted && material?.video_url && parseLearningVideoUrl(material.video_url) && watchPercentage < 90) {
      toast.error("Tonton video minimal 90% untuk menandai materi selesai.");
      return;
    }

    try {
      if (isCompleted) {
        await markIncomplete.mutateAsync(id);
        toast.success("Materi ditandai belum selesai");
      } else {
        await markComplete.mutateAsync(id);
        toast.success("Materi ditandai selesai! 🎉");
      }
    } catch {
      toast.error("Gagal memperbarui status");
    }
  };

  // Simple markdown renderer
  const renderContent = (content: string) => {
    const lines = content.split("\n");
    const elements: React.ReactElement[] = [];
    let listItems: string[] = [];
    let listType: "ul" | "ol" | null = null;

    const flushList = () => {
      if (listItems.length > 0) {
        const ListTag = listType === "ol" ? "ol" : "ul";
        elements.push(
          <ListTag
            key={elements.length}
            className={cn(
              "mb-4 ml-6",
              listType === "ol" ? "list-decimal" : "list-disc"
            )}
          >
            {listItems.map((item, i) => (
              <li key={i} className="mb-1">
                {renderInline(item)}
              </li>
            ))}
          </ListTag>
        );
        listItems = [];
        listType = null;
      }
    };

    const renderInline = (text: string) => {
      const parts: Array<string | React.ReactElement> = [];
      const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
      let lastIndex = 0;
      let match: RegExpExecArray | null;
      let keyIndex = 0;

      while ((match = tokenRegex.exec(text)) !== null) {
        if (match.index > lastIndex) {
          parts.push(text.slice(lastIndex, match.index));
        }
        const token = match[0];
        if (token.startsWith("**") && token.endsWith("**")) {
          parts.push(<strong key={keyIndex++}>{token.slice(2, -2)}</strong>);
        } else if (token.startsWith("`") && token.endsWith("`")) {
          parts.push(<code key={keyIndex++}>{token.slice(1, -1)}</code>);
        }
        lastIndex = tokenRegex.lastIndex;
      }
      if (lastIndex < text.length) {
        parts.push(text.slice(lastIndex));
      }
      return <span>{parts}</span>;
    };

    lines.forEach((line, index) => {
      // Headers
      if (line.startsWith("# ")) {
        flushList();
        elements.push(
          <h1 key={index} className="text-2xl font-bold mb-4 mt-6">
            {line.slice(2)}
          </h1>
        );
      } else if (line.startsWith("## ")) {
        flushList();
        elements.push(
          <h2 key={index} className="text-xl font-semibold mb-3 mt-5">
            {line.slice(3)}
          </h2>
        );
      } else if (line.startsWith("### ")) {
        flushList();
        elements.push(
          <h3 key={index} className="text-lg font-medium mb-2 mt-4">
            {line.slice(4)}
          </h3>
        );
      }
      // Numbered list
      else if (/^\d+\.\s/.test(line)) {
        if (listType !== "ol") {
          flushList();
          listType = "ol";
        }
        listItems.push(line.replace(/^\d+\.\s/, ""));
      }
      // Bullet list
      else if (line.startsWith("- ")) {
        if (listType !== "ul") {
          flushList();
          listType = "ul";
        }
        listItems.push(line.slice(2));
      }
      // Empty line
      else if (line.trim() === "") {
        flushList();
      }
      // Regular paragraph
      else {
        flushList();
        elements.push(
          <p key={index} className="mb-3 text-foreground/90 leading-relaxed">
            {renderInline(line)}
          </p>
        );
      }
    });

    flushList();
    return elements;
  };

  if (isLoading) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-[400px]" />
        </div>
      </AppLayout>
    );
  }

  if (!material) {
    return (
      <AppLayout>
        <div className="text-center py-12">
          <h2 className="text-lg font-medium">Materi tidak ditemukan</h2>
          <Button variant="link" onClick={() => navigate("/referee/learning")}>
            Kembali ke daftar materi
          </Button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Back button */}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate("/referee/learning")}
          className="mb-2"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Kembali
        </Button>

        {/* Header */}
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{getCategoryLabel(material.category)}</Badge>
            <Badge className={getDifficultyColor(material.difficulty_level || "basic")}>
              {getDifficultyLabel(material.difficulty_level || "basic")}
            </Badge>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold">{material.title}</h1>
          {material.description && (
            <p className="text-muted-foreground">{material.description}</p>
          )}
        </div>

        {/* Media */}
        {(material.video_url || material.pdf_url) && (
          <div className="space-y-4">
            {material.video_url && (
              <LearningVideoPlayer
                url={material.video_url}
                resumeSeconds={resumeSeconds}
                seekSeconds={seekSeconds}
                onProgress={handleVideoProgress}
              />
            )}
            {chapters.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Penanda Waktu</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {chapters.map((chapter) => (
                    <Button
                      key={`${chapter.seconds}-${chapter.label}`}
                      variant="outline"
                      size="sm"
                      className="justify-start"
                      onClick={() => setSeekSeconds(chapter.seconds)}
                    >
                      <Play className="mr-2 h-4 w-4" />
                      {Math.floor(chapter.seconds / 60)}:{String(chapter.seconds % 60).padStart(2, "0")} — {chapter.label}
                    </Button>
                  ))}
                </CardContent>
              </Card>
            )}
            <div className="flex flex-wrap gap-3">
            {material.pdf_url && (
              <Button variant="outline" asChild>
                <a
                  href={material.pdf_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileText className="h-4 w-4 mr-2" />
                  Download PDF
                  <ExternalLink className="h-3 w-3 ml-1" />
                </a>
              </Button>
            )}
            </div>
          </div>
        )}

        {/* Content */}
        <Card>
          <CardContent className="pt-6 prose prose-sm max-w-none">
            {renderContent(material.content || "")}
          </CardContent>
        </Card>

        {learningQuizzes.data && learningQuizzes.data.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Kuis Pemahaman</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {learningQuizzes.data.map((quiz) => {
                const attempts = quizAttempts.data?.filter((attempt) => attempt.quiz_id === quiz.id) || [];
                const passed = attempts.some((attempt) => attempt.passed);
                return (
                  <div key={quiz.id} className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium">{quiz.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {quiz.passing_score}% untuk lulus · {attempts.length}/{quiz.max_attempts || "Tidak terbatas"} percobaan
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={passed ? "outline" : "default"}
                      className="min-h-10"
                      onClick={() => navigate(`/referee/quiz/${quiz.id}`)}
                      disabled={!passed && Boolean(quiz.max_attempts) && attempts.length >= quiz.max_attempts!}
                    >
                      {passed ? "Lihat/Ikuti Lagi" : "Kerjakan Kuis"}
                    </Button>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        )}

        {/* Complete button */}
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {isCompleted ? (
                  <CheckCircle2 className="h-6 w-6 text-green-500" />
                ) : (
                  <Circle className="h-6 w-6 text-muted-foreground" />
                )}
                <div>
                  <p className="font-medium">
                    {isCompleted ? "Materi selesai!" : "Tandai sebagai selesai"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {isCompleted
                      ? "Klik untuk membatalkan"
                      : material?.video_url && watchPercentage < 90
                        ? `Tonton video minimal 90% (${Math.round(watchPercentage)}%)`
                        : "Setelah Anda memahami materi ini"}
                  </p>
                </div>
              </div>
              <Button
                onClick={handleToggleComplete}
                variant={isCompleted ? "outline" : "default"}
                disabled={markComplete.isPending || markIncomplete.isPending || (!isCompleted && Boolean(material?.video_url) && watchPercentage < 90)}
              >
                {isCompleted ? "Batalkan" : "Selesai"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};

export const Route = createFileRoute("/referee/learning/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Detail Materi \u2014 AFP Sulsel" },
      { name: "description", content: "Detail Materi \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Detail Materi \u2014 AFP Sulsel" },
      { property: "og:description", content: "Detail Materi \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole="wasit" requireProfileComplete>
      <LearningMaterialDetail />
    </ProtectedRoute>
  ),
});
