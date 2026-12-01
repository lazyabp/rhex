"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState, useSyncExternalStore } from "react"

import { AddonEditor } from "@/components/addon-editor"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Button } from "@/components/ui/rbutton"
import { toast } from "@/components/ui/toast"
import { getClientPlatform, type ClientPlatform } from "@/lib/client-platform"
import { COMMENT_LOAD_MODE_INFINITE, COMMENT_LOAD_MODE_PAGINATION, type CommentLoadMode } from "@/lib/comment-load-mode"
import { buildCommentNavigationUrl } from "@/lib/comment-navigation"
import type { MarkdownEmojiItem } from "@/lib/markdown-emoji"
import type { PrivateReplyRecipient } from "@/components/refined-rich-post-editor/types"
import { dispatchPostReplyCreated } from "@/lib/post-discussion-events"
import { cn } from "@/lib/utils"
import { useTranslations } from "next-intl"

interface CommentFormProps {
  postId: string
  commentId?: string
  initialContent?: string
  mode?: "create" | "edit"
  editWindowMinutes?: number
  parentId?: string
  replyToUserName?: string
  replyToCommentId?: string
  compact?: boolean
  onCancel?: () => void
  onSubmitted?: () => void
  disabledMessage?: string | null
  commentsVisibleToAuthorOnly?: boolean
  anonymousIdentityEnabled?: boolean
  anonymousIdentityDefaultChecked?: boolean
  anonymousIdentitySwitchVisible?: boolean
  markdownEmojiMap?: MarkdownEmojiItem[]
  embedded?: boolean
  commentLoadMode?: CommentLoadMode
}

function getInitialCommentContent(initialContent: string, mode: CommentFormProps["mode"], replyToUserName?: string) {
  if (mode !== "create" || !replyToUserName) {
    return initialContent
  }

  const prefix = `@${replyToUserName} `
  return initialContent.startsWith(prefix) ? initialContent : `${prefix}${initialContent}`.trimStart()
}

function getCommentFormStateKey({
  commentId,
  initialContent = "",
  mode = "create",
  replyToUserName,
  anonymousIdentityDefaultChecked = false,
}: CommentFormProps) {
  return JSON.stringify([commentId ?? "", initialContent, mode, replyToUserName ?? "", anonymousIdentityDefaultChecked])
}

export function CommentForm(props: CommentFormProps) {
  return <CommentFormContent key={getCommentFormStateKey(props)} {...props} />
}

function CommentFormContent({ postId, commentId, initialContent = "", mode = "create", editWindowMinutes = 5, parentId, replyToUserName, replyToCommentId, compact = false, onCancel, onSubmitted, disabledMessage, commentsVisibleToAuthorOnly = false, anonymousIdentityEnabled = false, anonymousIdentityDefaultChecked = false, anonymousIdentitySwitchVisible = false, markdownEmojiMap, embedded = false, commentLoadMode = COMMENT_LOAD_MODE_PAGINATION }: CommentFormProps) {
  const t = useTranslations("community")
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [content, setContent] = useState(() => getInitialCommentContent(initialContent, mode, replyToUserName))
  const [privateReplyRecipient, setPrivateReplyRecipient] = useState<PrivateReplyRecipient | null>(null)
  const [useAnonymousIdentity, setUseAnonymousIdentity] = useState(anonymousIdentityDefaultChecked)
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)
  const [expanded, setExpanded] = useState(mode === "edit" || !compact || (mode === "create" && Boolean(replyToUserName)))
  const shortcutPlatform = useSyncExternalStore(
    () => () => undefined,
    getClientPlatform,
    () => "other" satisfies ClientPlatform,
  )

  const helperMessage = privateReplyRecipient
    ? t("comment.privateReply", { name: privateReplyRecipient.displayName })
    : commentsVisibleToAuthorOnly
    ? t("comment.authorOnly")
    : t("comment.mentionHint")
  const primaryShortcutKey = shortcutPlatform === "mac" ? "Cmd" : "Ctrl"
  const formClassName = compact
    ? "min-w-0 w-full max-w-full flex flex-col gap-3 overflow-x-hidden rounded-[18px] border border-border bg-card p-4"
    : embedded
      ? "min-w-0 w-full max-w-full flex flex-col gap-3 overflow-x-hidden pb-4 pt-3"
      : "min-w-0 w-full max-w-full flex flex-col gap-4 overflow-x-hidden"

  function handleSubmitShortcut(event: React.KeyboardEvent<HTMLFormElement>) {
    if (loading || disabledMessage) {
      return
    }

    if (event.nativeEvent.isComposing) {
      return
    }

    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
      return
    }

    if (event.key !== "Enter") {
      return
    }

    if (!(event.target instanceof HTMLTextAreaElement) || event.target.disabled) {
      return
    }

    event.preventDefault()
    event.currentTarget.requestSubmit()
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setMessage("")

    const response = await fetch(mode === "edit" ? "/api/comments/update" : "/api/comments/create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(mode === "edit" ? { postId, commentId, content } : {
        postId,
        content,
        parentId,
        replyToUserName,
        replyToCommentId,
        privateRecipientUserId: privateReplyRecipient?.id ?? null,
        useAnonymousIdentity,
        commentView: searchParams.get("view") === "flat" ? "flat" : "tree",
      }),
    })

    const result = await response.json()

    if (!response.ok) {
      const errorMessage = result.message ?? (mode === "edit" ? t("comment.editFailed") : t("comment.createFailed"))
      setMessage(errorMessage)
      toast.error(errorMessage, mode === "edit" ? t("comment.editFailure") : parentId ? t("comment.replyFailure") : t("comment.commentFailure"))
      setLoading(false)
      return
    }

    if (mode !== "edit") {
      setContent("")
      setPrivateReplyRecipient(null)
    }

    const successMessage = mode === "edit" ? t("comment.editSucceeded") : parentId ? t("comment.replySubmitted") : t("comment.commentSubmitted")
    const navigation = result.data?.navigation as { page?: number; sort?: string; view?: string; anchor?: string } | undefined
    const nextUrl = navigation
      ? buildCommentNavigationUrl({
          pathname,
          searchParams,
          navigation: commentLoadMode === COMMENT_LOAD_MODE_INFINITE
            ? { anchor: navigation.anchor }
            : navigation,
          commentLoadMode,
        })
      : null

    setMessage(successMessage)
    toast.success(successMessage, mode === "edit" ? t("comment.editSuccess") : parentId ? t("comment.replySuccess") : t("comment.commentSuccess"))
    setExpanded(!compact)
    setLoading(false)

    if (mode === "edit") {
      onCancel?.()
      router.refresh()
      return
    }

    onCancel?.()
    onSubmitted?.()

    if (typeof result.data?.id === "string") {
      dispatchPostReplyCreated({
        postId,
        commentId: result.data.id,
        reviewRequired: Boolean(result.data?.reviewRequired),
      })
    }

    if (nextUrl) {
      router.replace(nextUrl)
      router.refresh()
      return
    }

    router.refresh()
  }

  if (compact && !expanded) {
    return (
      <button type="button" onClick={() => setExpanded(true)} className="text-sm text-primary transition-opacity hover:opacity-80" disabled={Boolean(disabledMessage)}>
        {t("comment.replyPlaceholder")}
      </button>
    )
  }

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleSubmitShortcut} className={formClassName}>
      {disabledMessage ? <div className={cn("rounded-[16px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800", embedded && "mx-4")}>{disabledMessage}</div> : null}
      <AddonEditor
        context="comment"
        value={content}
        onChange={setContent}
        disabled={Boolean(disabledMessage)}
        minHeight={compact ? 120 : 180}
        uploadFolder="comments"
        markdownEmojiMap={markdownEmojiMap}
        placeholder={mode === "edit" ? t("comment.editPlaceholder", { minutes: String(editWindowMinutes) }) : replyToUserName ? t("comment.replyToPlaceholder", { name: replyToUserName }) : t("comment.writePlaceholder")}
        shellClassName={embedded ? "rounded-none border-0 bg-transparent shadow-none" : undefined}
        privateReplyPostId={postId}
        privateReplyRecipient={mode === "create" ? privateReplyRecipient : null}
        onPrivateReplyInsert={mode === "create"
          ? ({ recipient, content: nextContent }) => {
              setPrivateReplyRecipient(recipient)
              setContent(nextContent)
              setExpanded(true)
            }
          : undefined}
        onClearPrivateReply={mode === "create" ? () => setPrivateReplyRecipient(null) : undefined}
      />
      <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", embedded && "px-4")}>
        {message ? (
          <p className="text-sm text-muted-foreground">{message}</p>
        ) : (
          <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{helperMessage}</span>
            <KbdGroup className="hidden flex-wrap items-center gap-1.5 sm:inline-flex">
              <span>{t("comment.shortcutPrefix")}</span>
              <Kbd className="min-w-fit px-1.5 font-mono text-[10px]">{primaryShortcutKey}</Kbd>
              <span>+</span>
              <Kbd className="min-w-fit px-1.5 font-mono text-[10px]">Enter</Kbd>
              <span>{t("comment.shortcutSubmit")}</span>
            </KbdGroup>
          </span>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {mode === "create" && anonymousIdentityEnabled && anonymousIdentitySwitchVisible ? (
            <label className="mr-auto inline-flex items-center gap-2 text-xs text-muted-foreground sm:mr-0">
              <input type="checkbox" checked={useAnonymousIdentity} onChange={(event) => setUseAnonymousIdentity(event.target.checked)} className="h-4 w-4" />
              {t("comment.anonymousReply")}
            </label>
          ) : null}
          {(compact || replyToUserName || mode === "edit") ? (
            <Button type="button" variant="ghost" onClick={() => {
              setExpanded(false)
              setContent(initialContent)
              setPrivateReplyRecipient(null)
              onCancel?.()
            }}>
              {t("comment.cancel")}
            </Button>
          ) : null}
          <Button disabled={loading || Boolean(disabledMessage)}>{loading ? t("comment.submittingForm") : mode === "edit" ? t("comment.saveChanges") : privateReplyRecipient ? t("comment.privateReplySubmit") : parentId ? t("comment.submitReply") : t("comment.submitComment")}</Button>
        </div>
      </div>
    </form>
  )
}
