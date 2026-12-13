"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { ResponsiveImage } from "@/components/ui/responsive-image";
import { getYouTubeThumbnailUrl } from "@/lib/nomination";
import { cn } from "@/lib/utils";

export function ChristmasVideoPlayer({ videoId, title, sizes, playButtonClassName }: {
  videoId: string;
  title: string;
  sizes: string;
  playButtonClassName: string;
}) {
  const [playing, setPlaying] = useState(false);
  const cover = getYouTubeThumbnailUrl(videoId);

  if (playing) {
    return (
      <iframe
        className="absolute inset-0 size-full border-0"
        width="560"
        height="315"
        title={title}
        src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
    );
  }

  return (
    <button
      type="button"
      aria-label="유튜브 영상 재생"
      onClick={() => setPlaying(true)}
      className="absolute inset-0 grid size-full place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
    >
      {cover && <ResponsiveImage src={cover} alt="" sizes={sizes} className="absolute inset-0 size-full object-cover" />}
      <span className={cn("relative grid size-14 place-items-center rounded-full", playButtonClassName)}><Play size={23} aria-hidden="true" /></span>
    </button>
  );
}
