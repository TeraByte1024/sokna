import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getChristmasThemeEnabled } from "@/lib/christmas-gift-server";
import { cn } from "@/lib/utils";

export async function SiteLayout({ children, adminPage, header, headerLeading, className }: { children: React.ReactNode; adminPage?: boolean; header?: React.ReactNode; headerLeading?: React.ReactNode; className?: string }) {
	const christmasLogo = await getChristmasThemeEnabled();
	return (
		<main className={cn("flex min-h-svh flex-col pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-0", className)}>
			{header ?? <SiteHeader adminPage={adminPage} christmasLogo={christmasLogo} leading={headerLeading} />}
      <div className="flex-1 w-full flex flex-col gap-12 sm:gap-20 items-center">
				{children}
			</div>
			<SiteFooter christmasLogo={christmasLogo} />
		</main>
	);
}
