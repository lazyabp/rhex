"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"
import { CheckCircle2, ChevronLeft, ChevronRight, Compass, Grid2x2, PenSquare, Search } from "lucide-react"
import { Suspense, useEffect, useMemo, useState } from "react"

import { LevelIcon } from "@/components/level-icon"
import { useCurrentUser } from "@/components/current-user-provider"
import { SearchForm } from "@/components/search-form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Modal } from "@/components/ui/modal"
import { toast } from "@/components/ui/toast"
import type { SiteBoardItem } from "@/lib/boards"
import type { SiteHeaderAppLinkItem } from "@/lib/site-header-app-links"
import type { SiteSearchSettings } from "@/lib/site-search-settings"
import { buildLoginHrefWithRedirect } from "@/lib/auth-redirect"
import { cn } from "@/lib/utils"
import type { SiteZoneItem } from "@/lib/zones"

interface MobileHeaderQuickActionsProps {
  checkInEnabled: boolean
  appLinks: SiteHeaderAppLinkItem[]
  search?: SiteSearchSettings
  zones: SiteZoneItem[]
  boards: SiteBoardItem[]
}

type MobileHeaderPanelView = "main" | "nodes"

function normalizeKeyword(value: string) {
  return value.trim().toLowerCase()
}

export function MobileHeaderQuickActions({
  checkInEnabled,
  appLinks,
  search = {
    enabled: true,
    externalEngines: [],
  },
  zones,
  boards,
}: MobileHeaderQuickActionsProps) {
  const t = useTranslations("global")
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { user, surface, refresh } = useCurrentUser()
  const isLoggedIn = Boolean(user)
  const initialCheckedInToday = surface?.checkedInToday ?? false
  const [navOpen, setNavOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [view, setView] = useState<MobileHeaderPanelView>("main")
  const [checkedInToday, setCheckedInToday] = useState(initialCheckedInToday)
  const [loading, setLoading] = useState(false)
  const [keyword, setKeyword] = useState("")

  const zoneMap = useMemo(() => new Map(zones.map((zone) => [zone.id, zone])), [zones])
  const currentSearch = searchParams.toString()
  const loginHref = buildLoginHrefWithRedirect(`${pathname}${currentSearch ? `?${currentSearch}` : ""}`)

  const boardsWithZone = useMemo(() => boards.map((board) => ({
    ...board,
    zone: board.zoneId ? zoneMap.get(board.zoneId) ?? null : null,
  })), [boards, zoneMap])

  const currentBoard = useMemo(() => {
    const matched = pathname.match(/^\/boards\/([^/?#]+)/)
    if (!matched?.[1]) {
      return null
    }

    return boardsWithZone.find((board) => board.slug === matched[1]) ?? null
  }, [boardsWithZone, pathname])

  const currentZone = useMemo(() => {
    const matched = pathname.match(/^\/zones\/([^/?#]+)/)
    if (matched?.[1]) {
      return zones.find((zone) => zone.slug === matched[1]) ?? null
    }

    if (currentBoard?.zone) {
      return currentBoard.zone
    }

    return null
  }, [currentBoard, pathname, zones])

  const [selectedZoneSlug, setSelectedZoneSlug] = useState(currentZone?.slug ?? zones[0]?.slug ?? "")

  useEffect(() => {
    queueMicrotask(() => {
      setCheckedInToday(initialCheckedInToday)
    })
  }, [initialCheckedInToday])

  useEffect(() => {
    if (!navOpen) {
      queueMicrotask(() => {
        setView("main")
        setKeyword("")
        setSelectedZoneSlug(currentZone?.slug ?? zones[0]?.slug ?? "")
      })
    }
  }, [currentZone?.slug, navOpen, zones])

  useEffect(() => {
    queueMicrotask(() => {
      setNavOpen(false)
      setSearchOpen(false)
    })
  }, [pathname])

  const visibleAppLinks = useMemo(() => appLinks.filter((item) => item.href !== "/write"), [appLinks])

  const normalizedKeyword = normalizeKeyword(keyword)

  const visibleBoards = useMemo(() => {
    if (normalizedKeyword) {
      return boardsWithZone.filter((board) => {
        const boardName = normalizeKeyword(board.name)
        const zoneName = normalizeKeyword(board.zone?.name ?? "")
        return boardName.includes(normalizedKeyword) || zoneName.includes(normalizedKeyword)
      })
    }

    if (!selectedZoneSlug) {
      return boardsWithZone
    }

    const selectedZone = zones.find((zone) => zone.slug === selectedZoneSlug)
    if (!selectedZone) {
      return boardsWithZone
    }

    return boardsWithZone.filter((board) => board.zoneId === selectedZone.id)
  }, [boardsWithZone, normalizedKeyword, selectedZoneSlug, zones])

  const nodeEntryTitle = currentBoard?.name ?? currentZone?.name ?? t("mobile.switchNode")
  const nodeEntryDescription = currentBoard?.zone
    ? `${currentBoard.zone.name} · ${t("mobile.currentNode")}`
    : currentZone
      ? t("mobile.currentZone")
      : t("mobile.browseNodes")
  const checkInLabel = !isLoggedIn
    ? t("mobile.loginToCheckIn")
    : checkedInToday
      ? t("mobile.checkedInToday")
      : loading
        ? t("mobile.checkingIn")
        : t("mobile.checkInNow")

  async function handleCheckIn() {
    if (!isLoggedIn) {
      setNavOpen(false)
      router.push(loginHref)
      return
    }

    if (!checkInEnabled || checkedInToday || loading) {
      return
    }

    setLoading(true)

    try {
      const response = await fetch("/api/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check-in" }),
      })
      const result = await response.json()

      if (!response.ok) {
        toast.error(result.message ?? t("mobile.checkInFailed"), t("mobile.checkInFailed"))
        return
      }

      setCheckedInToday(true)
      toast.success(t("mobile.checkInSucceeded"), t("mobile.checkInSucceeded"))
      setNavOpen(false)
      await refresh()
      router.refresh()
    } catch {
      toast.error(t("mobile.checkInFailedRetry"), t("mobile.checkInFailed"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div className="flex items-center gap-1 sm:hidden">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative size-8 rounded-md"
          onClick={() => {
            setSearchOpen(false)
            setNavOpen(true)
          }}
          aria-label={t("mobile.openNavigation")}
          title={t("mobile.openNavigation")}
        >
          <Grid2x2 className="h-4 w-4" />
          {isLoggedIn && !checkedInToday ? (
            <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500" />
          ) : null}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 rounded-md"
          onClick={() => {
            setNavOpen(false)
            setSearchOpen(true)
          }}
          aria-label={t("mobile.openSearch")}
          title={t("mobile.openSearch")}
        >
          <Search className="h-4 w-4" />
        </Button>
      </div>

      <Modal
        open={navOpen}
        onClose={() => setNavOpen(false)}
        size="lg"
        title={view === "main" ? t("mobile.navigation") : t("mobile.switchNode")}
        description={view === "main" ? t("mobile.navigationDescription") : t("mobile.nodesDescription")}
        showHeaderCloseButton={false}
        footer={(
          view === "nodes" ? (
            <div className="flex justify-between gap-3">
              <Button type="button" variant="ghost" onClick={() => setView("main")}>
                <ChevronLeft className="h-4 w-4" />
                {t("mobile.back")}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setNavOpen(false)}>
                {t("mobile.close")}
              </Button>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button type="button" variant="ghost" onClick={() => setNavOpen(false)}>
                {t("mobile.close")}
              </Button>
            </div>
          )
        )}
      >
        {view === "main" ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setView("nodes")}
              className="flex w-full items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/40"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Compass className="h-4 w-4 text-muted-foreground" />
                  <span className="truncate">{nodeEntryTitle}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{nodeEntryDescription}</p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t("mobile.quickActions")}</h3>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href={isLoggedIn ? "/write" : loginHref}
                  className="rounded-[18px] border border-border bg-card px-4 py-3 transition-colors hover:bg-accent/40"
                  onClick={() => setNavOpen(false)}
                >
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <PenSquare className="h-4 w-4 text-muted-foreground" />
                    <span>{t("mobile.createPost")}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{isLoggedIn ? t("mobile.publishTopic") : t("mobile.loginToPost")}</p>
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    void handleCheckIn()
                  }}
                  disabled={(isLoggedIn && (!checkInEnabled || checkedInToday)) || loading}
                  className={cn(
                    "rounded-[18px] border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/40",
                    ((isLoggedIn && (!checkInEnabled || checkedInToday)) || loading) && "opacity-70",
                  )}
                >
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <CheckCircle2 className={checkedInToday ? "h-4 w-4 text-emerald-600" : "h-4 w-4 text-muted-foreground"} />
                    <span>{t("mobile.checkIn")}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{checkInLabel}</p>
                </button>
              </div>
            </section>

            {visibleAppLinks.length > 0 ? (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t("mobile.appEntrances")}</h3>
                <div className="grid grid-cols-2 gap-2">
                  {visibleAppLinks.map((item) => {
                    const isExternal = /^https?:\/\//i.test(item.href)

                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        target={isExternal ? "_blank" : undefined}
                        rel={isExternal ? "noreferrer noopener" : undefined}
                        className="rounded-[18px] border border-border bg-card px-4 py-3 transition-colors hover:bg-accent/40"
                        onClick={() => setNavOpen(false)}
                      >
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <LevelIcon icon={item.icon} className="h-4 w-4 text-base" emojiClassName="text-inherit" svgClassName="[&>svg]:block" title={item.name} />
                          <span className="truncate">{item.name}</span>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </section>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder={t("mobile.searchNodesPlaceholder")}
                className="h-10 rounded-full bg-muted/50 pl-10 pr-4 text-sm"
                type="search"
              />
            </div>

            {!normalizedKeyword ? (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {zones.map((zone) => {
                  const active = zone.slug === selectedZoneSlug

                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => setSelectedZoneSlug(zone.slug)}
                      className={active ? "shrink-0 rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background" : "shrink-0 rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"}
                    >
                      {zone.name}
                    </button>
                  )
                })}
              </div>
            ) : null}

            <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
              {visibleBoards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                  {t("mobile.noNodesFound")}
                </div>
              ) : null}

              {visibleBoards.map((board) => {
                const isActive = board.slug === currentBoard?.slug

                return (
                  <Link
                    key={board.id}
                    href={`/boards/${board.slug}`}
                    className={isActive ? "block rounded-xl border border-foreground/15 bg-accent px-4 py-3" : "block rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:bg-accent/40"}
                    onClick={() => setNavOpen(false)}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <LevelIcon icon={board.icon} className="h-4 w-4 text-base" svgClassName="[&>svg]:block" />
                          <p className="truncate text-sm font-medium text-foreground">{board.name}</p>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{board.zone?.name ?? t("mobile.ungroupedNode")}</p>
                      </div>
                      {isActive ? <span className="shrink-0 rounded-full bg-foreground px-2.5 py-1 text-[10px] font-medium text-background">{t("mobile.current")}</span> : null}
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        size="lg"
        hideHeaderCloseButtonOnMobile
        title={search.enabled ? t("mobile.search") : t("mobile.externalSearch")}
        description={search.enabled ? t("mobile.searchDescription") : t("mobile.externalSearchDescription")}
      >
        <div className="space-y-4">
          <Suspense fallback={<div className="h-12 rounded-2xl border border-border bg-muted/50" aria-hidden="true" />}>
            <SearchForm
              key={`mobile-search:${pathname}`}
              search={search}
              externalOptionsInline
              onNavigate={() => setSearchOpen(false)}
              onExternalSearchSelect={() => setSearchOpen(false)}
            />
          </Suspense>
          <p className="text-sm text-muted-foreground">
            {search.enabled
              ? t("mobile.searchRedirectHint")
              : t("mobile.externalSearchHint")}
          </p>
        </div>
      </Modal>
    </>
  )
}
