"use client"

import Image from "next/image"
import type { CSSProperties, RefObject } from "react"
import { Keyboard, Minimize2, Sparkles } from "lucide-react"
import { CommentForm } from "@/components/comment/comment-form"
import { LevelIcon } from "@/components/level-icon"
import { PostRewardPoolIcon } from "@/components/post/post-list-shared"
import { toast } from "@/components/ui/toast"
import { Tooltip } from "@/components/ui/tooltip"
import type { SiteCommentItem, SiteCommentReplyItem } from "@/lib/comments"
import { copyTextToClipboard } from "@/lib/clipboard"
import type { CommentReplyTarget } from "@/lib/comment-reply-box-events"
import { COMMENT_LOAD_MODE_PAGINATION, type CommentLoadMode } from "@/lib/comment-load-mode"
import { formatCompactPointValue } from "@/lib/formatters"
import type { MarkdownEmojiItem } from "@/lib/markdown-emoji"
import type { PostRewardPoolEffectFeedback, PostRewardPoolEffectFeedbackBadge } from "@/lib/post-reward-effect-feedback"
import { cn } from "@/lib/utils"
import { useTranslations } from "next-intl"

type ThreadEntry = SiteCommentItem | SiteCommentReplyItem

export type CommentAdminAction = {
  key: string
  label: string
  targetId: string
  username?: string
  tone?: "danger"
  disabled?: boolean
  payload?: Record<string, unknown>
}

export function CommentIdentityBadge({ label, tooltip, tone = "neutral" }: { label: string; tooltip: string; tone?: "neutral" | "brand" }) {
  return (
    <Tooltip content={tooltip}>
<span className={cn(
  "inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase leading-none tracking-[0.08em]", 
  tone === "brand" 
    ? "border-sky-200 bg-sky-100 text-sky-700 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-slate-100" // 
    : "border-border bg-background text-muted-foreground"
)}>        {label}
      </span>
    </Tooltip>
  )
}

export function CommentAuthorIdentityBadges({
  isPostAuthor,
  authorRole,
  roleBadge,
}: {
  isPostAuthor: boolean
  authorRole: "USER" | "MODERATOR" | "ADMIN"
  roleBadge?: SiteCommentItem["authorRoleBadge"] | SiteCommentReplyItem["authorRoleBadge"]
}) {
  const t = useTranslations("community")
  const adminBadge = roleBadge === undefined
    ? authorRole === "ADMIN"
      ? { label: "Admin", tooltip: t("comment.adminTooltip") }
      : authorRole === "MODERATOR"
        ? { label: "Mod", tooltip: t("comment.modTooltip") }
        : null
    : roleBadge
      ? {
          label: roleBadge.shortLabel?.trim() || roleBadge.label,
          tooltip: roleBadge.tooltip?.trim() || roleBadge.label,
        }
      : null
  if (!isPostAuthor && !adminBadge) return null

  return (
    <span className="inline-flex items-center gap-1">
      {isPostAuthor ? <CommentIdentityBadge label="OP" tooltip={t("comment.opTooltip")} tone="brand" /> : null}
      {isPostAuthor && adminBadge ? <span className="text-[10px] text-muted-foreground/70">|</span> : null}
      {adminBadge ? <CommentIdentityBadge label={adminBadge.label} tooltip={adminBadge.tooltip} /> : null}
    </span>
  )
}

export function CommentRewardBadge({ rewardClaim, pointName }: { rewardClaim?: SiteCommentItem["rewardClaim"] | SiteCommentReplyItem["rewardClaim"]; pointName?: string }) {
  const t = useTranslations("community")
  if (!rewardClaim) return null
  const isJackpot = rewardClaim.rewardMode === "JACKPOT"
  const resolvedPointName = pointName ?? t("comment.defaultPointName")
  const rewardLabel = t(isJackpot ? "comment.jackpotLabel" : "comment.redPacketLabel")

  return (
    <Tooltip enableMobileTap content={t("comment.rewardTip", { reward: rewardLabel, amount: formatCompactPointValue(rewardClaim.amount), pointName: resolvedPointName })}>
      <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold leading-none shadow-xs ring-1 ring-white/70 transition-transform duration-200 group-hover:-translate-y-0.5 motion-safe:animate-pulse", isJackpot ? "border-amber-200 bg-amber-50 text-amber-700 shadow-amber-100/80 dark:border-amber-400/20 dark:bg-amber-500/12 dark:text-amber-200" : "border-rose-200 bg-rose-50 text-rose-600 shadow-rose-100/80 dark:border-rose-400/20 dark:bg-rose-500/12 dark:text-rose-200")}>
        <PostRewardPoolIcon mode={rewardClaim.rewardMode} className="h-3.5 w-3.5" />
        <span>+{formatCompactPointValue(rewardClaim.amount)}</span>
      </span>
    </Tooltip>
  )
}

export function CommentJackpotDepositBadge({ feedback, pointName }: { feedback?: PostRewardPoolEffectFeedback | null; pointName?: string }) {
  const t = useTranslations("community")
  const jackpotDepositPoints = feedback?.jackpotDepositPoints
  if (typeof jackpotDepositPoints !== "number" || jackpotDepositPoints < 0) return null
  const resolvedPointName = pointName ?? t("comment.defaultPointName")

  return (
    <Tooltip enableMobileTap content={t("comment.jackpotDeposit", { amount: formatCompactPointValue(jackpotDepositPoints), pointName: resolvedPointName })}>
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold leading-none text-emerald-700 shadow-xs dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
        <Image src="/apps/redpacked/z.svg" alt="" width={14} height={14} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>+ {formatCompactPointValue(jackpotDepositPoints)}</span>
      </span>
    </Tooltip>
  )
}

export function CommentRewardEffectBadge({ feedback }: { feedback: PostRewardPoolEffectFeedback }) {
  const t = useTranslations("community")
  const primaryEvent = feedback.events[0]
  if (!primaryEvent) return null
  const badges = feedback.badges && feedback.badges.length > 0
    ? feedback.badges
    : [{ name: feedback.badgeName, iconText: feedback.badgeIconText, color: feedback.badgeColor }]
      .filter((badge) => badge.name || badge.iconText) as PostRewardPoolEffectFeedbackBadge[]
  const badgeMap = new Map(badges.map((badge) => [badge.name, badge] as const))
  const visibleBadges = badges.slice(0, 2)
  const headline = badges.length > 0
    ? badges.map((badge) => badge.name || t("comment.rewardBadgeEffect")).join(" + ")
    : t("comment.rewardBadgeEffect")

  return (
    <Tooltip
      enableMobileTap
      content={(
        <div className="space-y-2.5 text-background">
          <div className="space-y-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold leading-4 text-background">{headline}</p>
              <p className="text-[10px] leading-4 text-background/70">{t("comment.triggeredBadgeEffect")}</p>
            </div>
           
          </div>
          <div className="space-y-2">
            {feedback.events.map((event, index) => (
              <div key={`${event.kind}-${event.tone}-${index}`} className={cn("rounded-xl border px-3 py-2", event.tone === "positive" ? "border-emerald-200/80 bg-emerald-50/80 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200" : "border-rose-200/80 bg-rose-50/80 text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200")}>
                <p className="text-[11px] font-semibold leading-4">{event.title}</p>
                <p className="mt-1 text-[11px] leading-5 opacity-90">
                  {event.badgeNames && event.badgeNames.length > 0 ? (
                    <span className="mr-1.5 inline-flex items-center align-middle">
                      <span className="relative mr-1 inline-flex h-4 w-6 items-center">
                        {event.badgeNames
                          .map((name) => badgeMap.get(name) ?? null)
                          .filter((badge): badge is PostRewardPoolEffectFeedbackBadge => Boolean(badge))
                          .slice(0, 2)
                          .map((badge, badgeIndex) => (
                            <span
                              key={`${badge.name ?? "badge"}-${badge.iconText ?? "icon"}-${badgeIndex}`}
                              className={cn(
                                "absolute inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/80 bg-white text-[12px] shadow-xs dark:border-slate-950 dark:bg-slate-900",
                                badgeIndex === 0 ? "left-0 z-2" : "left-2 z-1",
                              )}
                              style={badge.color ? { color: badge.color } : undefined}
                            >
                              <LevelIcon icon={badge.iconText} color={badge.color ?? undefined} className="h-3 w-3 text-[10px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
                            </span>
                          ))}
                      </span>
                      <span>{event.badgeNames.join(" + ")}:</span>
                    </span>
                  ) : null}
                  {event.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
      contentClassName="max-w-[320px]"
    >
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-1 text-[10px] font-semibold leading-none text-sky-700 shadow-xs dark:border-sky-900/80 dark:bg-sky-950/45 dark:text-sky-300 dark:shadow-none">
        <span className="relative inline-flex h-4 w-6 items-center">
          {visibleBadges.map((badge, index) => (
            <span
              key={`${badge.name ?? "badge"}-${badge.iconText ?? "icon"}-${index}`}
              className={cn(
                "absolute inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/80 bg-white text-[12px] shadow-xs dark:border-slate-950 dark:bg-slate-900",
                index === 0 ? "left-0 z-2" : "left-2 z-1",
              )}
              style={badge.color ? { color: badge.color } : undefined}
            >
              <LevelIcon icon={badge.iconText} color={badge.color ?? undefined} className="h-3.5 w-3.5 text-[12px]" emojiClassName="text-inherit" svgClassName="[&>svg]:block" />
            </span>
          ))}
        </span>
        <Sparkles className="h-3 w-3" />
        <span>{primaryEvent.title}</span>
      </span>
    </Tooltip>
  )
}

export function getCommentUnavailableMessage(params: { isAdmin: boolean; status: SiteCommentItem["status"] | SiteCommentReplyItem["status"]; authorStatus: SiteCommentItem["authorStatus"] | SiteCommentReplyItem["authorStatus"] }) {
  if (params.isAdmin) return null
  if (params.status === "HIDDEN") return "This comment is offline because it violated community rules."
  if (params.authorStatus === "MUTED" || params.authorStatus === "BANNED") return "This user was muted or banned for violating community rules."
  return null
}

export function CommentUnavailablePlaceholder({ message }: { message: string }) {
  return <div className="flex min-h-24 items-center justify-center rounded-2xl bg-secondary/35 px-4 py-5 text-center text-[13px] leading-6 text-muted-foreground sm:min-h-28 sm:text-sm">{message}</div>
}

export function AdminCommentStatusNotice({ status }: { status: SiteCommentItem["status"] | SiteCommentReplyItem["status"] }) {
  const t = useTranslations("community")
  if (status !== "HIDDEN") return null
  return <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[12px] leading-5 text-amber-700 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">{t("comment.hiddenAdminNotice")}</div>
}

export function CommentReviewStatusNotice({ status, reviewNote, isAdmin, isOwner }: {
  status: SiteCommentItem["status"] | SiteCommentReplyItem["status"]
  reviewNote?: string | null
  isAdmin: boolean
  isOwner: boolean
}) {
  const t = useTranslations("community")
  if (status !== "PENDING") {
    return null
  }

  const description = isAdmin
    ? t("comment.pendingAdmin")
    : isOwner
      ? t("comment.pendingOwner")
      : null

  if (!description) {
    return null
  }

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[12px] leading-5 text-amber-700 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200">
      <div>{description}</div>
      {reviewNote ? <div className="mt-1 opacity-90">{t("comment.reviewNote", { note: reviewNote })}</div> : null}
    </div>
  )
}

export function buildCommentAdminActions({ entry, isAdmin, adminRole, canPinComment = false, pinningCommentId = null, markingGodCommentId = null, currentUserId, canOfflineOwnComment = false, canOfflineUserComment = false, labels }: { entry: ThreadEntry; isAdmin: boolean; adminRole?: "ADMIN" | "MODERATOR" | null; canPinComment?: boolean; pinningCommentId?: string | null; markingGodCommentId?: string | null; currentUserId?: number; canOfflineOwnComment?: boolean; canOfflineUserComment?: boolean; labels: { processing: string; markGod: string; unmarkGod: string; pinComment: string; unpinComment: string; offlineOwn: string; offlineComment: string; showComment: string; deleteComment: string; activateUser: string; unmuteUser: string; banUser: string; muteUser: string } }) {
  const actions: CommentAdminAction[] = []
  const canRestrictEntryAuthor = adminRole === "ADMIN"
    ? entry.authorRole !== "ADMIN"
    : entry.authorRole === "USER"
  const canRestoreEntryAuthor = adminRole === "ADMIN" || entry.authorRole === "USER"
  if (isAdmin && entry.status === "NORMAL" && "isGodComment" in entry) {
    actions.push({ key: entry.isGodComment ? "comment.unmarkGod" : "comment.markGod", label: markingGodCommentId === entry.id ? labels.processing : entry.isGodComment ? labels.unmarkGod : labels.markGod, targetId: entry.id, disabled: markingGodCommentId === entry.id })
  }
  if (canPinComment && "isPinnedByAuthor" in entry) {
    actions.push({ key: entry.isPinnedByAuthor ? "comment.unpinByAuthor" : "comment.pinByAuthor", label: pinningCommentId === entry.id ? labels.processing : entry.isPinnedByAuthor ? labels.unpinComment : labels.pinComment, targetId: entry.id, disabled: pinningCommentId === entry.id })
  }
  if (!isAdmin && currentUserId && entry.status === "NORMAL") {
    if (currentUserId === entry.authorId && canOfflineOwnComment) {
      actions.push({ key: "comment.offline", label: labels.offlineOwn, tone: "danger", targetId: entry.id })
    } else if (currentUserId !== entry.authorId && canOfflineUserComment) {
      actions.push({ key: "comment.offline", label: labels.offlineComment, tone: "danger", targetId: entry.id })
    }
  }
  if (!isAdmin) return actions
  if (entry.status === "HIDDEN") {
    actions.push({ key: "comment.show", label: labels.showComment, targetId: entry.id })
    actions.push({ key: "comment.delete", label: labels.deleteComment, tone: "danger", targetId: entry.id })
    if (entry.authorStatus === "BANNED" && adminRole === "ADMIN") actions.push({ key: "user.activate", label: labels.activateUser, targetId: String(entry.authorId), username: entry.authorUsername, payload: { commentId: entry.id } })
    if (entry.authorStatus === "MUTED" && canRestoreEntryAuthor) actions.push({ key: "user.activate", label: labels.unmuteUser, targetId: String(entry.authorId), username: entry.authorUsername, payload: { commentId: entry.id } })
    return actions
  }
  actions.push({ key: "comment.hide", label: labels.offlineComment, tone: "danger", targetId: entry.id })
  actions.push({ key: "comment.delete", label: labels.deleteComment, tone: "danger", targetId: entry.id })
  if (entry.authorStatus === "BANNED") {
    if (adminRole === "ADMIN") actions.push({ key: "user.activate", label: labels.activateUser, targetId: String(entry.authorId), username: entry.authorUsername, payload: { commentId: entry.id } })
    return actions
  }
  if (entry.authorStatus === "MUTED") {
    if (canRestoreEntryAuthor) actions.push({ key: "user.activate", label: labels.unmuteUser, targetId: String(entry.authorId), username: entry.authorUsername, payload: { commentId: entry.id } })
    if (adminRole === "ADMIN" && canRestrictEntryAuthor) actions.push({ key: "user.ban", label: labels.banUser, tone: "danger", targetId: String(entry.authorId), username: entry.authorUsername, payload: { commentId: entry.id } })
    return actions
  }
  if (canRestrictEntryAuthor) actions.push({ key: "user.mute", label: labels.muteUser, targetId: String(entry.authorId), username: entry.authorUsername, payload: { commentId: entry.id } })
  if (adminRole === "ADMIN" && canRestrictEntryAuthor) actions.push({ key: "user.ban", label: labels.banUser, tone: "danger", targetId: String(entry.authorId), username: entry.authorUsername, payload: { commentId: entry.id } })
  return actions
}

export async function copyCommentPermalink(commentId: string, floor: number, postPath: string | undefined, labels: { copied: string; copySuccess: string; failed: string; copyFailed: string }) {
  if (typeof window === "undefined") return
  const url = new URL(window.location.href)
  if (postPath?.startsWith("/")) {
    url.pathname = postPath
  }
  url.hash = `comment-${commentId}`

  if (await copyTextToClipboard(url.toString())) {
    toast.success(labels.copied, labels.copySuccess)
    return
  }
  toast.error(labels.failed, labels.copyFailed)
}

export function CommentThreadReplyBox({ postId, commentsVisibleToAuthorOnly, anonymousIdentityEnabled, anonymousIdentityDefaultChecked, anonymousIdentitySwitchVisible, markdownEmojiMap, replyTarget, replyHint, isReplyBoxPinned, isReplyBoxFollowing, replyBoxPinnedLayout, replyBoxContainerRef, onDisableReplyBox, onClearReplyTarget, onReplySubmitted, commentLoadMode = COMMENT_LOAD_MODE_PAGINATION }: { postId: string; commentsVisibleToAuthorOnly: boolean; anonymousIdentityEnabled?: boolean; anonymousIdentityDefaultChecked?: boolean; anonymousIdentitySwitchVisible?: boolean; markdownEmojiMap?: MarkdownEmojiItem[]; replyTarget: CommentReplyTarget | null; replyHint: string | null; isReplyBoxPinned: boolean; isReplyBoxFollowing: boolean; replyBoxPinnedLayout: { left: number; width: number }; replyBoxContainerRef: RefObject<HTMLDivElement | null>; onDisableReplyBox: () => void; onClearReplyTarget: () => void; onReplySubmitted?: () => void; commentLoadMode?: CommentLoadMode }) {
  const t = useTranslations("community")
  const isPinnedLayout = isReplyBoxPinned
  const isFloatingPinnedLayout = isReplyBoxPinned && isReplyBoxFollowing
  const floatingPinnedStyle = isFloatingPinnedLayout
    ? ({
        "--comment-reply-box-left": replyBoxPinnedLayout.left > 0 ? `${replyBoxPinnedLayout.left}px` : "0.75rem",
        "--comment-reply-box-width": replyBoxPinnedLayout.width > 0 ? `${replyBoxPinnedLayout.width}px` : "calc(100vw - 1.5rem)",
      } as CSSProperties)
    : undefined

  return (
    <div id="post-comment-reply-box" data-comment-reply-box="true" data-ignore-reply-shortcut="true" ref={replyBoxContainerRef} className="relative min-w-0 max-w-full">
      {isFloatingPinnedLayout ? <div aria-hidden="true" className="h-88 sm:h-96" /> : null}
      <div
        className={cn(
          "min-w-0 max-w-full rounded-xl bg-card",
          isPinnedLayout && "overflow-hidden rounded-xl border border-border/80 bg-card",
          isFloatingPinnedLayout && "fixed inset-x-3 bottom-3 z-50 max-h-[calc(100dvh-1.5rem)] max-w-[calc(100vw-1.5rem)] overflow-x-hidden overflow-y-auto bg-card/95 shadow-[0_-18px_48px_rgba(15,23,42,0.16)] [scrollbar-width:none] backdrop-blur-xl [-ms-overflow-style:none] sm:inset-x-auto sm:[left:var(--comment-reply-box-left)] sm:[width:min(var(--comment-reply-box-width),calc(100vw-1.5rem))] [&::-webkit-scrollbar]:hidden",
        )}
        style={floatingPinnedStyle}
      >
        {isPinnedLayout ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-background/82 px-4 py-3 text-xs text-muted-foreground backdrop-blur-sm sm:px-5">
            <span className="inline-flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              <Keyboard className="h-3.5 w-3.5 shrink-0" />
              {t("comment.fixedKeyboardHint", { rKey: "R", escKey: "Esc" })}
            </span>
            <button type="button" className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-foreground transition-colors hover:bg-accent" onClick={onDisableReplyBox}>
              <Minimize2 className="h-3.5 w-3.5 shrink-0" />
              {t("comment.collapsePinnedReply")}
            </button>
          </div>
        ) : null}
        {replyHint ? (
          <div className={cn("flex min-w-0 flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-muted-foreground", isPinnedLayout ? "border-b border-border/70 bg-secondary/35 sm:px-5" : "rounded-[16px] border border-border bg-secondary/50")}>
            <span className="min-w-0 flex-1 break-words">{replyHint}</span>
            <button type="button" className="shrink-0 text-primary transition-opacity hover:opacity-80" onClick={onClearReplyTarget}>{t("comment.ordinaryReply")}</button>
          </div>
        ) : null}
        <CommentForm
          postId={postId}
          parentId={replyTarget?.parentId}
          replyToUserName={replyTarget?.replyToUserName}
          replyToCommentId={replyTarget?.replyToCommentId}
          onCancel={onClearReplyTarget}
          onSubmitted={replyTarget ? onReplySubmitted : undefined}
          commentsVisibleToAuthorOnly={commentsVisibleToAuthorOnly}
          anonymousIdentityEnabled={anonymousIdentityEnabled}
          anonymousIdentityDefaultChecked={anonymousIdentityDefaultChecked}
          anonymousIdentitySwitchVisible={anonymousIdentitySwitchVisible}
          markdownEmojiMap={markdownEmojiMap}
          embedded={isPinnedLayout}
          commentLoadMode={commentLoadMode}
        />
      </div>
    </div>
  )
}
