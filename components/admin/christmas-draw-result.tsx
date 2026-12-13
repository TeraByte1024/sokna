"use client";

import { ArrowUpRight, Gift, Share2 } from "lucide-react";
import { toast } from "sonner";
import { ChristmasVideoPlayer } from "@/components/christmas-video-player";
import { Button } from "@/components/ui/button";
import { christmasVideoUrl, type ChristmasRecommendation } from "@/lib/christmas-gifts";
import styles from "@/components/christmas-gift-exchange.module.css";

export function ChristmasDrawResult({ gift, themed }: { gift: ChristmasRecommendation; themed: boolean }) {
  const link = christmasVideoUrl(gift.videoId);

  async function shareGift() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "소크나 크리스마스 추천곡", url: link });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      toast.success("유튜브 링크를 복사했어요.");
    } catch {
      toast.error("링크를 복사하지 못했어요.");
    }
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex items-center gap-2.5 sm:gap-3">
        <span className={`grid size-9 place-items-center rounded-xl sm:size-10 ${themed ? "bg-amber-100 text-amber-950 dark:bg-amber-900 dark:text-amber-100" : "bg-muted text-foreground"}`}><Gift className="size-5" aria-hidden="true" /></span>
        <h2 className="text-xl font-extrabold tracking-tight">뽑은 추천곡</h2>
      </div>
      <div className={`relative aspect-video overflow-hidden rounded-xl bg-[#161b2b] ${themed ? styles.coverFrame : ""}`}>
        <ChristmasVideoPlayer
          key={gift.videoId}
          videoId={gift.videoId}
          title="뽑은 추천곡 유튜브 플레이어"
          sizes="(min-width: 576px) 410px, 100vw"
          playButtonClassName={themed ? styles.goldButton : "bg-background text-foreground shadow"}
        />
      </div>
      {gift.message && <blockquote className={`whitespace-pre-wrap rounded-r-xl px-3.5 py-3 text-sm leading-relaxed [overflow-wrap:anywhere] sm:px-4 ${themed ? styles.message : "border-s-2 bg-muted"}`}>{gift.message}</blockquote>}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button asChild size="sm" variant="outline" className="min-h-11 gap-1.5 px-2 sm:min-h-8 sm:px-3"><a href={link} target="_blank" rel="noreferrer">유튜브 바로가기<ArrowUpRight className="max-sm:!size-3.5" aria-hidden="true" /></a></Button>
        <Button size="sm" variant="outline" className="min-h-11 sm:min-h-8" onClick={shareGift}><Share2 aria-hidden="true" />공유하기</Button>
      </div>
    </div>
  );
}
