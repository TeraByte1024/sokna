import type { CSSProperties } from "react";
import { Snowflake } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChristmasTreeMark } from "./christmas-logo-decoration";
import styles from "./christmas-landing.module.css";

export function ChristmasSnow() {
  return (
    <div aria-hidden="true" className={styles.snow}>
      <div className={styles.snowfield} />
      {Array.from({ length: 28 }, (_, index) => (
        <span
          key={index}
          className={styles.flake}
          style={{
            left: `${(index * 37 + 7) % 100}%`,
            "--rest-y": `${(index * 31 + 13) % 96}%`,
            "--duration": `${11 + (index * 7) % 12}s`,
            "--delay": `${-((index * 13 + 2) % 23)}s`,
            "--drift": `${((index * 17) % 85) - 42}px`,
            "--flake-size": `${index % 7 === 0 ? 12 : 2 + index % 4}px`,
          } as CSSProperties}
        >
          {index % 7 === 0 && <Snowflake className="size-full" strokeWidth={1.5} />}
        </span>
      ))}
    </div>
  );
}

export function ChristmasTree() {
  return (
    <div aria-hidden="true" className={styles.scene}>
      <span className={styles.ground} />
      <span className={styles.trunk} />
      <ChristmasTreeMark className={styles.treeMark} scene />
      <ChristmasPresent className={styles.redPresent} />
      <ChristmasPresent color="gold" className={styles.goldPresent} />
    </div>
  );
}

export function ChristmasPresent({ color = "red", className, lidClassName }: {
  color?: "red" | "gold";
  className?: string;
  lidClassName?: string;
}) {
  return (
    <span aria-hidden="true" className={cn(styles.present, color === "red" ? styles.redWrap : styles.goldWrap, className)}>
      <span className={cn(styles.presentLid, lidClassName)}><span className={styles.presentBow} /></span>
    </span>
  );
}
