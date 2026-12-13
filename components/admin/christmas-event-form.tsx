"use client";

import { useState, useTransition, type FormEvent } from "react";
import { saveChristmasEventSettings, setChristmasSubmissionsOpen } from "@/app/admin/events/christmas/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { christmasDateFields } from "@/lib/christmas-event-settings";
import type { ChristmasEventSettings } from "@/lib/christmas-gifts";
import { bookingDeadlineInput } from "@/lib/ticket-reservations";

type SettingsResult = { ok: true; settings: ChristmasEventSettings } | { ok: false; message: string };

export function ChristmasEventForm({ year, initialSettings }: { year: number; initialSettings: ChristmasEventSettings }) {
  const [updated, setUpdated] = useState<{ initial: ChristmasEventSettings; value: ChristmasEventSettings }>();
  const settings = updated?.initial === initialSettings ? updated.value : initialSettings;
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const [pending, startSaving] = useTransition();

  function save(request: () => Promise<SettingsResult>, successMessage: string) {
    setFeedback(undefined);
    startSaving(async () => {
      try {
        const result = await request();
        if (!result.ok) {
          setFeedback({ error: true, text: result.message });
          return;
        }
        setUpdated({ initial: initialSettings, value: result.settings });
        setFeedback({ error: false, text: successMessage });
      } catch {
        setFeedback({ error: true, text: "이벤트 설정을 저장하지 못했습니다. 다시 시도해 주세요." });
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save(() => saveChristmasEventSettings(year, form), "이벤트 설정을 저장했습니다.");
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-6 rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <Label className="inline-flex min-h-10 cursor-pointer items-center gap-2">
          <input type="checkbox" name="enabled" defaultChecked={settings.enabled} className="size-4 accent-primary" />
          이벤트 노출
        </Label>
        <span className="text-sm text-muted-foreground">현재 {settings.visibleNow ? "노출 중" : "비노출"}</span>
      </div>
      <div className="flex items-center justify-between gap-3 border-b pb-4">
        <div className="space-y-1">
          <p id="christmas-submissions-label" className="text-sm font-medium">추천곡 등록·수정 허용</p>
          <p className="text-sm text-muted-foreground">현재 {settings.submissionsOpen ? "접수 중" : "접수 마감"}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.submissionsOpen}
          aria-labelledby="christmas-submissions-label"
          disabled={pending}
          onClick={() => {
            const open = !settings.submissionsOpen;
            save(() => setChristmasSubmissionsOpen(year, open), open ? "추천곡 접수를 열었습니다." : "추천곡 접수를 마감했습니다.");
          }}
          className="group grid h-11 w-12 shrink-0 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          <span className="relative h-6 w-11 rounded-full bg-muted-foreground/35 transition-colors group-aria-checked:bg-primary" aria-hidden="true">
            <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-background shadow-sm transition-transform group-aria-checked:translate-x-5" />
          </span>
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {christmasDateFields.map(({ name, label }) => (
          <div key={name} className="min-w-0 space-y-2">
            <Label htmlFor={name}>{label}</Label>
            <Input id={name} name={name} type="datetime-local" defaultValue={bookingDeadlineInput(settings[name])} />
          </div>
        ))}
      </div>
      <p className="text-sm leading-relaxed text-muted-foreground">한국 시간 기준입니다. 운영 시작이나 종료를 비워 두면 해당 제한이 없습니다.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? "저장 중" : "설정 저장"}</Button>
        {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{feedback.text}</p>}
      </div>
    </form>
  );
}
