"use client";

import { ArrowUpRight, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { christmasVideoUrl, type ChristmasRecommendation } from "@/lib/christmas-gifts";
import paper from "@/components/christmas-gift-exchange.module.css";
import styles from "./christmas-draw-panel.module.css";

export function ChristmasDrawResult({ gift }: { gift: ChristmasRecommendation }) {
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
    <article className={`${paper.postcardPaper} ${styles.result} space-y-4`}>
      <h2>뽑은 추천곡</h2>
      <figure className={`${paper.postcardPhoto} max-w-xl`}>
        <iframe
          className={paper.photoMedia}
          title="뽑은 추천곡 유튜브 플레이어"
          src={`https://www.youtube-nocookie.com/embed/${gift.videoId}`}
          loading="lazy"
          allow="encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </figure>
      {gift.message && <blockquote className={`${styles.resultMessage} whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]`}>{gift.message}</blockquote>}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Button asChild size="sm" variant="outline" className="min-h-11 gap-1.5 px-2 sm:min-h-8 sm:px-3"><a href={link} target="_blank" rel="noreferrer">유튜브 바로가기<ArrowUpRight className="max-sm:!size-3.5" aria-hidden="true" /></a></Button>
        <Button size="sm" variant="outline" className="min-h-11 sm:min-h-8" onClick={shareGift}><Share2 aria-hidden="true" />공유하기</Button>
      </div>
    </article>
  );
}
