import { useEffect, useRef, useState } from "react";
import { Progress } from "@/components/ui/progress";

export interface LearningVideoPlayerProps {
  url: string;
  resumeSeconds?: number;
  seekSeconds?: number;
  onProgress?: (positionSeconds: number, durationSeconds: number, percentage: number) => void;
}

interface YouTubePlayer {
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: Record<string, unknown>) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export function parseLearningVideoUrl(url: string):
  | { type: "youtube"; id: string }
  | { type: "vimeo"; id: string; hash?: string }
  | { type: "google-drive"; id: string }
  | { type: "mp4" }
  | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id ? { type: "youtube", id } : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = parsed.searchParams.get("v") || parsed.pathname.match(/^\/embed\/([^/]+)/)?.[1];
      return id ? { type: "youtube", id } : null;
    }
    if (host === "drive.google.com") {
      const id = parsed.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)\/view\/?$/)?.[1];
      return id ? { type: "google-drive", id } : null;
    }
    if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
      const id = parsed.pathname.split("/").filter(Boolean).find((segment) => /^\d+$/.test(segment));
      if (!id) return null;
      const hash = parsed.searchParams.get("h") || undefined;
      return hash ? { type: "vimeo", id, hash } : { type: "vimeo", id };
    }
  } catch {
    return null;
  }
  return trimmed.toLowerCase().match(/\.(mp4|webm|ogg)(\?|$)/) ? { type: "mp4" } : null;
}

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(script);
    }
  });
}

export function LearningVideoPlayer({ url, resumeSeconds = 0, seekSeconds = 0, onProgress }: LearningVideoPlayerProps) {
  const parsed = parseLearningVideoUrl(url);
  const youtubeRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const mp4Ref = useRef<HTMLVideoElement>(null);
  const [percentage, setPercentage] = useState(0);
  const [positionSeconds, setPositionSeconds] = useState(resumeSeconds);
  const [durationSeconds, setDurationSeconds] = useState(0);

  useEffect(() => {
    setPositionSeconds(resumeSeconds);
  }, [resumeSeconds]);

  useEffect(() => {
    if (!seekSeconds) return;
    if (parsed?.type === "youtube") playerRef.current?.seekTo?.(seekSeconds, true);
    if (parsed?.type === "vimeo") {
      iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ method: "setCurrentTime", value: seekSeconds }), "*");
    }
    if (parsed?.type === "mp4" && mp4Ref.current) {
      mp4Ref.current.currentTime = seekSeconds;
      void mp4Ref.current.play().catch(() => undefined);
    }
  }, [seekSeconds, parsed?.type]);

  useEffect(() => {
    if (parsed?.type !== "youtube" || !youtubeRef.current) return;

    let interval: number | undefined;
    let disposed = false;
    void loadYouTubeApi().then((api) => {
      if (disposed || !youtubeRef.current) return;
      playerRef.current = new api.Player(youtubeRef.current, {
        videoId: parsed.id,
        playerVars: { start: Math.max(0, Math.floor(resumeSeconds)), rel: 0, modestbranding: 1 },
        events: {
          onReady: (event: { target: YouTubePlayer }) => {
            playerRef.current = event.target;
            interval = window.setInterval(() => {
              const position = event.target.getCurrentTime();
              const duration = event.target.getDuration();
              if (duration > 0) {
                const next = Math.min(100, Math.max(0, (position / duration) * 100));
                setPositionSeconds(position);
                setDurationSeconds(duration);
                setPercentage(next);
                onProgress?.(position, duration, next);
              }
            }, 5000);
          },
        },
      });
    });

    return () => {
      disposed = true;
      if (interval) window.clearInterval(interval);
    };
  }, [parsed?.type, parsed?.type === "youtube" ? parsed.id : "", resumeSeconds, onProgress]);

  useEffect(() => {
    if (parsed?.type !== "vimeo") return;
    const iframe = iframeRef.current;
    if (!iframe) return;

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      try {
        const message = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (message.event === "timeupdate" || message.method === "getCurrentTime") {
          const position = Number(message.data?.seconds ?? message.value ?? 0);
          const duration = Number(message.data?.duration ?? durationSeconds);
          if (duration > 0) {
            const next = Math.min(100, Math.max(0, (position / duration) * 100));
            setPositionSeconds(position);
            setPercentage(next);
            onProgress?.(position, duration, next);
          }
        }
        if (message.event === "ready") {
          iframe.contentWindow?.postMessage(JSON.stringify({ method: "addEventListener", value: "timeupdate" }), "*");
          iframe.contentWindow?.postMessage(JSON.stringify({ method: "getDuration" }), "*");
        }
        if (message.method === "getDuration" && typeof message.value === "number") {
          setDurationSeconds(message.value);
        }
      } catch {
        return;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [parsed?.type, durationSeconds, onProgress]);

  if (!parsed) {
    return <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">URL video tidak didukung.</div>;
  }

  return (
    <div className="space-y-3">
      {parsed.type === "youtube" && (
        <div className="aspect-video overflow-hidden rounded-lg bg-muted">
          <div ref={youtubeRef} className="h-full w-full" />
        </div>
      )}
      {parsed.type === "vimeo" && (
        <div className="aspect-video overflow-hidden rounded-lg bg-muted">
          <iframe
            ref={iframeRef}
            src={`https://player.vimeo.com/video/${parsed.id}?${parsed.hash ? `h=${encodeURIComponent(parsed.hash)}&` : ""}dnt=1&title=0&byline=0&portrait=0#t=${Math.floor(resumeSeconds)}s`}
            className="h-full w-full"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            title="Pemutar video Vimeo"
          />
        </div>
      )}
      {parsed.type === "google-drive" && (
        <div className="space-y-2">
          <div className="aspect-video overflow-hidden rounded-lg bg-muted">
            <iframe
              src={`https://drive.google.com/file/d/${encodeURIComponent(parsed.id)}/preview`}
              className="h-full w-full"
              allow="autoplay; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              title="Pemutar video Google Drive"
            />
          </div>
          <p className="text-xs text-muted-foreground">Jika video tidak tampil, file mungkin memerlukan izin akses dari pemiliknya.</p>
        </div>
      )}
      {parsed.type === "mp4" && (
        <video
          ref={mp4Ref}
          src={url}
          controls
          playsInline
          preload="metadata"
          className="aspect-video w-full rounded-lg bg-muted"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            if (resumeSeconds > 0) video.currentTime = resumeSeconds;
            setDurationSeconds(video.duration || 0);
          }}
          onTimeUpdate={(event) => {
            const video = event.currentTarget;
            const duration = video.duration || 0;
            const next = duration > 0 ? Math.min(100, (video.currentTime / duration) * 100) : 0;
            setPositionSeconds(video.currentTime);
            setDurationSeconds(duration);
            setPercentage(next);
            onProgress?.(video.currentTime, duration, next);
          }}
          onSeeked={(event) => {
            const video = event.currentTarget;
            const duration = video.duration || 0;
            const next = duration > 0 ? Math.min(100, (video.currentTime / duration) * 100) : 0;
            setPositionSeconds(video.currentTime);
            setDurationSeconds(duration);
            setPercentage(next);
            onProgress?.(video.currentTime, duration, next);
          }}
        />
      )}
      <div className="flex items-center gap-3">
        <Progress value={percentage} className="h-2 flex-1" />
        <span className="text-xs tabular-nums text-muted-foreground">{Math.round(percentage)}%</span>
      </div>
    </div>
  );
}
