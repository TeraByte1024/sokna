"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, House, Ticket } from "lucide-react";
import christmasGiftStyles from "./christmas-gift-button.module.css";
import { SoknaLogo } from "@/components/sokna-logo";
import { Spinner } from "@/components/ui/loading-indicator";
import { cn } from "@/lib/utils";

const mobileLinks = [
  { href: "/", label: "홈", icon: House },
  { href: "/gigs", label: "공연", icon: CalendarDays },
  { href: "/reservations", label: "예매", icon: Ticket },
];

function MobileTabContent({
  active,
  label,
  icon: Icon,
}: Omit<(typeof mobileLinks)[number], "href"> & { active: boolean }) {
  const { pending } = useLinkStatus();

  return (
    <>
      {pending ? (
        <Spinner className="size-5 text-primary" />
      ) : (
        <Icon className={cn("size-5", active && "stroke-[2.4]")} aria-hidden="true" />
      )}
      <span className={cn(active && "font-bold", pending && "font-bold text-primary")}>{label}</span>
      <span role="status" className="sr-only">{pending ? `${label} 화면으로 이동 중…` : ""}</span>
    </>
  );
}

interface SiteHeaderClientProps {
  authButton: React.ReactNode;
  leading?: React.ReactNode;
  adminPage?: boolean;
  homeHref?: string;
  christmasLogo?: boolean;
}

export function SiteHeaderClient({ authButton, leading, adminPage, homeHref = "/", christmasLogo }: SiteHeaderClientProps) {
  const pathname = usePathname();

  return (
    <>
      <header className="sticky top-0 z-50 flex w-full items-center justify-center border-b border-foreground/10 bg-background/90 backdrop-blur-md">
        <div className={cn(
          "flex h-14 w-full max-w-5xl items-center justify-between gap-3 text-sm md:h-16",
          adminPage ? "px-4 sm:px-6 md:px-10" : "px-5",
        )}>
          <div className="flex min-w-0 items-center gap-3 font-semibold sm:gap-5">
            {leading}
            <Link href={homeHref} className={cn("flex min-w-0 items-center transition-opacity hover:opacity-90", christmasGiftStyles.headerLogo)}>
              <SoknaLogo christmasLogo={christmasLogo} className="max-w-full [&_img]:object-contain" />
            </Link>

            <nav className="hidden items-center md:flex" aria-label="주요 메뉴">
              <Link
                href="/gigs"
                aria-current={pathname === "/gigs" || pathname.startsWith("/gigs/") ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  pathname === "/gigs" || pathname.startsWith("/gigs/")
                    ? "bg-accent font-semibold text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent",
                )}
              >
                공연
              </Link>
            </nav>
          </div>
          <div className="shrink-0">{authButton}</div>
        </div>
      </header>

      <nav
        aria-label="모바일 주요 메뉴"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border/70 bg-background/95 pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-4px_18px_rgba(0,0,0,0.06)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-3 px-3">
          {mobileLinks.map(({ href, label, icon }) => {
            const destination = href === "/" ? homeHref : href;
            const active = href === "/" ? pathname === homeHref : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={destination}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-accent",
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <MobileTabContent active={active} label={label} icon={icon} />
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
