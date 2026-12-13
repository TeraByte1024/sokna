import { notFound } from "next/navigation";
import { getChristmasAdminAccess } from "@/lib/christmas-gift-server";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function AdminEventsLayout({ children }: { children: React.ReactNode }) {
  if (!(await getChristmasAdminAccess())) notFound();
  return children;
}
