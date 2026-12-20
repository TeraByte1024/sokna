"use client";

import type { ReactNode } from "react";
import { ChristmasSnow, ChristmasTree } from "@/components/christmas-landing-decoration";
import { useChristmasTheme } from "@/components/christmas-theme-provider";
import { CLUB_NAME_ENGLISH, CLUB_NAME_KOREAN } from "@/lib/club";
import { cn } from "@/lib/utils";

export function Landing({ children }: { children: ReactNode }) {
  const { enabled } = useChristmasTheme();
  const themed = enabled === true;
  return (
    <div className="landing-hero relative isolate flex w-full flex-1 overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0 -z-20 opacity-[0.045] dark:opacity-[0.075]"
        style={{
          backgroundImage:
            "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
          backgroundSize: "42px 42px",
        }}
      />
      {themed && <ChristmasSnow />}
      <section className={cn(
        "mx-auto w-full items-center px-5 py-12 sm:px-8 sm:py-20",
        themed
          ? "relative grid max-w-5xl gap-5 sm:grid-cols-[minmax(0,1fr)_clamp(13.5rem,32vw,21rem)] sm:gap-8 lg:px-16"
          : "flex max-w-6xl justify-center",
      )}>
        <div className={cn("w-full space-y-7 text-center sm:space-y-8", themed && "sm:text-left")}>
          <div className="space-y-4 sm:space-y-5">
            <p className="text-xs font-black uppercase tracking-[0.35em] text-muted-foreground">
              {CLUB_NAME_ENGLISH} · Since 1986
            </p>
            <h1 className={cn("text-balance text-[clamp(2.25rem,9vw,3.25rem)] font-black leading-[1.12] tracking-[-0.045em] text-foreground sm:text-6xl", themed && "break-keep")}>
              {CLUB_NAME_KOREAN}
            </h1>
            <p className="mx-auto max-w-xl text-pretty text-sm leading-7 text-muted-foreground sm:text-base">
              한양대 X 한양여대 연합 밴드동아리
            </p>
          </div>

          <div className={cn("flex min-h-[6.625rem] flex-wrap content-start justify-center gap-2.5 sm:min-h-11 sm:gap-3", themed && "sm:justify-start")}>
            {children}
          </div>
        </div>
        {themed && <ChristmasTree />}
      </section>
    </div>
  );
}
