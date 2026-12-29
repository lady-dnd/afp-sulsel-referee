import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseLearningVideoUrl } from "@/components/learning/LearningVideoPlayer";

const root = process.cwd();

describe("learning video progress stage 1", () => {
  it("parses YouTube, Vimeo, and MP4 learning videos", () => {
    expect(parseLearningVideoUrl("https://youtu.be/abc123?si=test")).toEqual({ type: "youtube", id: "abc123" });
    expect(parseLearningVideoUrl("https://www.youtube.com/watch?v=xyz789")).toEqual({ type: "youtube", id: "xyz789" });
    expect(parseLearningVideoUrl("https://vimeo.com/123456789")).toEqual({ type: "vimeo", id: "123456789" });
    expect(parseLearningVideoUrl("https://vimeo.com/123456789?h=8272103f6e")).toEqual({ type: "vimeo", id: "123456789", hash: "8272103f6e" });
    expect(parseLearningVideoUrl("https://cdn.example.com/lotg.mp4")).toEqual({ type: "mp4" });
    expect(parseLearningVideoUrl("https://example.com/page")).toBeNull();
  });

  it("adds video progress columns in mirrored additive migrations", () => {
    const primary = readFileSync(`${root}/supabase/migrations/20261230020000_add_learning_video_progress.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261230020000_add_learning_video_progress.sql`, "utf8");
    expect(primary).toBe(mirror);
    expect(primary).toContain("last_position_seconds");
    expect(primary).toContain("video_duration_seconds");
    expect(primary).toContain("watch_percentage");
    expect(primary).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE/i);
  });

  it("requires 90 percent watched before course material completion", () => {
    const hook = readFileSync(`${root}/src/hooks/useLearning.ts`, "utf8");
    const detail = readFileSync(`${root}/src/routes/referee.learning.$id.tsx`, "utf8");
    expect(hook).toContain("percentage >= 90");
    expect(detail).toContain("watchPercentage < 90");
  });
});
