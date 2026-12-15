"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "@/components/ui/sonner";
import { CHRISTMAS_THEME_PREFERENCE_PATH, christmasAppIconUrl } from "@/lib/holiday-preview";
import { PWA_APP_ICON } from "@/lib/pwa-appearance";

const ChristmasThemeContext = createContext<{
  enabled: boolean | null;
  preference?: boolean;
  saving: boolean;
  toggle: () => void;
}>({ enabled: null, saving: false, toggle() {} });

export function ChristmasThemeProvider({ initialTheme, children }: { initialTheme: boolean | null; children: ReactNode }) {
  const [preference, setPreference] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const requestPending = useRef(false);
  const enabled = initialTheme === null ? null : preference ?? initialTheme;

  useEffect(() => {
    document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute("href", enabled ? christmasAppIconUrl(192) : PWA_APP_ICON);
  }, [enabled]);

  async function toggle() {
    if (enabled === null || requestPending.current) return;

    const nextTheme = !enabled;
    requestPending.current = true;
    setPreference(nextTheme);
    setSaving(true);

    try {
      const response = await fetch(CHRISTMAS_THEME_PREFERENCE_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextTheme),
        keepalive: true,
      });
      if (response.status !== 204) throw new Error("Theme preference was not saved");
    } catch {
      setPreference(preference);
      toast.error("크리스마스 테마 설정을 저장하지 못했어요.");
    } finally {
      requestPending.current = false;
      setSaving(false);
    }
  }

  return (
    <ChristmasThemeContext.Provider value={{ enabled, preference: initialTheme === null ? undefined : preference, saving, toggle }}>
      {children}
    </ChristmasThemeContext.Provider>
  );
}

export function useChristmasTheme() {
  return useContext(ChristmasThemeContext);
}
