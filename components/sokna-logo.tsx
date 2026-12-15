"use client";

import Image from "next/image";
import { ChristmasWordmarkDecoration } from "@/components/christmas-logo-decoration";
import { useChristmasTheme } from "@/components/christmas-theme-provider";
import { CLUB_NAME_KOREAN } from "@/lib/club";
import { cn } from "@/lib/utils";

export function SoknaLogo({ className }: { className?: string }) {
  const { enabled: christmasLogo } = useChristmasTheme();

  return (
    <span className={cn("inline-flex h-5 items-center md:h-6", christmasLogo && "relative", className)}>
      <Image
        src="/logos/logo_sokna_color.svg"
        alt={CLUB_NAME_KOREAN}
        width={752}
        height={109}
        loading="eager"
        className="h-full w-auto dark:hidden"
      />
      <Image
        src="/logos/logo_sokna_white.svg"
        alt={CLUB_NAME_KOREAN}
        width={752}
        height={109}
        loading="eager"
        className="hidden h-full w-auto dark:block"
      />
      {christmasLogo && <ChristmasWordmarkDecoration />}
    </span>
  );
}
