"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { christmasVideoUrl, type ChristmasDrawPick } from "@/lib/christmas-gifts";
import paper from "@/components/christmas-gift-exchange.module.css";
import styles from "./christmas-draw-panel.module.css";

export function ChristmasDrawResult({ picks, latestPick }: { picks: ChristmasDrawPick[]; latestPick: ChristmasDrawPick }) {
  const resultId = useId();
  const pickList = useRef<HTMLUListElement>(null);
  const [selectedPosition, setSelectedPosition] = useState<number>();
  const orderedPicks = [...picks].sort((a, b) => a.position - b.position);
  const gift = picks.find((pick) => pick.position === selectedPosition) ?? latestPick;

  useEffect(() => {
    const list = pickList.current;
    if (list) list.scrollLeft = list.scrollWidth - list.clientWidth;
  }, [latestPick.position]);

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
    <>
      {picks.length > 1 && (
        <ul ref={pickList} aria-label="뽑은 추천곡 목록" className={styles.pickList}>
          {orderedPicks.map((pick) => (
            <li key={pick.position}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={styles.pickButton}
                aria-label={`${pick.position}번째 곡`}
                aria-controls={resultId}
                aria-pressed={pick.position === gift.position}
                onClick={() => setSelectedPosition(pick.position)}
              >
                {pick.position}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <article id={resultId} className={`${paper.postcardPaper} ${styles.result} space-y-4`}>
        <h2>뽑은 추천곡</h2>
        <figure className={`${paper.postcardPhoto} max-w-xl`}>
          <iframe
            key={gift.position}
            className={paper.photoMedia}
            title={`${gift.position}번째 추천곡 유튜브 플레이어`}
            src={`https://www.youtube-nocookie.com/embed/${gift.videoId}`}
            loading="lazy"
            allow="encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </figure>
        {gift.message && <blockquote className={`${styles.resultMessage} whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]`}>{gift.message}</blockquote>}
        <Button size="sm" variant="outline" className="min-h-11 sm:min-h-8" onClick={shareGift}><Share2 aria-hidden="true" />공유하기</Button>
      </article>
    </>
  );
}
