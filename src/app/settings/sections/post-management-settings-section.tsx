import Link from "next/link"

import { AddonRenderBlock } from "@/addons-host/runtime/render"
import { FavoriteCollectionManager } from "@/components/collection/favorite-collection-manager"
import { ForumPostStream } from "@/components/forum/forum-post-stream"
import { SettingsTabs } from "@/components/settings/settings-tabs"
import { UserRecentRepliesList } from "@/components/user/user-recent-replies-list"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildSettingsHref } from "@/app/settings/settings-page-loader"
import { formatCompactNumber, formatNumber } from "@/lib/formatters"
import type { SettingsPageData } from "@/app/settings/settings-page-loader"
import { getTranslations } from "next-intl/server"

function buildCursorHref(route: SettingsPageData["route"], basePath: string, queryKey: string, cursor: string | null) {
  if (!cursor) {
    return "#"
  }

  const [, queryPart = ""] = basePath.split("?", 2)
  const baseSearchParams = Object.fromEntries(new URLSearchParams(queryPart).entries())

  return buildSettingsHref(route, {
    ...baseSearchParams,
    [queryKey]: cursor,
  })
}

export async function PostManagementSettingsSection({ data }: { data: SettingsPageData }) {
  const t = await getTranslations("member")
  const {
    route,
    settings,
    userPosts,
    replies,
    favoritePosts,
    favoriteCollections,
    likedPosts,
    activePostManagementAddonTab,
  } = data

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="space-y-4">
          <div className="space-y-1">
            <CardTitle>{t("posts.title")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("posts.description")}</p>
          </div>
          <SettingsTabs tabs={data.postManagementTabs} queryKey="postTab" basePath="/settings?tab=post-management" />
        </CardHeader>
      </Card>

      {route.currentPostTab === "posts" ? <MyPostsPanel route={route} userPosts={userPosts} listDisplayMode={settings.homeFeedPostListDisplayMode} /> : null}
      {route.currentPostTab === "replies" ? <MyRepliesPanel route={route} replies={replies} postLinkDisplayMode={settings.postLinkDisplayMode} /> : null}
      {route.currentPostTab === "favorites" ? <FavoritesPanel route={route} favoritePosts={favoritePosts} listDisplayMode={settings.homeFeedPostListDisplayMode} /> : null}
      {route.currentPostTab === "collections" ? <CollectionsPanel favoriteCollections={favoriteCollections} /> : null}
      {route.currentPostTab === "likes" ? <MyLikesPanel route={route} likedPosts={likedPosts} listDisplayMode={settings.homeFeedPostListDisplayMode} /> : null}
      {activePostManagementAddonTab && route.currentPostTab === activePostManagementAddonTab.key ? (
        <AddonRenderBlock
          addonId={activePostManagementAddonTab.addonId ?? "settings-post-management-addon"}
          blockKey={`settings:post-management:${activePostManagementAddonTab.addonId ?? "addon"}:${activePostManagementAddonTab.key}`}
          result={activePostManagementAddonTab.panel}
        />
      ) : null}
    </div>
  )
}

async function MyPostsPanel({
  route,
  userPosts,
  listDisplayMode,
}: {
  route: SettingsPageData["route"]
  userPosts: SettingsPageData["userPosts"]
  listDisplayMode: SettingsPageData["settings"]["homeFeedPostListDisplayMode"]
}) {
  const t = await getTranslations("member")
  if (!userPosts) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">{t("posts.loadPostsFailed")}</CardContent>
      </Card>
    )
  }

  return <PostListPanel route={route} title={t("tabs.posts")} emptyText={t("posts.emptyPosts")} posts={userPosts} listDisplayMode={listDisplayMode} paginationBase="/settings?tab=post-management&postTab=posts" />
}

async function MyRepliesPanel({
  route,
  replies,
  postLinkDisplayMode,
}: {
  route: SettingsPageData["route"]
  replies: SettingsPageData["replies"]
  postLinkDisplayMode: SettingsPageData["settings"]["postLinkDisplayMode"]
}) {
  const t = await getTranslations("member")
  if (!replies) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">{t("posts.loadRepliesFailed")}</CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{t("tabs.replies")}</CardTitle>
          <span className="text-sm text-muted-foreground" title={t("posts.recordCount", { count: formatNumber(replies.total) })}>{t("posts.recordCount", { count: formatCompactNumber(replies.total) })}</span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <UserRecentRepliesList replies={replies.items} postLinkDisplayMode={postLinkDisplayMode} emptyText={t("posts.emptyReplies")} />

        {replies.total > 0 ? (
          <CursorPaginationBar
            hasPrevPage={replies.hasPrevPage}
            hasNextPage={replies.hasNextPage}
            prevHref={buildCursorHref(route, "/settings?tab=post-management&postTab=replies", "listBefore", replies.prevCursor)}
            nextHref={buildCursorHref(route, "/settings?tab=post-management&postTab=replies", "listAfter", replies.nextCursor)}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}

async function FavoritesPanel({
  route,
  favoritePosts,
  listDisplayMode,
}: {
  route: SettingsPageData["route"]
  favoritePosts: SettingsPageData["favoritePosts"]
  listDisplayMode: SettingsPageData["settings"]["homeFeedPostListDisplayMode"]
}) {
  const t = await getTranslations("member")
  if (!favoritePosts) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">{t("posts.loadFavoritesFailed")}</CardContent>
      </Card>
    )
  }

  return <PostListPanel route={route} title={t("tabs.favorites")} emptyText={t("posts.emptyFavorites")} posts={favoritePosts} listDisplayMode={listDisplayMode} paginationBase="/settings?tab=post-management&postTab=favorites" />
}

function CollectionsPanel({ favoriteCollections }: { favoriteCollections: SettingsPageData["favoriteCollections"] }) {
  return <FavoriteCollectionManager initialData={favoriteCollections} />
}

async function MyLikesPanel({
  route,
  likedPosts,
  listDisplayMode,
}: {
  route: SettingsPageData["route"]
  likedPosts: SettingsPageData["likedPosts"]
  listDisplayMode: SettingsPageData["settings"]["homeFeedPostListDisplayMode"]
}) {
  const t = await getTranslations("member")
  if (!likedPosts) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">{t("posts.loadLikesFailed")}</CardContent>
      </Card>
    )
  }

  return <PostListPanel route={route} title={t("tabs.likes")} emptyText={t("posts.emptyLikes")} posts={likedPosts} listDisplayMode={listDisplayMode} paginationBase="/settings?tab=post-management&postTab=likes" />
}

async function PostListPanel({
  route,
  title,
  emptyText,
  posts,
  listDisplayMode,
  paginationBase,
}: {
  route: SettingsPageData["route"]
  title: string
  emptyText: string
  posts: NonNullable<SettingsPageData["userPosts"]>
  listDisplayMode: SettingsPageData["settings"]["homeFeedPostListDisplayMode"]
  paginationBase: string
}) {
  const t = await getTranslations("member")
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>{title}</CardTitle>
          <span className="text-sm text-muted-foreground" title={t("posts.recordCount", { count: formatNumber(posts.total) })}>{t("posts.recordCount", { count: formatCompactNumber(posts.total) })}</span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {posts.items.length === 0 ? <p className="text-sm text-muted-foreground">{emptyText}</p> : null}
        {posts.items.length > 0 ? <ForumPostStream compactFirstItem={false} posts={posts.items} showBoard listDisplayMode={listDisplayMode} /> : null}

        {posts.total > 0 ? (
          <CursorPaginationBar
            hasPrevPage={posts.hasPrevPage}
            hasNextPage={posts.hasNextPage}
            prevHref={buildCursorHref(route, paginationBase, "listBefore", posts.prevCursor)}
            nextHref={buildCursorHref(route, paginationBase, "listAfter", posts.nextCursor)}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}

async function CursorPaginationBar({ hasPrevPage, hasNextPage, prevHref, nextHref }: { hasPrevPage: boolean; hasNextPage: boolean; prevHref: string; nextHref: string }) {
  const t = await getTranslations("member")
  return (
    <div className="flex items-center justify-end gap-2 pt-2">
      <Link
        href={hasPrevPage ? prevHref : "#"}
        aria-disabled={!hasPrevPage}
        className={hasPrevPage ? "rounded-full border border-border px-4 py-2 text-sm transition-colors hover:bg-accent/40" : "pointer-events-none rounded-full border border-border px-4 py-2 text-sm text-muted-foreground opacity-50"}
      >
        {t("posts.prevPage")}
      </Link>
      <Link
        href={hasNextPage ? nextHref : "#"}
        aria-disabled={!hasNextPage}
        className={hasNextPage ? "rounded-full border border-border px-4 py-2 text-sm transition-colors hover:bg-accent/40" : "pointer-events-none rounded-full border border-border px-4 py-2 text-sm text-muted-foreground opacity-50"}
      >
        {t("posts.nextPage")}
      </Link>
    </div>
  )
}
