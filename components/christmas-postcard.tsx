import type { ReactNode } from "react";
import { Waves } from "lucide-react";
import { ChristmasSnow, ChristmasTree } from "@/components/christmas-landing-decoration";
import { ChristmasTreeMark } from "@/components/christmas-logo-decoration";
import { cn } from "@/lib/utils";
import styles from "./christmas-gift-exchange.module.css";

export function ChristmasPostcardFront({ year, description, titleAs: Title = "h1", illustration, className }: {
  year: number;
  description?: string;
  titleAs?: "h1" | "p";
  illustration?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn(styles.postcardFront, className)}>
      <ChristmasSnow />
      <div className={styles.postcardIntro}>
        <Title className={styles.postcardTitle}>Goodbye {year}</Title>
        {description && <p className={styles.postcardDescription}>{description}</p>}
      </div>
      <div className={styles.postcardTree}>{illustration ?? <ChristmasTree />}</div>
    </header>
  );
}

export function ChristmasPostage({ className = styles.postage }: { className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      <span className={styles.postageStamp}><ChristmasTreeMark className={styles.postageTree} /></span>
      <span className={styles.postmark}><Waves size={19} strokeWidth={1.5} /></span>
    </span>
  );
}
