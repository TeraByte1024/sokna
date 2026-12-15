"use client";

import Link from "next/link";
import { Gift } from "lucide-react";
import { useChristmasTheme } from "@/components/christmas-theme-provider";
import { CHRISTMAS_EVENT_PATH } from "@/lib/holiday-preview";
import styles from "./christmas-gift-button.module.css";

export function ChristmasGiftButton({ themed = true }: { themed?: boolean }) {
  const { preference } = useChristmasTheme();
  const decorated = preference ?? themed;

  return (
    <Link
      href={CHRISTMAS_EVENT_PATH}
      prefetch={false}
      aria-label="크리스마스 추천곡 응모"
      className={`flex size-8 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${decorated ? styles.button : "border border-border/50 text-foreground transition-colors hover:bg-accent"}`}
    >
      {decorated ? <span className={styles.gift} aria-hidden="true">
        <span className={styles.bow} />
        <span className={styles.box} />
        <span className={styles.lid} />
      </span> : <Gift className="size-4" aria-hidden="true" />}
    </Link>
  );
}
