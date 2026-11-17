import { cn } from "@/lib/utils";
import { formatMinute, timeToMinutes } from "@/lib/rehearsal-timetable";

export const fieldClass = "h-10 min-w-0 rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

export function TimeField({ value, onChange, label, className, disabled }: {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  const overnight = value !== null && value >= 1440;
  return (
    <input
      aria-label={label}
      className={cn(fieldClass, "w-full tabular-nums dark:[color-scheme:dark]", className)}
      disabled={disabled}
      type="time"
      step={60}
      value={value === null || overnight ? "" : formatMinute(value)}
      onChange={(event) => onChange(timeToMinutes(event.target.value))}
    />
  );
}
