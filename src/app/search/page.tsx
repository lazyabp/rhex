import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { headers } from "next/headers"
import Link from "next/link"
import type { ReactNode } from "react"
import { ChevronLeft, ChevronRight, Hash } from "lucide-react"

import { AddonSlotRenderer, AddonSurfaceRenderer } from "@/addons-host"
import { ExternalSearchOptions } from "@/components/external-search-options"
import { ForumPostStream } from "@/components/forum/forum-post-stream"
import { LevelIcon } from "@/components/level-icon"
import { SearchForm } from "@/components/search-form"
import { SiteHeader } from "@/components/site-header"
import { Badge } from "@/components/ui/badge"
import { UserAvatar } from "@/components/user/user-avatar"
import { getCurrentUser } from "@/lib/auth"
import { formatCompactNumber, formatNumber, formatRelativeTime } from "@/lib/formatters"
import { readSearchParam } from "@/lib/search-params"
import { getConfiguredSiteOrigin } from "@/lib/site-origin"
import { resolveExternalSearchSiteHost } from "@/lib/site-search-settings"
import {
  DEFAULT_SEARCH_SCOPE,
  SEARCH_SCOPES,
  normalizeSearchScope,
  searchByScope,
  type SearchBoardItem,
  type SearchFavoriteCollectionItem,
  type SearchPagedResults,
  type SearchScope,
  type SearchScopedResults,
  type SearchTagItem,
  type SearchUserItem,
} from "@/lib/search"
import { getSiteSettings } from "@/lib/site-settings"
import { getPublicUserRoleBadgeLabel } from "@/lib/user-presentation"
import { cn } from "@/lib/utils"

const POST_SEARCH_PAGE_SIZE = 10
const ENTITY_SEARCH_PAGE_SIZE = 12

type CommunityTranslator = Awaited<ReturnType<typeof getTranslations<"community">>>

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  const t = await getTranslations("community")

  return {
    title: `${t("search.title")} - ${settings.siteName}`,
    description: settings.search.enabled
      ? t("search.metadataDescription", { siteName: settings.siteName })
      : t("search.disabledDescription", { siteName: settings.siteName }),
  }
}

export default async function SearchPage(props: PageProps<"/search">) {
  const t = await getTranslations("community")
  const settings = await getSiteSettings()
  const requestHeaders = await headers()
  const searchParams = await props.searchParams
  const keyword = readSearchParam(searchParams?.q)?.trim() ?? ""
  const activeScope = normalizeSearchScope(readSearchParam(searchParams?.type))
  const after = activeScope === "posts" ? readSearchParam(searchParams?.after) ?? null : null
  const before = activeScope === "posts" ? readSearchParam(searchParams?.before) ?? null : null
  const currentPage = normalizeSearchPage(readSearchParam(searchParams?.page))
  const currentUser = settings.search.enabled && activeScope === "collections" ? await getCurrentUser() : null
  const siteHost = resolveExternalSearchSiteHost({
    configuredOrigin: getConfiguredSiteOrigin(),
    forwardedHost: requestHeaders.get("x-forwarded-host"),
    host: requestHeaders.get("host"),
  })
  const scopedResults = settings.search.enabled
    ? await searchByScope(activeScope, keyword, {
        page: currentPage,
        pageSize: activeScope === "posts" ? POST_SEARCH_PAGE_SIZE : ENTITY_SEARCH_PAGE_SIZE,
        after,
        before,
        includeTotal: !after && !before,
        currentUserId: currentUser?.id ?? null,
        searchEnabled: settings.search.enabled,
        postLinkDisplayMode: settings.postLinkDisplayMode,
      })
    : null
  const hasKeyword = keyword.length > 0
  const activeLabel = activeScope === "posts"
    ? t("common.posts")
    : activeScope === "boards"
      ? t("boards.keywords")
      : activeScope === "tags"
        ? t("tags.title")
        : activeScope === "users"
          ? t("common.users")
          : t("collections.title")
  const activeData = scopedResults?.data ?? null
  const resultItems = scopedResults?.scope === "posts" ? scopedResults.data.items : []
  const resultCount = getResultCount(scopedResults)
  const resultSummary = getResultSummary(scopedResults, t)

  function buildScopeHref(scope: SearchScope) {
    const query = new URLSearchParams()

    if (keyword) {
      query.set("q", keyword)
    }

    if (scope !== DEFAULT_SEARCH_SCOPE) {
      query.set("type", scope)
    }

    const queryString = query.toString()
    return queryString ? `/search?${queryString}` : "/search"
  }

  function buildPostSearchHref(params: { before?: string | null; after?: string | null }) {
    const query = new URLSearchParams()
    query.set("q", keyword)

    if (params.before) {
      query.set("before", params.before)
    }

    if (params.after) {
      query.set("after", params.after)
    }

    return `/search?${query.toString()}`
  }

  function buildPagedSearchHref(page: number) {
    const query = new URLSearchParams()
    query.set("q", keyword)

    if (activeScope !== DEFAULT_SEARCH_SCOPE) {
      query.set("type", activeScope)
    }

    if (page > 1) {
      query.set("page", String(page))
    }

    return `/search?${query.toString()}`
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-[1200px] px-1 py-8">
        <div className="flex flex-col gap-5">
          <AddonSlotRenderer slot="search.page.before" />
          <AddonSurfaceRenderer surface="search.page" pathname="/search" props={{ activeScope, hasKeyword, keyword, results: activeData, scopedResults, settings }}>
            <>
              <AddonSlotRenderer slot="search.hero.before" />
              <AddonSurfaceRenderer
                surface="search.hero"
                pathname="/search"
                props={{
                  activeScope,
                  search: settings.search,
                  keyword,
                  hasKeyword,
                }}
              >
                <section className="overflow-hidden rounded-2xl border border-border bg-card">
                  <div className="flex flex-col gap-4 p-5 sm:p-6">
                    <SearchForm defaultValue={keyword} search={settings.search} />
                  </div>
                  <SearchScopeTabs activeScope={activeScope} buildHref={buildScopeHref} disabled={!settings.search.enabled} t={t} />
                </section>
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="search.hero.after" />

              <AddonSlotRenderer slot="search.results.before" />
              <AddonSurfaceRenderer surface="search.results" pathname="/search" props={{ activeScope, hasKeyword, keyword, resultItems, results: activeData, scopedResults, settings }}>
                <section className="overflow-hidden rounded-2xl border border-border bg-card">
                  <div className="border-b border-border px-5 py-4 sm:px-6">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h1 className="text-base font-medium">
                          {!hasKeyword
                            ? t("search.start")
                            : !settings.search.enabled
                              ? t("search.external")
                              : resultCount === 0
                                ? t("search.noCategoryResults", { category: activeLabel })
                                : t("search.categoryResults", { category: activeLabel })}
                        </h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {!hasKeyword
                            ? (settings.search.enabled ? t("search.hintEnabled") : t("search.hintDisabled"))
                            : !settings.search.enabled
                              ? t("search.disabledKeyword", { keyword })
                              : resultCount === 0
                                ? t("search.noKeywordCategoryResults", { keyword, category: activeLabel })
                                : t("search.categoryResultsKeyword", { keyword, category: activeLabel })}
                        </p>
                      </div>
                      {hasKeyword && settings.search.enabled && resultSummary ? (
                        <p className="text-sm text-muted-foreground">{resultSummary}</p>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-col gap-5 p-4">
                    {!hasKeyword ? (
                      <SearchEmptyPanel>
                        {t("search.categoriesHint")}
                      </SearchEmptyPanel>
                    ) : !settings.search.enabled ? (
                      <ExternalSearchOptions keyword={keyword} engines={settings.search.externalEngines} siteHost={siteHost ?? undefined} variant="panel" />
                    ) : !scopedResults || resultCount === 0 ? (
                      <>
                        <SearchEmptyPanel>
                          {t("search.emptyHint")}
                        </SearchEmptyPanel>
                        <ExternalSearchOptions keyword={keyword} engines={settings.search.externalEngines} siteHost={siteHost ?? undefined} variant="panel" />
                      </>
                    ) : (
                      <SearchResultsContent
                        results={scopedResults}
                        buildPostSearchHref={buildPostSearchHref}
                        buildPagedSearchHref={buildPagedSearchHref}
                      t={t}
                      />
                    )}
                  </div>
                </section>
              </AddonSurfaceRenderer>
              <AddonSlotRenderer slot="search.results.after" />
            </>
          </AddonSurfaceRenderer>
          <AddonSlotRenderer slot="search.page.after" />
        </div>
      </main>
    </div>
  )
}

function normalizeSearchPage(value: string | null | undefined) {
  const page = Number(value ?? "1")
  return Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
}

function getResultCount(results: SearchScopedResults | null) {
  return results?.data.items.length ?? 0
}

function getResultSummary(
  results: SearchScopedResults | null,
  t: CommunityTranslator,
) {
  if (!results) {
    return null
  }

  if (results.scope === "posts") {
    return results.data.total === null
      ? t("search.currentPageCount", { count: formatNumber(results.data.items.length) })
      : t("search.totalCount", { count: formatCompactNumber(results.data.total) })
  }

  return t("search.totalCount", { count: formatCompactNumber(results.data.total) }) + `, ` + t("common.pageStatus", { page: String(results.data.page), totalPages: String(results.data.totalPages) })
}

function SearchScopeTabs({
  activeScope,
  buildHref,
  disabled,
  t,
}: {
  activeScope: SearchScope
  buildHref: (scope: SearchScope) => string
  disabled: boolean
  t: CommunityTranslator
}) {
  return (
    <nav className="overflow-x-auto border-t border-border" aria-label={t("search.typeAria")}>
      <div className="flex min-w-max items-center gap-1 px-3">
        {SEARCH_SCOPES.map((scope) => {
          const active = scope === activeScope
          const className = cn(
            "relative inline-flex h-12 min-w-16 items-center justify-center px-3 text-sm font-medium transition-colors",
            active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            active ? "after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground" : "",
            disabled ? "pointer-events-none opacity-60" : "",
          )

          return (
            <Link key={scope} href={buildHref(scope)} className={className} aria-current={active ? "page" : undefined}>
              {scope === "posts"
                ? t("common.posts")
                : scope === "boards"
                  ? t("boards.keywords")
                  : scope === "tags"
                    ? t("tags.title")
                    : scope === "users"
                      ? t("common.users")
                      : t("collections.title")}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

function SearchResultsContent({
  results,
  buildPostSearchHref,
  buildPagedSearchHref,
  t,
}: {
  results: SearchScopedResults
  buildPostSearchHref: (params: { before?: string | null; after?: string | null }) => string
  buildPagedSearchHref: (page: number) => string
  t: CommunityTranslator
}) {
  switch (results.scope) {
    case "boards":
      return (
        <>
          <BoardSearchResults items={results.data.items} t={t} />
          <PagedPagination data={results.data} buildHref={buildPagedSearchHref} t={t} />
        </>
      )
    case "tags":
      return (
        <>
          <TagSearchResults items={results.data.items} t={t} />
          <PagedPagination data={results.data} buildHref={buildPagedSearchHref} t={t} />
        </>
      )
    case "users":
      return (
        <>
          <UserSearchResults items={results.data.items} t={t} />
          <PagedPagination data={results.data} buildHref={buildPagedSearchHref} t={t} />
        </>
      )
    case "collections":
      return (
        <>
          <FavoriteCollectionSearchResults items={results.data.items} t={t} />
          <PagedPagination data={results.data} buildHref={buildPagedSearchHref} t={t} />
        </>
      )
    case "posts":
    default:
      return (
        <>
          <ForumPostStream posts={results.data.items} compactFirstItem={false} />
          <div className="flex items-center justify-between gap-2 border-t border-border p-4">
            <PaginationLink
              href={results.data.hasPrevPage && results.data.prevCursor ? buildPostSearchHref({ before: results.data.prevCursor }) : null}
              label={t("common.previousPage")}
              direction="prev"
            />
            <PaginationLink
              href={results.data.hasNextPage && results.data.nextCursor ? buildPostSearchHref({ after: results.data.nextCursor }) : null}
              label={t("common.nextPage")}
              direction="next"
            />
          </div>
        </>
      )
  }
}

function BoardSearchResults({ items, t }: { items: SearchBoardItem[]; t: CommunityTranslator }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((board) => (
        <Link key={board.id} href={`/boards/${board.slug}`} className="group flex min-h-32 gap-3 rounded-xl border border-border bg-background p-4 transition-colors hover:bg-accent/60">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-lg">
            <LevelIcon icon={board.icon} className="size-6 text-[22px]" svgClassName="[&>svg]:block" emojiClassName="text-[22px]" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-semibold text-foreground group-hover:text-accent-foreground">{board.name}</p>
              {board.zoneName ? <Badge variant="outline">{board.zoneName}</Badge> : null}
            </div>
            <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">{board.description}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span title={t("search.postCount", { count: formatNumber(board.postCount) })}>{t("search.postCount", { count: formatCompactNumber(board.postCount) })}</span>
              <span title={t("search.followerCount", { count: formatNumber(board.followerCount) })}>{t("search.followerCount", { count: formatCompactNumber(board.followerCount) })}</span>
              <span>/{board.slug}</span>
            </div>
          </div>
        </Link>
      ))}
    </div>
  )
}

function TagSearchResults({ items, t }: { items: SearchTagItem[]; t: CommunityTranslator }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((tag) => (
        <Link key={tag.id} href={`/tags/${tag.slug}`} className="group flex min-h-28 flex-col justify-between rounded-xl border border-border bg-background p-4 transition-colors hover:bg-accent/60">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground group-hover:text-accent-foreground">#{tag.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">/{tag.slug}</p>
            </div>
            <Hash className="size-4 shrink-0 text-muted-foreground" />
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span title={t("search.postCount", { count: formatNumber(tag.postCount) })}>{t("search.postCount", { count: formatCompactNumber(tag.postCount) })}</span>
            <span>{formatRelativeTime(tag.createdAt)}</span>
          </div>
        </Link>
      ))}
    </div>
  )
}

function UserSearchResults({ items, t }: { items: SearchUserItem[]; t: CommunityTranslator }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((user) => {
        const roleBadgeLabel = getPublicUserRoleBadgeLabel(user)
        const levelLabel = user.levelName ? `Lv.${user.level} ${user.levelName}` : `Lv.${user.level}`

        return (
          <Link key={user.id} href={`/users/${user.username}`} className="group flex min-h-36 gap-3 rounded-xl border border-border bg-background p-4 transition-colors hover:bg-accent/60">
            <UserAvatar name={user.displayName} avatarPath={user.avatarPath} size="md" isVip={user.vipLevel > 0} vipLevel={user.vipLevel} />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <p className="truncate text-sm font-semibold text-foreground group-hover:text-accent-foreground">{user.displayName}</p>
                {roleBadgeLabel ? <Badge variant="secondary">{roleBadgeLabel}</Badge> : null}
                {user.status === "MUTED" ? <Badge variant="outline">{t("search.muted")}</Badge> : null}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">@{user.username}</p>
              <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">{user.bio}</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                <span title={t("search.postCount", { count: formatNumber(user.postCount) })}>{t("search.postCount", { count: formatCompactNumber(user.postCount) })}</span>
                <span title={t("search.followerCountShort", { count: formatNumber(user.followerCount) })}>{t("search.followerCountShort", { count: formatCompactNumber(user.followerCount) })}</span>
                <span>{levelLabel}</span>
              </div>
            </div>
          </Link>
        )
      })}
    </div>
  )
}

function FavoriteCollectionSearchResults({ items, t }: { items: SearchFavoriteCollectionItem[]; t: CommunityTranslator }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((collection) => (
        <Link key={collection.id} href={`/collections/${collection.id}`} className="group flex min-h-36 flex-col justify-between rounded-xl border border-border bg-background p-4 transition-colors hover:bg-accent/60">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground group-hover:text-accent-foreground">{collection.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t("search.createdBy", { name: collection.owner.displayName })}</p>
              </div>
              <Badge variant={collection.visibility === "PUBLIC" ? "secondary" : "outline"}>
                {collection.visibility === "PUBLIC" ? t("common.public") : t("common.private")}
              </Badge>
            </div>
            <p className="mt-3 line-clamp-2 text-sm leading-6 text-muted-foreground">{collection.description}</p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span title={t("search.postCount", { count: formatNumber(collection.postCount) })}>{t("search.postCount", { count: formatCompactNumber(collection.postCount) })}</span>
            {collection.allowOtherUsersToContribute ? <span>{t("search.allowContributions")}</span> : null}
            <span>{t("search.updatedAt", { date: formatRelativeTime(collection.updatedAt) })}</span>
          </div>
        </Link>
      ))}
    </div>
  )
}

function PagedPagination<TItem>({
  data,
  buildHref,
  t,
}: {
  data: SearchPagedResults<TItem>
  buildHref: (page: number) => string
  t: CommunityTranslator
}) {
  if (data.totalPages <= 1) {
    return null
  }

  return (
    <div className="flex items-center justify-between gap-2 border-t border-border p-4">
      <PaginationLink
        href={data.hasPrevPage ? buildHref(data.page - 1) : null}
        label={t("common.previousPage")}
        direction="prev"
      />
      <span className="text-sm text-muted-foreground">
        {t("common.pageStatus", { page: String(data.page), totalPages: String(data.totalPages) })}
      </span>
      <PaginationLink
        href={data.hasNextPage ? buildHref(data.page + 1) : null}
        label={t("common.nextPage")}
        direction="next"
      />
    </div>
  )
}

function PaginationLink({
  href,
  label,
  direction,
}: {
  href: string | null
  label: string
  direction: "prev" | "next"
}) {
  const className = "inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium transition-colors sm:flex-none sm:min-w-24"
  const icon = direction === "prev" ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />
  const content = direction === "prev"
    ? <>{icon}<span>{label}</span></>
    : <><span>{label}</span>{icon}</>

  if (!href) {
    return <span className={`${className} pointer-events-none opacity-50`}>{content}</span>
  }

  return (
    <Link href={href} className={`${className} hover:bg-muted`}>
      {content}
    </Link>
  )
}

function SearchEmptyPanel({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-background px-4 py-5 text-sm leading-6 text-muted-foreground">
      {children}
    </div>
  )
}
