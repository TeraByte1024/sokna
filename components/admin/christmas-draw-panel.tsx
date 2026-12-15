"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Gift, RefreshCw, Settings, X } from "lucide-react";
import { pickChristmasGift, resetChristmasDraw } from "@/app/admin/events/christmas/actions";
import { ChristmasDrawResult } from "@/components/admin/christmas-draw-result";
import { ChristmasEventForm } from "@/components/admin/christmas-event-form";
import { ChristmasPostage, ChristmasPostcardFront } from "@/components/christmas-postcard";
import { Button } from "@/components/ui/button";
import type { ChristmasDrawStatus, ChristmasEventSettings } from "@/lib/christmas-gifts";
import paper from "@/components/christmas-gift-exchange.module.css";
import styles from "./christmas-draw-panel.module.css";

const inlineSettingsQuery = "(min-width: 1024px)";

export function ChristmasDrawPanel({ year, initialStatus, initialSettings, readOnly }: {
  year: number;
  initialStatus: ChristmasDrawStatus | null;
  initialSettings: ChristmasEventSettings | null;
  readOnly: boolean;
}) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const drawReset = useRef<HTMLDialogElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const resetTitle = useId();
  const settingsTitle = useId();
  const settingsId = useId();
  const drawTitle = useId();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [updated, setUpdated] = useState<{ initial: ChristmasDrawStatus | null; value: ChristmasDrawStatus }>();
  const status = updated?.initial === initialStatus ? updated.value : initialStatus;
  const [feedback, setFeedback] = useState<{ error: boolean; message: string }>();
  const [operation, setOperation] = useState<"pick" | "reset">();
  const [pending, startDrawing] = useTransition();
  const picking = pending && operation === "pick";

  useEffect(() => {
    const layout = window.matchMedia(inlineSettingsQuery);
    const syncDialogMode = () => {
      const panel = settings.current;
      if (!panel?.open || panel.matches(":modal") === !layout.matches) return;
      panel.close();
      if (layout.matches) panel.show();
      else panel.showModal();
    };
    layout.addEventListener("change", syncDialogMode);
    return () => layout.removeEventListener("change", syncDialogMode);
  }, []);

  function openSettings() {
    const panel = settings.current;
    if (!panel || panel.open) return;
    if (window.matchMedia(inlineSettingsQuery).matches) panel.show();
    else panel.showModal();
    setSettingsOpen(true);
  }

  function run(nextOperation: "pick" | "reset") {
    if (readOnly || pending || !status) return;
    const resetting = nextOperation === "reset";
    drawReset.current?.close();
    setOperation(nextOperation);
    setFeedback(undefined);
    startDrawing(async () => {
      try {
        const response = await (resetting ? resetChristmasDraw(year) : pickChristmasGift(year));
        if (!response.ok) {
          setFeedback({ error: true, message: response.message });
          router.refresh();
          return;
        }
        setUpdated({ initial: initialStatus, value: response.result });
        setFeedback({ error: false, message: resetting ? "뽑기 기록을 초기화했어요." : "추천곡을 뽑았어요." });
      } catch {
        setFeedback({ error: true, message: "요청을 완료하지 못했어요. 새로고침 후 다시 시도해 주세요." });
      }
    });
  }

  return (
    <div className={`${paper.postcardPalette} ${styles.workspace}`}>
      <div className="min-w-0 space-y-5">
        <section aria-labelledby={drawTitle} className={`${paper.postcardPaper} ${styles.postcard}`}>
          <ChristmasPostcardFront
            year={year}
            titleAs="p"
            className={styles.illustration}
            illustration={
              <motion.span
                aria-hidden="true"
                className={`${paper.bag} ${styles.sack}`}
                animate={picking && !reduceMotion ? { rotate: [0, -9, 9, 0] } : { rotate: 0 }}
                transition={{ duration: .5, repeat: picking && !reduceMotion ? Infinity : 0 }}
              >
                <span className={paper.bagNeck} />
                <span className={paper.bagCord} />
                <span className={paper.bagKnot} />
                <span className={`${paper.bagHat} ${styles.sackHat}`}><span className={paper.bagHatTrim} /></span>
                <Gift className={styles.sackGift} />
              </motion.span>
            }
          />
          <div className={styles.letter}>
            <div className={styles.letterHead}>
              <ChristmasPostage className={styles.postage} />
              <Button
                ref={settingsButton}
                type="button"
                variant="outline"
                className={styles.settingsTrigger}
                aria-haspopup="dialog"
                aria-controls={settingsId}
                aria-expanded={settingsOpen}
                onClick={() => settingsOpen ? settings.current?.close() : openSettings()}
              ><Settings aria-hidden="true" />설정</Button>
            </div>
            <div className={styles.letterCopy}>
              {status && <p className={styles.total}>전체 <strong>{status.drawn + status.remaining}곡</strong></p>}
              <h2 id={drawTitle}>추천곡 뽑기</h2>
              {!status && <p role="alert">뽑기 상태를 불러오지 못했어요.</p>}
              {status?.remaining === 0 && <p>뽑을 수 있는 추천곡이 없어요.</p>}
            </div>
            <div className={styles.actions}>
              <Button type="button" className={`${paper.berryButton} ${styles.drawButton}`} onClick={() => run("pick")} aria-busy={picking} disabled={readOnly || pending || !status?.remaining}>
                <Gift aria-hidden="true" />뽑기
              </Button>
              <Button type="button" variant="outline" aria-haspopup="dialog" aria-busy={pending && operation === "reset"} disabled={readOnly || pending || !status?.drawn} onClick={() => drawReset.current?.showModal()}>
                초기화
              </Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => router.refresh()}><RefreshCw aria-hidden="true" />새로고침</Button>
            </div>
            {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? styles.error : styles.feedback}>{feedback.message}</p>}
          </div>
        </section>

        {status?.latestPick && (
          <motion.div key={status.latestPick.position} initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <ChristmasDrawResult picks={status.picks ?? [status.latestPick]} latestPick={status.latestPick} />
          </motion.div>
        )}
      </div>

      <dialog
        ref={settings}
        id={settingsId}
        aria-labelledby={settingsTitle}
        className={styles.settingsPanel}
        onClose={(event) => {
          if (event.currentTarget.open) return;
          setSettingsOpen(false);
          settingsButton.current?.focus();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.currentTarget.matches(":modal")) event.currentTarget.close();
        }}
        onClick={(event) => {
          const panel = event.currentTarget;
          if (event.target !== panel || !panel.matches(":modal")) return;
          const bounds = panel.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) panel.close();
        }}
      >
        <header className={styles.settingsHeader}>
          <h2 id={settingsTitle}>이벤트 설정</h2>
          <Button type="button" variant="ghost" size="icon" aria-label="설정 닫기" onClick={() => settings.current?.close()}><X aria-hidden="true" /></Button>
        </header>
        {settingsOpen && (initialSettings ? <ChristmasEventForm
          year={year}
          initialSettings={initialSettings}
          readOnly={readOnly}
          onSaved={() => { settings.current?.close(); router.refresh(); }}
        /> : <p role="alert" className="p-5 text-sm text-destructive">이벤트 설정을 불러오지 못했어요.</p>)}
      </dialog>

      <dialog ref={drawReset} aria-labelledby={resetTitle} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border bg-card p-4 text-left text-foreground shadow-2xl backdrop:bg-black/60">
        <h2 id={resetTitle} className="font-semibold">뽑기 기록을 초기화할까요?</h2>
        <p className="mt-2 break-keep text-sm text-muted-foreground">{year}년 뽑기 기록을 지우고 해당 연도의 응모곡을 다시 뽑을 수 있게 합니다.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => drawReset.current?.close()}>취소</Button>
          <Button type="button" variant="destructive" disabled={readOnly} onClick={() => run("reset")}>초기화</Button>
        </div>
      </dialog>
    </div>
  );
}
