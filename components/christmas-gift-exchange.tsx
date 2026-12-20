"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ClipboardPaste, Image as ImageIcon, Link2, Send } from "lucide-react";
import { toast } from "sonner";
import { saveChristmasGift } from "@/app/event/christmas/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LeaveConfirmDialog, useUnsavedChangesWarning } from "@/components/ui/leave-confirm-dialog";
import { Textarea } from "@/components/ui/textarea";
import { CHRISTMAS_MESSAGE_LIMIT, CHRISTMAS_SUBMISSIONS_CLOSED, christmasVideoUrl, parseChristmasVideoId, type ChristmasGiftState } from "@/lib/christmas-gifts";
import { cn } from "@/lib/utils";
import styles from "./christmas-gift-exchange.module.css";

const subscribeToHydration = () => () => {};

function ChristmasVideoFrame({ videoId, themed }: { videoId: string | null; themed: boolean }) {
  return (
    <figure className={themed ? styles.postcardPhoto : "w-full overflow-hidden rounded-md border bg-muted"}>
      {videoId ? (
        <iframe
          className={styles.photoMedia}
          title="첨부한 추천곡 유튜브 플레이어"
          src={`https://www.youtube-nocookie.com/embed/${videoId}`}
          loading="lazy"
          allow="encrypted-media; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <div className={cn(styles.photoMedia, styles.photoPlaceholder, !themed && "text-muted-foreground")}>
          <ImageIcon size={26} strokeWidth={1.5} aria-hidden="true" />
          <p>유튜브 링크를 넣으면 여기에 영상이 표시돼요.</p>
        </div>
      )}
    </figure>
  );
}

export function ChristmasGiftExchange({ year, initialState, themed, draftNotice }: {
  year: number;
  initialState: ChristmasGiftState;
  themed: boolean;
  draftNotice?: string;
}) {
  const router = useRouter();
  const videoLinkInput = useRef<HTMLInputElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const [updatedState, setUpdatedState] = useState<{ initial: ChristmasGiftState; value: ChristmasGiftState }>();
  const state = updatedState?.initial === initialState ? updatedState.value : initialState;
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const canSave = state.submissionsOpen && !draftNotice;
  const [draftLink, setDraftLink] = useState<string>();
  const [draftMessage, setDraftMessage] = useState<string>();
  const savedLink = state.entry ? christmasVideoUrl(state.entry.videoId) : "";
  const savedMessage = state.entry?.message ?? "";
  const videoLink = draftLink ?? savedLink;
  const message = draftMessage ?? savedMessage;
  const videoId = parseChristmasVideoId(videoLink);
  const [saving, startSaving] = useTransition();
  const { showLeaveModal, cancelLeave, confirmLeave } = useUnsavedChangesWarning({
    isDirty: Boolean(state.submissionsOpen || draftNotice) && (videoLink !== savedLink || message !== savedMessage),
  });

  useLayoutEffect(() => {
    const input = messageInput.current;
    if (!input || CSS.supports("field-sizing", "content")) return;

    const resize = () => {
      input.style.height = "auto";
      input.style.height = `${input.scrollHeight}px`;
    };
    resize();
    input.addEventListener("input", resize);

    let width = input.clientWidth;
    const observer = new ResizeObserver(() => {
      const nextWidth = input.clientWidth;
      if (nextWidth === width) return;
      width = nextWidth;
      resize();
    });
    observer.observe(input);
    return () => {
      observer.disconnect();
      input.removeEventListener("input", resize);
    };
  }, [updatedState, savedMessage, state.submissionsOpen, draftNotice]);

  useEffect(() => {
    if (!state.eventEndsAt) return;
    const delay = Date.parse(state.eventEndsAt) - Date.now();
    if (delay <= 0 || delay >= 2_147_483_647) return;
    const timer = window.setTimeout(() => router.refresh(), delay + 100);
    return () => window.clearTimeout(timer);
  }, [router, state.eventEndsAt]);

  async function pasteVideoLink() {
    const input = videoLinkInput.current;
    if (!input) return;
    const previousValue = input.value;

    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (videoLinkInput.current !== input || input.value !== previousValue) return;
      if (!text || text.length > input.maxLength) {
        toast.error(text ? "복사한 링크가 너무 길어요." : "복사한 링크가 없어요.");
        return;
      }
      setDraftLink(text);
      input.focus();
    } catch {
      toast.error("클립보드를 읽을 수 없어요. 링크 입력칸에 직접 붙여넣어 주세요.");
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || saving) return;
    const form = new FormData(event.currentTarget);
    const isEdit = Boolean(state.entry);
    startSaving(async () => {
      try {
        const result = await saveChristmasGift(year, form);
        if (result.ok) {
          setDraftLink((current) => current === draftLink ? undefined : current);
          setDraftMessage((current) => current === draftMessage ? undefined : current);
          setUpdatedState({ initial: initialState, value: result.state });
          cancelLeave();
          toast.success(isEdit ? "추천곡을 수정했어요." : "추천곡을 저장했어요.", { id: "christmas-gift-save" });
        } else {
          toast.error(result.message, { id: "christmas-gift-save" });
          if (result.refresh) router.refresh();
        }
      } catch {
        toast.error("추천곡을 저장하지 못했어요. 다시 시도해 주세요.", { id: "christmas-gift-save" });
      }
    });
  }

  if (!state.submissionsOpen && !draftNotice) {
    return (
      <section aria-label="추천곡 응모 상태" className="space-y-4">
        <p className={themed ? styles.postcardNote : "text-sm text-muted-foreground"}>{CHRISTMAS_SUBMISSIONS_CLOSED}</p>
        {state.entry && (
          <>
            <h2 className="text-sm font-semibold">내 추천곡</h2>
            <ChristmasVideoFrame videoId={state.entry.videoId} themed={themed} />
            {state.entry.message && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{state.entry.message}</p>}
          </>
        )}
      </section>
    );
  }

  return (
    <>
      <form method="post" onSubmit={save} aria-label="추천곡 응모" aria-describedby="christmas-recommend-note" className={cn("space-y-4 sm:space-y-5", styles.giftForm, themed && styles.letterForm)}>
        <p id="christmas-recommend-note" className={themed ? styles.postcardNote : "text-sm text-muted-foreground"}>
          {draftNotice ?? "선택한 곡과 작성한 내용은 나중에 수정할 수 있어요."}
        </p>

        <div className="space-y-1">
          <label htmlFor="christmas-youtube" className={themed ? styles.letterLabel : "text-sm font-medium"}>추천곡 유튜브 링크</label>
          <div className="flex items-center gap-2 sm:gap-3">
            <Button type="button" size="sm" variant={themed ? "ghost" : "outline"} className={cn("h-11 shrink-0 gap-1.5", themed && styles.letterPaste)} onClick={pasteVideoLink} disabled={saving}>
              <ClipboardPaste aria-hidden="true" />붙여넣기
            </Button>
            <div className={themed ? styles.letterLink : "min-w-0 flex-1"}>
              {themed && <Link2 className={styles.letterLinkIcon} size={17} aria-hidden="true" />}
              <Input ref={videoLinkInput} id="christmas-youtube" name="youtube" type="url" inputMode="url" autoCapitalize="none" spellCheck={false} required maxLength={2048} placeholder="https://youtu.be/…" className={cn("h-11 min-w-0", themed && styles.letterField)} value={videoLink} onChange={(event) => setDraftLink(event.target.value)} />
            </div>
          </div>
        </div>

        <ChristmasVideoFrame videoId={videoId} themed={themed} />

        <div>
          <label htmlFor="christmas-message" className="sr-only">메시지 (선택)</label>
          <Textarea ref={messageInput} id="christmas-message" name="message" wrap="soft" maxLength={CHRISTMAS_MESSAGE_LIMIT} className={cn(styles.messageField, themed && [styles.letterField, styles.letterLines])} placeholder="이 노래를 추천하는 이유와 남기고 싶은 말을 적어주세요." value={message} onChange={(event) => setDraftMessage(event.target.value)} rows={4} />
        </div>

        <div className={cn(styles.letterFooter, canSave && styles.mobileAction)}>
          <Button type="submit" pending={saving} disabled={!canSave || !hydrated} className={cn("min-h-11 w-full px-5 md:ml-auto md:w-auto", canSave && styles.mobileActionButton, themed && `rounded-full ${styles.berryButton}`)}><Send aria-hidden="true" />{state.entry ? "추천곡 수정" : "추천곡 보내기"}</Button>
        </div>
      </form>
      <LeaveConfirmDialog
        isOpen={showLeaveModal}
        description="추천곡 링크나 메시지의 변경사항이 저장되지 않았습니다. 지금 페이지를 벗어나면 입력한 내용이 사라집니다."
        onClose={cancelLeave}
        onConfirm={confirmLeave}
      />
    </>
  );
}
