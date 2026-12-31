import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();

describe("quiz video test stage 4", () => {
  it("provides mirrored Stage 4 migration", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230080000_add_quiz_video_test_stage4.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230080000_add_quiz_video_test_stage4.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("supports YouTube/Vimeo assets and timestamp controls", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230080000_add_quiz_video_test_stage4.sql`, "utf8");
    expect(migration).toContain("Provider must be youtube or vimeo");
    expect(migration).toContain("youtube.com/embed");
    expect(migration).toContain("player.vimeo.com/video");
    expect(migration).toContain("p_start_seconds");
    expect(migration).toContain("p_end_seconds");
  });

  it("creates objective and subjective video questions", () => {
    const migration = readFileSync(`${root}/supabase/migrations/20261230080000_add_quiz_video_test_stage4.sql`, "utf8");
    expect(migration).toContain("quiz_create_video_question_rpc");
    expect(migration).toContain("Objective video questions require exactly one correct option");
    expect(migration).toContain("video_asset_id");
    expect(migration).toContain("p_video_asset_id");
  });

  it("lets administrators publish draft video questions after their asset is published", () => {
    const component = readFileSync(`${root}/src/components/quiz/VideoTestManager.tsx`, "utf8");
    const hook = readFileSync(`${root}/src/hooks/useQuizLotgBank.ts`, "utf8");
    expect(component).toContain('useQuizLotgQuestions({ questionType: "video_test" })');
    expect(component).toContain("publishQuestion.mutateAsync(question.id)");
    expect(component).toContain("Terbitkan aset video terlebih dahulu");
    expect(hook).toContain('"quiz_publish_question_rpc"');
  });

  it("contains Stage 4 route and Vimeo hash parsing", () => {
    const route = readFileSync(`${root}/src/routes/admin.video-tests.tsx`, "utf8");
    const player = readFileSync(`${root}/src/components/learning/LearningVideoPlayer.tsx`, "utf8");
    expect(route).toContain("/admin/video-tests");
    expect(player).toContain("parsed.hash");
  });
});
