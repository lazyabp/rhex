"use client"

import { Bookmark, Flag, ThumbsUp } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { PostAuthorInlineCard } from "@/components/post/post-author-inline-card"
import { FavoriteCollectionDialog } from "@/components/collection/favorite-collection-dialog"
import { PostRewardPoolIntroAnimation } from "@/components/post/post-reward-pool-intro-animation"
import { PostRedPacketPanel } from "@/components/post/post-red-packet-panel"
import { PostTipPanel } from "@/components/post/post-tip-panel"
import { ReportDialog } from "@/components/post/report-dialog"
import { toast } from "@/components/ui/toast"
import { Toggle } from "@/components/ui/toggle"
import type { PostRedPacketSummary } from "@/lib/post-red-packets"
import type { PostGiftRecentEventItem, PostGiftStatItem } from "@/db/post-gift-queries"
import type { SiteTippingGiftItem } from "@/lib/site-settings"
import { formatCompactNumber, formatNumber } from "@/lib/formatters"
import { useTranslations } from "next-intl"



interface PostEngagementBarProps {
  postId: string
  postSlug?: string
  author?: {
    bio?: string | null
  }
  likeCount: number
  favoriteCount?: number
  initialLiked?: boolean
  initialFavored?: boolean
  canReport?: boolean
  reportLabel?: string
  redPacket?: PostRedPacketSummary


  tipping?: {
    enabled: boolean
    isLoggedIn: boolean
    pointName: string
    currentUserPoints: number
    gifts: SiteTippingGiftItem[]
    giftStats: PostGiftStatItem[]
    recentGiftEvents: PostGiftRecentEventItem[]
    allowedAmounts: number[]
    dailyLimit: number
    perPostLimit: number
    usedDailyCount: number
    usedPostCount: number
    totalCount: number
    totalPoints: number
    topSupporters: Array<{
      userId: number
      username: string
      nickname?: string | null
      avatarPath?: string | null
      totalAmount: number
    }>
  }
}

const engagementToggleClassName = "h-auto min-w-0 rounded-full p-0 text-muted-foreground hover:bg-transparent hover:text-foreground aria-pressed:bg-transparent aria-pressed:text-foreground data-[state=on]:bg-transparent data-[state=on]:text-foreground"


export function PostEngagementBar({ postId, postSlug, author, likeCount, favoriteCount = 0, initialLiked = false, initialFavored = false, canReport = false, reportLabel, redPacket, tipping }: PostEngagementBarProps) {
  const t = useTranslations("community")

  const router = useRouter()
  const [likes, setLikes] = useState(likeCount)
  const [favorites, setFavorites] = useState(favoriteCount)
  const [liked, setLiked] = useState(initialLiked)
  const [favored, setFavored] = useState(initialFavored)
  const [favoriteDialogOpen, setFavoriteDialogOpen] = useState(false)
  const [favoriteDialogMode, setFavoriteDialogMode] = useState<"newly-favored" | "manage">("manage")
  const [isPending, startTransition] = useTransition()

  function runAction(type: "like" | "favorite") {
    startTransition(async () => {
      try {
        const response = await fetch(type === "like" ? "/api/posts/like" : "/api/posts/favorite", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ postId }),
        })
        const result = await response.json()

        if (!response.ok) {
          toast.error(
            result.message ?? (type === "like" ? t("post.likeFailed") : t("post.favoriteFailed")),
            type === "like" ? t("post.postLikeFailed") : t("post.favoriteFailed"),
          )
          return
        }

        if (type === "like") {
          const nextLiked = Boolean(result.data?.liked)
          setLiked(nextLiked)
          setLikes((current) => current + (nextLiked ? 1 : -1))
          router.refresh()
          toast.success(
            result.message ?? (nextLiked ? t("post.likeSucceeded") : t("post.canceledLike")),
            nextLiked ? t("post.likeSucceeded") : t("post.cancelLikeSucceeded"),
          )
          return
        }

        const nextFavored = Boolean(result.data?.favored)
        setFavored(nextFavored)
        setFavorites((current) => current + (nextFavored ? 1 : -1))
        router.refresh()
        toast.success(
          result.message ?? (nextFavored ? t("post.favoriteSucceeded") : t("post.canceledFavorite")),
          nextFavored ? t("post.favoriteSucceeded") : t("post.cancelFavoriteSucceeded"),
        )

        if (nextFavored) {
          setFavoriteDialogMode("newly-favored")
          setFavoriteDialogOpen(true)
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : t(type === "like" ? "post.likeFailed" : "post.favoriteFailed"),
          type === "like" ? t("post.postLikeFailed") : t("post.favoriteFailed"),
        )
      }
    })
  }

  function handleFavoriteButtonClick() {
    if (favored) {
      setFavoriteDialogMode("manage")
      setFavoriteDialogOpen(true)
      return
    }

    runAction("favorite")
  }

  function handleFavoriteStateChanged(nextFavored: boolean) {
    setFavored(nextFavored)
    setFavorites((current) => {
      if (nextFavored === favored) {
        return current
      }

      return current + (nextFavored ? 1 : -1)
    })
  }

  return (
    <div className="mt-8 flex flex-col gap-3 text-sm text-muted-foreground">
      {redPacket?.enabled ? <PostRewardPoolIntroAnimation postId={postId} summary={redPacket} /> : null}
      <div className="border-t border-border/70 pt-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1 pr-4">
            {author ? <PostAuthorInlineCard author={author} /> : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-4">
            {redPacket?.enabled ? <PostRedPacketPanel postId={postId} pointName={redPacket.pointName} summary={redPacket} /> : null}
            <Toggle
              type="button"
              pressed={liked}
              title={liked ? t("post.cancelLike") : t("post.like")}
              aria-label={liked ? t("post.cancelLike") : t("post.like")}
              className={engagementToggleClassName}
              onPressedChange={() => runAction("like")}
              disabled={isPending}
            >
              <ThumbsUp className="h-4 w-4" />
              {likes > 0 ? <span className="tabular-nums" title={t("post.likeCountTitle", { count: formatNumber(likes) })}>{formatCompactNumber(likes)}</span> : null}
            </Toggle>
            <Toggle
              type="button"
              pressed={favored}
              title={favored ? t("post.manageFavorite") : t("post.favorite")}
              aria-label={favored ? t("post.manageFavorite") : t("post.favorite")}
              className={engagementToggleClassName}
              onPressedChange={handleFavoriteButtonClick}
              disabled={isPending}
            >
              <Bookmark className="h-4 w-4" />
              {favorites > 0 ? <span className="tabular-nums" title={t("post.favoriteCountTitle", { count: formatNumber(favorites) })}>{formatCompactNumber(favorites)}</span> : null}
            </Toggle>

            {tipping?.enabled ? (
              <PostTipPanel
                postId={postId}
                postSlug={postSlug}
                enabled={tipping.enabled}
                isLoggedIn={tipping.isLoggedIn}
                pointName={tipping.pointName}
                currentUserPoints={tipping.currentUserPoints}
                gifts={tipping.gifts}
                giftStats={tipping.giftStats}
                recentGiftEvents={tipping.recentGiftEvents}
                allowedAmounts={tipping.allowedAmounts}
                dailyLimit={tipping.dailyLimit}
                perPostLimit={tipping.perPostLimit}
                usedDailyCount={tipping.usedDailyCount}
                usedPostCount={tipping.usedPostCount}
                totalCount={tipping.totalCount}
                totalPoints={tipping.totalPoints}
                topSupporters={tipping.topSupporters}
              />
            ) : null}
            {canReport ? (
              <ReportDialog
                targetType="POST"
                targetId={postId}
                targetLabel={reportLabel ?? t("post.reportCurrentPost")}
                buttonText={t("post.reportPost")}
                icon={<Flag className="h-4 w-4" />}
                buttonClassName="h-auto p-0 text-muted-foreground hover:text-foreground"
              />
            ) : null}
          </div>
        </div>
      </div>
      <FavoriteCollectionDialog
        open={favoriteDialogOpen}
        postId={postId}
        favored={favored}
        openMode={favoriteDialogMode}
        onClose={() => {
          setFavoriteDialogOpen(false)
          setFavoriteDialogMode("manage")
        }}
        onFavoriteChanged={handleFavoriteStateChanged}
      />
    </div>
  )
}
