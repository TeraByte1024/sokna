"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { saveChristmasEventYear } from "@/app/admin/events/christmas/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ChristmasEventYears } from "@/lib/christmas-gifts";
import { ADMIN_CHRISTMAS_PATH } from "@/lib/holiday-preview";

export function ChristmasEventYearsForm({ catalog, year }: { catalog: ChristmasEventYears; year: number | null }) {
  const router = useRouter();
  const [pending, startSaving] = useTransition();
  const [error, setError] = useState<string>();

  function save(targetYear: number, activate: boolean) {
    setError(undefined);
    startSaving(async () => {
      try {
        const result = await saveChristmasEventYear(targetYear, activate);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        if (!activate) router.push(`${ADMIN_CHRISTMAS_PATH}?year=${targetYear}`);
      } catch {
        setError("이벤트 연도를 저장하지 못했습니다.");
      }
    });
  }

  function addYear(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save(Number(new FormData(event.currentTarget).get("year")), false);
  }

  return (
    <section aria-labelledby="christmas-event-years" className="max-w-2xl space-y-4 rounded-xl border bg-card p-4 sm:p-6">
      <div>
        <h2 id="christmas-event-years" className="font-semibold">이벤트 연도</h2>
        <p className="mt-1 text-sm text-muted-foreground">회원 화면 적용 연도 {catalog.activeYear ?? "없음"}</p>
      </div>
      {year !== null && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="christmas-manage-year">관리 연도</Label>
            <select id="christmas-manage-year" value={year} disabled={pending} onChange={(event) => router.push(`${ADMIN_CHRISTMAS_PATH}?year=${event.target.value}`)} className="block h-9 rounded-md border border-input bg-background px-3 text-sm">
              {catalog.years.map((option) => <option key={option} value={option}>{option}년</option>)}
            </select>
          </div>
          <Button type="button" variant="outline" disabled={pending || year === catalog.activeYear} onClick={() => save(year, true)}>
            {year === catalog.activeYear ? "회원 화면 적용 중" : "회원 화면에 적용"}
          </Button>
        </div>
      )}
      <form onSubmit={addYear} className="flex flex-wrap items-end gap-2">
        <div className="w-32 space-y-1.5">
          <Label htmlFor="christmas-new-year">새 연도</Label>
          <Input id="christmas-new-year" name="year" type="number" min={1000} max={9999} required disabled={pending} />
        </div>
        <Button type="submit" variant="outline" disabled={pending}>연도 추가</Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
