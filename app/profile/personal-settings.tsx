"use client";

import type { ReactNode } from "react";
import { useChristmasTheme } from "@/components/christmas-theme-provider";
import { ChristmasThemeToggle } from "@/components/christmas-theme-toggle";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function PersonalSettings({ children }: { children?: ReactNode }) {
  const { enabled } = useChristmasTheme();
  if (enabled === null && !children) return null;

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">개인 설정</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 divide-y divide-border/40 [&>*+*]:pt-4">
        <ChristmasThemeToggle description="이 브라우저에 적용됩니다. 끄면 기본 디자인으로 돌아갑니다." />
        {children}
      </CardContent>
    </Card>
  );
}
