"use client"

import Link from "next/link"
import { useState } from "react"
import { ImageOff } from "lucide-react"

import { LevelIcon } from "@/components/level-icon"
import { PostListLink } from "@/components/post/post-list-link"
import { getPostTitleClassName, PostAccessBadges, PostPinBadge, PostRewardPoolIcon, PostStatusBadge, PostTypeBadge } from "@/components/post/post-list-shared"
import { TimeTooltip } from "@/components/time-tooltip"
import { Tooltip } from "@/components/ui/tooltip"
import { VipNameTooltip } from "@/components/vip/vip-name-tooltip"
import type { PostRewardPoolMode } from "@/lib/post-reward-pool-config"

import { Eye, MessageCircle, Paperclip } from "lucide-react"



import { UserAvatar } from "@/components/user/user-avatar"
import { UserProfilePreviewCardTrigger } from "@/components/user/user-profile-preview-card-trigger"
import { UserStatusBadge } from "@/components/user/user-status-badge"
import { formatCompactNumber, formatNumber } from "@/lib/formatters"
import { buildGalleryThumbnailUrl } from "@/lib/gallery-thumbnail"
import { cn } from "@/lib/utils"
import { getPostCommentPath, getPostPath } from "@/lib/post-links"

function PostListCoverThumbnail({ href, src, title }: { href: string; src: string; title: string }) {
  const [fallbackToOriginal, setFallbackToOriginal] = useState(false)
  const [hasLoadError, setHasLoadError] = useState(false)
  const thumbnailSrc = fallbackToOriginal ? src : buildGalleryThumbnailUrl(src, 384)

  return (
    <PostListLink href={href} visitedPath={href} dimWhenRead className="ml-1 block h-16 w-24 shrink-0 overflow-hidden rounded-md border border-border bg-secondary/40 sm:h-20 sm:w-28">
      {hasLoadError ? (
        <span role="img" aria-label={`${title}封面无法加载`} className="flex h-full w-full items-center justify-center text-muted-foreground">
          <ImageOff aria-hidden="true" className="h-4 w-4" />
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={thumbnailSrc}
          src={thumbnailSrc}
          alt={title}
          title={title}
          className="h-full w-full object-cover"
          loading="lazy"
          decoding="async"
          onError={() => {
            if (!fallbackToOriginal && thumbnailSrc !== src) {
              setFallbackToOriginal(true)
              return
            }

            setHasLoadError(true)
          }}
        />
      )}
    </PostListLink>
  )
}

interface ForumPostListItemProps {
  item: {
    id: string
    slug: string
    title: string
    coverImage?: string | null
    typeLabel: string
    type?: string
    status?: string
    statusLabel?: string
    reviewNote?: string | null
    pinScope?: string | null
    pinLabel?: string | null
    hasRedPacket?: boolean
    hasAttachments?: boolean
    rewardMode?: PostRewardPoolMode
    minViewLevel?: number
    minViewVipLevel?: number
    isFeatured: boolean


    boardName: string
    boardSlug?: string
    boardIcon?: string
    authorName: string
    authorUsername: string
    authorAvatarPath?: string | null
    authorStatus?: "ACTIVE" | "MUTED" | "BANNED" | "INACTIVE"
    authorIsVip?: boolean
    authorVipLevel?: number | null
    authorNameClassName?: string
    authorDisplayedBadges?: Array<{
      id: string
      name: string
      color: string
      iconText?: string | null
    }>
    metaPrimary: string
    metaPrimaryRaw?: string
    metaSecondary?: string | null
    latestReplyAuthorName?: string | null
    latestReplyAuthorUsername?: string | null
    latestReplyCommentId?: string | null
    commentCount: number
    viewCount?: number
    commentAccentColor: string
  }
  showBoard?: boolean
  compactFirstItem?: boolean
  hideDivider?: boolean
  postLinkDisplayMode?: "SLUG" | "ID"
  showPinBadge?: boolean
}

export function ForumPostListItem({
  item,
  showBoard = true,
  compactFirstItem = false,
  hideDivider = false,
  postLinkDisplayMode = "SLUG",
  showPinBadge = true,
}: ForumPostListItemProps) {
  const isRestrictedAuthor = item.authorStatus === "BANNED" || item.authorStatus === "MUTED"
  const postPath = getPostPath({ id: item.id, slug: item.slug }, { mode: postLinkDisplayMode })
  const latestReplyPath = item.latestReplyCommentId
    ? getPostCommentPath(
        { id: item.id, slug: item.slug },
        item.latestReplyCommentId,
        {
          mode: postLinkDisplayMode,
          sort: "newest",
          page: 1,
          view: "flat",
          highlight: item.latestReplyCommentId,
        },
      )
    : null
  const secondaryMeta = item.latestReplyAuthorName ? (
    <span className="inline-flex items-center gap-1">
      {latestReplyPath ? (
        <Link href={latestReplyPath} className="hover:underline">
          最新回复
        </Link>
      ) : (
        <span>最新回复</span>
      )}
      {item.latestReplyAuthorUsername ? (
        <Link href={`/users/${item.latestReplyAuthorUsername}`} className="hover:underline">
          {item.latestReplyAuthorName}
        </Link>
      ) : (
        <span>{item.latestReplyAuthorName}</span>
      )}
    </span>
  ) : item.metaSecondary ? (
    <span>{item.metaSecondary}</span>
  ) : null

  return (
    <div className={cn(
      compactFirstItem ? "flex gap-2.5 pb-3 sm:gap-3" : "flex gap-2.5 py-3 sm:gap-3",
      hideDivider ? "border-b-0" : "border-b last:border-b-0",
      "nodeloc-post-row rounded-lg transition-colors duration-150 hover:bg-slate-50 dark:hover:bg-white/[0.03]",
    )}>
      <UserProfilePreviewCardTrigger
        username={item.authorUsername}
        displayName={item.authorName}
        avatarPath={item.authorAvatarPath}
        isVip={item.authorIsVip}
        vipLevel={item.authorVipLevel}
        triggerClassName={cn("shrink-0", isRestrictedAuthor && "grayscale")}
        align="start"
      >
        <UserAvatar name={item.authorName} avatarPath={item.authorAvatarPath} size="md" isVip={item.authorIsVip} vipLevel={item.authorVipLevel} />
      </UserProfilePreviewCardTrigger>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 sm:gap-1.5">
            <PostListLink href={postPath} visitedPath={postPath} dimWhenRead className="min-w-0">
              <h2 className={getPostTitleClassName({ isFeatured: item.isFeatured, pinScope: item.pinScope, compact: true })}>
                {item.title}
              </h2>
            </PostListLink>
            {item.hasRedPacket ? (
              <Tooltip content={item.rewardMode === "JACKPOT" ? "聚宝盆帖" : "红包帖"}>
                <span aria-label={item.rewardMode === "JACKPOT" ? "聚宝盆帖" : "红包帖"}>
                  <PostRewardPoolIcon mode={item.rewardMode} className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </span>
              </Tooltip>
            ) : null}
            {item.hasAttachments ? (
              <Tooltip content="含附件">
                <span aria-label="含附件">
                  <Paperclip className="h-3.5 w-3.5 text-muted-foreground sm:h-4 sm:w-4" />
                </span>
              </Tooltip>
            ) : null}
            <PostAccessBadges minViewLevel={item.minViewLevel} minViewVipLevel={item.minViewVipLevel} compact />
          </div>

          <PostTypeBadge type={item.type} label={item.typeLabel} compact mobileIconOnly />
          <PostStatusBadge status={item.status} label={item.statusLabel} reviewNote={item.reviewNote} compact />
          {showPinBadge ? <PostPinBadge scope={item.pinScope} label={item.pinLabel} compact /> : null}
          {item.isFeatured ? <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200 sm:px-2 sm:text-[11px]">精华</span> : null}
          <PostListLink href={`${postPath}#comments`} title={`${formatNumber(item.commentCount)} 回复`} className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-normal tabular-nums transition-colors hover:opacity-90 sm:px-2 sm:text-[11px]" style={{ backgroundColor: `${item.commentAccentColor}14`, color: item.commentAccentColor }}>



            <MessageCircle className="h-3 w-3" />
            {formatCompactNumber(item.commentCount)}
          </PostListLink>
        </div>

        <div className={cn("mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground sm:gap-1.5 sm:text-[11px]", isRestrictedAuthor && "grayscale")}>
          {showBoard && item.boardSlug ? (
            <>
              <Link href={`/boards/${item.boardSlug}`} className="flex items-center gap-1 font-semibold hover:underline">
                <LevelIcon icon={item.boardIcon} className="h-3 w-3 text-xs sm:h-3.5 sm:w-3.5" svgClassName="[&>svg]:block" />
                <span>{item.boardName}</span>
              </Link>

              <span>•</span>
            </>
          ) : null}
          <VipNameTooltip isVip={item.authorIsVip} level={item.authorVipLevel}>
            <Link
              href={`/users/${item.authorUsername}`}
              className={item.authorIsVip ? item.authorNameClassName : item.authorNameClassName?.replace(/\bfont-semibold\b/g, "").trim() || "hover:underline"}
            >
              {item.authorName}
            </Link>
          </VipNameTooltip>
          {isRestrictedAuthor ? <UserStatusBadge status={item.authorStatus} compact /> : null}
          <span>•</span>
          <TimeTooltip value={item.metaPrimaryRaw}>
            <span>{item.metaPrimary}</span>
          </TimeTooltip>
          {typeof item.viewCount === "number" ? (
            <>
              <span>•</span>
              <span className="inline-flex items-center gap-0.5" title={`${formatNumber(item.viewCount)} 浏览`}>
                <Eye className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span className="tabular-nums">{formatCompactNumber(item.viewCount)}</span>
              </span>
            </>
          ) : null}
          {secondaryMeta ? (
            <>
              <span>•</span>
              {secondaryMeta}
            </>
          ) : null}
        </div>
      </div>
      {item.coverImage?.trim() ? (
        <PostListCoverThumbnail href={postPath} src={item.coverImage.trim()} title={item.title} />
      ) : null}
    </div>
  )
}
