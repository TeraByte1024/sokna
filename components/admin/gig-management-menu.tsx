"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ADMIN_GIG_SECTIONS } from "@/lib/admin-gig-sections";

export function GigManagementMenu({ gigId }: { gigId: number }) {
  const pathname = usePathname();
  const base = `/admin/gigs/${gigId}`;
  const [open, setOpen] = useState(false);

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm">공연별 메뉴 <ChevronDown aria-hidden="true" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {ADMIN_GIG_SECTIONS.map(([id, label]) => (
          <DropdownMenuItem asChild key={id}>
            <Link href={pathname === base ? `#${id}` : `${base}#${id}`} onClick={(event) => {
              if (pathname !== base || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              const section = document.getElementById(id);
              if (!section) return;
              // Keep navigation within the current edit form.
              event.preventDefault();
              setOpen(false);
              section.scrollIntoView({ block: "start" });
            }}>{label}</Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={`${base}/timetable`} aria-current={pathname === `${base}/timetable` ? "page" : undefined}>시간표 생성</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`${base}/reservations`} aria-current={pathname === `${base}/reservations` ? "page" : undefined}>예매 관리</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href="/admin/gigs">공연 목록</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
