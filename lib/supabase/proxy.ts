import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getLoginCompletionDestination } from "@/lib/auth/login-flow";
import {
  ADMIN_EVENTS_PATH,
  canViewHolidayPreview,
  CHRISTMAS_APP_ICON_PATH,
  CHRISTMAS_EVENT_PATH,
  CHRISTMAS_THEME_PREFERENCE_PATH,
  isChristmasEventPath,
  isLocalChristmasDatabase,
  isLoopbackHost,
} from "@/lib/holiday-preview";
import { isPublicLegalPath } from "@/lib/legal-paths";

const previousChristmasPaths = new Map([
  ["/christmas", CHRISTMAS_EVENT_PATH],
  ["/christmas/gifts", CHRISTMAS_EVENT_PATH],
  ["/event/christmas/gifts", CHRISTMAS_EVENT_PATH],
  ["/christmas/app-icon", CHRISTMAS_APP_ICON_PATH],
  ["/event/christmas/landing", "/"],
  ["/dev/christmas", "/"],
  ["/dev/holiday-preview", "/"],
]);

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === CHRISTMAS_THEME_PREFERENCE_PATH) return NextResponse.next({ request });

  const adminEventPath = pathname === ADMIN_EVENTS_PATH || pathname.startsWith(`${ADMIN_EVENTS_PATH}/`);
  const destinationPath = previousChristmasPaths.get(pathname);
  const eventPath = destinationPath ?? pathname;
  if (adminEventPath || destinationPath || isChristmasEventPath(eventPath)) {
    const host = request.headers.get("host");
    const localPreview = canViewHolidayPreview(host) && isLocalChristmasDatabase(process.env.NEXT_PUBLIC_SUPABASE_URL);
    let response: NextResponse;
    const eventRouteAvailable = (adminEventPath || isChristmasEventPath(eventPath)) &&
      (process.env.NODE_ENV === "production" || (process.env.NODE_ENV === "development" && isLoopbackHost(host)));
    if (!localPreview && !eventRouteAvailable) {
      response = new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    } else if (destinationPath) {
      const url = request.nextUrl.clone();
      url.pathname = destinationPath;
      if (destinationPath === "/") url.search = "";
      response = NextResponse.redirect(url);
    } else {
      response = NextResponse.next();
    }
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  if (isPublicLegalPath(request.nextUrl.pathname)) return NextResponse.next({ request });
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      console.error(
        "[Proxy/Middleware] Supabase environment variables are missing! NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not defined.",
      );
      return NextResponse.next({ request });
    }

    let supabaseResponse = NextResponse.next({
      request,
    });

    // With Fluid compute, don't put this client in a global environment
    // variable. Always create a new one on each request.
    const supabase = createServerClient(
      supabaseUrl,
      supabaseKey,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value),
            );
            supabaseResponse = NextResponse.next({
              request,
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options),
            );
          },
        },
      },
    );

    // Do not run code between createServerClient and
    // supabase.auth.getClaims(). A simple mistake could make it very hard to debug
    // issues with users being randomly logged out.
    const { data } = await supabase.auth.getClaims();
    const user = data?.claims;

    if (user && pathname === "/auth/login") {
      const redirectParam = request.nextUrl.searchParams.get("redirect");
      const destination = new URL(getLoginCompletionDestination(
        redirectParam,
        request.nextUrl.origin,
        request.nextUrl.searchParams.get("onboarding"),
      ), request.url);

      const response = NextResponse.redirect(destination);
      supabaseResponse.cookies.getAll().forEach((cookie) =>
        response.cookies.set(cookie),
      );
      return response;
    }

    const isPublicGigRoute =
      pathname === "/gigs" ||
      /^\/gigs\/\d+(?:\/reserve)?$/.test(pathname);

    const isPublicRoute =
      pathname === "/" ||
      pathname === "/reservations" ||
      pathname === "/reservations/guest" ||
      pathname.startsWith("/login") ||
      pathname.startsWith("/auth") ||
      // 워커 갱신과 로그아웃 상태의 수신 차단 응답은 로그인 리다이렉트 없이 처리합니다.
      pathname === "/firebase-messaging-sw.js" ||
      pathname === "/api/push/authorize" ||
      // 외부 스케줄러는 사용자 세션이 없습니다. cron 라우트 자체에서
      // CRON_SECRET Bearer 토큰을 검증하므로 로그인 리다이렉트만 제외합니다.
      pathname.startsWith("/api/cron/") ||
      pathname.startsWith("/40th-anniversary") ||
      isPublicGigRoute;

    if (!user && !isPublicRoute) {
      // no user, potentially respond by redirecting the user to the login page
      const url = request.nextUrl.clone();
      url.pathname = "/auth/login";
      url.searchParams.set("redirect", pathname);
      return NextResponse.redirect(url);
    }

    return supabaseResponse;
  } catch (error) {
    console.error("[Proxy/Middleware Error]:", error);
    return NextResponse.next({ request });
  }
}
