"use client";

import { useId, useOptimistic, useTransition } from "react";
import { setChristmasThemePreference } from "@/app/profile/christmas-theme-actions";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

export function ChristmasThemeToggle({ enabled, description, className }: {
  enabled: boolean;
  description?: string;
  className?: string;
}) {
  const labelId = useId();
  const descriptionId = useId();
  const [checked, setChecked] = useOptimistic(enabled);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !checked;
    startTransition(async () => {
      setChecked(next);
      try {
        if (await setChristmasThemePreference(next)) return;
      } catch {
        // The switch returns to the saved value when the request ends.
      }
      toast.error("크리스마스 테마 설정을 저장하지 못했어요.");
    });
  }

  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <div className="space-y-1">
        <p id={labelId} className="text-sm font-medium">크리스마스 테마</p>
        {description && <p id={descriptionId} className="break-keep text-xs leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descriptionId : undefined}
        disabled={pending}
        onClick={toggle}
        className="group grid h-11 w-12 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      >
        <span className="relative h-6 w-11 rounded-full bg-muted-foreground/35 transition-colors group-aria-checked:bg-primary" aria-hidden="true">
          <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-background shadow-sm transition-transform group-aria-checked:translate-x-5" />
        </span>
      </button>
    </div>
  );
}
