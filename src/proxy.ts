import { NextResponse, type NextRequest } from "next/server"

import { buildUnauthorizedResponse, getSessionFromRequest, isProtectedPath } from "@/lib/auth-guards"
import { shouldUseSecureCookies } from "@/lib/cookie-security"
import { isForumContentPath } from "@/lib/forum-access-guard"
import { buildHomeFeedHref, normalizeHomeFeedSort, parseHomeFeedPage, type HomeFeedSort } from "@/lib/home-feed-route"
import { RHEX_LOCALE_HEADER, RHEX_PATHNAME_HEADER } from "@/lib/request-context-headers"
import { getSessionClearedCookieOptions, getSessionCookieName } from "@/lib/session"
import { getServerSiteSettings } from "@/lib/site-settings"
import { defaultLocale, isAppLocale, localeCookieName, localizedPathname, parseLocalePathname, type AppLocale } from "@/i18n/routing"
import { isLocaleEnabled } from "@/lib/i18n/server"

const PATH_HOME_FEED_SORTS: Record<string, HomeFeedSort> = {
  "/latest": "latest",
  "/new": "new",
  "/hot": "hot",
}

function persistExplicitLocale(request: NextRequest, response: NextResponse, locale: AppLocale, hasLocalePrefix: boolean) {
  if (hasLocalePrefix) {
    response.cookies.set(localeCookieName, locale, {
      httpOnly: false,
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
      sameSite: "lax",
      secure: shouldUseSecureCookies({ request }),
    })
  }

  return response
}

function redirectLegacyHomeFeedPageQuery(request: NextRequest, pathname: string, locale: AppLocale) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return null
  }

  const rootPath = pathname === "/"
  const rawSort = request.nextUrl.searchParams.get("sort")
  const rawPage = request.nextUrl.searchParams.get("page")
  const sort = PATH_HOME_FEED_SORTS[pathname]
    ?? (rootPath && (rawSort !== null || rawPage !== null)
      ? normalizeHomeFeedSort(rawSort ?? undefined)
      : null)
  if (!sort || (rawPage === null && rawSort === null)) {
    return null
  }

  const url = request.nextUrl.clone()
  url.pathname = localizedPathname(buildHomeFeedHref(sort, parseHomeFeedPage(rawPage ?? undefined)), locale)
  url.search = ""

  return NextResponse.redirect(url)
}

function nextWithRequestContext(request: NextRequest, pathname: string, locale: AppLocale, rewrite: boolean) {
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set(RHEX_PATHNAME_HEADER, pathname)
  requestHeaders.set(RHEX_LOCALE_HEADER, locale)

  const responseOptions = {
    request: {
      headers: requestHeaders,
    },
  }

  if (rewrite) {
    const url = request.nextUrl.clone()
    url.pathname = pathname
    return persistExplicitLocale(request, NextResponse.rewrite(url, responseOptions), locale, rewrite)
  }

  return NextResponse.next(responseOptions)
}

async function isForumBrowseProtectedPath(pathname: string) {
  if (!isForumContentPath(pathname)) {
    return false
  }

  try {
    const settings = await getServerSiteSettings()
    return settings.forumRequireLoginToBrowse
  } catch {
    return false
  }
}

export async function proxy(request: NextRequest) {
  const originalPathname = request.nextUrl.pathname
  const { locale: prefixedLocale, pathname } = parseLocalePathname(originalPathname)
  const hasLocalePrefix = prefixedLocale !== null
  const cookieLocaleValue = request.cookies.get(localeCookieName)?.value
  const cookieLocale = isAppLocale(cookieLocaleValue) ? cookieLocaleValue : null
  let locale: AppLocale = prefixedLocale ?? cookieLocale ?? defaultLocale
  if (locale !== defaultLocale && !await isLocaleEnabled(locale)) {
    if (prefixedLocale) {
      return new NextResponse(null, { status: 404 })
    }
    locale = defaultLocale
  }

  if (hasLocalePrefix && (pathname === "/api" || pathname.startsWith("/api/"))) {
    return new NextResponse(null, { status: 404 })
  }

  if (hasLocalePrefix && (pathname === "/admin" || pathname.startsWith("/admin/"))) {
    const url = request.nextUrl.clone()
    url.pathname = pathname
    return NextResponse.redirect(url)
  }

  if (prefixedLocale === defaultLocale) {
    const url = request.nextUrl.clone()
    url.pathname = pathname
    return persistExplicitLocale(request, NextResponse.redirect(url), locale, hasLocalePrefix)
  }

  const isBackendPath = pathname.startsWith("/api/") || pathname === "/api" || pathname.startsWith("/admin/") || pathname === "/admin"
  if (!hasLocalePrefix && locale !== defaultLocale && !isBackendPath) {
    const url = request.nextUrl.clone()
    url.pathname = localizedPathname(pathname, locale)
    return NextResponse.redirect(url)
  }

  if (isBackendPath) {
    locale = defaultLocale
  }

  const legacyHomeFeedRedirect = redirectLegacyHomeFeedPageQuery(request, pathname, locale)
  if (legacyHomeFeedRedirect) {
    return legacyHomeFeedRedirect
  }

  const token = request.cookies.get(getSessionCookieName())?.value
  const protectedPath = isProtectedPath(pathname)
    || await isForumBrowseProtectedPath(pathname)

  if (!protectedPath) {
    return nextWithRequestContext(request, pathname, locale, hasLocalePrefix)
  }

  if (!token) {
    return persistExplicitLocale(request, buildUnauthorizedResponse(request), locale, hasLocalePrefix)
  }

  const session = await getSessionFromRequest(request)
  if (session) {
    return nextWithRequestContext(request, pathname, locale, hasLocalePrefix)
  }

  if (protectedPath) {
    const response = buildUnauthorizedResponse(request)
    response.cookies.set(getSessionCookieName(), "", getSessionClearedCookieOptions({ request }))
    return persistExplicitLocale(request, response, locale, hasLocalePrefix)
  }

  const response = nextWithRequestContext(request, pathname, locale, hasLocalePrefix)
  response.cookies.set(getSessionCookieName(), "", getSessionClearedCookieOptions({ request }))
  return response
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\..*).*)"],
}
