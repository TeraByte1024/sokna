"use client";

import { useId } from "react";
import { useChristmasTheme } from "@/components/christmas-theme-provider";
import { Switch } from "@/components/ui/switch";

export function ChristmasThemeToggle({ description }: { description?: string }) {
  const labelId = useId();
  const descriptionId = useId();
  const { enabled, saving, toggle } = useChristmasTheme();
  if (enabled === null) return null;

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="space-y-1">
        <p id={labelId} className="text-sm font-medium">크리스마스 테마</p>
        {description && <p id={descriptionId} className="break-keep text-xs leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      <Switch
        checked={enabled}
        aria-labelledby={labelId}
        aria-describedby={description ? descriptionId : undefined}
        disabled={saving}
        onClick={toggle}
      />
    </div>
  );
}
