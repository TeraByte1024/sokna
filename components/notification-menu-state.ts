import type { NotificationCursor, NotificationInboxItem as InboxNotification } from "@/lib/notifications";

export type { InboxNotification, NotificationCursor };

type Failure = { ok: false; error: string };
type CountResult = { ok: true; userId: string; unreadCount: number } | Failure;
type ReadResult = { ok: true; userId: string; unreadCount: number; readAt: string } | Failure;

export interface NotificationInboxApi {
  count(expectedUserId: string): Promise<CountResult>;
  list(input: { expectedUserId: string; cursor?: NotificationCursor | null; cutoff?: string }): Promise<{
    ok: true;
    userId: string;
    items: InboxNotification[];
    unreadCount: number;
    nextCursor: NotificationCursor | null;
    cutoff: string;
  } | Failure>;
  remove(id: string, expectedUserId: string): Promise<CountResult>;
  removeAll(cutoff: string, expectedUserId: string): Promise<CountResult>;
  markRead(id: string, expectedUserId: string): Promise<ReadResult>;
  markAllRead(cutoff: string, expectedUserId: string): Promise<ReadResult>;
}

export interface NotificationInboxSnapshot {
  userId: string | null;
  items: InboxNotification[];
  unreadCount: number | null;
  nextCursor: NotificationCursor | null;
  cutoff: string | null;
  loading: boolean;
  loadingMore: boolean;
  markingAll: boolean;
  deletingId: string | null;
  deletingAll: boolean;
  error: string | null;
  errorKind: "refresh" | "more";
  mutationError: string | null;
  mutationKind: "single" | "all" | "delete" | "deleteAll" | null;
}

function emptySnapshot(userId: string | null, unreadCount: number | null): NotificationInboxSnapshot {
  return {
    userId, unreadCount, items: [], nextCursor: null, cutoff: null,
    loading: false, loadingMore: false, markingAll: false, deletingId: null, deletingAll: false,
    error: null, errorKind: "refresh", mutationError: null, mutationKind: null,
  };
}

/** PostgreSQL timestamps retain microseconds that Date.parse truncates. */
export function notificationAtOrBeforeCutoff(createdAt: string, cutoff: string): boolean {
  const createdMs = Date.parse(createdAt);
  const cutoffMs = Date.parse(cutoff);
  if (!Number.isFinite(createdMs) || !Number.isFinite(cutoffMs)) return false;
  if (createdMs !== cutoffMs) return createdMs < cutoffMs;
  const remainder = (timestamp: string) => {
    const fraction = timestamp.match(/\.(\d{1,6})(?:Z|[+-]\d{2}:\d{2})$/)?.[1] ?? "";
    return Number(fraction.padEnd(6, "0").slice(3));
  };
  return remainder(createdAt) <= remainder(cutoff);
}

/** Keep account changes and late network responses out of the displayed inbox. */
export function createNotificationInbox(api: NotificationInboxApi, userId: string, unreadCount: number | null) {
  let state = emptySnapshot(userId, unreadCount);
  let accountVersion = 0;
  let listVersion = 0;
  // List responses and mutations also update the badge, so only the current read can publish its count.
  let countVersion = 0;
  let refreshRequest: { version: number; promise: Promise<void> } | null = null;
  let countRequest: { version: number; promise: Promise<boolean> } | null = null;
  let lastRefresh: { version: number; completedAt: number } | null = null;
  let lastCountRefresh = unreadCount === null ? null : { version: countVersion, completedAt: Date.now() };
  let writes: Promise<unknown> = Promise.resolve();
  // A failed delete may already have committed before its count response failed.
  // Retrying after a refresh must keep the original boundary, not delete new arrivals.
  let deleteAllCutoff: string | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<NotificationInboxSnapshot>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const isCurrent = (version: number, expectedUserId: string) =>
    version === accountVersion && state.userId === expectedUserId;
  function setUser(nextUserId: string | null, initialCount: number | null = null) {
    if (state.userId === nextUserId) return false;
    accountVersion++;
    listVersion++;
    countVersion++;
    writes = Promise.resolve();
    deleteAllCutoff = null;
    state = emptySnapshot(nextUserId, initialCount);
    listeners.forEach((listener) => listener());
    return true;
  }

  async function load(more: boolean) {
    const expectedUserId = state.userId;
    if (!expectedUserId || (more && (!state.nextCursor || state.loading || state.loadingMore))) return;
    const version = accountVersion;
    const request = ++listVersion;
    const countRead = ++countVersion;
    const cursor = more ? state.nextCursor : undefined;
    const cutoff = more ? state.cutoff ?? undefined : undefined;
    publish({ loading: !more, loadingMore: more, error: null, errorKind: more ? "more" : "refresh" });
    try {
      const result = await api.list({ expectedUserId, cursor, cutoff });
      if (!isCurrent(version, expectedUserId) || request !== listVersion) return;
      if (!result.ok) {
        publish({ error: result.error });
        return;
      }
      if (result.userId !== expectedUserId) { setUser(null); return; }
      const items = more
        ? [...new Map([...state.items, ...result.items].map((item) => [item.id, item])).values()]
        : result.items;
      if (!more) lastRefresh = { version: request, completedAt: Date.now() };
      const isLatestCount = countRead === countVersion;
      if (isLatestCount) lastCountRefresh = { version: countRead, completedAt: Date.now() };
      publish({ items, ...(isLatestCount ? { unreadCount: result.unreadCount } : {}), nextCursor: result.nextCursor, cutoff: result.cutoff });
    } catch {
      if (isCurrent(version, expectedUserId) && request === listVersion) {
        publish({ error: "알림을 불러오지 못했습니다. 다시 시도해 주세요." });
      }
    } finally {
      if (isCurrent(version, expectedUserId) && request === listVersion) {
        publish({ loading: false, loadingMore: false });
      }
    }
  }

  function refresh({ background = false, invalidate = false }: { background?: boolean; invalidate?: boolean } = {}) {
    if (!state.userId) return Promise.resolve();
    // Only share requests that still belong to the current account and precede no mutation.
    // A push signals new data, so it must not reuse a request sent before that notification.
    if (!invalidate && refreshRequest?.version === listVersion) return refreshRequest.promise;
    if (background && lastRefresh?.version === listVersion && Date.now() - lastRefresh.completedAt < 1_000) {
      return Promise.resolve();
    }
    const promise = load(false);
    const request = { version: listVersion, promise };
    refreshRequest = request;
    void promise.finally(() => {
      if (refreshRequest === request) refreshRequest = null;
    });
    return promise;
  }

  async function loadCount(expectedUserId: string, request: number) {
    try {
      const result = await api.count(expectedUserId);
      if (request !== countVersion) return true;
      if (!result.ok) return false;
      if (result.userId !== expectedUserId) { setUser(null); return true; }
      lastCountRefresh = { version: request, completedAt: Date.now() };
      publish({ unreadCount: result.unreadCount });
      return true;
    } catch {
      return request !== countVersion;
    }
  }

  function refreshCount({ invalidate = false }: { invalidate?: boolean } = {}) {
    if (!state.userId) return Promise.resolve(true);
    if (!invalidate) {
      if (countRequest?.version === countVersion) return countRequest.promise;
      if (state.loading || state.loadingMore ||
        (lastCountRefresh?.version === countVersion && Date.now() - lastCountRefresh.completedAt < 1_000)) return Promise.resolve(true);
    }
    const version = ++countVersion;
    const promise = loadCount(state.userId, version);
    const request = { version, promise };
    countRequest = request;
    void promise.finally(() => {
      if (countRequest === request) countRequest = null;
    });
    return promise;
  }

  async function refreshAfterReconnect(isActive: () => boolean, countOnly = false) {
    if (countOnly) {
      const interruptedVersion = countRequest?.version;
      const ok = await refreshCount();
      if (!ok && interruptedVersion === countVersion && isActive()) await refreshCount();
      return;
    }
    const interruptedVersion = refreshRequest?.version;
    await refresh({ background: true });
    // Online may have shared a request sent while offline. Retry its failure once,
    // only while that request still owns this account's list and the menu is mounted.
    if (interruptedVersion === listVersion && state.error && isActive()) await refresh();
  }

  function mutate(kind: "single" | "all" | "delete" | "deleteAll", id?: string) {
    const expectedUserId = state.userId;
    const version = accountVersion;
    const cutoff = kind === "deleteAll" ? deleteAllCutoff ?? state.cutoff : state.cutoff;
    if (!expectedUserId || (kind === "all" || kind === "deleteAll" ? !cutoff : !id)) return Promise.resolve(false);
    if (kind === "deleteAll") deleteAllCutoff = cutoff;
    const operation = writes.then(async () => {
      if (!isCurrent(version, expectedUserId)) return false;
      // A previous queued bulk delete can have succeeded and cleared its boundary.
      if (kind === "deleteAll") deleteAllCutoff = cutoff;
      // Older list responses must not restore deleted items or unread markers.
      listVersion++;
      countVersion++;
      publish({ loading: false, loadingMore: false, mutationError: null, mutationKind: kind,
        markingAll: kind === "all", deletingId: kind === "delete" ? id! : null, deletingAll: kind === "deleteAll" });
      try {
        const result = kind === "deleteAll"
          ? await api.removeAll(cutoff!, expectedUserId)
          : kind === "delete" ? await api.remove(id!, expectedUserId)
          : kind === "single" ? await api.markRead(id!, expectedUserId)
          : await api.markAllRead(cutoff!, expectedUserId);
        if (!isCurrent(version, expectedUserId)) return false;
        if (!result.ok) {
          publish({ mutationError: result.error });
          return false;
        }
        if (result.userId !== expectedUserId) { setUser(null); return false; }
        listVersion++;
        lastCountRefresh = { version: ++countVersion, completedAt: Date.now() };
        if (kind === "deleteAll" && deleteAllCutoff === cutoff) deleteAllCutoff = null;
        publish({
          loading: false, loadingMore: false,
          ...(kind === "deleteAll" ? {
            error: null,
            nextCursor: state.nextCursor && notificationAtOrBeforeCutoff(state.nextCursor.created_at, cutoff!)
              ? null : state.nextCursor,
          } : {}),
          mutationKind: null,
          unreadCount: result.unreadCount,
          items: kind === "deleteAll" ? state.items.filter((item) => !notificationAtOrBeforeCutoff(item.created_at, cutoff!))
            : kind === "delete" ? state.items.filter((item) => item.id !== id) : state.items.map((item) =>
            "readAt" in result && typeof result.readAt === "string" && !item.read_at && (kind === "single" ? item.id === id : notificationAtOrBeforeCutoff(item.created_at, cutoff!))
              ? { ...item, read_at: result.readAt } : item),
        });
        return true;
      } catch {
        if (isCurrent(version, expectedUserId)) {
          publish({ mutationError: kind === "delete" || kind === "deleteAll" ? "알림을 삭제하지 못했습니다. 다시 시도해 주세요." : "읽음 표시를 저장하지 못했습니다. 다시 시도해 주세요." });
        }
        return false;
      } finally {
        if (isCurrent(version, expectedUserId)) publish({ markingAll: false, deletingId: null, deletingAll: false });
      }
    });
    writes = operation.catch(() => undefined);
    return operation;
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setUser,
    refresh,
    refreshCount,
    refreshAfterReconnect,
    loadMore: () => load(true),
    remove: (id: string) => mutate("delete", id),
    removeAll: () => mutate("deleteAll"),
    markRead: (id: string) => mutate("single", id),
    markAllRead: () => mutate("all"),
  };
}

/** Links remain ordinary Next links so the existing unsaved-changes guard can intercept them. */
export function safeNotificationLink(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  try {
    const url = new URL(value, "https://notification.invalid");
    return url.origin === "https://notification.invalid" ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}
