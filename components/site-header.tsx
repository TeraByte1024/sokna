import { Suspense } from "react";
import { AuthButton } from "@/components/auth-button";
import { SiteHeaderClient } from "@/components/site-header-client";
import { AdminMenuDrawer } from "@/components/admin/admin-nav";
import { Spinner } from "@/components/ui/loading-indicator";
import { getIsAdmin } from "@/lib/auth-admin";
import { getChristmasAdminAccess } from "@/lib/christmas-gift-server";

async function AdminHeaderMenu({ adminPage }: { adminPage?: boolean }) {
  if (!adminPage && !(await getIsAdmin())) return null;
  return <AdminMenuDrawer showEvents={(await getChristmasAdminAccess()) !== null} />;
}

export function SiteHeader({ adminPage, christmasLogo, leading }: { adminPage?: boolean; christmasLogo?: boolean; leading?: React.ReactNode }) {
	return (
		<SiteHeaderClient
			adminPage={adminPage}
			christmasLogo={christmasLogo}
			leading={leading ?? <Suspense fallback={null}><AdminHeaderMenu adminPage={adminPage} /></Suspense>}
			authButton={
				<Suspense fallback={<div role="status" className="flex h-8 w-20 items-center justify-end text-muted-foreground"><Spinner /><span className="sr-only">불러오는 중</span></div>}>
					<AuthButton />
				</Suspense>
			}
		/>
	);
}
