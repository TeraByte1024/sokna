import { Waves } from "lucide-react";
import { ChristmasSnow, ChristmasTree } from "@/components/christmas-landing-decoration";
import { ChristmasTreeMark } from "@/components/christmas-logo-decoration";
import styles from "./christmas-gift-exchange.module.css";

export const christmasRecommendationPrompt = "한 해를 돌아보며 함께 듣고 싶은 곡을 추천해주세요.";

export function ChristmasPostcardFront({ year, titleAs: Title = "h1" }: {
  year: number;
  titleAs?: "h1" | "p";
}) {
  return (
    <header className={styles.postcardFront}>
      <ChristmasSnow />
      <div className={styles.postcardIntro}>
        <Title className={styles.postcardTitle}>Goodbye {year}</Title>
        <p className={styles.postcardDescription}>{christmasRecommendationPrompt}</p>
      </div>
      <div className={styles.postcardTree}><ChristmasTree /></div>
    </header>
  );
}

export function ChristmasPostage() {
  return (
    <span className={styles.postage} aria-hidden="true">
      <span className={styles.postageStamp}><ChristmasTreeMark className={styles.postageTree} /></span>
      <span className={styles.postmark}><Waves size={19} strokeWidth={1.5} /></span>
    </span>
  );
}
