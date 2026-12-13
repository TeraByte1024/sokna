"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { saveChristmasEventSettings } from "@/app/admin/events/christmas/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { christmasDateFields } from "@/lib/christmas-event-settings";
import type { ChristmasEventSettings } from "@/lib/christmas-gifts";
import { bookingDeadlineInput } from "@/lib/ticket-reservations";
import paper from "@/components/christmas-gift-exchange.module.css";
import styles from "./christmas-draw-panel.module.css";

export function ChristmasEventForm({ year, initialSettings, readOnly, onSaved }: {
  year: number;
  initialSettings: ChristmasEventSettings;
  readOnly: boolean;
  onSaved: () => void;
}) {
  const [error, setError] = useState<string>();
  const [pending, startSaving] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || pending) return;
    const form = new FormData(event.currentTarget);
    setError(undefined);

    startSaving(async () => {
      try {
        const result = await saveChristmasEventSettings(year, form);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        toast.success("이벤트 설정을 저장했어요.");
        onSaved();
      } catch {
        setError("이벤트 설정을 저장하지 못했습니다. 다시 시도해 주세요.");
      }
    });
  }

  return (
    <form onSubmit={submit} className={styles.settingsForm}>
      <fieldset disabled={readOnly || pending} className={styles.settingsFields}>
        <div className={styles.yearField}>
          <Label htmlFor="christmas-event-year">이벤트 연도</Label>
          <div className={styles.yearInput}>
            <input id="christmas-event-year" name="year" type="text" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} defaultValue={year} required />
            <span aria-hidden="true">년</span>
          </div>
        </div>
        <label className={styles.toggleRow}>
          <span>이벤트 노출</span>
          <input name="enabled" type="checkbox" role="switch" defaultChecked={initialSettings.enabled} className="sr-only" />
          <span className={styles.switchTrack} aria-hidden="true" />
        </label>
        <label className={styles.toggleRow}>
          <span>추천곡 등록·수정 허용</span>
          <input name="submissionsOpen" type="checkbox" role="switch" defaultChecked={initialSettings.submissionsOpen} className="sr-only" />
          <span className={styles.switchTrack} aria-hidden="true" />
        </label>
        <div className="mt-3 grid gap-3">
          {christmasDateFields.map(({ name, label }) => (
            <div key={name} className="min-w-0 space-y-1.5">
              <Label htmlFor={name}>{label}</Label>
              <Input id={name} name={name} type="datetime-local" defaultValue={bookingDeadlineInput(initialSettings[name])} />
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">한국 시간 기준. 비워 두면 해당 제한이 없어요.</p>
      </fieldset>
      <div className={styles.settingsFooter}>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={readOnly || pending} aria-busy={pending} className={`${paper.berryButton} ${styles.saveButton}`}>
          {pending ? "저장 중" : "설정 저장"}
        </Button>
      </div>
    </form>
  );
}
