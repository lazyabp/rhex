import { Eye, MessageCircle, ThumbsUp } from "lucide-react"

import { PostListLink } from "@/components/post/post-list-link"
import { TimeTooltip } from "@/components/time-tooltip"
import { UserDisplayedBadges } from "@/components/user/user-displayed-badges"
import { formatCompactNumber, formatCompactPointValue, formatNumber } from "@/lib/formatters"
import { getPostPath } from "@/lib/post-links"
import type { SitePostItem } from "@/lib/posts"
import { getTranslations } from "next-intl/server"


interface PostCardListProps {
  posts: SitePostItem[]
  pointName?: string
  compact?: boolean
  showBoard?: boolean
  postLinkDisplayMode?: "SLUG" | "ID"
}

export async function PostCardList({ posts, pointName, compact = false, showBoard = true, postLinkDisplayMode = "SLUG" }: PostCardListProps) {
  const t = await getTranslations("community")
  const resolvedPointName = pointName ?? t("common.points")

  return (
    <>
      {posts.map((post) => {
        const postPath = getPostPath(post, { mode: postLinkDisplayMode })

        return (
          <div key={post.id} className="rounded-xl bg-secondary/60 p-5">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="rounded-full bg-background px-3 py-1 text-xs">{post.typeLabel}</span>
              {showBoard ? (
                <>
                  <span>{post.board}</span>
                  <span>·</span>
                </>
              ) : null}
              <span>{post.author}</span>
              <UserDisplayedBadges badges={post.authorDisplayedBadges} compact />
              <span>·</span>

              <TimeTooltip value={post.publishedAtRaw}>
                <span>{post.publishedAt}</span>
              </TimeTooltip>
              {post.bounty ? (
                <>
                  <span>·</span>
                  <span>{t("post.bounty", { points: formatCompactPointValue(post.bounty.points), pointName: resolvedPointName })}</span>

                </>
              ) : null}
            </div>

            <PostListLink href={postPath} visitedPath={postPath} dimWhenRead>
              <h2 className="text-xl font-semibold leading-8 transition-colors hover:text-primary">{post.title}</h2>
            </PostListLink>
            {compact ? null : <p className="mt-3 text-sm leading-7 text-muted-foreground">{post.excerpt}</p>}
            <div className={`${compact ? "mt-3" : "mt-4"} flex flex-wrap items-center gap-4 text-sm text-muted-foreground`}>
              <span className="flex items-center gap-1" title={t("post.replyCount", { count: formatNumber(post.stats.comments) })}><MessageCircle className="h-4 w-4" />{formatCompactNumber(post.stats.comments)}</span>
              <span className="flex items-center gap-1" title={t("post.likeCountTitle", { count: formatNumber(post.stats.likes) })}><ThumbsUp className="h-4 w-4" />{formatCompactNumber(post.stats.likes)}</span>
              <span className="flex items-center gap-1" title={t("post.viewCountTitle", { count: formatNumber(post.stats.views) })}><Eye className="h-4 w-4" />{formatCompactNumber(post.stats.views)}</span>
            </div>
          </div>
        )
      })}
    </>
  )
}
