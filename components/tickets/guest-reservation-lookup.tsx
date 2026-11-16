"use client";

import { useState, type FormEvent } from "react";
import { lookupGuestTicketReservations } from "@/app/reservations/actions";
import { GuestReservationCard } from "@/components/tickets/guest-reservation-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPhoneNumber, type GuestTicketReservation } from "@/lib/ticket-reservations";

export function GuestReservationLookup() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pendingPage, setPendingPage] = useState<number | null>(null);
  const pending = pendingPage !== null;
  const [error, setError] = useState("");
  const [rows, setRows] = useState<GuestTicketReservation[] | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  function clearResults() {
    setRows(null);
    setPage(1);
    setHasMore(false);
    setError("");
  }

  async function load(nextPage: number) {
    if (pending) return;
    if (nextPage === 1) clearResults();
    setPendingPage(nextPage);
    setError("");
    try {
      const result = await lookupGuestTicketReservations(name, phone, nextPage);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setRows((current) => {
        if (nextPage === 1 || !current) return result.rows;
        const existingIds = new Set(current.map((reservation) => reservation.id));
        return [...current, ...result.rows.filter((reservation) => !existingIds.has(reservation.id))];
      });
      setHasMore(result.hasMore);
      setPage(nextPage);
    } catch {
      setError("예매 내역을 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setPendingPage(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(1);
  }

  return (
    <div className="space-y-5">
      <Card className="p-4 sm:p-5">
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-muted-foreground">예매할 때 입력한 이름과 휴대전화 번호를 입력해 주세요.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="guest-buyer-name">예매자 이름</Label>
              <Input
                id="guest-buyer-name" autoComplete="name" required maxLength={80}
                disabled={pending} value={name}
                onChange={(event) => { setName(event.target.value); clearResults(); }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="guest-phone">휴대전화 번호</Label>
              <Input
                id="guest-phone" type="tel" autoComplete="tel-national" required maxLength={32}
                disabled={pending} value={phone}
                onChange={(event) => { setPhone(event.target.value); clearResults(); }}
                onBlur={() => {
                  if (/^[\d\s-]+$/.test(phone)) setPhone(formatPhoneNumber(phone));
                }}
              />
            </div>
          </div>
          <Button type="submit" pending={pendingPage === 1} disabled={pending || !name.trim() || !phone.trim()}>예매 조회</Button>
        </form>
      </Card>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {rows && (rows.length > 0 ? (
        <section aria-label="비회원 예매 내역" className="space-y-4">
          <ul className="space-y-5">
            {rows.map((reservation) => (
              <li key={reservation.id}><GuestReservationCard reservation={reservation} /></li>
            ))}
          </ul>
          {hasMore && (
            <Button type="button" variant="outline" pending={pending && pendingPage !== 1} disabled={pending} onClick={() => void load(page + 1)}>
              더 보기
            </Button>
          )}
          <p className="text-sm text-muted-foreground">
            예매 취소·환불은 운영진에게 문의해 주세요.{" "}
            <a href="mailto:sokna1986hanyang@gmail.com" className="break-all underline underline-offset-4">
              sokna1986hanyang@gmail.com
            </a>
          </p>
        </section>
      ) : <p role="status" className="text-sm text-muted-foreground">일치하는 비회원 예매 내역이 없습니다.</p>)}
    </div>
  );
}
