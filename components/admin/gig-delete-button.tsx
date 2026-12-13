"use client";

import { useId, useRef, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { deleteGigAction } from "@/app/admin/gigs/actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";

export function GigDeleteButton({ id, title }: { id: number; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [pending, startTransition] = useTransition();

  function remove() {
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await deleteGigAction(id);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        dialog.current?.close();
        toast.success("공연을 삭제했습니다.");
      } catch {
        toast.error("공연을 삭제하지 못했습니다. 목록을 새로고침해 주세요.");
      }
    });
  }

  return (
    <>
      <Button type="button" size="icon" variant="ghost"
        aria-label={`${title} 삭제`} title="공연 삭제" aria-haspopup="dialog"
        className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
        onClick={() => dialog.current?.showModal()}>
        <Trash2 aria-hidden="true" />
      </Button>
      <dialog ref={dialog} aria-labelledby={headingId} onCancel={(event) => { if (pending) event.preventDefault(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border bg-card p-4 text-foreground shadow-2xl backdrop:bg-black/60">
        <h2 id={headingId} className="font-semibold">공연을 삭제하시겠습니까?</h2>
        <p className="mt-2 break-words text-sm text-muted-foreground">
          ‘{title}’의 공연 정보와 공연자, 셋리스트, 참가 신청 기록이 삭제됩니다.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => dialog.current?.close()}>취소</Button>
          <Button type="button" variant="destructive" pending={pending} onClick={remove}>삭제</Button>
        </div>
      </dialog>
    </>
  );
}
