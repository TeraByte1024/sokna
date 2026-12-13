"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Gift, RotateCcw } from "lucide-react";
import { pickChristmasGift, resetChristmasDraw } from "@/app/admin/events/christmas/actions";
import { ChristmasDrawResult } from "@/components/admin/christmas-draw-result";
import { Button } from "@/components/ui/button";
import type { ChristmasDrawStatus } from "@/lib/christmas-gifts";
import styles from "@/components/christmas-gift-exchange.module.css";

export function ChristmasDrawPanel({ year, initialStatus, themed }: { year: number; initialStatus: ChristmasDrawStatus; themed: boolean }) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const resetHeadingId = useId();
  const [updated, setUpdated] = useState<{ initial: ChristmasDrawStatus; value: ChristmasDrawStatus }>();
  const status = updated?.initial === initialStatus ? updated.value : initialStatus;
  const [feedback, setFeedback] = useState<{ error: boolean; message: string }>();
  const [operation, setOperation] = useState<"pick" | "reset">();
  const [pending, startDrawing] = useTransition();
  const picking = pending && operation === "pick";
  const detail = themed ? styles.drawSchedule : "text-muted-foreground";

  function run(nextOperation: "pick" | "reset") {
    if (pending) return;
    const resetting = nextOperation === "reset";
    dialog.current?.close();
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
        setFeedback({ error: false, message: resetting ? "뽑기 기록을 초기화했습니다." : "추천곡 한 곡을 뽑았습니다." });
      } catch {
        setFeedback({ error: true, message: "요청을 완료하지 못했습니다. 새로고침 후 다시 시도해 주세요." });
      }
    });
  }

  return (
    <section aria-labelledby="admin-christmas-draw" className={`max-w-2xl space-y-4 px-5 py-5 text-center sm:px-7 sm:py-7 ${themed ? styles.stage : "rounded-xl border bg-card"}`}>
      <h2 id="admin-christmas-draw" className="text-lg font-extrabold sm:text-xl">{themed ? "산타의 선물 보따리" : "추천곡 뽑기"}</h2>
      <dl className={`mx-auto grid max-w-sm grid-cols-3 gap-2 text-sm ${detail}`}>
        <div><dt>전체</dt><dd className="font-semibold">{status.drawn + status.remaining}곡</dd></div>
        <div><dt>뽑은 곡</dt><dd className="font-semibold">{status.drawn}곡</dd></div>
        <div><dt>남은 곡</dt><dd className="font-semibold">{status.remaining}곡</dd></div>
      </dl>
      {themed && <div className={styles.bagScene} aria-hidden="true">
        <motion.span className={styles.bag} animate={picking && !reduceMotion ? { rotate: [0, -9, 9, 0] } : { rotate: 0 }} transition={{ duration: .5, repeat: picking && !reduceMotion ? Infinity : 0 }}>
          <span className={styles.bagNeck} />
          <span className={styles.bagCord} />
          <span className={styles.bagKnot} />
          <span className={styles.bagHat}><span className={styles.bagHatTrim} /></span>
          <span className={styles.bagEyes} />
          <span className={styles.bagCheeks} />
          <span className={styles.bagSmile} />
        </motion.span>
      </div>}
      <p className={`text-sm ${detail}`}>
        {status.remaining > 0 ? "남은 추천곡 중 한 곡을 무작위로 뽑습니다." : "뽑을 수 있는 추천곡이 없습니다."}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button type="button" onClick={() => run("pick")} aria-busy={picking} disabled={pending || status.remaining === 0} className={`min-h-11 px-5 ${themed ? `rounded-full ${styles.drawPill}` : ""}`}>
          <Gift aria-hidden="true" />추천곡 한 곡 뽑기
        </Button>
        <Button type="button" variant="outline" aria-haspopup="dialog" aria-busy={pending && operation === "reset"} disabled={pending || status.drawn === 0} onClick={() => dialog.current?.showModal()}>
          <RotateCcw aria-hidden="true" />뽑기 초기화
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.refresh()}>새로고침</Button>
      </div>
      {feedback && <p role={feedback.error ? "alert" : "status"} className={`text-sm ${feedback.error ? (themed ? styles.drawError : "text-destructive") : detail}`}>{feedback.message}</p>}
      {status.latestPick && (
        <motion.div key={status.latestPick.position} initial={!themed || reduceMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={`mx-auto max-w-md p-4 text-left sm:p-5 ${themed ? styles.panel : "rounded-lg border"}`}>
          <ChristmasDrawResult gift={status.latestPick} themed={themed} />
        </motion.div>
      )}
      <dialog ref={dialog} aria-labelledby={resetHeadingId} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border bg-card p-4 text-left text-foreground shadow-2xl backdrop:bg-black/60">
        <h2 id={resetHeadingId} className="font-semibold">뽑기 기록을 초기화할까요?</h2>
        <p className="mt-2 break-keep text-sm text-muted-foreground">{year}년 뽑기 기록을 지우고 해당 연도의 응모곡을 다시 뽑을 수 있게 합니다.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>취소</Button>
          <Button type="button" variant="destructive" onClick={() => run("reset")}>초기화</Button>
        </div>
      </dialog>
    </section>
  );
}
