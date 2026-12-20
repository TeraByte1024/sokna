"use client";

import Image from "next/image";
import { useId, type RefObject } from "react";
import { Music2, X } from "lucide-react";
import { ChristmasPresent } from "@/components/christmas-landing-decoration";
import { Button } from "@/components/ui/button";
import type { ChristmasDrawPick } from "@/lib/christmas-gifts";
import { getYouTubeThumbnailUrl } from "@/lib/nomination";
import paper from "@/components/christmas-gift-exchange.module.css";
import styles from "./christmas-draw-reveal.module.css";

export function ChristmasDrawReveal({ dialogRef, pick, onClose }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  pick: ChristmasDrawPick | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const thumbnail = getYouTubeThumbnailUrl(pick?.videoId);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className={`${paper.postcardPaper} ${styles.dialog}`} onClose={onClose}>
      <header className={styles.header}>
        <h2 id={titleId}>{pick ? "뽑은 추천곡" : "추천곡 뽑기"}</h2>
        <Button type="button" variant="ghost" size="icon" aria-label="뽑기 화면 닫기" onClick={() => dialogRef.current?.close()}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className={styles.stage} data-revealed={pick ? "" : undefined}>
        <ChristmasPresent className={styles.present} lidClassName={styles.lid} />
        {pick && (
          <figure className={`${paper.postcardPhoto} ${styles.photo}`}>
            <div className={styles.cover}>
              <Music2 aria-hidden="true" />
              {thumbnail && (
                <Image
                  key={thumbnail}
                  src={thumbnail}
                  alt={`${pick.position}번째 추천곡 유튜브 썸네일`}
                  width={320}
                  height={180}
                  unoptimized
                  loading="eager"
                  onError={(event) => { event.currentTarget.hidden = true; }}
                />
              )}
            </div>
          </figure>
        )}
      </div>
      <div className={styles.messageSlot} aria-live="polite">
        {pick ? pick.message && <blockquote className={`${paper.letterMessage} ${paper.letterLines} ${styles.message}`}>{pick.message}</blockquote> : (
          <p className={styles.progress}>선물을 여는 중이에요.</p>
        )}
      </div>
    </dialog>
  );
}
