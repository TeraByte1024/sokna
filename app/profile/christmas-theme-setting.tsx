import { ChristmasThemeToggle } from "@/components/christmas-theme-toggle";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function ChristmasThemeSetting({ enabled }: { enabled: boolean }) {
  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">개인 설정</CardTitle>
      </CardHeader>
      <CardContent>
        <ChristmasThemeToggle enabled={enabled} description="이 브라우저에 적용됩니다. 끄면 기본 디자인으로 돌아갑니다." />
      </CardContent>
    </Card>
  );
}
