import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

type SwitchProps = Omit<ComponentPropsWithoutRef<"button">, "aria-checked" | "children" | "role" | "type"> & {
  checked: boolean;
};

export function Switch({ checked, className, ...props }: SwitchProps) {
  return (
    <button
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      className={cn("group grid h-11 w-12 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60", className)}
    >
      <span className="relative h-6 w-11 rounded-full bg-muted-foreground/35 transition-colors group-aria-checked:bg-primary" aria-hidden="true">
        <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-background shadow-sm transition-transform group-aria-checked:translate-x-5" />
      </span>
    </button>
  );
}
